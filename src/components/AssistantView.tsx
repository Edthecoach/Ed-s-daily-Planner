import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Check,
  Copy,
  History,
  Loader2,
  MessageSquare,
  Mic,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { CalendarEvent } from '../types/calendar';
import { doesEventOccurOnLocalDate, formatEventTimeRange } from '../utils/calendarUtils';
import {
  ASSISTANT_ROLES,
  AssistantRoleId,
  ChatMessage,
  ChatThread,
  GEMINI_CHAT_MODELS,
  GeminiChatModelId,
  streamAssistantChat,
} from '../services/geminiClient';
import { useLiveTranscription } from '../hooks/useLiveTranscription';
import { AudioTranscribePanel } from './AudioTranscribePanel';

export type AssistantTabId = 'chat' | 'transcribe';

const THREADS_STORAGE_KEY = 'cadence_gemini_chat_threads_v1';

function createEmptyThread(
  roleId: AssistantRoleId = 'daily-planner'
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

function persistThreads(threads: ChatThread[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      THREADS_STORAGE_KEY,
      JSON.stringify(threads.slice(0, 20))
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Renders simple Markdown-like assistant responses safely using React elements
 * (paragraphs, bulleted/numbered lists, and **bold** inline segments).
 */
function FormattedMessageBody({ text }: { text: string }) {
  const blocks = text.split(/\n\n+/);

  const renderInline = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-50">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-2.5 text-[15px] sm:text-sm leading-relaxed">
      {blocks.map((block, bIdx) => {
        const lines = block.split('\n').filter((l) => l.trim().length > 0);
        if (lines.length === 0) return null;

        const isBulletList = lines.every((l) => /^\s*[-*•]\s+/.test(l));
        const isNumberList = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));

        if (isBulletList) {
          return (
            <ul key={bIdx} className="list-disc pl-5 space-y-1">
              {lines.map((line, lIdx) => (
                <li key={lIdx}>{renderInline(line.replace(/^\s*[-*•]\s+/, ''))}</li>
              ))}
            </ul>
          );
        }

        if (isNumberList) {
          return (
            <ol key={bIdx} className="list-decimal pl-5 space-y-1">
              {lines.map((line, lIdx) => (
                <li key={lIdx}>{renderInline(line.replace(/^\s*\d+[.)]\s+/, ''))}</li>
              ))}
            </ol>
          );
        }

        return (
          <p key={bIdx} className="whitespace-pre-wrap break-words">
            {lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInline(line)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

interface AssistantViewProps {
  initialTab?: AssistantTabId;
  todayStr: string;
  areas: Area[];
  tasks: Task[];
  events: CalendarEvent[];
  onAddTaskToInbox: (title: string) => Promise<void>;
}

export const AssistantView: React.FC<AssistantViewProps> = ({
  initialTab = 'chat',
  todayStr,
  areas,
  tasks,
  events,
  onAddTaskToInbox,
}) => {
  const [activeTab, setActiveTab] = useState<AssistantTabId>(initialTab);
  const [threads, setThreads] = useState<ChatThread[]>(() => loadSavedThreads());
  const [activeThreadId, setActiveThreadId] = useState<string>(
    () => loadSavedThreads()[0]?.id || ''
  );
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [includePlannerContext, setIncludePlannerContext] = useState(true);

  const [draft, setDraft] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [savedTaskMsgId, setSavedTaskMsgId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Keep activeThreadId valid
  const activeThread = useMemo(() => {
    return (
      threads.find((t) => t.id === activeThreadId) ||
      threads[0] ||
      createEmptyThread()
    );
  }, [threads, activeThreadId]);

  useEffect(() => {
    persistThreads(threads);
  }, [threads]);

  useEffect(() => {
    scrollAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread.messages.length, isStreaming]);

  // Live microphone dictation directly into chat composer
  const composerMic = useLiveTranscription({
    onFinalSegment: (segment) => {
      setDraft((prev) => (prev.trim() ? `${prev.trim()} ${segment}` : segment));
    },
  });

  // Build non-private planner context snapshot (never includes locked coaching notes or prayer text)
  const plannerContextSummary = useMemo(() => {
    if (!includePlannerContext) return undefined;
    const activeAreas = areas.filter((a) => !a.archived);
    const areaMap = new Map(activeAreas.map((a) => [a.id, a.name]));
    const openTasks = tasks.filter((t) => t.status === 'open' && !t.parentId);
    const overdue = openTasks
      .filter((t) => t.dueDate && t.dueDate < todayStr)
      .slice(0, 10);
    const dueToday = openTasks
      .filter((t) => t.dueDate === todayStr)
      .slice(0, 15);
    const inbox = openTasks
      .filter((t) => !t.areaId && !t.dueDate)
      .slice(0, 10);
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
  }, [includePlannerContext, areas, tasks, events, todayStr]);

  const updateActiveThread = (updater: (thread: ChatThread) => ChatThread) => {
    setThreads((prev) =>
      prev.map((t) => (t.id === activeThread.id ? updater(t) : t))
    );
  };

  const handleSelectRole = (roleId: AssistantRoleId) => {
    const roleDef =
      ASSISTANT_ROLES.find((r) => r.id === roleId) || ASSISTANT_ROLES[0];
    updateActiveThread((t) => ({
      ...t,
      roleId: roleDef.id,
      model: roleDef.defaultModel,
    }));
  };

  const handleSelectModel = (model: GeminiChatModelId) => {
    updateActiveThread((t) => ({
      ...t,
      model,
    }));
  };

  const handleNewThread = () => {
    if (isStreaming) {
      abortRef.current?.abort();
      setIsStreaming(false);
    }
    const fresh = createEmptyThread(activeThread.roleId);
    setThreads((prev) => [fresh, ...prev].slice(0, 20));
    setActiveThreadId(fresh.id);
    setChatError(null);
    setHistoryDrawerOpen(false);
  };

  const handleDeleteThread = (id: string) => {
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptyThread();
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (activeThreadId === id) {
        setActiveThreadId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleSendMessage = async (overrideText?: string) => {
    const raw = (overrideText ?? draft).trim();
    if (!raw || isStreaming) return;

    if (composerMic.isListening || composerMic.isConnecting) {
      composerMic.stop();
    }

    setChatError(null);
    if (!overrideText) setDraft('');

    const userMsg: ChatMessage = {
      id: `m-u-${Date.now()}`,
      role: 'user',
      text: raw,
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
        ? raw.length > 48
          ? `${raw.slice(0, 45).trim()}...`
          : raw
        : activeThread.title;

    const targetThreadId = activeThread.id;
    const chosenModel = activeThread.model;
    const chosenRole = activeThread.roleId;

    setThreads((prev) =>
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
        message: raw,
        plannerContext: plannerContextSummary,
        signal: controller.signal,
        onChunk: (chunkText) => {
          setThreads((prev) =>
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
        // User stopped streaming; keep partial text if any
      } else {
        const errMsg =
          err instanceof Error ? err.message : 'Unable to reach Gemini right now.';
        setChatError(errMsg);
        setThreads((prev) =>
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
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedMsgId(msg.id);
      window.setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // Ignore
    }
  };

  const handleSaveReplyAsTask = async (msg: ChatMessage) => {
    const firstLine = msg.text
      .split('\n')
      .map((l) => l.replace(/^\s*[-*•\d.)]+\s*/, '').replace(/\*\*/g, '').trim())
      .find((l) => l.length > 0);
    if (!firstLine) return;
    const title = firstLine.length > 260 ? `${firstLine.slice(0, 257)}...` : firstLine;
    await onAddTaskToInbox(title);
    setSavedTaskMsgId(msg.id);
    window.setTimeout(() => setSavedTaskMsgId(null), 1800);
  };

  const activeRoleObj =
    ASSISTANT_ROLES.find((r) => r.id === activeThread.roleId) ||
    ASSISTANT_ROLES[0];
  const activeModelObj =
    GEMINI_CHAT_MODELS.find((m) => m.id === activeThread.model) ||
    GEMINI_CHAT_MODELS[1];

  return (
    <div className="space-y-6 pb-8">
      {/* Header + Mode Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Assistant
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Multi-turn planning chat and live or recorded voice transcription.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Assistant tools"
          className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chat'}
            onClick={() => setActiveTab('chat')}
            className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-sm sm:text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'chat'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'transcribe'}
            onClick={() => setActiveTab('transcribe')}
            className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-sm sm:text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'transcribe'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Mic className="w-4 h-4 shrink-0" />
            Transcribe Audio
          </button>
        </div>
      </div>

      {activeTab === 'transcribe' ? (
        <AudioTranscribePanel
          onAddTaskToInbox={onAddTaskToInbox}
          onSendToChat={(text) => {
            setActiveTab('chat');
            setDraft(text);
            window.setTimeout(() => composerRef.current?.focus(), 60);
          }}
        />
      ) : (
        <div className="space-y-4">
          {/* Role & Model Configuration Bar */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3.5">
            {/* Role Tabs */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="overflow-x-auto no-scrollbar -mx-1 px-1">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  {ASSISTANT_ROLES.map((role) => {
                    const isSelected = activeThread.roleId === role.id;
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => handleSelectRole(role.id)}
                        className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {role.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* History & New Chat actions */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setHistoryDrawerOpen((prev) => !prev)}
                  className={`min-h-[42px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    historyDrawerOpen
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Threads ({threads.length})</span>
                </button>

                <button
                  type="button"
                  onClick={handleNewThread}
                  className="min-h-[42px] sm:min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New chat</span>
                </button>
              </div>
            </div>

            {/* Model selector + Context toggle */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="gemini-model-select"
                  className="text-xs font-medium text-slate-500 dark:text-slate-400"
                >
                  Model
                </label>
                <select
                  id="gemini-model-select"
                  value={activeThread.model}
                  onChange={(e) =>
                    handleSelectModel(e.target.value as GeminiChatModelId)
                  }
                  className="min-h-[42px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm sm:text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {GEMINI_CHAT_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {activeModelObj.description}
                </span>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none shrink-0 min-h-[36px]">
                <input
                  type="checkbox"
                  checked={includePlannerContext}
                  onChange={(e) => setIncludePlannerContext(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-500"
                />
                <span>Include today&apos;s tasks &amp; calendar</span>
              </label>
            </div>

            {/* Saved Threads Picker */}
            {historyDrawerOpen && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 max-h-56 overflow-y-auto">
                {threads.map((thread) => {
                  const isCurrent = thread.id === activeThread.id;
                  const roleLabel =
                    ASSISTANT_ROLES.find((r) => r.id === thread.roleId)?.label ||
                    'Daily Planner';
                  return (
                    <div
                      key={thread.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl transition-colors ${
                        isCurrent
                          ? 'bg-slate-100 dark:bg-slate-800'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveThreadId(thread.id);
                          setHistoryDrawerOpen(false);
                          setChatError(null);
                        }}
                        className="flex-1 min-w-0 text-left py-0.5"
                      >
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {thread.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {roleLabel} · {thread.messages.length} msgs
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteThread(thread.id)}
                        aria-label={`Delete conversation ${thread.title}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Scrollable Conversation Thread */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="min-h-[340px] max-h-[58dvh] overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
              {activeThread.messages.length === 0 ? (
                <div className="py-8 max-w-lg mx-auto text-center space-y-4">
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {activeRoleObj.label}
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {activeRoleObj.description}
                    </p>
                  </div>

                  <div className="space-y-2 text-left">
                    {activeRoleObj.starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void handleSendMessage(prompt)}
                        className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm text-slate-800 dark:text-slate-200 text-left transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                activeThread.messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const modelShort = msg.model
                    ? GEMINI_CHAT_MODELS.find((m) => m.id === msg.model)?.shortLabel
                    : null;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isUser ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div className="mb-1 text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                        {isUser
                          ? 'You'
                          : `${activeRoleObj.label}${
                              modelShort ? ` · ${modelShort}` : ''
                            }`}
                      </div>

                      <div
                        className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 ${
                          isUser
                            ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                            : 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {isUser ? (
                          <p className="text-[15px] sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
                            {msg.text}
                          </p>
                        ) : msg.text ? (
                          <FormattedMessageBody text={msg.text} />
                        ) : (
                          <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Thinking...</span>
                          </div>
                        )}
                      </div>

                      {!isUser && msg.text && !isStreaming && (
                        <div className="mt-1.5 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg)}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 inline-flex items-center gap-1.5"
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copy
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveReplyAsTask(msg)}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 inline-flex items-center gap-1.5"
                          >
                            {savedTaskMsgId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                Added to Inbox
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" />
                                Save as task
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={scrollAnchorRef} />
            </div>

            {/* Error Banner */}
            {(chatError || composerMic.error) && (
              <div
                role="alert"
                className="mx-4 mb-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-4 py-3 flex items-start gap-2.5 text-sm sm:text-xs text-rose-800 dark:text-rose-200"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{chatError || composerMic.error}</span>
              </div>
            )}

            {/* Live Dictation Interim Preview */}
            {composerMic.isListening && (
              <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 flex items-center justify-between gap-2 text-xs text-sky-900 dark:text-sky-200">
                <span className="truncate">
                  {composerMic.interimText || 'Listening... speak your message'}
                </span>
                <span className="font-semibold shrink-0">Live mic</span>
              </div>
            )}

            {/* Composer Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
              className="p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex items-end gap-2"
            >
              <button
                type="button"
                onClick={() => {
                  if (composerMic.isListening || composerMic.isConnecting) {
                    composerMic.stop();
                  } else {
                    void composerMic.start();
                  }
                }}
                aria-label={
                  composerMic.isListening
                    ? 'Stop voice input'
                    : 'Dictate message with microphone'
                }
                title={
                  composerMic.isListening
                    ? 'Stop listening'
                    : 'Dictate message (Live transcription)'
                }
                className={`min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                  composerMic.isListening
                    ? 'bg-rose-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {composerMic.isConnecting ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : composerMic.isListening ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </button>

              <textarea
                ref={composerRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
                rows={1}
                enterKeyHint="send"
                placeholder={`Ask ${activeRoleObj.label}...`}
                className="flex-1 min-h-[48px] max-h-36 px-3.5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-sky-500"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStopStreaming}
                  aria-label="Stop response"
                  className="min-h-[48px] min-w-[48px] rounded-xl bg-rose-600 text-white hover:bg-rose-700 flex items-center justify-center shrink-0 transition-colors"
                >
                  <Square className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  aria-label="Send message"
                  className="min-h-[48px] min-w-[48px] rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 hover:opacity-95 disabled:opacity-40 flex items-center justify-center shrink-0 transition-opacity"
                >
                  <ArrowUp className="w-5 h-5 stroke-[2.5]" />
                </button>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
