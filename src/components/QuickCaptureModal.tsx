import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Clock,
  CornerDownLeft,
  Flag,
  Loader2,
  Mic,
  Repeat,
  Square,
  X,
} from 'lucide-react';
import { Area, CreateTaskInput } from '../types/planner';
import { useLiveTranscription } from '../hooks/useLiveTranscription';
import { parseNaturalLanguageTask } from '../utils/naturalLanguageTaskParser';
import { formatReadableDate } from '../utils/plannerUtils';

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

interface QuickCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  areas?: Area[];
  todayStr?: string;
  onCaptureToInbox: (title: string) => Promise<void>;
  onCaptureTask?: (input: CreateTaskInput) => Promise<void>;
}

type DismissableField = 'date' | 'time' | 'area' | 'priority' | 'recurrence';

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = ({
  isOpen,
  onClose,
  areas = [],
  todayStr = new Date().toISOString().slice(0, 10),
  onCaptureToInbox,
  onCaptureTask,
}) => {
  const [title, setTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [dismissedFields, setDismissedFields] = useState<
    Set<DismissableField>
  >(() => new Set());
  const inputRef = useRef<HTMLInputElement>(null);

  const liveMic = useLiveTranscription({
    onFinalSegment: (segment) => {
      setTitle((prev) => {
        const base = prev.trim();
        const combined = base ? `${base} ${segment}` : segment;
        return combined.slice(0, 300);
      });
    },
  });

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setDismissedFields(new Set());
      liveMic.resetTranscript();
      setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
    } else if (liveMic.isListening || liveMic.isConnecting) {
      liveMic.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const effectiveTitle = liveMic.interimText
    ? `${title.trim()} ${liveMic.interimText}`.trim()
    : title.trim();

  const parsed = useMemo(
    () => parseNaturalLanguageTask(effectiveTitle, areas, todayStr),
    [effectiveTitle, areas, todayStr]
  );

  // If user clears the text, reset dismissed overrides
  useEffect(() => {
    if (!effectiveTitle) {
      setDismissedFields(new Set());
    }
  }, [effectiveTitle]);

  if (!isOpen) return null;

  const isActiveMic = liveMic.isListening || liveMic.isConnecting;

  const effectiveDueDate = dismissedFields.has('date') ? null : parsed.dueDate;
  const effectiveDueTime = dismissedFields.has('time') ? null : parsed.dueTime;
  const effectiveAreaId = dismissedFields.has('area') ? null : parsed.areaId;
  const effectivePriority = dismissedFields.has('priority')
    ? 'none'
    : parsed.priority;
  const effectiveRecurrence = dismissedFields.has('recurrence')
    ? null
    : parsed.recurrence;

  const hasActiveParsedTokens = Boolean(
    effectiveDueDate ||
      effectiveDueTime ||
      effectiveAreaId ||
      effectivePriority !== 'none' ||
      effectiveRecurrence
  );

  const dismissField = (field: DismissableField) => {
    setDismissedFields((prev) => {
      const next = new Set(prev);
      next.add(field);
      return next;
    });
  };

  const handleClose = () => {
    if (isActiveMic) {
      liveMic.stop();
    }
    onClose();
  };

  const handleToggleMic = async () => {
    if (isActiveMic) {
      liveMic.stop();
    } else {
      await liveMic.start();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActiveMic) {
      liveMic.stop();
    }
    const rawTrimmed = effectiveTitle.slice(0, 300);
    if (!rawTrimmed || isSaving) return;
    setIsSaving(true);
    try {
      if (onCaptureTask && hasActiveParsedTokens) {
        const finalTitle =
          dismissedFields.size > 0
            ? rawTrimmed
            : parsed.cleanTitle.slice(0, 300);
        await onCaptureTask({
          title: finalTitle || rawTrimmed,
          areaId: effectiveAreaId,
          dueDate: effectiveDueDate,
          dueTime: effectiveDueTime,
          priority: effectivePriority,
          recurrence: effectiveRecurrence,
        });
      } else {
        await onCaptureToInbox(rawTrimmed);
      }
      setTitle('');
      setDismissedFields(new Set());
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs sm:p-4"
      onClick={handleClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 px-4 pt-3 sm:pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-2.5" />
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Smart Quick Capture
          </span>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close quick capture"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="relative flex items-center">
            <input
              ref={inputRef}
              type="text"
              enterKeyHint="done"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isActiveMic
                  ? 'Listening… try "Call dentist tomorrow at 10am #Family"'
                  : 'Try "Review slides tomorrow 2pm #Work high priority"'
              }
              maxLength={300}
              className="w-full min-h-[50px] pl-4 pr-26 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <div className="absolute right-1.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMic}
                aria-label={
                  isActiveMic
                    ? 'Stop voice capture'
                    : 'Dictate task with microphone'
                }
                title={isActiveMic ? 'Stop listening' : 'Dictate with voice'}
                className={`min-h-[42px] min-w-[42px] rounded-lg flex items-center justify-center transition-colors active:scale-95 ${
                  liveMic.isListening
                    ? 'bg-rose-600 text-white'
                    : liveMic.isConnecting
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300/80 dark:hover:bg-slate-600'
                }`}
              >
                {liveMic.isConnecting ? (
                  <Loader2 className="w-4.5 h-4.5 animate-spin" />
                ) : liveMic.isListening ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <Mic className="w-4.5 h-4.5" />
                )}
              </button>
              <button
                type="submit"
                disabled={!effectiveTitle || isSaving}
                aria-label="Save task"
                className="min-h-[42px] min-w-[42px] rounded-lg bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 flex items-center justify-center disabled:opacity-30 active:scale-95 transition-transform"
              >
                <CornerDownLeft className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {/* Live Natural-Language Preview Strip (removable per field) */}
          {hasActiveParsedTokens && (
            <div className="mt-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
              {dismissedFields.size === 0 &&
                parsed.cleanTitle !== effectiveTitle && (
                  <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    <span className="text-slate-400 dark:text-slate-500 mr-1.5">
                      Task:
                    </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {parsed.cleanTitle}
                    </span>
                  </div>
                )}

              <div className="flex flex-wrap items-center gap-1.5">
                {effectiveDueDate && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
                    <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>{formatReadableDate(effectiveDueDate, todayStr)}</span>
                    <button
                      type="button"
                      onClick={() => dismissField('date')}
                      aria-label="Remove parsed date"
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}

                {effectiveDueTime && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
                    <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>{formatTime12h(effectiveDueTime)}</span>
                    <button
                      type="button"
                      onClick={() => dismissField('time')}
                      aria-label="Remove parsed time"
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}

                {effectiveAreaId && parsed.areaName && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: parsed.areaColor || '#0284c7' }}
                    />
                    <span>{parsed.areaName}</span>
                    <button
                      type="button"
                      onClick={() => dismissField('area')}
                      aria-label="Remove parsed area"
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}

                {effectivePriority !== 'none' && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 capitalize">
                    <Flag
                      className={`w-3.5 h-3.5 ${
                        effectivePriority === 'high'
                          ? 'text-rose-500'
                          : effectivePriority === 'medium'
                          ? 'text-amber-500'
                          : 'text-sky-500'
                      }`}
                    />
                    <span>{effectivePriority}</span>
                    <button
                      type="button"
                      onClick={() => dismissField('priority')}
                      aria-label="Remove parsed priority"
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}

                {effectiveRecurrence && parsed.recurrenceLabel && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
                    <Repeat className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{parsed.recurrenceLabel}</span>
                    <button
                      type="button"
                      onClick={() => dismissField('recurrence')}
                      aria-label="Remove parsed repeat rule"
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>
            </div>
          )}

          {liveMic.interimText && (
            <p className="mt-2 text-xs text-sky-600 dark:text-sky-400 italic truncate">
              Hearing: {liveMic.interimText}
            </p>
          )}
          {liveMic.error && (
            <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
              {liveMic.error}
            </p>
          )}
          <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
            Supports dates, times, #Area, priorities (!high), and repeat rules (daily, every Monday) via typing or voice.
          </p>
        </form>
      </div>
    </div>
  );
};
