import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  CalendarArrowUp,
  Check,
  CheckCircle2,
  Moon,
  Plus,
  Star,
  Timer,
  X,
} from 'lucide-react';
import { Area, CreateTaskInput, Task } from '../types/planner';
import {
  DailyCheckinRecord,
  FocusSessionRecord,
} from '../services/productivitySyncRepository';
import { formatReadableDate, getOffsetDateString } from '../utils/plannerUtils';

interface EveningShutdownModalProps {
  isOpen: boolean;
  onClose: () => void;
  todayStr: string;
  tasks: Task[];
  areas: Area[];
  focusSessions: FocusSessionRecord[];
  existingCheckin: DailyCheckinRecord | null;
  onToggleTaskStatus: (task: Task) => Promise<void> | void;
  onRescheduleTask: (taskId: string, dueDate: string) => Promise<void> | void;
  onMoveToSomeday: (task: Task) => Promise<void> | void;
  onBatchMoveToTomorrow: (taskIds: string[], tomorrowStr: string) => Promise<void>;
  onCreateTomorrowTask: (input: CreateTaskInput) => Promise<string | void>;
  onCommitTomorrowTop3: (
    taskIds: string[],
    tomorrowStr: string
  ) => Promise<void>;
  onSaveCheckin: (input: {
    date: string;
    wins: string;
    gratitude: string;
    tomorrowTop3TaskIds: string[];
    sweptCount: number;
    completedTodayCount: number;
    focusedMinutesToday: number;
  }) => Promise<void>;
}

type ShutdownStep = 1 | 2 | 3;

