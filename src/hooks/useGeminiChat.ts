import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Area, Task } from '../types/planner';
import { CalendarEvent } from '../types/calendar';
import {
  doesEventOccurOnLocalDate,
  formatEventTimeRange,
} from '../utils/calendarUtils';
import {
  ASSISTANT_ROLES,
  AssistantRoleId,
  ChatMessage,
  ChatThread,
  GEMINI_CHAT_MODELS,
  GeminiChatModelId,
  ProposedPlannerAction,
  streamAssistantChat,
} from '../services/geminiClient';
import {
  deleteChatThreadFromCloud,
  saveChatThreadToCloud,
  subscribeToChatThreads,
} from '../services/productivitySyncRepository';

const THREADS_STORAGE_KEY = 'cadence_gemini_chat_threads_v1';
const ACTIVE_THREAD_STORAGE_KEY = 'cadence_gemini_active_thread_v1';
const SYNC_EVENT_NAME = 'cadence:gemini-chat-sync';

export function createEmptyThread(
  roleId: AssistantRoleId = 'interactive-coach'
): ChatThread {
  const roleDef =
    ASSISTANT_ROLES.find((r) => r.id === roleId) || ASSISTANT_ROLES[0];
  return {
    id: `thread_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: 'New conversation',
    roleId: roleDef.id,
    model: roleDef.defaultModel,
    messages: [],
    updatedAt: Date.now(),
  };
}

function loadSavedThreads(): ChatThread[] {
  if (typeof window === 'undefined') return [createEmptyThread()];
  try {
    const raw = window.localStorage.getItem(THREADS_STORAGE_KEY);
    if (!raw) return [createEmptyThread()];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.slice(0, 20);
    }
  } catch {
    // Ignore parse errors
  }
  return [createEmptyThread()];
}

function loadActiveThreadId(fallbackId: string): string {
  if (typeof window === 'undefined') return fallbackId;
  try {
    const saved = window.localStorage.getItem(ACTIVE_THREAD_STORAGE_KEY);
    if (saved) return saved;
  } catch {
    // Ignore
  }
  return fallbackId;
}

function broadcastChatSync(sourceId: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(SYNC_EVENT_NAME, { detail: { sourceId } })
  );
}

export function buildPlannerContextSummary(
  todayStr: string,
  areas: Area[],
  tasks: Task[],
  events: CalendarEvent[]
): string {
  const activeAreas = areas.filter((a) => !a.archived);
  const areaMap = new Map(activeAreas.map((a) => [a.id, a.name]));
  const openTasks = tasks.filter((t) => t.status === 'open' && !t.parentId);
  const overdue = openTasks
    .filter((t) => t.dueDate && t.dueDate < todayStr)
    .slice(0, 12);
  const dueToday = openTasks
    .filter((t) => t.dueDate === todayStr)
    .slice(0, 15);
  const inbox = openTasks.filter((t) => !t.areaId && !t.dueDate).slice(0, 12);
  const upcoming = openTasks
    .filter((t) => t.dueDate && t.dueDate > todayStr)
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''))
    .slice(0, 10);
  const todayEvents = events
    .filter((ev) => doesEventOccurOnLocalDate(ev, todayStr))
    .slice(0, 10);

  const lines: string[] = [
    `Today's date: ${todayStr}`,
    `Life areas:\n${
      activeAreas.length > 0
        ? activeAreas.map((a) => `- ${a.name} [areaId:${a.id}]`).join('\n')
        : '- None'
    }`,
    `Open tasks total: ${openTasks.length} (${overdue.length} overdue, ${dueToday.length} due today, ${inbox.length} in Inbox)`,
  ];

  if (todayEvents.length > 0) {
    lines.push(
      `Today's calendar events:\n${todayEvents
        .map((e) => `- ${formatEventTimeRange(e)}: ${e.title}`)
        .join('\n')}`
    );
  }
  if (overdue.length > 0) {
    lines.push(
      `Overdue tasks:\n${overdue
        .map(
          (t) =>
            `- ${t.title} [taskId:${t.id}] (due ${t.dueDate}${
              t.areaId && areaMap.get(t.areaId)
                ? `, ${areaMap.get(t.areaId)}`
                : ''
            })`
        )
        .join('\n')}`
    );
  }
  if (dueToday.length > 0) {
    lines.push(
      `Due today:\n${dueToday
        .map(
          (t) =>
            `- ${t.title} [taskId:${t.id}]${t.dueTime ? ` at ${t.dueTime}` : ''}${
              t.areaId && areaMap.get(t.areaId)
                ? ` (${areaMap.get(t.areaId)})`
                : ''
            }`
        )
        .join('\n')}`
    );
  }
  if (inbox.length > 0) {
    lines.push(
      `Inbox items (unassigned):\n${inbox
        .map((t) => `- ${t.title} [taskId:${t.id}]`)
        .join('\n')}`
    );
  }
  if (upcoming.length > 0) {
    lines.push(
      `Upcoming tasks:\n${upcoming
        .map(
          (t) =>
            `- ${t.title} [taskId:${t.id}] (due ${t.dueDate}${
              t.areaId && areaMap.get(t.areaId)
                ? `, ${areaMap.get(t.areaId)}`
                : ''
            })`
        )
        .join('\n')}`
    );
  }
  return lines.join('\n\n');
}

