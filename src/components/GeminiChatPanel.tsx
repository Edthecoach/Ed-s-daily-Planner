import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowUp,
  CalendarClock,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  FolderInput,
  History,
  ListPlus,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { CalendarEvent } from '../types/calendar';
import {
  ASSISTANT_ROLES,
  ChatMessage,
  GEMINI_CHAT_MODELS,
  GeminiChatModelId,
  ProposedPlannerAction,
} from '../services/geminiClient';
import { useGeminiChat } from '../hooks/useGeminiChat';
import { useLiveTranscription } from '../hooks/useLiveTranscription';
import { formatReadableDate } from '../utils/plannerUtils';

/**
 * Safely renders structured assistant responses using React elements
 * (code blocks, headings, paragraphs, bulleted/numbered lists, **bold**, and `inline code`).
 */
export function FormattedMessageBody({ text }: { text: string }) {
  const segments = text.split(/(```[\s\S]*?```)/g);

  const renderInline = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong
            key={idx}
            className="font-semibold text-slate-900 dark:text-slate-50"
          >
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code
            key={idx}
            className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700/80 text-[13px] font-mono text-slate-900 dark:text-slate-100"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-2.5 text-[15px] sm:text-sm leading-relaxed">
      {segments.map((segment, sIdx) => {
        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment
            .slice(3, -3)
            .replace(/^[a-zA-Z0-9_-]+\n/, '')
            .trim();
          return (
            <pre
              key={`code-${sIdx}`}
              className="p-3 rounded-xl bg-slate-900 dark:bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto"
            >
              <code>{inner}</code>
            </pre>
          );
        }

        const blocks = segment.split(/\n\n+/);
        return blocks.map((block, bIdx) => {
          const lines = block.split('\n').filter((l) => l.trim().length > 0);
          if (lines.length === 0) return null;

          if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0])) {
            const headingText = lines[0].replace(/^#{1,3}\s+/, '');
            return (
              <h4
                key={`${sIdx}-${bIdx}`}
                className="font-semibold text-slate-900 dark:text-slate-50 pt-1"
              >
                {renderInline(headingText)}
              </h4>
            );
          }

          const isBulletList = lines.every((l) => /^\s*[-*•]\s+/.test(l));
          const isNumberList = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));

          if (isBulletList) {
            return (
              <ul key={`${sIdx}-${bIdx}`} className="list-disc pl-5 space-y-1">
                {lines.map((line, lIdx) => (
                  <li key={lIdx}>
                    {renderInline(line.replace(/^\s*[-*•]\s+/, ''))}
                  </li>
                ))}
              </ul>
            );
          }

          if (isNumberList) {
            return (
              <ol
                key={`${sIdx}-${bIdx}`}
                className="list-decimal pl-5 space-y-1"
              >
                {lines.map((line, lIdx) => (
                  <li key={lIdx}>
                    {renderInline(line.replace(/^\s*\d+[.)]\s+/, ''))}
                  </li>
                ))}
              </ol>
            );
          }

          return (
            <p
              key={`${sIdx}-${bIdx}`}
              className="whitespace-pre-wrap break-words"
            >
              {lines.map((line, lIdx) => (
                <React.Fragment key={lIdx}>
                  {lIdx > 0 && <br />}
                  {renderInline(line)}
                </React.Fragment>
              ))}
            </p>
          );
        });
      })}
    </div>
  );
}

interface GeminiChatPanelProps {
  uid?: string | null;
  todayStr: string;
  areas: Area[];
  tasks: Task[];
  events: CalendarEvent[];
  onAddTaskToInbox: (title: string) => Promise<void>;
  onExecuteProposedAction?: (action: ProposedPlannerAction) => Promise<void>;
  /** Compact layout for slide-over drawer vs full-page Assistant view */
  variant?: 'page' | 'drawer';
  /** Optional externally injected draft (e.g. from AudioTranscribePanel) */
  externalDraft?: string | null;
  onConsumeExternalDraft?: () => void;
}

