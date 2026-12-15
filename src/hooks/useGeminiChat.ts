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
  streamAssistantChat,
} from '../services/geminiClient';

const THREADS_STORAGE_KEY = 'cadence_gemini_chat_threads_v1';
const ACTIVE_THREAD_STORAGE_KEY = 'cadence_gemini_active_thread_v1';
const SYNC_EVENT_NAME = 'cadence:gemini-chat-sync';

export function createEmptyThread(
  roleId: AssistantRoleId = 'interactive-coach'
): ChatThread {
  const roleDef =
    ASSISTANT_ROLES.find((r) => r.id === roleId) || ASSISTANT_ROLES[0];
  return {
    id: `thread-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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
    .slice(0, 10);
  const dueToday = openTasks
    .filter((t) => t.dueDate === todayStr)
    .slice(0, 15);
  const inbox = openTasks.filter((t) => !t.areaId && !t.dueDate).slice(0, 10);
  const todayEvents = events
    .filter((ev) => doesEventOccurOnLocalDate(ev, todayStr))
    .slice(0, 10);

  const lines: string[] = [
    `Today's date: ${todayStr}`,
    `Life areas: ${activeAreas.map((a) => a.name).join(', ') || 'None'}`,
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
            `- ${t.title} (due ${t.dueDate}${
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
            `- ${t.title}${t.dueTime ? ` at ${t.dueTime}` : ''}${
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
      `Inbox items:\n${inbox.map((t) => `- ${t.title}`).join('\n')}`
    );
  }
  return lines.join('\n\n');
}

export function useGeminiChat(params: {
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

  // Sync changes across drawer & full AssistantView instances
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

  const setActiveThreadId = useCallback(
    (id: string) => {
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
    },
    []
  );

  const mutateThreads = useCallback(
    (updater: (prev: ChatThread[]) => ChatThread[], nextActiveId?: string) => {
      setThreads((prev) => {
        const next = updater(prev);
        persistAndBroadcast(next, nextActiveId);
        return next;
      });
      if (nextActiveId) {
        setActiveThreadIdState(nextActiveId);
      }
    },
    [persistAndBroadcast]
  );

  const selectRole = useCallback(
    (roleId: AssistantRoleId) => {
      const roleDef =
        ASSISTANT_ROLES.find((r) => r.id === roleId) || ASSISTANT_ROLES[0];
      mutateThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id
            ? {
                ...t,
                roleId: roleDef.id,
                model: roleDef.defaultModel,
                customSystemInstruction: undefined,
              }
            : t
        )
      );
    },
    [activeThread.id, mutateThreads]
  );

  const selectModel = useCallback(
    (model: GeminiChatModelId) => {
      mutateThreads((prev) =>
        prev.map((t) => (t.id === activeThread.id ? { ...t, model } : t))
      );
    },
    [activeThread.id, mutateThreads]
  );

  const updateCustomSystemInstruction = useCallback(
    (instruction: string) => {
      const trimmed = instruction.trim();
      const matchesDefault =
        trimmed === activeRoleObj.defaultSystemInstruction.trim();
      mutateThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id
            ? {
                ...t,
                customSystemInstruction:
                  !trimmed || matchesDefault ? undefined : instruction.slice(0, 2500),
              }
            : t
        )
      );
    },
    [activeRoleObj.defaultSystemInstruction, activeThread.id, mutateThreads]
  );

  const resetSystemInstruction = useCallback(() => {
    mutateThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? { ...t, customSystemInstruction: undefined }
          : t
      )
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
      mutateThreads((prev) => [fresh, ...prev].slice(0, 20), fresh.id);
      setChatError(null);
      return fresh;
    },
    [activeThread.roleId, isStreaming, mutateThreads]
  );

  const deleteThread = useCallback(
    (id: string) => {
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
    [activeThreadId, persistAndBroadcast]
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
      setIsStreaming(true);

      try {
        await streamAssistantChat({
          model: chosenModel,
          roleId: chosenRole,
          history: priorHistory,
          message: trimmed,
          plannerContext: plannerContextSummary,
          customSystemInstruction: chosenCustomInstruction,
          signal: controller.signal,
          onChunk: (chunkText) => {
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
        });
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
                      (m) => !(m.id === modelMsgId && !m.text.trim())
                    ),
                  }
                : t
            )
          );
        }
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
      }
    },
    [
      activeThread,
      isStreaming,
      mutateThreads,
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
    chatError,
    setChatError,
    setActiveThreadId,
    selectRole,
    selectModel,
    updateCustomSystemInstruction,
    resetSystemInstruction,
    createNewThread,
    deleteThread,
    sendMessage,
    stopStreaming,
  };
}