export function useGeminiChat(params: {
  uid?: string | null;
  todayStr: string;
  areas: Area[];
  tasks: Task[];
  events: CalendarEvent[];
}) {
  const instanceIdRef = useRef(
    `chat-inst-${Math.random().toString(36).slice(2, 9)}`
  );
  const [threads, setThreads] = useState<ChatThread[]>(() => loadSavedThreads());
  const [activeThreadId, setActiveThreadIdState] = useState<string>(() => {
    const initial = loadSavedThreads();
    return loadActiveThreadId(initial[0]?.id || '');
  });
  const [includePlannerContext, setIncludePlannerContext] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const isStreamingRef = useRef(false);
  const threadsRef = useRef<ChatThread[]>(threads);
  const hasMigratedLocalRef = useRef(false);

  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

  useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  const activeThread = useMemo(() => {
    return (
      threads.find((t) => t.id === activeThreadId) ||
      threads[0] ||
      createEmptyThread()
    );
  }, [threads, activeThreadId]);

  const activeRoleObj = useMemo(() => {
    return (
      ASSISTANT_ROLES.find((r) => r.id === activeThread.roleId) ||
      ASSISTANT_ROLES[0]
    );
  }, [activeThread.roleId]);

  const activeModelObj = useMemo(() => {
    return (
      GEMINI_CHAT_MODELS.find((m) => m.id === activeThread.model) ||
      GEMINI_CHAT_MODELS[0]
    );
  }, [activeThread.model]);

  const effectiveSystemInstruction = useMemo(() => {
    const custom = activeThread.customSystemInstruction?.trim();
    return custom || activeRoleObj.defaultSystemInstruction;
  }, [activeThread.customSystemInstruction, activeRoleObj]);

  const plannerContextSummary = useMemo(() => {
    if (!includePlannerContext) return undefined;
    return buildPlannerContextSummary(
      params.todayStr,
      params.areas,
      params.tasks,
      params.events
    );
  }, [
    includePlannerContext,
    params.todayStr,
    params.areas,
    params.tasks,
    params.events,
  ]);

  const persistAndBroadcast = useCallback(
    (nextThreads: ChatThread[], nextActiveId?: string) => {
      if (typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(
          THREADS_STORAGE_KEY,
          JSON.stringify(nextThreads.slice(0, 20))
        );
        if (nextActiveId) {
          window.localStorage.setItem(ACTIVE_THREAD_STORAGE_KEY, nextActiveId);
        }
        broadcastChatSync(instanceIdRef.current);
      } catch {
        // Ignore storage quota errors
      }
    },
    []
  );

  // Cloud Firestore real-time subscription for cross-device chat history sync
  useEffect(() => {
    const uid = params.uid;
    if (!uid) {
      hasMigratedLocalRef.current = false;
      return;
    }

    const unsub = subscribeToChatThreads(uid, (cloudThreads) => {
      // Never clobber an active mid-stream turn
      if (isStreamingRef.current) return;

      if (cloudThreads.length === 0) {
        if (!hasMigratedLocalRef.current) {
          hasMigratedLocalRef.current = true;
          const nonEmptyLocal = threadsRef.current
            .filter((t) => t.messages.length > 0)
            .slice(0, 5);
          for (const localThread of nonEmptyLocal) {
            void saveChatThreadToCloud(uid, localThread);
          }
        }
        return;
      }

      hasMigratedLocalRef.current = true;

      setThreads((prev) => {
        const cloudIds = new Set(cloudThreads.map((t) => t.id));
        // Keep a single local empty draft thread if the user just clicked "New"
        const localDrafts = prev.filter(
          (t) => t.messages.length === 0 && !cloudIds.has(t.id)
        );
        const merged = [...localDrafts.slice(0, 1), ...cloudThreads].slice(0, 25);
        persistAndBroadcast(merged);
        return merged;
      });
    });

    return () => unsub();
  }, [params.uid, persistAndBroadcast]);

  // Sync local changes across drawer & full AssistantView instances
  useEffect(() => {
    const handleSync = (event: Event) => {
      const customEvent = event as CustomEvent<{ sourceId?: string }>;
      if (customEvent.detail?.sourceId === instanceIdRef.current) return;
      const latest = loadSavedThreads();
      setThreads(latest);
      setActiveThreadIdState(loadActiveThreadId(latest[0]?.id || ''));
    };
    window.addEventListener(SYNC_EVENT_NAME, handleSync);
    return () => window.removeEventListener(SYNC_EVENT_NAME, handleSync);
  }, []);

  const syncThreadToCloudIfSignedIn = useCallback(
    (thread: ChatThread | undefined) => {
      if (!params.uid || !thread) return;
      // Only persist threads that have at least one message (keeps Firestore clean)
      if (thread.messages.length === 0) return;
      void saveChatThreadToCloud(params.uid, thread);
    },
    [params.uid]
  );

  const setActiveThreadId = useCallback((id: string) => {
    setActiveThreadIdState(id);
    setChatError(null);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(ACTIVE_THREAD_STORAGE_KEY, id);
        broadcastChatSync(instanceIdRef.current);
      } catch {
        // Ignore
      }
    }
  }, []);

  const mutateThreads = useCallback(
    (
      updater: (prev: ChatThread[]) => ChatThread[],
      options?: { nextActiveId?: string; syncThreadId?: string }
    ) => {
      let threadToSync: ChatThread | undefined;
      setThreads((prev) => {
        const next = updater(prev);
        persistAndBroadcast(next, options?.nextActiveId);
        if (options?.syncThreadId) {
          threadToSync = next.find((t) => t.id === options.syncThreadId);
        }
        return next;
      });
      if (options?.nextActiveId) {
        setActiveThreadIdState(options.nextActiveId);
      }
      if (options?.syncThreadId) {
        // Defer microtask so threadToSync is captured reliably
        queueMicrotask(() => {
          const target =
            threadToSync ||
            threadsRef.current.find((t) => t.id === options.syncThreadId);
          syncThreadToCloudIfSignedIn(target);
        });
      }
    },
    [persistAndBroadcast, syncThreadToCloudIfSignedIn]
  );

  const selectRole = useCallback(
    (roleId: AssistantRoleId) => {
      const roleDef =
        ASSISTANT_ROLES.find((r) => r.id === roleId) || ASSISTANT_ROLES[0];
      mutateThreads(
        (prev) =>
          prev.map((t) =>
            t.id === activeThread.id
              ? {
                  ...t,
                  roleId: roleDef.id,
                  model: roleDef.defaultModel,
                  customSystemInstruction: undefined,
                }
              : t
          ),
        { syncThreadId: activeThread.id }
      );
    },
    [activeThread.id, mutateThreads]
  );

  const selectModel = useCallback(
    (model: GeminiChatModelId) => {
      mutateThreads(
        (prev) =>
          prev.map((t) => (t.id === activeThread.id ? { ...t, model } : t)),
        { syncThreadId: activeThread.id }
      );
    },
    [activeThread.id, mutateThreads]
  );

  const updateCustomSystemInstruction = useCallback(
    (instruction: string) => {
      const trimmed = instruction.trim();
      const matchesDefault =
        trimmed === activeRoleObj.defaultSystemInstruction.trim();
      mutateThreads(
        (prev) =>
          prev.map((t) =>
            t.id === activeThread.id
              ? {
                  ...t,
                  customSystemInstruction:
                    !trimmed || matchesDefault
                      ? undefined
                      : instruction.slice(0, 2500),
                }
              : t
          ),
        { syncThreadId: activeThread.id }
      );
    },
    [activeRoleObj.defaultSystemInstruction, activeThread.id, mutateThreads]
  );

  const resetSystemInstruction = useCallback(() => {
    mutateThreads(
      (prev) =>
        prev.map((t) =>
          t.id === activeThread.id
            ? { ...t, customSystemInstruction: undefined }
            : t
        ),
      { syncThreadId: activeThread.id }
    );
  }, [activeThread.id, mutateThreads]);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
  }, []);

  const createNewThread = useCallback(
    (overrideRoleId?: AssistantRoleId) => {
      if (isStreaming) {
        abortRef.current?.abort();
        setIsStreaming(false);
      }
      const fresh = createEmptyThread(overrideRoleId ?? activeThread.roleId);
      mutateThreads((prev) => [fresh, ...prev].slice(0, 20), {
        nextActiveId: fresh.id,
      });
      setChatError(null);
      return fresh;
    },
    [activeThread.roleId, isStreaming, mutateThreads]
  );

  const deleteThread = useCallback(
    (id: string) => {
      if (params.uid) {
        void deleteChatThreadFromCloud(id);
      }
      setThreads((prev) => {
        const remaining = prev.filter((t) => t.id !== id);
        if (remaining.length === 0) {
          const fresh = createEmptyThread();
          persistAndBroadcast([fresh], fresh.id);
          setActiveThreadIdState(fresh.id);
          return [fresh];
        }
        const nextActive =
          activeThreadId === id ? remaining[0].id : activeThreadId;
        persistAndBroadcast(remaining, nextActive);
        if (activeThreadId === id) {
          setActiveThreadIdState(nextActive);
        }
        return remaining;
      });
    },
    [activeThreadId, params.uid, persistAndBroadcast]
  );

  const updateProposedActionStatus = useCallback(
    (
      messageId: string,
      actionId: string,
      status: 'applied' | 'dismissed'
    ) => {
      const targetThreadId = activeThread.id;
      mutateThreads(
        (prev) =>
          prev.map((t) =>
            t.id === targetThreadId
              ? {
                  ...t,
                  updatedAt: Date.now(),
                  messages: t.messages.map((m) =>
                    m.id === messageId && m.proposedActions
                      ? {
                          ...m,
                          proposedActions: m.proposedActions.map((act) =>
                            act.id === actionId ? { ...act, status } : act
                          ),
                        }
                      : m
                  ),
                }
              : t
          ),
        { syncThreadId: targetThreadId }
      );
    },
    [activeThread.id, mutateThreads]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || isStreaming) return;

      setChatError(null);

      const userMsg: ChatMessage = {
        id: `m-u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        createdAt: Date.now(),
      };
      const modelMsgId = `m-a-${Date.now() + 1}`;
      const placeholderModelMsg: ChatMessage = {
        id: modelMsgId,
        role: 'model',
        text: '',
        model: activeThread.model,
        createdAt: Date.now() + 1,
      };

      const priorHistory = activeThread.messages
        .filter((m) => m.text.trim().length > 0)
        .map((m) => ({ role: m.role, text: m.text }));

      const nextTitle =
        activeThread.messages.length === 0
          ? trimmed.length > 48
            ? `${trimmed.slice(0, 45).trim()}...`
            : trimmed
          : activeThread.title;

      const targetThreadId = activeThread.id;
      const chosenModel = activeThread.model;
      const chosenRole = activeThread.roleId;
      const chosenCustomInstruction = activeThread.customSystemInstruction;

      mutateThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? {
                ...t,
                title: nextTitle,
                updatedAt: Date.now(),
                messages: [...t.messages, userMsg, placeholderModelMsg],
              }
            : t
        )
      );

      const controller = new AbortController();
      abortRef.current = controller;
      isStreamingRef.current = true;
      setIsStreaming(true);

      let finalModelText = '';
      let finalActions: ProposedPlannerAction[] = [];

      try {
        const result = await streamAssistantChat({
          model: chosenModel,
          roleId: chosenRole,
          history: priorHistory,
          message: trimmed,
          plannerContext: plannerContextSummary,
          customSystemInstruction: chosenCustomInstruction,
          signal: controller.signal,
          onChunk: (chunkText) => {
            finalModelText += chunkText;
            mutateThreads((prev) =>
              prev.map((t) =>
                t.id === targetThreadId
                  ? {
                      ...t,
                      updatedAt: Date.now(),
                      messages: t.messages.map((m) =>
                        m.id === modelMsgId
                          ? { ...m, text: m.text + chunkText }
                          : m
                      ),
                    }
                  : t
              )
            );
          },
          onProposedActions: (actions) => {
            finalActions = [...finalActions, ...actions];
            mutateThreads((prev) =>
              prev.map((t) =>
                t.id === targetThreadId
                  ? {
                      ...t,
                      updatedAt: Date.now(),
                      messages: t.messages.map((m) =>
                        m.id === modelMsgId
                          ? {
                              ...m,
                              proposedActions: [
                                ...(m.proposedActions || []),
                                ...actions,
                              ],
                            }
                          : m
                      ),
                    }
                  : t
              )
            );
          },
        });
        if (!finalModelText && result.text) {
          finalModelText = result.text;
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          // Keep partial text if user stopped stream
        } else {
          const errMsg =
            err instanceof Error
              ? err.message
              : 'Unable to reach Gemini right now.';
          setChatError(errMsg);
          mutateThreads((prev) =>
            prev.map((t) =>
              t.id === targetThreadId
                ? {
                    ...t,
                    messages: t.messages.filter(
                      (m) =>
                        !(
                          m.id === modelMsgId &&
                          !m.text.trim() &&
                          (!m.proposedActions || m.proposedActions.length === 0)
                        )
                    ),
                  }
                : t
            )
          );
        }
      } finally {
        abortRef.current = null;
        isStreamingRef.current = false;
        setIsStreaming(false);

        // Single quota-safe Firestore sync once the entire turn has finished
        if (params.uid) {
          queueMicrotask(() => {
            const latestThread = threadsRef.current.find(
              (t) => t.id === targetThreadId
            );
            if (latestThread && latestThread.messages.length > 0) {
              void saveChatThreadToCloud(params.uid!, latestThread);
            }
          });
        }
      }
    },
    [
      activeThread,
      isStreaming,
      mutateThreads,
      params.uid,
      plannerContextSummary,
    ]
  );

  return {
    threads,
    activeThread,
    activeRoleObj,
    activeModelObj,
    effectiveSystemInstruction,
    hasCustomSystemInstruction: Boolean(
      activeThread.customSystemInstruction?.trim()
    ),
    includePlannerContext,
    setIncludePlannerContext,
    isStreaming,
    isCloudSynced: Boolean(params.uid),
    chatError,
    setChatError,
    setActiveThreadId,
    selectRole,
    selectModel,
    updateCustomSystemInstruction,
    resetSystemInstruction,
    createNewThread,
    deleteThread,
    updateProposedActionStatus,
    sendMessage,
    stopStreaming,
  };
}