export const EveningShutdownModal: React.FC<EveningShutdownModalProps> = ({
  isOpen,
  onClose,
  todayStr,
  tasks,
  areas,
  focusSessions,
  existingCheckin,
  onToggleTaskStatus,
  onRescheduleTask,
  onMoveToSomeday,
  onBatchMoveToTomorrow,
  onCreateTomorrowTask,
  onCommitTomorrowTop3,
  onSaveCheckin,
}) => {
  const tomorrowStr = useMemo(() => getOffsetDateString(1), []);
  const nextWeekStr = useMemo(() => getOffsetDateString(7), []);

  const [step, setStep] = useState<ShutdownStep>(1);
  const [sweptCount, setSweptCount] = useState(0);
  const [selectedTop3, setSelectedTop3] = useState<string[]>([]);
  const [newTomorrowTitle, setNewTomorrowTitle] = useState('');
  const [wins, setWins] = useState('');
  const [gratitude, setGratitude] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [completedBanner, setCompletedBanner] = useState(false);

  const areasMap = useMemo(
    () => new Map(areas.map((a) => [a.id, a])),
    [areas]
  );

  // Hydrate when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setCompletedBanner(false);
    setNewTomorrowTitle('');
    if (existingCheckin) {
      setWins(existingCheckin.wins);
      setGratitude(existingCheckin.gratitude);
      setSweptCount(existingCheckin.sweptCount);
      setSelectedTop3(existingCheckin.tomorrowTop3TaskIds.slice(0, 3));
    } else {
      setWins('');
      setGratitude('');
      setSweptCount(0);
      const alreadyStarredTomorrow = tasks
        .filter(
          (t) =>
            t.status === 'open' &&
            t.parentId === null &&
            t.starredDate === tomorrowStr
        )
        .slice(0, 3)
        .map((t) => t.id);
      setSelectedTop3(alreadyStarredTomorrow);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, existingCheckin?.id, tomorrowStr]);

  // Step 1: unfinished Overdue & Today tasks
  const unfinishedTodayTasks = useMemo(
    () =>
      tasks
        .filter(
          (t) =>
            t.status === 'open' &&
            t.parentId === null &&
            Boolean(t.dueDate && t.dueDate <= todayStr)
        )
        .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
    [tasks, todayStr]
  );

  // Step 2: candidate tasks for tomorrow's Top 3
  const tomorrowCandidateTasks = useMemo(() => {
    const openTop = tasks.filter(
      (t) => t.status === 'open' && t.parentId === null
    );
    const tomorrowDue = openTop.filter((t) => t.dueDate === tomorrowStr);
    const highPriorityOthers = openTop.filter(
      (t) =>
        t.dueDate !== tomorrowStr &&
        (t.priority === 'high' ||
          selectedTop3.includes(t.id) ||
          (t.dueDate && t.dueDate <= todayStr))
    );
    const seen = new Set<string>();
    const combined: Task[] = [];
    for (const item of [...tomorrowDue, ...highPriorityOthers, ...openTop]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
      if (combined.length >= 25) break;
    }
    return combined;
  }, [tasks, tomorrowStr, todayStr, selectedTop3]);

  // Step 3 stats
  const completedTodayCount = useMemo(() => {
    return tasks.filter((t) => {
      if (t.status !== 'done' || !t.completedAt) return false;
      const y = t.completedAt.getFullYear();
      const m = String(t.completedAt.getMonth() + 1).padStart(2, '0');
      const d = String(t.completedAt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}` === todayStr;
    }).length;
  }, [tasks, todayStr]);

  const focusedMinutesToday = useMemo(
    () =>
      focusSessions
        .filter((s) => s.date === todayStr)
        .reduce((sum, s) => sum + (s.durationMinutes || 0), 0),
    [focusSessions, todayStr]
  );

  if (!isOpen) return null;

  const handleSweepSingle = async (
    action: 'done' | 'tomorrow' | 'nextWeek' | 'someday',
    task: Task
  ) => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      if (action === 'done') {
        await onToggleTaskStatus(task);
      } else if (action === 'tomorrow') {
        await onRescheduleTask(task.id, tomorrowStr);
      } else if (action === 'nextWeek') {
        await onRescheduleTask(task.id, nextWeekStr);
      } else {
        await onMoveToSomeday(task);
      }
      setSweptCount((c) => c + 1);
    } finally {
      setIsBusy(false);
    }
  };

  const handleMoveAllToTomorrow = async () => {
    if (unfinishedTodayTasks.length === 0 || isBusy) return;
    setIsBusy(true);
    try {
      const ids = unfinishedTodayTasks.map((t) => t.id);
      await onBatchMoveToTomorrow(ids, tomorrowStr);
      setSweptCount((c) => c + ids.length);
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleTop3 = (taskId: string) => {
    setSelectedTop3((prev) => {
      if (prev.includes(taskId)) {
        return prev.filter((id) => id !== taskId);
      }
      if (prev.length >= 3) return prev;
      return [...prev, taskId];
    });
  };

  const handleAddTomorrowTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTomorrowTitle.trim();
    if (!trimmed || isBusy) return;
    setIsBusy(true);
    try {
      const createdId = await onCreateTomorrowTask({
        title: trimmed,
        dueDate: tomorrowStr,
        priority: 'high',
      });
      if (typeof createdId === 'string' && createdId && selectedTop3.length < 3) {
        setSelectedTop3((prev) => [...prev, createdId].slice(0, 3));
      }
      setNewTomorrowTitle('');
    } finally {
      setIsBusy(false);
    }
  };

  const handleFinishShutdown = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      if (selectedTop3.length > 0) {
        await onCommitTomorrowTop3(selectedTop3, tomorrowStr);
      }
      await onSaveCheckin({
        date: todayStr,
        wins,
        gratitude,
        tomorrowTop3TaskIds: selectedTop3,
        sweptCount,
        completedTodayCount,
        focusedMinutesToday,
      });
      setCompletedBanner(true);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Evening Shutdown Ritual"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 pt-4 pb-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Moon className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Evening Shutdown
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {completedBanner
                  ? 'Day closed calmly'
                  : `Step ${step} of 3 · ${
                      step === 1
                        ? 'Sweep loose ends'
                        : step === 2
                        ? "Pick tomorrow's Top 3"
                        : 'Reflect & close'
                    }`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Evening Shutdown"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Progress Hairline */}
        {!completedBanner && (
          <div className="h-1 w-full bg-slate-100 dark:bg-slate-800 shrink-0">
            <div
              className="h-full bg-indigo-600 dark:bg-indigo-400 transition-all duration-300"
              style={{ width: `${Math.round((step / 3) * 100)}%` }}
            />
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5">
          {completedBanner ? (
            <div className="py-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Shutdown complete
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Your check-in is saved and tomorrow&apos;s priorities are ready. Rest well tonight.
                </p>
              </div>
              <div className="flex items-center justify-center gap-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums pt-1">
                <span>{completedTodayCount} completed</span>
                <span>·</span>
                <span>{focusedMinutesToday}m focused</span>
                <span>·</span>
                <span>{selectedTop3.length} pinned for tomorrow</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 min-h-[44px] px-6 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90"
              >
                Done
              </button>
            </div>
          ) : step === 1 ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Sweep unfinished tasks
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Decide what happens to open items from today so nothing lingers in your head.
                  </p>
                </div>
                {unfinishedTodayTasks.length > 1 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleMoveAllToTomorrow()}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <CalendarArrowUp className="w-3.5 h-3.5" />
                    <span>Move all to Tomorrow</span>
                  </button>
                )}
              </div>

              {unfinishedTodayTasks.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-6 text-center space-y-1.5">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    All loose ends cleared
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No unfinished overdue or today tasks remaining.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                  {unfinishedTodayTasks.map((task) => {
                    const area = task.areaId ? areasMap.get(task.areaId) : null;
                    const isOverdue = Boolean(
                      task.dueDate && task.dueDate < todayStr
                    );
                    return (
                      <div
                        key={task.id}
                        className="p-3.5 bg-white dark:bg-slate-900/60 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                              {task.title}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                              {area && (
                                <span className="inline-flex items-center gap-1">
                                  <span
                                    className="w-2 h-2 rounded-full"
                                    style={{ backgroundColor: area.color }}
                                  />
                                  {area.name}
                                </span>
                              )}
                              {isOverdue && task.dueDate && (
                                <span className="text-rose-600 dark:text-rose-400 font-medium">
                                  Overdue · {formatReadableDate(task.dueDate, todayStr)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSweepSingle('done', task)}
                            className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Done</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleSweepSingle('tomorrow', task)
                            }
                            className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium whitespace-nowrap shrink-0"
                          >
                            Tomorrow
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleSweepSingle('nextWeek', task)
                            }
                            className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium whitespace-nowrap shrink-0"
                          >
                            Next Week
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleSweepSingle('someday', task)
                            }
                            className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>Someday</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : step === 2 ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Choose tomorrow&apos;s Top 3
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Pinned tasks will appear at the top of Today tomorrow morning ({formatReadableDate(tomorrowStr, todayStr)}).
                  </p>
                </div>
                <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
                  {selectedTop3.length}/3
                </span>
              </div>

              <form onSubmit={handleAddTomorrowTask} className="flex gap-2">
                <input
                  type="text"
                  value={newTomorrowTitle}
                  onChange={(e) => setNewTomorrowTitle(e.target.value)}
                  placeholder="Add a key priority for tomorrow..."
                  maxLength={200}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={!newTomorrowTitle.trim() || isBusy}
                  className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add</span>
                </button>
              </form>

              {tomorrowCandidateTasks.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  No open tasks found. Add one above to set your intention for tomorrow.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {tomorrowCandidateTasks.map((task) => {
                    const isPicked = selectedTop3.includes(task.id);
                    const disabledPick = !isPicked && selectedTop3.length >= 3;
                    const area = task.areaId ? areasMap.get(task.areaId) : null;
                    return (
                      <button
                        key={task.id}
                        type="button"
                        disabled={disabledPick}
                        onClick={() => handleToggleTop3(task.id)}
                        className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors disabled:opacity-45 ${
                          isPicked
                            ? 'border-amber-400/80 dark:border-amber-500/60 bg-amber-50/70 dark:bg-amber-950/25'
                            : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {task.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                            {area && <span>{area.name}</span>}
                            {task.dueDate && (
                              <span>
                                {formatReadableDate(task.dueDate, todayStr)}
                              </span>
                            )}
                          </div>
                        </div>
                        <Star
                          className={`w-4.5 h-4.5 shrink-0 ${
                            isPicked
                              ? 'text-amber-500 fill-amber-500'
                              : 'text-slate-300 dark:text-slate-600'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Calm Today Metrics */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {completedTodayCount}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Completed
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums inline-flex items-center justify-center gap-1">
                    <Timer className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    {focusedMinutesToday}m
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Deep focus
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-center">
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {selectedTop3.length}/3
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tomorrow Top 3
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="shutdown-wins"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Today&apos;s win or highlight
                </label>
                <textarea
                  id="shutdown-wins"
                  rows={2}
                  maxLength={2000}
                  value={wins}
                  onChange={(e) => setWins(e.target.value)}
                  placeholder="What went well today, big or small?"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="shutdown-gratitude"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  One thing I&apos;m grateful for (optional)
                </label>
                <textarea
                  id="shutdown-gratitude"
                  rows={2}
                  maxLength={2000}
                  value={gratitude}
                  onChange={(e) => setGratitude(e.target.value)}
                  placeholder="A person, moment, or quiet blessing from today..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        {!completedBanner && (
          <div className="px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-between gap-3 shrink-0">
            {step > 1 ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>{step === 1 ? "Next: Tomorrow's Top 3" : 'Next: Close the Day'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleFinishShutdown()}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Check className="w-4 h-4" />
                <span>
                  {isBusy ? 'Saving...' : 'Complete Evening Shutdown'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
