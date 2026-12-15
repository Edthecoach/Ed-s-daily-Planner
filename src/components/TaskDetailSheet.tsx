import React, { useEffect, useState } from 'react';
import {
  X,
  Check,
  Trash2,
  Plus,
  GripVertical,
  ArrowUp,
  ArrowDown,
  CornerLeftUp,
  AlertTriangle,
  Repeat,
  SkipForward,
  Star,
  Bell,
  CalendarPlus,
} from 'lucide-react';
import {
  Area,
  CreateTaskInput,
  RecurrenceBasis,
  RecurrenceEndType,
  RecurrenceFrequency,
  RecurrenceRule,
  RecurringMutationScope,
  Task,
  TaskPriority,
  TaskStatus,
  UpdateTaskDetailsInput,
} from '../types/planner';
import {
  NotificationPreferences,
  ReminderOffsetPreset,
  TaskReminderRule,
} from '../types/reminders';
import { Project } from '../projects/types';
import { getSubtaskProgress, getTodayDateString } from '../utils/plannerUtils';
import {
  describeRecurrence,
  getNextOccurrence,
  parseLocalNoon,
} from '../utils/recurrence';
import {
  applyQuietHours,
  computeTaskReminderUtcDate,
  describeReminderRule,
  formatHHMMDisplay,
  formatReminderDateTime,
  REMINDER_PRESET_OPTIONS,
  toLocalDateTimeInputValue,
} from '../utils/reminderUtils';

interface TaskDetailSheetProps {
  task: Task | null;
  allTasks: Task[];
  areas: Area[];
  projects?: Project[];
  todayStr: string;
  canStarMore: boolean;
  notificationPrefs: NotificationPreferences;
  onClose: () => void;
  onSelectTask: (task: Task) => void;
  onSaveTaskDetails: (
    task: Task,
    input: UpdateTaskDetailsInput,
    scope: RecurringMutationScope
  ) => Promise<void>;
  onToggleStatus: (task: Task) => Promise<void>;
  onToggleStar: (task: Task) => Promise<void>;
  onSkipOccurrence: (task: Task) => Promise<void>;
  onCreateSubtask: (input: CreateTaskInput) => Promise<void>;
  onReorderSubtasks: (orderedSubtasks: Task[]) => Promise<void>;
  onDeleteTask: (taskId: string, scope: RecurringMutationScope) => Promise<void>;
  onBlockTimeOnCalendar?: (task: Task) => void;
}

type RepeatPreset =
  | 'none'
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'yearly'
  | 'custom';

const WEEKDAY_BUTTONS = [
  { day: 0, short: 'Sun' },
  { day: 1, short: 'Mon' },
  { day: 2, short: 'Tue' },
  { day: 3, short: 'Wed' },
  { day: 4, short: 'Thu' },
  { day: 5, short: 'Fri' },
  { day: 6, short: 'Sat' },
];

function detectPreset(rule: RecurrenceRule | null): RepeatPreset {
  if (!rule) return 'none';
  if (
    rule.endType !== 'never' ||
    rule.basis !== 'fixed' ||
    rule.nthWeekday !== null
  ) {
    return 'custom';
  }
  if (rule.frequency === 'daily' && rule.interval === 1) return 'daily';
  if (rule.frequency === 'weekly') {
    const days = rule.daysOfWeek || [];
    if (
      rule.interval === 1 &&
      days.length === 5 &&
      days[0] === 1 &&
      days[1] === 2 &&
      days[2] === 3 &&
      days[3] === 4 &&
      days[4] === 5
    ) {
      return 'weekdays';
    }
    if (rule.interval === 1 && days.length <= 1) return 'weekly';
    if (rule.interval === 2 && days.length <= 1) return 'biweekly';
    return 'custom';
  }
  if (rule.frequency === 'monthly' && rule.interval === 1) return 'monthly';
  if (rule.frequency === 'yearly' && rule.interval === 1) return 'yearly';
  return 'custom';
}