export const GeminiChatPanel: React.FC<GeminiChatPanelProps> = ({
  uid,
  todayStr,
  areas,
  tasks,
  events,
  onAddTaskToInbox,
  onExecuteProposedAction,
  variant = 'page',
  externalDraft,
  onConsumeExternalDraft,
}) => {
  const {
    threads,
    activeThread,
    activeRoleObj,
    activeModelObj,
    effectiveSystemInstruction,
    hasCustomSystemInstruction,
    includePlannerContext,
    setIncludePlannerContext,
    isStreaming,
    isCloudSynced,
    chatError,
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
  } = useGeminiChat({ uid, todayStr, areas, tasks, events });

  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [systemPromptOpen, setSystemPromptOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [savedTaskMsgId, setSavedTaskMsgId] = useState<string | null>(null);
  const [applyingActionId, setApplyingActionId] = useState<string | null>(null);
  const [actionErrorById, setActionErrorById] = useState<Record<string, string>>(
    {}
  );

  const areasById = useMemo(
    () => new Map(areas.map((a) => [a.id, a])),
    [areas]
  );
  const tasksById = useMemo(
    () => new Map(tasks.map((t) => [t.id, t])),
    [tasks]
  );

  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (externalDraft) {
      setDraft(externalDraft);
      onConsumeExternalDraft?.();
      window.setTimeout(() => composerRef.current?.focus(), 60);
    }
  }, [externalDraft, onConsumeExternalDraft]);

  useEffect(() => {
    scrollAnchorRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end',
    });
  }, [activeThread.messages.length, isStreaming]);

  const composerMic = useLiveTranscription({
    onFinalSegment: (segment) => {
      setDraft((prev) => (prev.trim() ? `${prev.trim()} ${segment}` : segment));
    },
  });

  const handleSubmit = async (overrideText?: string) => {
    const raw = (overrideText ?? draft).trim();
    if (!raw || isStreaming) return;
    if (composerMic.isListening || composerMic.isConnecting) {
      composerMic.stop();
    }
    if (!overrideText) setDraft('');
    await sendMessage(raw);
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedMsgId(msg.id);
      window.setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleSaveReplyAsTask = async (msg: ChatMessage) => {
    const firstLine = msg.text
      .split('\n')
      .map((l) =>
        l
          .replace(/^\s*[-*•\d.)#]+\s*/, '')
          .replace(/\*\*/g, '')
          .trim()
      )
      .find((l) => l.length > 0);
    if (!firstLine) return;
    const title =
      firstLine.length > 260 ? `${firstLine.slice(0, 257)}...` : firstLine;
    await onAddTaskToInbox(title);
    setSavedTaskMsgId(msg.id);
    window.setTimeout(() => setSavedTaskMsgId(null), 1800);
  };

  const handleApplyAction = async (
    messageId: string,
    action: ProposedPlannerAction
  ) => {
    if (!onExecuteProposedAction || applyingActionId) return;
    setApplyingActionId(action.id);
    setActionErrorById((prev) => {
      const next = { ...prev };
      delete next[action.id];
      return next;
    });
    try {
      await onExecuteProposedAction(action);
      updateProposedActionStatus(messageId, action.id, 'applied');
    } catch (err) {
      setActionErrorById((prev) => ({
        ...prev,
        [action.id]:
          err instanceof Error ? err.message : 'Unable to apply this change.',
      }));
    } finally {
      setApplyingActionId(null);
    }
  };

  const handleDismissAction = (messageId: string, actionId: string) => {
    updateProposedActionStatus(messageId, actionId, 'dismissed');
  };

  const isDrawer = variant === 'drawer';

  return (
    <div
      className={
        isDrawer ? 'flex flex-col flex-1 min-h-0' : 'space-y-4'
      }
    >
      {/* Role, Model, System Instruction & Thread Controls */}
      <div
        className={
          isDrawer
            ? 'px-4 py-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5 shrink-0 bg-white dark:bg-slate-900'
            : 'rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3.5'
        }
      >
        {/* Role Tabs + Threads / New Chat */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="overflow-x-auto no-scrollbar -mx-1 px-1">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {ASSISTANT_ROLES.map((role) => {
                const isSelected = activeThread.roleId === role.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => selectRole(role.id)}
                    className={`min-h-[38px] sm:min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSystemPromptOpen((prev) => !prev);
                setHistoryDrawerOpen(false);
              }}
              className={`min-h-[38px] sm:min-h-[34px] px-2.5 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                systemPromptOpen || hasCustomSystemInstruction
                  ? 'border-sky-500/60 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title="View or customize role system instruction"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>{hasCustomSystemInstruction ? 'Role · Custom' : 'Role prompt'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHistoryDrawerOpen((prev) => !prev);
                setSystemPromptOpen(false);
              }}
              className={`min-h-[38px] sm:min-h-[34px] px-2.5 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                historyDrawerOpen
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">({threads.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                createNewThread();
                setHistoryDrawerOpen(false);
              }}
              className="min-h-[38px] sm:min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>New</span>
            </button>
          </div>
        </div>

        {/* Model Selector + Planner Context Toggle */}
        <div
          className={`flex flex-col ${
            isDrawer ? 'gap-2' : 'md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <label
              htmlFor={`gemini-model-select-${variant}`}
              className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0"
            >
              Model
            </label>
            <select
              id={`gemini-model-select-${variant}`}
              value={activeThread.model}
              onChange={(e) =>
                selectModel(e.target.value as GeminiChatModelId)
              }
              className="min-h-[38px] sm:min-h-[34px] max-w-full px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {GEMINI_CHAT_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            {!isDrawer && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {activeModelObj.description}
              </span>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none shrink-0 min-h-[32px]">
            <input
              type="checkbox"
              checked={includePlannerContext}
              onChange={(e) => setIncludePlannerContext(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-500"
            />
            <span>Include today&apos;s tasks &amp; calendar</span>
          </label>
        </div>

        {/* Collapsible Role System Instruction Editor */}
        {systemPromptOpen && (
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`system-instruction-${variant}`}
                className="text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                System instruction ({activeRoleObj.label})
              </label>
              {hasCustomSystemInstruction && (
                <button
                  type="button"
                  onClick={resetSystemInstruction}
                  className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset default
                </button>
              )}
            </div>
            <textarea
              id={`system-instruction-${variant}`}
              value={effectiveSystemInstruction}
              onChange={(e) => updateCustomSystemInstruction(e.target.value)}
              rows={3}
              maxLength={2500}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs leading-relaxed text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Guides how Gemini behaves across every turn in this conversation.
            </p>
          </div>
        )}

        {/* Collapsible Saved Threads Picker */}
        {historyDrawerOpen && (
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1 max-h-56 overflow-y-auto">
            {isCloudSynced && (
              <div className="px-3 pb-1 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                <Cloud className="w-3.5 h-3.5 shrink-0" />
                <span>Synced across your devices</span>
              </div>
            )}
            {threads.map((thread) => {
              const isCurrent = thread.id === activeThread.id;
              const roleLabel =
                ASSISTANT_ROLES.find((r) => r.id === thread.roleId)?.label ||
                'Interactive Coach';
              const modelLabel =
                GEMINI_CHAT_MODELS.find((m) => m.id === thread.model)
                  ?.shortLabel || 'Neon';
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
                    }}
                    className="flex-1 min-w-0 text-left py-0.5"
                  >
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {thread.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {roleLabel} · {modelLabel} · {thread.messages.length} msgs
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteThread(thread.id)}
                    aria-label={`Delete conversation ${thread.title}`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Scrollable Multi-Turn Thread + Composer */}
      <div
        className={
          isDrawer
            ? 'flex-1 min-h-0 flex flex-col bg-white dark:bg-slate-900'
            : 'rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col overflow-hidden'
        }
      >
        <div
          className={
            isDrawer
              ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4'
              : 'min-h-[360px] max-h-[58dvh] overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5'
          }
        >
          {activeThread.messages.length === 0 ? (
            <div className="py-6 max-w-lg mx-auto text-center space-y-4">
              <div className="space-y-1">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {activeRoleObj.label}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {activeRoleObj.description}
                </p>
              </div>

              <div className="space-y-2 text-left">
                {activeRoleObj.starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSubmit(prompt)}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm text-slate-800 dark:text-slate-200 text-left transition-colors"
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
                    className={`max-w-[92%] sm:max-w-[84%] rounded-2xl px-4 py-3 ${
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

                  {/* One-Tap Action Proposal Cards */}
                  {!isUser &&
                    msg.proposedActions &&
                    msg.proposedActions.length > 0 && (
                      <div className="mt-2.5 w-full max-w-[92%] sm:max-w-[84%] space-y-2">
                        {msg.proposedActions.map((action) => {
                          const isPending = action.status === 'pending';
                          const isApplied = action.status === 'applied';
                          const isDismissed = action.status === 'dismissed';
                          const isBusy = applyingActionId === action.id;
                          const actionErr = actionErrorById[action.id];

                          const ActionIcon =
                            action.type === 'create_tasks'
                              ? ListPlus
                              : action.type === 'reschedule_tasks'
                              ? CalendarClock
                              : action.type === 'assign_area'
                              ? FolderInput
                              : Archive;

                          const typeHeading =
                            action.type === 'create_tasks'
                              ? 'Proposed new tasks'
                              : action.type === 'reschedule_tasks'
                              ? 'Proposed reschedule'
                              : action.type === 'assign_area'
                              ? 'Proposed area update'
                              : 'Proposed defer to Someday';

                          const targetArea = action.payload.areaId
                            ? areasById.get(action.payload.areaId)
                            : null;

                          return (
                            <div
                              key={action.id}
                              className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                                isApplied
                                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20'
                                  : isDismissed
                                  ? 'border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 opacity-65'
                                  : 'border-sky-200/90 dark:border-sky-900/60 bg-white dark:bg-slate-900 shadow-2xs'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2 min-w-0">
                                  <ActionIcon className="w-4 h-4 mt-0.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                      {typeHeading}
                                    </div>
                                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                                      {action.summary}
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Preview details */}
                              {action.type === 'create_tasks' &&
                                action.payload.tasks &&
                                action.payload.tasks.length > 0 && (
                                  <ul className="space-y-1.5 pl-1 text-xs text-slate-700 dark:text-slate-300">
                                    {action.payload.tasks.map((t, idx) => {
                                      const areaObj = t.areaId
                                        ? areasById.get(t.areaId)
                                        : null;
                                      const metaParts: string[] = [];
                                      if (areaObj) metaParts.push(areaObj.name);
                                      if (t.dueDate) {
                                        metaParts.push(
                                          formatReadableDate(
                                            t.dueDate,
                                            todayStr
                                          )
                                        );
                                      }
                                      if (t.dueTime) metaParts.push(t.dueTime);
                                      if (t.priority && t.priority !== 'none') {
                                        metaParts.push(`${t.priority} priority`);
                                      }
                                      return (
                                        <li
                                          key={`${action.id}-t-${idx}`}
                                          className="flex items-start gap-2"
                                        >
                                          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                                          <div className="min-w-0">
                                            <div className="font-medium text-slate-900 dark:text-slate-100">
                                              {t.title}
                                            </div>
                                            {metaParts.length > 0 && (
                                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                                {metaParts.join(' · ')}
                                              </div>
                                            )}
                                          </div>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}

                              {action.type !== 'create_tasks' &&
                                action.payload.taskIds &&
                                action.payload.taskIds.length > 0 && (
                                  <div className="space-y-1 pl-1 text-xs text-slate-600 dark:text-slate-300">
                                    {action.type === 'reschedule_tasks' && (
                                      <div className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
                                        Target date:{' '}
                                        {action.payload.dueDate
                                          ? formatReadableDate(
                                              action.payload.dueDate,
                                              todayStr
                                            )
                                          : 'Clear due date'}
                                      </div>
                                    )}
                                    {action.type === 'assign_area' && (
                                      <div className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
                                        Target area:{' '}
                                        {targetArea ? targetArea.name : 'Inbox'}
                                      </div>
                                    )}
                                    <ul className="space-y-1">
                                      {action.payload.taskIds.map((tid) => {
                                        const matched = tasksById.get(tid);
                                        return (
                                          <li
                                            key={tid}
                                            className="flex items-center gap-2 truncate"
                                          >
                                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                                            <span className="truncate">
                                              {matched
                                                ? matched.title
                                                : 'Task (no longer active)'}
                                            </span>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  </div>
                                )}

                              {actionErr && (
                                <p className="text-xs text-rose-600 dark:text-rose-400">
                                  {actionErr}
                                </p>
                              )}

                              {isPending && onExecuteProposedAction && (
                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleApplyAction(msg.id, action)
                                    }
                                    className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Check className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {isBusy ? 'Applying...' : 'Apply'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleDismissAction(msg.id, action.id)
                                    }
                                    className="min-h-[44px] sm:min-h-[36px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Dismiss</span>
                                  </button>
                                </div>
                              )}

                              {isApplied && (
                                <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Applied to your planner</span>
                                </div>
                              )}

                              {isDismissed && (
                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                  Dismissed
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                  {!isUser && msg.text && !isStreaming && (
                    <div className="mt-1 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(msg)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 inline-flex items-center gap-1.5"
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
                        className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 inline-flex items-center gap-1.5"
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
            className="mx-4 mb-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200 shrink-0"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{chatError || composerMic.error}</span>
          </div>
        )}

        {/* Live Dictation Interim Preview */}
        {composerMic.isListening && (
          <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 flex items-center justify-between gap-2 text-xs text-sky-900 dark:text-sky-200 shrink-0">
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
            void handleSubmit();
          }}
          className={`p-3 sm:p-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex items-end gap-2 shrink-0 ${
            isDrawer ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]' : ''
          }`}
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
            className={`min-h-[46px] min-w-[46px] rounded-xl flex items-center justify-center shrink-0 transition-colors ${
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
                void handleSubmit();
              }
            }}
            rows={1}
            enterKeyHint="send"
            placeholder={`Ask ${activeRoleObj.label}...`}
            className="flex-1 min-h-[46px] max-h-36 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-sky-500"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={stopStreaming}
              aria-label="Stop response"
              className="min-h-[46px] min-w-[46px] rounded-xl bg-rose-600 text-white hover:bg-rose-700 flex items-center justify-center shrink-0 transition-colors"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="Send message"
              className="min-h-[46px] min-w-[46px] rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 hover:opacity-95 disabled:opacity-40 flex items-center justify-center shrink-0 transition-opacity"
            >
              <ArrowUp className="w-5 h-5 stroke-[2.5]" />
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