export const TaskDetailSheet: React.FC<TaskDetailSheetProps> = ({
  task,
  allTasks,
  areas,
  projects = [],
  todayStr,
  canStarMore,
  notificationPrefs,
  onClose,
  onSelectTask,
  onSaveTaskDetails,
  onToggleStatus,
  onToggleStar,
  onSkipOccurrence,
  onCreateSubtask,
  onReorderSubtasks,
  onDeleteTask,
  onBlockTimeOnCalendar,
}) => {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [areaId, setAreaId] = useState<string>('');
  const [projectId, setProjectId] = useState<string>('');
  const [milestoneId, setMilestoneId] = useState<string>('');
  const [status, setStatus] = useState<TaskStatus>('open');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('none');
  const [waitingOnClient, setWaitingOnClient] = useState(false);
  const [reminderRules, setReminderRules] = useState<TaskReminderRule[]>([]);
  const [selectedReminderPreset, setSelectedReminderPreset] =
    useState<ReminderOffsetPreset | 'none'>('at_time');
  const [customReminderDateTime, setCustomReminderDateTime] = useState('');
  const [position, setPosition] = useState<number>(0);

  // Recurrence state
  const [preset, setPreset] = useState<RepeatPreset>('none');
  const [recurrence, setRecurrence] = useState<RecurrenceRule | null>(null);
  const [monthlyMode, setMonthlyMode] = useState<'dayOfMonth' | 'nthWeekday'>(
    'dayOfMonth'
  );

  // Subtask form state
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [subtaskDueDate, setSubtaskDueDate] = useState('');
  const [subtaskPriority, setSubtaskPriority] = useState<TaskPriority>('none');

  const [draggedSubtaskId, setDraggedSubtaskId] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmEditScopeOpen, setConfirmEditScopeOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setNotes(task.notes);
    setAreaId(task.areaId ?? '');
    setProjectId(task.projectId ?? '');
    setMilestoneId(task.milestoneId ?? '');
    setStatus(task.status);
    setDueDate(task.dueDate ?? '');
    setDueTime(task.dueTime ?? '');
    setPriority(task.priority);
    setWaitingOnClient(Boolean(task.waitingOnClient));

    // Hydrate multi-reminder rules (falling back to legacy reminderAt if present)
    if (task.reminderRules && task.reminderRules.length > 0) {
      setReminderRules(task.reminderRules);
    } else if (task.reminderAt) {
      setReminderRules([
        {
          id: 'legacy_custom',
          preset: 'custom',
          customIso: task.reminderAt,
        },
      ]);
    } else {
      setReminderRules([]);
    }

    setSelectedReminderPreset('at_time');
    const defaultCustomDate = new Date(Date.now() + 60 * 60 * 1000);
    setCustomReminderDateTime(toLocalDateTimeInputValue(defaultCustomDate));
    setPosition(task.position);

    const existingRec = task.recurrence ?? null;
    setRecurrence(existingRec);
    setPreset(detectPreset(existingRec));
    setMonthlyMode(existingRec?.nthWeekday ? 'nthWeekday' : 'dayOfMonth');

    setConfirmDeleteOpen(false);
    setConfirmEditScopeOpen(false);
  }, [task]);

  if (!task) return null;

  const isSubtask = task.parentId !== null;
  const isExistingRecurringSeries = Boolean(task.recurrence || task.seriesId);
  const isStarredToday = task.starredDate === todayStr;

  const parentTask = isSubtask
    ? allTasks.find((t) => t.id === task.parentId) || null
    : null;

  const subtasks = !isSubtask
    ? allTasks
        .filter((t) => t.parentId === task.id)
        .sort((a, b) => a.position - b.position)
    : [];

  const progress = !isSubtask ? getSubtaskProgress(task.id, allTasks) : null;

  const referenceDateStr = dueDate || task.dueDate || getTodayDateString();
  const referenceNoon = parseLocalNoon(referenceDateStr);
  const defaultWeekday = referenceNoon.getDay();
  const defaultDayOfMonth = referenceNoon.getDate();

  const applyPresetChange = (nextPreset: RepeatPreset) => {
    setPreset(nextPreset);
    if (nextPreset === 'none') {
      setRecurrence(null);
      return;
    }

    const baseRule: RecurrenceRule = recurrence || {
      frequency: 'weekly',
      interval: 1,
      daysOfWeek: [defaultWeekday],
      dayOfMonth: null,
      nthWeekday: null,
      endType: 'never',
      endDate: null,
      endCount: null,
      basis: 'fixed',
    };

    switch (nextPreset) {
      case 'daily':
        setRecurrence({
          frequency: 'daily',
          interval: 1,
          daysOfWeek: null,
          dayOfMonth: null,
          nthWeekday: null,
          endType: 'never',
          endDate: null,
          endCount: null,
          basis: 'fixed',
        });
        break;
      case 'weekdays':
        setRecurrence({
          frequency: 'weekly',
          interval: 1,
          daysOfWeek: [1, 2, 3, 4, 5],
          dayOfMonth: null,
          nthWeekday: null,
          endType: 'never',
          endDate: null,
          endCount: null,
          basis: 'fixed',
        });
        break;
      case 'weekly':
        setRecurrence({
          frequency: 'weekly',
          interval: 1,
          daysOfWeek: [defaultWeekday],
          dayOfMonth: null,
          nthWeekday: null,
          endType: 'never',
          endDate: null,
          endCount: null,
          basis: 'fixed',
        });
        break;
      case 'biweekly':
        setRecurrence({
          frequency: 'weekly',
          interval: 2,
          daysOfWeek: [defaultWeekday],
          dayOfMonth: null,
          nthWeekday: null,
          endType: 'never',
          endDate: null,
          endCount: null,
          basis: 'fixed',
        });
        break;
      case 'monthly':
        setMonthlyMode('dayOfMonth');
        setRecurrence({
          frequency: 'monthly',
          interval: 1,
          daysOfWeek: null,
          dayOfMonth: defaultDayOfMonth,
          nthWeekday: null,
          endType: 'never',
          endDate: null,
          endCount: null,
          basis: 'fixed',
        });
        break;
      case 'yearly':
        setRecurrence({
          frequency: 'yearly',
          interval: 1,
          daysOfWeek: null,
          dayOfMonth: defaultDayOfMonth,
          nthWeekday: null,
          endType: 'never',
          endDate: null,
          endCount: null,
          basis: 'fixed',
        });
        break;
      case 'custom':
        if (!recurrence) {
          setRecurrence(baseRule);
        }
        break;
    }
  };

  const updateCustomRecurrence = (patch: Partial<RecurrenceRule>) => {
    setPreset('custom');
    const current: RecurrenceRule = recurrence || {
      frequency: 'weekly',
      interval: 1,
      daysOfWeek: [defaultWeekday],
      dayOfMonth: null,
      nthWeekday: null,
      endType: 'never',
      endDate: null,
      endCount: null,
      basis: 'fixed',
    };
    const merged: RecurrenceRule = { ...current, ...patch };
    setRecurrence(merged);
  };

  const toggleCustomDayOfWeek = (day: number) => {
    const currentDays = recurrence?.daysOfWeek || [defaultWeekday];
    const exists = currentDays.includes(day);
    let nextDays: number[];
    if (exists && currentDays.length > 1) {
      nextDays = currentDays.filter((d) => d !== day);
    } else if (!exists) {
      nextDays = [...currentDays, day].sort((a, b) => a - b);
    } else {
      nextDays = currentDays;
    }
    updateCustomRecurrence({ daysOfWeek: nextDays });
  };

  const handleAddReminderRule = () => {
    if (selectedReminderPreset === 'none') {
      setReminderRules([]);
      return;
    }

    if (reminderRules.length >= 10) return;

    if (selectedReminderPreset === 'custom') {
      if (!customReminderDateTime) return;
      const newRule: TaskReminderRule = {
        id: `rem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        preset: 'custom',
        customIso: customReminderDateTime,
      };
      setReminderRules((prev) => [...prev, newRule]);
      return;
    }

    // Avoid duplicating identical non-custom presets
    if (reminderRules.some((r) => r.preset === selectedReminderPreset)) {
      return;
    }

    const newRule: TaskReminderRule = {
      id: `rem_${selectedReminderPreset}_${Date.now().toString(36)}`,
      preset: selectedReminderPreset,
      customIso: null,
    };
    setReminderRules((prev) => [...prev, newRule]);
  };

  const handleRemoveReminderRule = (ruleId: string) => {
    setReminderRules((prev) => prev.filter((r) => r.id !== ruleId));
  };

  const handleClearAllReminders = () => {
    setReminderRules([]);
  };

  const performSaveWithScope = async (scope: RecurringMutationScope) => {
    if (!title.trim() || isSaving) return;
    setIsSaving(true);
    try {
      // Compute earliest reminder timestamp string for legacy reminderAt display
      let summaryReminderAt: string | null = null;
      if (reminderRules.length > 0) {
        const computedDates = reminderRules
          .map((rule) =>
            computeTaskReminderUtcDate(
              dueDate || null,
              dueTime || null,
              notificationPrefs.defaultReminderTime,
              rule
            )
          )
          .filter((d): d is Date => d !== null)
          .sort((a, b) => a.getTime() - b.getTime());
        if (computedDates.length > 0) {
          summaryReminderAt = computedDates[0].toISOString();
        }
      }

      await onSaveTaskDetails(
        task,
        {
          title: title.trim(),
          notes,
          areaId: areaId || null,
          projectId: projectId || null,
          milestoneId: projectId && milestoneId ? milestoneId : null,
          status,
          dueDate: dueDate || null,
          dueTime: dueTime || null,
          priority,
          waitingOnClient,
          reminderAt: summaryReminderAt,
          reminderRules,
          position: Number(position) || 0,
          recurrence: isSubtask ? null : recurrence,
          seriesId: isSubtask ? null : task.seriesId,
        },
        scope
      );
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || isSaving) return;
    // When editing an existing recurring task, ask "This task only" or "This and all future tasks"
    if (isExistingRecurringSeries && !confirmEditScopeOpen) {
      setConfirmEditScopeOpen(true);
      return;
    }
    await performSaveWithScope('this_and_future');
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubTitle = subtaskTitle.trim();
    if (!cleanSubTitle || isSubtask) return;
    const nextPosition = (subtasks.length + 1) * 1000;
    await onCreateSubtask({
      title: cleanSubTitle,
      notes: '',
      areaId: areaId || task.areaId || null,
      parentId: task.id,
      projectId: projectId || task.projectId || null,
      milestoneId: milestoneId || task.milestoneId || null,
      dueDate: subtaskDueDate || null,
      priority: subtaskPriority,
      position: nextPosition,
    });
    setSubtaskTitle('');
    setSubtaskDueDate('');
    setSubtaskPriority('none');
  };

  const handleSubtaskDrop = async (targetSubtaskId: string) => {
    if (!draggedSubtaskId || draggedSubtaskId === targetSubtaskId) {
      setDraggedSubtaskId(null);
      return;
    }
    const fromIndex = subtasks.findIndex((s) => s.id === draggedSubtaskId);
    const toIndex = subtasks.findIndex((s) => s.id === targetSubtaskId);
    if (fromIndex === -1 || toIndex === -1) {
      setDraggedSubtaskId(null);
      return;
    }
    const reordered = [...subtasks];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    setDraggedSubtaskId(null);
    await onReorderSubtasks(reordered);
  };

  const handleMoveSubtask = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= subtasks.length) return;
    const reordered = [...subtasks];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    await onReorderSubtasks(reordered);
  };

  const handleDeleteInitiate = async () => {
    if ((!isSubtask || isExistingRecurringSeries) && !confirmDeleteOpen) {
      setConfirmDeleteOpen(true);
      return;
    }
    await onDeleteTask(task.id, 'this_only');
    onClose();
  };

  const handleConfirmDeleteScope = async (scope: RecurringMutationScope) => {
    await onDeleteTask(task.id, scope);
    onClose();
  };

  const handleSkipClick = async () => {
    await onSkipOccurrence(task);
    onClose();
  };

  const nextPreviewDate = recurrence
    ? getNextOccurrence(
        {
          recurrence,
          dueDate: dueDate || todayStr,
          completedOccurrences: task.completedOccurrences ?? 0,
        },
        todayStr
      )
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-end bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg sm:h-full max-h-[92dvh] sm:max-h-full bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-none sm:rounded-l-3xl border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

        {/* Sheet Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            {parentTask ? (
              <button
                type="button"
                onClick={() => onSelectTask(parentTask)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline truncate max-w-full"
              >
                <CornerLeftUp className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Subtask of: {parentTask.title}</span>
              </button>
            ) : (
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Task Details
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {task.status === 'open' && (
              <button
                type="button"
                onClick={() => onToggleStar(task)}
                disabled={!isStarredToday && !canStarMore}
                title={
                  isStarredToday
                    ? 'Remove from Top 3 for today'
                    : canStarMore
                    ? 'Star for Top 3 today'
                    : 'Maximum 3 tasks starred for today'
                }
                className={`min-h-[40px] px-2.5 rounded-xl inline-flex items-center gap-1 text-xs font-medium transition-colors ${
                  isStarredToday
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35'
                }`}
              >
                <Star
                  className={`w-4 h-4 ${isStarredToday ? 'fill-current' : ''}`}
                />
                <span>Top 3</span>
              </button>
            )}

            {task.status === 'open' && onBlockTimeOnCalendar && (
              <button
                type="button"
                onClick={() => onBlockTimeOnCalendar(task)}
                title="Block focus time on Google Calendar"
                className="min-h-[40px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors whitespace-nowrap shrink-0"
              >
                <CalendarPlus className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Block time</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close task details"
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-6">
          <form id="task-detail-form" onSubmit={handleFormSubmit} className="space-y-4">
            {/* Title */}
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                maxLength={300}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-base font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Notes
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                maxLength={5000}
                placeholder="Add notes, links, or context..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Grid of Task Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Area */}
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Area
                </label>
                <select
                  value={areaId}
                  onChange={(e) => setAreaId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">Inbox (Unassigned)</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {a.archived ? '(Archived)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TaskStatus)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="open">Open</option>
                  {!isSubtask && <option value="someday">Someday</option>}
                  <option value="done">Done</option>
                </select>
                {status === 'someday' && (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Hidden from Today and Overdue; reminders paused.
                  </p>
                )}
              </div>

              {/* Due Date */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Due Date
                  </label>
                  {dueDate && (
                    <button
                      type="button"
                      onClick={() => setDueDate('')}
                      className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {/* Due Time */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Due Time
                  </label>
                  {dueTime && (
                    <button
                      type="button"
                      onClick={() => setDueTime('')}
                      className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="time"
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {/* Priority */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="none">None</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>

              {/* Project & Milestone Linking (shown when area is a Projects area or task already linked) */}
              {(() => {
                const selectedArea = areas.find((a) => a.id === areaId);
                const showProjectLink =
                  selectedArea?.type === 'projects' || Boolean(projectId);
                if (!showProjectLink) return null;
                const availableProjects = projects.filter(
                  (p) =>
                    (!p.archived || p.id === projectId) &&
                    (!areaId || p.areaId === areaId || p.id === projectId)
                );
                const selectedProject =
                  availableProjects.find((p) => p.id === projectId) || null;
                return (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                        Project
                      </label>
                      <select
                        value={projectId}
                        onChange={(e) => {
                          setProjectId(e.target.value);
                          setMilestoneId('');
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      >
                        <option value="">No project</option>
                        {availableProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                        Milestone
                      </label>
                      <select
                        value={milestoneId}
                        disabled={
                          !selectedProject ||
                          selectedProject.milestones.length === 0
                        }
                        onChange={(e) => setMilestoneId(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      >
                        <option value="">No milestone</option>
                        {selectedProject?.milestones.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                );
              })()}

              {(Boolean(task.clientId) ||
                areas.find((a) => a.id === areaId)?.type === 'coaching') && (
                <div className="sm:col-span-2">
                  <label className="inline-flex items-center gap-2.5 min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={waitingOnClient}
                      onChange={(e) => setWaitingOnClient(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Waiting on client (client commitment)
                  </label>
                </div>
              )}
            </div>

            {/* Multi-Reminder Control */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Bell className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  Reminders
                  {reminderRules.length > 0 && (
                    <span className="text-slate-400 dark:text-slate-500 font-normal tabular-nums">
                      ({reminderRules.length})
                    </span>
                  )}
                </label>

                {reminderRules.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllReminders}
                    className="text-[11px] font-medium text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    Clear all (None)
                  </button>
                )}
              </div>

              {/* Active Reminders List */}
              {reminderRules.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden bg-slate-50/50 dark:bg-slate-800/30">
                  {reminderRules.map((rule) => {
                    const rawUtc = computeTaskReminderUtcDate(
                      dueDate || null,
                      dueTime || null,
                      notificationPrefs.defaultReminderTime,
                      rule
                    );
                    const quietResult = rawUtc
                      ? applyQuietHours(rawUtc, notificationPrefs, priority)
                      : null;

                    return (
                      <div
                        key={rule.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {describeReminderRule(rule)}
                          </div>
                          {quietResult ? (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              Fires {formatReminderDateTime(quietResult.effectiveDate)}
                              {quietResult.deferredByQuietHours
                                ? ' (held until quiet hours end)'
                                : ''}
                            </div>
                          ) : (
                            <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
                              Set a due date above to schedule this reminder
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveReminderRule(rule.id)}
                          aria-label={`Remove ${describeReminderRule(rule)} reminder`}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add Reminder Control */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <select
                  value={selectedReminderPreset}
                  onChange={(e) => {
                    const val = e.target.value as ReminderOffsetPreset | 'none';
                    setSelectedReminderPreset(val);
                    if (val === 'none') {
                      handleClearAllReminders();
                    }
                  }}
                  aria-label="Reminder timing"
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="none">None (no reminders)</option>
                  {REMINDER_PRESET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {selectedReminderPreset !== 'none' && (
                  <button
                    type="button"
                    onClick={handleAddReminderRule}
                    disabled={
                      reminderRules.length >= 10 ||
                      (selectedReminderPreset !== 'custom' &&
                        reminderRules.some(
                          (r) => r.preset === selectedReminderPreset
                        ))
                    }
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add reminder
                  </button>
                )}
              </div>

              {selectedReminderPreset === 'custom' && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Custom reminder date & time (local timezone)
                  </label>
                  <input
                    type="datetime-local"
                    value={customReminderDateTime}
                    onChange={(e) => setCustomReminderDateTime(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              )}

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {dueDate && !dueTime
                  ? `No due time set — dated reminders will use your default reminder time (${formatHHMMDisplay(
                      notificationPrefs.defaultReminderTime
                    )}).`
                  : 'You can add multiple reminders per task. Recurring tasks carry their reminders forward automatically.'}
              </p>
            </div>

            {/* Repeat / Recurrence Control (Top-level tasks only) */}
            {!isSubtask && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <Repeat className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    Repeat
                  </label>

                  {task.recurrence && task.status === 'open' && (
                    <button
                      type="button"
                      onClick={handleSkipClick}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                      Skip this occurrence
                    </button>
                  )}
                </div>

                {/* Preset Selector */}
                <select
                  value={preset}
                  onChange={(e) =>
                    applyPresetChange(e.target.value as RepeatPreset)
                  }
                  aria-label="Repeat preset"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="none">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekdays">Weekdays (Mon–Fri)</option>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                  <option value="custom">Custom...</option>
                </select>

                {/* Plain-language Summary */}
                {recurrence && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-100 dark:border-sky-900/50 text-xs text-sky-900 dark:text-sky-200 flex flex-col gap-0.5">
                    <span className="font-semibold">
                      {describeRecurrence(recurrence)}
                    </span>
                    {nextPreviewDate && (
                      <span className="text-[11px] text-sky-700 dark:text-sky-400 tabular-nums">
                        Next occurrence after completion: {nextPreviewDate}
                      </span>
                    )}
                  </div>
                )}

                {/* Custom Recurrence Editor */}
                {preset === 'custom' && recurrence && (
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 p-4 space-y-4">
                    {/* Frequency & Interval */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Every (Interval)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={recurrence.interval}
                          onChange={(e) =>
                            updateCustomRecurrence({
                              interval: Math.max(
                                1,
                                Number(e.target.value) || 1
                              ),
                            })
                          }
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Frequency
                        </label>
                        <select
                          value={recurrence.frequency}
                          onChange={(e) => {
                            const freq = e.target.value as RecurrenceFrequency;
                            if (freq === 'weekly') {
                              updateCustomRecurrence({
                                frequency: freq,
                                daysOfWeek: recurrence.daysOfWeek?.length
                                  ? recurrence.daysOfWeek
                                  : [defaultWeekday],
                                dayOfMonth: null,
                                nthWeekday: null,
                              });
                            } else if (freq === 'monthly') {
                              updateCustomRecurrence({
                                frequency: freq,
                                daysOfWeek: null,
                                dayOfMonth:
                                  recurrence.dayOfMonth ?? defaultDayOfMonth,
                                nthWeekday: null,
                              });
                            } else {
                              updateCustomRecurrence({
                                frequency: freq,
                                daysOfWeek: null,
                                dayOfMonth:
                                  freq === 'yearly' ? defaultDayOfMonth : null,
                                nthWeekday: null,
                              });
                            }
                          }}
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                        >
                          <option value="daily">Days</option>
                          <option value="weekly">Weeks</option>
                          <option value="monthly">Months</option>
                          <option value="yearly">Years</option>
                        </select>
                      </div>
                    </div>

                    {/* Weekly Days of Week Selector */}
                    {recurrence.frequency === 'weekly' && (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                          On days of week
                        </label>
                        <div className="grid grid-cols-7 gap-1">
                          {WEEKDAY_BUTTONS.map(({ day, short }) => {
                            const active = (
                              recurrence.daysOfWeek || [defaultWeekday]
                            ).includes(day);
                            return (
                              <button
                                key={day}
                                type="button"
                                onClick={() => toggleCustomDayOfWeek(day)}
                                className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors ${
                                  active
                                    ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {short}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Monthly Rule Selector: Day of month vs Nth weekday */}
                    {recurrence.frequency === 'monthly' && (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setMonthlyMode('dayOfMonth');
                              updateCustomRecurrence({
                                dayOfMonth:
                                  recurrence.dayOfMonth ?? defaultDayOfMonth,
                                nthWeekday: null,
                              });
                            }}
                            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium ${
                              monthlyMode === 'dayOfMonth'
                                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Day of month
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMonthlyMode('nthWeekday');
                              updateCustomRecurrence({
                                dayOfMonth: null,
                                nthWeekday: recurrence.nthWeekday || {
                                  n: 1,
                                  weekday: defaultWeekday,
                                },
                              });
                            }}
                            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium ${
                              monthlyMode === 'nthWeekday'
                                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Nth weekday (e.g., First Monday)
                          </button>
                        </div>

                        {monthlyMode === 'dayOfMonth' ? (
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Day of month (1–31; shorter months fall on last day)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={31}
                              value={recurrence.dayOfMonth ?? defaultDayOfMonth}
                              onChange={(e) =>
                                updateCustomRecurrence({
                                  dayOfMonth: Math.min(
                                    31,
                                    Math.max(1, Number(e.target.value) || 1)
                                  ),
                                  nthWeekday: null,
                                })
                              }
                              className="w-28 min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                            />
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2.5">
                            <select
                              value={recurrence.nthWeekday?.n ?? 1}
                              onChange={(e) =>
                                updateCustomRecurrence({
                                  dayOfMonth: null,
                                  nthWeekday: {
                                    n: Number(e.target.value),
                                    weekday:
                                      recurrence.nthWeekday?.weekday ??
                                      defaultWeekday,
                                  },
                                })
                              }
                              aria-label="Ordinal week"
                              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                            >
                              <option value={1}>First</option>
                              <option value={2}>Second</option>
                              <option value={3}>Third</option>
                              <option value={4}>Fourth</option>
                              <option value={-1}>Last</option>
                            </select>

                            <select
                              value={
                                recurrence.nthWeekday?.weekday ?? defaultWeekday
                              }
                              onChange={(e) =>
                                updateCustomRecurrence({
                                  dayOfMonth: null,
                                  nthWeekday: {
                                    n: recurrence.nthWeekday?.n ?? 1,
                                    weekday: Number(e.target.value),
                                  },
                                })
                              }
                              aria-label="Weekday"
                              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                            >
                              <option value={0}>Sunday</option>
                              <option value={1}>Monday</option>
                              <option value={2}>Tuesday</option>
                              <option value={3}>Wednesday</option>
                              <option value={4}>Thursday</option>
                              <option value={5}>Friday</option>
                              <option value={6}>Saturday</option>
                            </select>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Schedule Basis: Fixed vs After Completion */}
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Schedule basis
                      </label>
                      <select
                        value={recurrence.basis}
                        onChange={(e) =>
                          updateCustomRecurrence({
                            basis: e.target.value as RecurrenceBasis,
                          })
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="fixed">
                          Fixed schedule (from original due date)
                        </option>
                        <option value="afterCompletion">
                          After completion (count from completion date)
                        </option>
                      </select>
                    </div>

                    {/* End Condition: Never, On Date, After Count */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Ends
                        </label>
                        <select
                          value={recurrence.endType}
                          onChange={(e) => {
                            const nextEnd = e.target.value as RecurrenceEndType;
                            updateCustomRecurrence({
                              endType: nextEnd,
                              endDate:
                                nextEnd === 'onDate'
                                  ? recurrence.endDate || todayStr
                                  : null,
                              endCount:
                                nextEnd === 'afterCount'
                                  ? recurrence.endCount || 5
                                  : null,
                            });
                          }}
                          className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                        >
                          <option value="never">Never</option>
                          <option value="onDate">On date</option>
                          <option value="afterCount">
                            After number of occurrences
                          </option>
                        </select>
                      </div>

                      {recurrence.endType === 'onDate' && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                            End date
                          </label>
                          <input
                            type="date"
                            value={recurrence.endDate || todayStr}
                            onChange={(e) =>
                              updateCustomRecurrence({
                                endDate: e.target.value || null,
                              })
                            }
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      )}

                      {recurrence.endType === 'afterCount' && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Occurrences
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={10000}
                            value={recurrence.endCount ?? 5}
                            onChange={(e) =>
                              updateCustomRecurrence({
                                endCount: Math.max(
                                  1,
                                  Number(e.target.value) || 1
                                ),
                              })
                            }
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </form>

          {/* Edit Scope Prompt for Recurring Series */}
          {confirmEditScopeOpen && (
            <div className="rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 p-4 space-y-3">
              <div>
                <h4 className="text-sm font-semibold text-sky-900 dark:text-sky-200">
                  Update recurring task
                </h4>
                <p className="mt-0.5 text-xs text-sky-700 dark:text-sky-300">
                  Do you want to apply these changes to this task only, or this and all future tasks in the series?
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmEditScopeOpen(false)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => performSaveWithScope('this_only')}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100/50"
                >
                  This task only
                </button>
                <button
                  type="button"
                  onClick={() => performSaveWithScope('this_and_future')}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700"
                >
                  This and all future tasks
                </button>
              </div>
            </div>
          )}

          {/* Subtasks Section (Top-level tasks only) */}
          {!isSubtask && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Subtasks
                </h3>
                {progress && progress.total > 0 && (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    {progress.label}
                  </span>
                )}
              </div>

              {progress && progress.total > 0 && (
                <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-600 dark:bg-sky-400 transition-all duration-200"
                    style={{
                      width: `${Math.round(
                        (progress.done / progress.total) * 100
                      )}%`,
                    }}
                  />
                </div>
              )}

              {subtasks.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No subtasks yet. Break this task down into smaller steps below.
                </p>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {subtasks.map((sub, idx) => {
                    const subDone = sub.status === 'done';
                    return (
                      <div
                        key={sub.id}
                        draggable
                        onDragStart={() => setDraggedSubtaskId(sub.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleSubtaskDrop(sub.id)}
                        className={`flex items-center gap-2 px-3 py-2 bg-white dark:bg-slate-900 transition-colors ${
                          draggedSubtaskId === sub.id ? 'opacity-50' : ''
                        }`}
                      >
                        <span
                          className="cursor-grab text-slate-300 dark:text-slate-600 hover:text-slate-500 shrink-0"
                          title="Drag to reorder"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>

                        <button
                          type="button"
                          onClick={() => onToggleStatus(sub)}
                          aria-label={
                            subDone
                              ? `Mark subtask "${sub.title}" as open`
                              : `Mark subtask "${sub.title}" as done`
                          }
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
                        >
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border ${
                              subDone
                                ? 'bg-slate-900 border-slate-900 text-white dark:bg-sky-500 dark:border-sky-500 dark:text-slate-950'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {subDone && (
                              <Check className="w-3 h-3 stroke-[2.5]" />
                            )}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onSelectTask(sub)}
                          className="flex-1 min-w-0 text-left py-1"
                        >
                          <div
                            className={`text-sm font-medium truncate ${
                              subDone
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {sub.title}
                          </div>
                          {(sub.dueDate || sub.priority !== 'none') && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {sub.dueDate ? `Due ${sub.dueDate}` : ''}
                              {sub.dueDate && sub.priority !== 'none'
                                ? ' · '
                                : ''}
                              {sub.priority !== 'none'
                                ? `${sub.priority} priority`
                                : ''}
                            </div>
                          )}
                        </button>

                        <div className="flex items-center shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveSubtask(idx, -1)}
                            aria-label="Move subtask up"
                            className="min-h-[36px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === subtasks.length - 1}
                            onClick={() => handleMoveSubtask(idx, 1)}
                            aria-label="Move subtask down"
                            className="min-h-[36px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add Subtask Form */}
              <form
                onSubmit={handleAddSubtask}
                className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5"
              >
                <input
                  type="text"
                  value={subtaskTitle}
                  onChange={(e) => setSubtaskTitle(e.target.value)}
                  placeholder="Add a subtask..."
                  maxLength={300}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={subtaskDueDate}
                      onChange={(e) => setSubtaskDueDate(e.target.value)}
                      aria-label="Subtask due date"
                      className="min-h-[38px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300"
                    />
                    <select
                      value={subtaskPriority}
                      onChange={(e) =>
                        setSubtaskPriority(e.target.value as TaskPriority)
                      }
                      aria-label="Subtask priority"
                      className="min-h-[38px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <option value="none">No priority</option>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={!subtaskTitle.trim()}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Subtask
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Delete Confirmation Banner (Handles both Recurring Scope and Parent Subtask Cascade) */}
          {confirmDeleteOpen && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                    {isExistingRecurringSeries
                      ? 'Delete recurring task?'
                      : `Delete task${
                          subtasks.length > 0
                            ? ` and ${subtasks.length} subtask${
                                subtasks.length === 1 ? '' : 's'
                              }`
                            : ''
                        }?`}
                  </h4>
                  <p className="mt-0.5 text-xs text-rose-700 dark:text-rose-300">
                    {isExistingRecurringSeries
                      ? `Choose whether to delete only this occurrence (and advance to the next scheduled occurrence) or delete this and all future tasks in the series.${
                          subtasks.length > 0
                            ? ` All ${subtasks.length} subtasks will also be deleted.`
                            : ''
                        }`
                      : subtasks.length > 0
                      ? `Deleting "${task.title}" will also permanently delete all ${subtasks.length} of its subtasks.`
                      : `Are you sure you want to permanently delete "${task.title}"?`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                {isExistingRecurringSeries ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleConfirmDeleteScope('this_only')}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100/50"
                    >
                      This task only
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleConfirmDeleteScope('this_and_future')
                      }
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                    >
                      This and all future tasks
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleConfirmDeleteScope('this_only')}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                  >
                    Confirm Delete
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sheet Footer */}
        <div className="px-4 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleDeleteInitiate}
            className="min-h-[44px] px-3.5 py-2 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="task-detail-form"
              disabled={!title.trim() || isSaving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
