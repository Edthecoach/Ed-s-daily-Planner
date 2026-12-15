import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FolderKanban,
  GripVertical,
  History,
  Inbox,
  ListChecks,
  Plus,
  Save,
  SkipForward,
  Star,
  Trash2,
  Users,
  FileText,
  CalendarPlus,
  Activity,
  Trophy,
  Wrench,
  Cake,
  HeartHandshake,
  BookOpen,
  Heart,
} from 'lucide-react';
import { CalendarEvent } from '../types/calendar';
import {
  SaveWeeklyReviewInput,
  WeeklyReview,
  WeeklyReviewPrioritySnapshot,
  WeeklyReviewReflections,
  WeeklyReviewStatsSnapshot,
  WeeklyReviewStepId,
  WEEKLY_REVIEW_STEP_ORDER,
} from '../types/modules';
import { Area, CreateTaskInput, Task, UserSettings } from '../types/planner';
import { Client, DEFAULT_COACHING_ATTENTION_DAYS, Session } from '../coaching/types';
import {
  formatHHMMShort,
  formatShortDate,
  getNextScheduledSessionForClient,
  getSessionsNeedingNotes,
  isClientNeedingAttention,
} from '../coaching/coachingUtils';
import { Project, StudyLog, WordLog } from '../projects/types';
import {
  computeProjectProgress,
  detectAreaProjectMode,
  formatMinutesCompact,
  getEffectiveNextAction,
  getWeeklyStudyGoalStatus,
  getWeeklyWritingGoalStatus,
  isProjectStalled,
} from '../projects/projectStats';
import {
  addCalendarDays,
  formatWeekBoundsLabel,
  getEventsAttendedInWeek,
  getMissedTasksInWeek,
  getNextWeekDayLoad,
  getTasksCompletedInWeek,
  getWeekBounds,
  groupCompletedByArea,
} from '../utils/weeklyReviewStats';
import { Workout } from '../fitness/types';
import { getNewPRsInDateRange } from '../fitness/fitnessStats';
import {
  FamilyDateRecord,
  MaintenanceItem,
  Person,
  Vehicle,
} from '../homeFamily/types';
import {
  buildUpcomingDatesTimeline,
  evaluateContactStatus,
  evaluateMaintenanceStatus,
} from '../homeFamily/homeFamilyStats';
import {
  DevotionLog,
  PREPARATION_STATUS_LABELS,
  PrayerCategory,
  PrayerRequest,
  Preparation,
  ServiceRole,
} from '../church/types';
import {
  addDaysYmd,
  calculateDevotionStreak,
  formatShortDateYmd,
  getPrepChecklistProgress,
  getUpcomingServingSchedule,
} from '../church/churchStats';
import { ReviewHistoryView } from './ReviewHistoryView';
import {
  DailyCheckinRecord,
  FocusSessionRecord,
} from '../services/productivitySyncRepository';

interface WeeklyReviewViewProps {
  tasks: Task[];
  areas: Area[];
  events: CalendarEvent[];
  projects: Project[];
  wordLogs?: WordLog[];
  studyLogs?: StudyLog[];
  userSettings?: UserSettings;
  reviews: WeeklyReview[];
  clients?: Client[];
  sessions?: Session[];
  workouts?: Workout[];
  maintenanceItems?: MaintenanceItem[];
  vehicles?: Vehicle[];
  people?: Person[];
  familyDates?: FamilyDateRecord[];
  preparations?: Preparation[];
  prayerRequests?: PrayerRequest[];
  serviceRoles?: ServiceRole[];
  devotionLogs?: DevotionLog[];
  focusSessions?: FocusSessionRecord[];
  dailyCheckins?: DailyCheckinRecord[];
  onQuickAddPrayer?: (areaId: string, title: string, category: PrayerCategory) => Promise<void>;
  coachingAttentionDays?: number;
  todayStr: string;
  timeZone: string;
  onToggleTaskStatus: (task: Task) => Promise<void>;
  onQuickAssignTask: (
    taskId: string,
    areaId: string | null,
    dueDate: string | null
  ) => Promise<void>;
  onMoveToSomeday: (task: Task) => Promise<void>;
  onRescheduleManyToDate: (taskIds: string[], dueDate: string) => Promise<void>;
  onCreateTask: (input: CreateTaskInput) => Promise<string | void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onSelectTask: (task: Task) => void;
  onSaveWeeklyReview: (input: SaveWeeklyReviewInput) => Promise<void>;
  onUpdateProjectNextAction?: (
    projectId: string,
    areaId: string,
    nextAction: string,
    dueDate: string
  ) => Promise<void>;
  onNavigateToday?: () => void;
  onNavigateArea?: (areaId: string) => void;
  onOpenCoachingSessionNotes?: (areaId: string, sessionId: string) => void;
  onOpenFitnessPlan?: (areaId: string) => void;
}

const STEP_META: { id: WeeklyReviewStepId; shortLabel: string; title: string }[] = [
  { id: 'look_back', shortLabel: 'Look back', title: 'Look back at your week' },
  { id: 'clear_misses', shortLabel: 'Misses', title: 'Clear the misses' },
  { id: 'process_inbox', shortLabel: 'Inbox', title: 'Process the Inbox' },
  { id: 'check_areas', shortLabel: 'Areas', title: 'Check each area' },
  { id: 'look_ahead', shortLabel: 'Look ahead', title: 'Look ahead to next week' },
  { id: 'choose_priorities', shortLabel: 'Priorities', title: 'Choose next week’s priorities' },
  { id: 'reflect', shortLabel: 'Reflect', title: 'Reflect' },
  { id: 'finish', shortLabel: 'Finish', title: 'Finish & save snapshot' },
];

export const WeeklyReviewView: React.FC<WeeklyReviewViewProps> = ({
  tasks,
  areas,
  events,
  projects,
  wordLogs = [],
  studyLogs = [],
  userSettings,
  reviews,
  clients = [],
  sessions = [],
  workouts = [],
  maintenanceItems = [],
  vehicles = [],
  people = [],
  familyDates = [],
  preparations = [],
  prayerRequests = [],
  serviceRoles = [],
  devotionLogs = [],
  focusSessions = [],
  dailyCheckins = [],
  onQuickAddPrayer,
  coachingAttentionDays = DEFAULT_COACHING_ATTENTION_DAYS,
  todayStr,
  timeZone,
  onToggleTaskStatus,
  onQuickAssignTask,
  onMoveToSomeday,
  onRescheduleManyToDate,
  onCreateTask,
  onDeleteTask,
  onSelectTask,
  onSaveWeeklyReview,
  onUpdateProjectNextAction,
  onNavigateToday,
  onNavigateArea,
  onOpenCoachingSessionNotes,
  onOpenFitnessPlan,
}) => {
  const [subTab, setSubTab] = useState<'guided' | 'history'>('guided');
  const [weekOffset, setWeekOffset] = useState<0 | -1>(0);

  const currentBounds = useMemo(() => getWeekBounds(todayStr, 0), [todayStr]);
  const selectedBounds = useMemo(
    () => getWeekBounds(todayStr, weekOffset),
    [todayStr, weekOffset]
  );

  const existingReview = useMemo(
    () => reviews.find((r) => r.weekStart === selectedBounds.weekStart) ?? null,
    [reviews, selectedBounds.weekStart]
  );

  const [currentStepIdx, setCurrentStepIdx] = useState<number>(0);
  const [completedSteps, setCompletedSteps] = useState<WeeklyReviewStepId[]>([]);
  const [priorities, setPriorities] = useState<string[]>([]);
  const [reflections, setReflections] = useState<WeeklyReviewReflections>({
    wentWell: '',
    didntGoWell: '',
    nextWeekFocus: '',
  });
  const [areaNotes, setAreaNotes] = useState<Record<string, string>>({});
  const [missesClearedCount, setMissesClearedCount] = useState<number>(0);
  const [inboxClearedCount, setInboxClearedCount] = useState<number>(0);

  // Per-step interactive state
  const [reschedulePickTaskId, setReschedulePickTaskId] = useState<string | null>(null);
  const [rescheduleCustomDate, setRescheduleCustomDate] = useState<string>('');
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [confirmRescheduleAll, setConfirmRescheduleAll] = useState<boolean>(false);

  // Inbox drafts (areaId / dueDate per task)
  const [inboxDrafts, setInboxDrafts] = useState<
    Record<string, { areaId: string; dueDate: string }>
  >({});

  // Check each area index + next action input + project quick-add
  const [areaWalkIndex, setAreaWalkIndex] = useState<number>(0);
  const [nextActionTitle, setNextActionTitle] = useState<string>('');
  const [nextActionDueDate, setNextActionDueDate] = useState<string>('');
  const [projectQuickAddId, setProjectQuickAddId] = useState<string | null>(null);
  const [projectQuickTaskTitle, setProjectQuickTaskTitle] = useState<string>('');

  // Look ahead drag-and-drop state
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  // Choose priorities state
  const [prioritySearch, setPrioritySearch] = useState<string>('');
  const [newPriorityTitle, setNewPriorityTitle] = useState<string>('');
  const [newPriorityAreaId, setNewPriorityAreaId] = useState<string>('');

  // Save state feedback
  const [saving, setSaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  // Hydrate form state when switching week or when a saved review first loads
  useEffect(() => {
    if (existingReview) {
      setCurrentStepIdx(
        existingReview.status === 'complete' ? 7 : existingReview.currentStep
      );
      setCompletedSteps(existingReview.completedSteps);
      setPriorities(existingReview.priorities);
      setReflections(existingReview.reflections);
      setAreaNotes(existingReview.areaNotes);
      setMissesClearedCount(existingReview.stats.missesClearedCount);
      setInboxClearedCount(existingReview.stats.inboxClearedCount);
    } else {
      setCurrentStepIdx(0);
      setCompletedSteps([]);
      setPriorities([]);
      setReflections({ wentWell: '', didntGoWell: '', nextWeekFocus: '' });
      setAreaNotes({});
      setMissesClearedCount(0);
      setInboxClearedCount(0);
    }
    setAreaWalkIndex(0);
    setConfirmRescheduleAll(false);
    setConfirmDeleteTaskId(null);
    setReschedulePickTaskId(null);
  }, [existingReview?.id, selectedBounds.weekStart]);

  const activeAreas = useMemo(
    () =>
      areas
        .filter((a) => !a.archived)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [areas]
  );

  const areaById = useMemo(() => {
    const map = new Map<string, Area>();
    for (const a of areas) map.set(a.id, a);
    return map;
  }, [areas]);

  const tomorrowStr = useMemo(() => addCalendarDays(todayStr, 1), [todayStr]);

  // Step 1: Look back calculations
  const completedInWeek = useMemo(
    () =>
      getTasksCompletedInWeek(
        tasks,
        selectedBounds.weekStart,
        selectedBounds.weekEnd,
        timeZone
      ),
    [tasks, selectedBounds.weekStart, selectedBounds.weekEnd, timeZone]
  );

  const completedByArea = useMemo(
    () => groupCompletedByArea(completedInWeek, areas),
    [completedInWeek, areas]
  );

  const eventsAttended = useMemo(
    () =>
      getEventsAttendedInWeek(
        events,
        selectedBounds.weekStart,
        selectedBounds.weekEnd,
        timeZone
      ),
    [events, selectedBounds.weekStart, selectedBounds.weekEnd, timeZone]
  );

  // Step 2: Misses calculations (cap current week at todayStr so Sat/Sun aren't flagged on Friday)
  const missedTasks = useMemo(
    () =>
      getMissedTasksInWeek(
        tasks,
        selectedBounds.weekStart,
        selectedBounds.weekEnd,
        weekOffset === 0 ? todayStr : undefined
      ),
    [tasks, selectedBounds.weekStart, selectedBounds.weekEnd, weekOffset, todayStr]
  );

  // Step 3: Inbox tasks
  const inboxTasks = useMemo(
    () =>
      tasks
        .filter(
          (t) => t.parentId === null && t.status === 'open' && t.areaId === null
        )
        .sort((a, b) => a.position - b.position),
    [tasks]
  );

  // Step 4: Active area walk
  const safeAreaIdx = Math.min(
    areaWalkIndex,
    Math.max(0, activeAreas.length - 1)
  );
  const currentArea = activeAreas[safeAreaIdx] ?? null;

  const currentAreaTasks = useMemo(() => {
    if (!currentArea) return { open: [], overdue: [], noDate: [] };
    const open = tasks.filter(
      (t) =>
        t.parentId === null &&
        t.status === 'open' &&
        t.areaId === currentArea.id
    );
    const overdue = open.filter((t) => t.dueDate && t.dueDate < todayStr);
    const noDate = open.filter((t) => !t.dueDate);
    return { open, overdue, noDate };
  }, [tasks, currentArea, todayStr]);

  const projectStallDays = userSettings?.projectStallDays ?? 14;

  const evaluateAreaProjects = useMemo(() => {
    return (areaId: string) => {
      const areaProjects = projects.filter(
        (p) =>
          p.areaId === areaId &&
          !p.archived &&
          p.status !== 'done' &&
          p.status !== 'paused'
      );
      return areaProjects.map((project) => {
        const linkedOpenTasks = tasks.filter(
          (t) =>
            t.parentId === null &&
            t.status === 'open' &&
            t.projectId === project.id
        );
        const progress = computeProjectProgress(project, tasks);
        const stalledByInactivity = isProjectStalled(
          project,
          tasks,
          todayStr,
          projectStallDays
        );
        const isStalled = linkedOpenTasks.length === 0 || stalledByInactivity;
        const stallReason =
          linkedOpenTasks.length === 0
            ? 'No open tasks'
            : `No completed task in ${projectStallDays}d`;

        const wordsThisWeek = wordLogs
          .filter(
            (l) =>
              l.projectId === project.id &&
              l.date >= selectedBounds.weekStart &&
              l.date <= selectedBounds.weekEnd
          )
          .reduce((sum, l) => sum + l.words, 0);

        const studyMinutesThisWeek = studyLogs
          .filter(
            (l) =>
              l.projectId === project.id &&
              l.date >= selectedBounds.weekStart &&
              l.date <= selectedBounds.weekEnd
          )
          .reduce((sum, l) => sum + l.minutes, 0);

        const nextAction = getEffectiveNextAction(project, tasks);

        return {
          project,
          openTasksCount: linkedOpenTasks.length,
          progress,
          isStalled,
          stallReason,
          wordsThisWeek,
          studyMinutesThisWeek,
          nextAction,
        };
      });
    };
  }, [
    projects,
    tasks,
    todayStr,
    projectStallDays,
    wordLogs,
    studyLogs,
    selectedBounds.weekStart,
    selectedBounds.weekEnd,
  ]);

  const currentAreaProjectStatuses = useMemo(() => {
    if (!currentArea || currentArea.type !== 'projects') return [];
    return evaluateAreaProjects(currentArea.id);
  }, [currentArea, evaluateAreaProjects]);

  const totalStalledProjects = useMemo(() => {
    return activeAreas
      .filter((a) => a.type === 'projects')
      .reduce((sum, a) => {
        const statuses = evaluateAreaProjects(a.id);
        return sum + statuses.filter((s) => s.isStalled).length;
      }, 0);
  }, [activeAreas, evaluateAreaProjects]);

  // Step 5: Look ahead day loads for next week (Mon–Sun)
  const nextWeekDays = useMemo(
    () =>
      getNextWeekDayLoad(
        tasks,
        events,
        selectedBounds.nextWeekStart,
        timeZone
      ),
    [tasks, events, selectedBounds.nextWeekStart, timeZone]
  );

  const overloadedDaysCount = useMemo(
    () => nextWeekDays.filter((d) => d.isOverloaded).length,
    [nextWeekDays]
  );

  // Step 6: Candidate open tasks for next week's priorities
  const openTopLevelTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.parentId === null && t.status === 'open')
        .sort((a, b) => {
          const aNext =
            a.dueDate &&
            a.dueDate >= selectedBounds.nextWeekStart &&
            a.dueDate <= selectedBounds.nextWeekEnd
              ? 0
              : 1;
          const bNext =
            b.dueDate &&
            b.dueDate >= selectedBounds.nextWeekStart &&
            b.dueDate <= selectedBounds.nextWeekEnd
              ? 0
              : 1;
          if (aNext !== bNext) return aNext - bNext;
          return (a.dueDate ?? '9999-99-99').localeCompare(
            b.dueDate ?? '9999-99-99'
          );
        }),
    [tasks, selectedBounds.nextWeekStart, selectedBounds.nextWeekEnd]
  );

  const filteredPriorityCandidates = useMemo(() => {
    const q = prioritySearch.trim().toLowerCase();
    return openTopLevelTasks
      .filter((t) => !priorities.includes(t.id))
      .filter((t) => (!q ? true : t.title.toLowerCase().includes(q)))
      .slice(0, 24);
  }, [openTopLevelTasks, priorities, prioritySearch]);

  const selectedPriorityTasks = useMemo(() => {
    return priorities
      .map((id) => tasks.find((t) => t.id === id))
      .filter((t): t is Task => Boolean(t));
  }, [priorities, tasks]);

  const buildCurrentStatsSnapshot = (): WeeklyReviewStatsSnapshot => ({
    tasksCompletedTotal: completedByArea.total,
    completedByArea: completedByArea.byArea.map(({ barPercent: _bp, ...rest }) => rest),
    eventsAttendedCount: eventsAttended.length,
    missesCount: missedTasks.length,
    missesClearedCount,
    inboxRemainingCount: inboxTasks.length,
    inboxClearedCount,
    overloadedDaysCount,
    stalledProjectsCount: totalStalledProjects,
  });

  const buildPrioritySnapshots = (ids: string[]): WeeklyReviewPrioritySnapshot[] =>
    ids
      .map((id) => {
        const task = tasks.find((t) => t.id === id);
        if (!task) return null;
        const area = task.areaId ? areaById.get(task.areaId) : null;
        return {
          id: task.id,
          title: task.title,
          areaName: area?.name ?? null,
          dueDate: task.dueDate,
        };
      })
      .filter((x): x is WeeklyReviewPrioritySnapshot => x !== null);

  const persistProgress = async (opts?: {
    nextStepIdx?: number;
    nextCompletedSteps?: WeeklyReviewStepId[];
    nextPriorities?: string[];
    markComplete?: boolean;
    toastText?: string;
  }) => {
    const stepToSave = opts?.nextStepIdx ?? currentStepIdx;
    const stepsToSave = opts?.nextCompletedSteps ?? completedSteps;
    const prioritiesToSave = opts?.nextPriorities ?? priorities;
    const markComplete = Boolean(opts?.markComplete);

    setSaving(true);
    try {
      await onSaveWeeklyReview({
        weekStart: selectedBounds.weekStart,
        status:
          markComplete || existingReview?.status === 'complete'
            ? 'complete'
            : 'in-progress',
        currentStep: stepToSave,
        completedSteps: stepsToSave,
        stats: buildCurrentStatsSnapshot(),
        priorities: prioritiesToSave,
        prioritySnapshots: buildPrioritySnapshots(prioritiesToSave),
        reflections,
        areaNotes,
        markComplete,
      });
      if (opts?.toastText) {
        setSaveMessage(opts.toastText);
        window.setTimeout(() => setSaveMessage(null), 2600);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleGoToStep = async (targetIdx: number, markCurrentDone = false) => {
    const clamped = Math.min(STEP_META.length - 1, Math.max(0, targetIdx));
    const currentId = STEP_META[currentStepIdx].id;
    const nextCompleted = markCurrentDone
      ? Array.from(new Set([...completedSteps, currentId]))
      : completedSteps;
    setCompletedSteps(nextCompleted);
    setCurrentStepIdx(clamped);
    await persistProgress({
      nextStepIdx: clamped,
      nextCompletedSteps: nextCompleted,
    });
  };

  const handleCompleteReview = async () => {
    const allSteps = [...WEEKLY_REVIEW_STEP_ORDER];
    setCompletedSteps(allSteps);
    await persistProgress({
      nextStepIdx: 7,
      nextCompletedSteps: allSteps,
      markComplete: true,
      toastText: 'Weekly review completed and saved to History.',
    });
  };

  // Step 2 Misses handlers
  const handleMissDone = async (task: Task) => {
    await onToggleTaskStatus(task);
    setMissesClearedCount((n) => n + 1);
  };

  const handleMissReschedule = async (task: Task, dateStr: string) => {
    await onQuickAssignTask(task.id, task.areaId, dateStr);
    setReschedulePickTaskId(null);
    setMissesClearedCount((n) => n + 1);
  };

  const handleMissSomeday = async (task: Task) => {
    await onMoveToSomeday(task);
    setMissesClearedCount((n) => n + 1);
  };

  const handleMissDelete = async (taskId: string) => {
    await onDeleteTask(taskId);
    setConfirmDeleteTaskId(null);
    setMissesClearedCount((n) => n + 1);
  };

  const handleRescheduleAllMisses = async () => {
    const ids = missedTasks.map((t) => t.id);
    if (ids.length === 0) return;
    await onRescheduleManyToDate(ids, selectedBounds.nextWeekStart);
    setConfirmRescheduleAll(false);
    setMissesClearedCount((n) => n + ids.length);
  };

  // Step 3 Inbox handlers
  const handleApplyInboxItem = async (task: Task) => {
    const draft = inboxDrafts[task.id] ?? {
      areaId: '',
      dueDate: task.dueDate ?? '',
    };
    if (!draft.areaId && !draft.dueDate) return;
    await onQuickAssignTask(
      task.id,
      draft.areaId || null,
      draft.dueDate || null
    );
    if (draft.areaId) {
      setInboxClearedCount((n) => n + 1);
    }
  };

  const handleDeleteInboxItem = async (taskId: string) => {
    await onDeleteTask(taskId);
    setConfirmDeleteTaskId(null);
    setInboxClearedCount((n) => n + 1);
  };

  // Step 4 Area handlers
  const handleAddAreaNextAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentArea || !nextActionTitle.trim()) return;
    await onCreateTask({
      title: nextActionTitle.trim(),
      areaId: currentArea.id,
      dueDate: nextActionDueDate || selectedBounds.nextWeekStart,
    });
    setNextActionTitle('');
    setNextActionDueDate('');
  };

  const handleAddProjectTask = async (project: Project) => {
    const raw = projectQuickTaskTitle.trim();
    if (!raw) return;
    if (onUpdateProjectNextAction) {
      await onUpdateProjectNextAction(
        project.id,
        project.areaId,
        raw,
        selectedBounds.nextWeekStart
      );
    } else {
      await onCreateTask({
        title: raw,
        areaId: project.areaId,
        projectId: project.id,
        dueDate: selectedBounds.nextWeekStart,
      });
    }
    setProjectQuickTaskTitle('');
    setProjectQuickAddId(null);
  };

  // Step 5 Look ahead drag & move handlers
  const handleMoveTaskToDay = async (taskId: string, targetDateStr: string) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.dueDate === targetDateStr) return;
    await onQuickAssignTask(task.id, task.areaId, targetDateStr);
  };

  // Step 6 Priorities handlers
  const handleTogglePriority = (taskId: string) => {
    if (priorities.includes(taskId)) {
      setPriorities((prev) => prev.filter((id) => id !== taskId));
    } else if (priorities.length < 3) {
      setPriorities((prev) => [...prev, taskId]);
    }
  };

  const handleCreatePriorityTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPriorityTitle.trim() || priorities.length >= 3) return;
    const createdId = await onCreateTask({
      title: newPriorityTitle.trim(),
      areaId: newPriorityAreaId || null,
      dueDate: selectedBounds.nextWeekStart,
      priority: 'high',
    });
    if (typeof createdId === 'string' && createdId) {
      setPriorities((prev) =>
        prev.length < 3 && !prev.includes(createdId)
          ? [...prev, createdId]
          : prev
      );
    }
    setNewPriorityTitle('');
  };

  const completedReviewsCount = useMemo(
    () => reviews.filter((r) => r.status === 'complete').length,
    [reviews]
  );

  const weekFocusSummary = useMemo(() => {
    const inWeek = focusSessions.filter(
      (s) =>
        s.date >= selectedBounds.weekStart && s.date <= selectedBounds.weekEnd
    );
    const totalMinutes = inWeek.reduce(
      (sum, s) => sum + (s.durationMinutes || 0),
      0
    );
    const distinctDays = new Set(inWeek.map((s) => s.date)).size;
    return {
      sessionCount: inWeek.length,
      totalMinutes,
      distinctDays,
    };
  }, [focusSessions, selectedBounds.weekStart, selectedBounds.weekEnd]);

  const weekEveningCheckins = useMemo(
    () =>
      dailyCheckins.filter(
        (c) =>
          c.date >= selectedBounds.weekStart && c.date <= selectedBounds.weekEnd
      ),
    [dailyCheckins, selectedBounds.weekStart, selectedBounds.weekEnd]
  );

  const progressPercent = Math.round(
    ((currentStepIdx + 1) / STEP_META.length) * 100
  );
  const currentStepMeta = STEP_META[currentStepIdx];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Weekly Review
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Close out the week, clear loose ends, and set your top 3 priorities for next week.
          </p>
        </div>

        {/* Guided vs History Toggle */}
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('guided')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'guided'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Guided Review</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'history'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History</span>
            {completedReviewsCount > 0 && (
              <span className="text-[11px] text-slate-400 tabular-nums">
                ({completedReviewsCount})
              </span>
            )}
          </button>
        </div>
      </header>

      {subTab === 'history' ? (
        <ReviewHistoryView
          reviews={reviews}
          tasks={tasks}
          areas={areas}
          currentWeekStart={currentBounds.weekStart}
          timeZone={timeZone}
        />
      ) : (
        <div className="space-y-6">
          {/* Week Switcher + Save & Resume Later */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
                <button
                  type="button"
                  onClick={() => setWeekOffset(0)}
                  className={`min-h-[32px] px-3 rounded-lg text-xs font-medium transition-colors ${
                    weekOffset === 0
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  This Week
                </button>
                <button
                  type="button"
                  onClick={() => setWeekOffset(-1)}
                  className={`min-h-[32px] px-3 rounded-lg text-xs font-medium transition-colors ${
                    weekOffset === -1
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Last Week
                </button>
              </div>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                {formatWeekBoundsLabel(selectedBounds.weekStart)} (Mon–Sun)
              </span>
              {existingReview?.status === 'complete' && (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Completed
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void persistProgress({
                  toastText: 'Progress saved. You can resume anytime.',
                })
              }
              className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 self-start sm:self-auto disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save & Resume Later'}</span>
            </button>
          </div>

          {saveMessage && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              {saveMessage}
            </div>
          )}

          {/* Progress Bar & Step Strip */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Step {currentStepIdx + 1} of {STEP_META.length} ·{' '}
                {currentStepMeta.title}
              </span>
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                {progressPercent}%
              </span>
            </div>

            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-sky-600 dark:bg-sky-500 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {STEP_META.map((step, idx) => {
                const isActive = idx === currentStepIdx;
                const isDone = completedSteps.includes(step.id);
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => void handleGoToStep(idx, false)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                      isActive
                        ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                        : isDone
                        ? 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        : 'text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="tabular-nums text-[11px]">
                      {isDone && !isActive ? (
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        `${idx + 1}.`
                      )}
                    </span>
                    <span>{step.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Step Surface */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5 sm:p-6">
            {/* ============================================================ */}
            {/* STEP 1: LOOK BACK                                            */}
            {/* ============================================================ */}
            {currentStepMeta.id === 'look_back' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                      Look back
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      What you completed and attended during{' '}
                      {formatWeekBoundsLabel(selectedBounds.weekStart)}.
                    </p>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {completedByArea.total}{' '}
                    {completedByArea.total === 1 ? 'task' : 'tasks'} completed ·{' '}
                    {eventsAttended.length}{' '}
                    {eventsAttended.length === 1 ? 'event' : 'events'}
                  </div>
                </div>

                {/* Completed by Area */}
                <div className="space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Completed tasks by area
                  </div>
                  {completedByArea.byArea.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400 py-3">
                      No tasks were marked complete during this week yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {completedByArea.byArea.map((row) => (
                        <div
                          key={row.areaId ?? 'unassigned'}
                          className="space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-sm">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: row.color }}
                              />
                              <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                {row.areaName}
                              </span>
                            </div>
                            <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                              {row.count}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${Math.max(5, row.barPercent)}%`,
                                backgroundColor: row.color,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Events Attended (Summary only, no detail) */}
                <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Calendar events attended
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {eventsAttended.length} total
                    </span>
                  </div>
                  {eventsAttended.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No synced calendar events in this week.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {eventsAttended.map((ev) => (
                        <li
                          key={ev.id}
                          className="py-2 flex items-center justify-between gap-3 text-sm"
                        >
                          <span className="text-slate-800 dark:text-slate-200 truncate">
                            {ev.title}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                            {ev.dateStr} · {ev.startTimeLabel}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Deep Focus & Evening Shutdown Summary */}
                {(weekFocusSummary.sessionCount > 0 ||
                  weekEveningCheckins.length > 0) && (
                  <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Deep focus &amp; evening shutdowns
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatMinutesCompact(weekFocusSummary.totalMinutes)} focused ·{' '}
                        {weekFocusSummary.sessionCount}{' '}
                        {weekFocusSummary.sessionCount === 1
                          ? 'session'
                          : 'sessions'}
                        {weekEveningCheckins.length > 0
                          ? ` · ${weekEveningCheckins.length} ${
                              weekEveningCheckins.length === 1
                                ? 'shutdown'
                                : 'shutdowns'
                            }`
                          : ''}
                      </span>
                    </div>

                    {weekEveningCheckins.some((c) => c.wins.trim().length > 0) && (
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                        {weekEveningCheckins
                          .filter((c) => c.wins.trim().length > 0)
                          .slice(0, 7)
                          .map((c) => (
                            <li
                              key={c.id}
                              className="py-2 flex items-start justify-between gap-3 text-xs"
                            >
                              <span className="text-slate-700 dark:text-slate-200 leading-relaxed">
                                {c.wins}
                              </span>
                              <span className="text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                                {c.date}
                              </span>
                            </li>
                          ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ============================================================ */}
            {/* STEP 2: CLEAR THE MISSES                                     */}
            {/* ============================================================ */}
            {currentStepMeta.id === 'clear_misses' && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                      Clear the misses
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Open tasks due this week that weren&apos;t completed. Skipped recurring occurrences are excluded.
                    </p>
                  </div>

                  {missedTasks.length > 0 && !confirmRescheduleAll && (
                    <button
                      type="button"
                      onClick={() => setConfirmRescheduleAll(true)}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 self-start sm:self-auto"
                    >
                      Reschedule all to next week
                    </button>
                  )}
                </div>

                {confirmRescheduleAll && missedTasks.length > 0 && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                      Move all {missedTasks.length} missed{' '}
                      {missedTasks.length === 1 ? 'task' : 'tasks'} to Monday{' '}
                      {selectedBounds.nextWeekStart}?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmRescheduleAll(false)}
                        className="min-h-[32px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRescheduleAllMisses()}
                        className="min-h-[32px] px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium"
                      >
                        Confirm reschedule all
                      </button>
                    </div>
                  </div>
                )}

                {missedTasks.length === 0 ? (
                  <div className="py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      All misses cleared
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Nothing left unaddressed from this week.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {missedTasks.map((task) => {
                      const area = task.areaId
                        ? areaById.get(task.areaId)
                        : null;
                      const pickingDate = reschedulePickTaskId === task.id;
                      const deleting = confirmDeleteTaskId === task.id;

                      return (
                        <div key={task.id} className="py-3.5 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => onSelectTask(task)}
                              className="text-left min-w-0 flex-1 group"
                            >
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400">
                                {task.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                                {[area?.name ?? 'Inbox', task.dueDate]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </button>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleMissDone(task)}
                                className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 inline-flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Done
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleMissReschedule(task, tomorrowStr)
                                }
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                Tomorrow
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleMissReschedule(
                                    task,
                                    selectedBounds.nextWeekStart
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                Next Week
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteTaskId(null);
                                  setReschedulePickTaskId(
                                    pickingDate ? null : task.id
                                  );
                                  setRescheduleCustomDate(
                                    selectedBounds.nextWeekStart
                                  );
                                }}
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                              >
                                <Calendar className="w-3.5 h-3.5" />
                                Pick Date
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleMissSomeday(task)}
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                              >
                                <Archive className="w-3.5 h-3.5" />
                                Someday
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReschedulePickTaskId(null);
                                  setConfirmDeleteTaskId(
                                    deleting ? null : task.id
                                  );
                                }}
                                aria-label={`Delete ${task.title}`}
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {pickingDate && (
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="date"
                                value={rescheduleCustomDate}
                                onChange={(e) =>
                                  setRescheduleCustomDate(e.target.value)
                                }
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                disabled={!rescheduleCustomDate}
                                onClick={() =>
                                  void handleMissReschedule(
                                    task,
                                    rescheduleCustomDate
                                  )
                                }
                                className="min-h-[34px] px-3 rounded-lg bg-sky-600 text-white text-xs font-medium hover:bg-sky-700 disabled:opacity-50"
                              >
                                Apply Date
                              </button>
                            </div>
                          )}

                          {deleting && (
                            <div className="flex items-center justify-between gap-3 pt-1 text-xs">
                              <span className="text-rose-700 dark:text-rose-300">
                                Delete this task permanently?
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTaskId(null)}
                                  className="min-h-[30px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleMissDelete(task.id)}
                                  className="min-h-[30px] px-2.5 rounded-lg bg-rose-600 text-white font-medium"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ============================================================ */}
            {/* STEP 3: PROCESS THE INBOX                                    */}
            {/* ============================================================ */}
            {currentStepMeta.id === 'process_inbox' && (
              <div className="space-y-5">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                      Process the Inbox
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Assign an area and due date to each Inbox item, or delete what no longer matters. Goal: 0.
                    </p>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {inboxTasks.length} remaining
                  </div>
                </div>

                {inboxTasks.length === 0 ? (
                  <div className="py-8 text-center">
                    <Inbox className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Inbox zero reached
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Every captured item has a home.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {inboxTasks.map((task) => {
                      const draft = inboxDrafts[task.id] ?? {
                        areaId: '',
                        dueDate: task.dueDate ?? '',
                      };
                      const deleting = confirmDeleteTaskId === task.id;

                      return (
                        <div key={task.id} className="py-3.5 space-y-2.5">
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => onSelectTask(task)}
                              className="text-left min-w-0 flex-1 group"
                            >
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400">
                                {task.title}
                              </div>
                              {task.notes && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {task.notes}
                                </p>
                              )}
                            </button>

                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={draft.areaId}
                                onChange={(e) =>
                                  setInboxDrafts((prev) => ({
                                    ...prev,
                                    [task.id]: {
                                      ...draft,
                                      areaId: e.target.value,
                                    },
                                  }))
                                }
                                aria-label={`Assign area for ${task.title}`}
                                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                              >
                                <option value="">Choose area...</option>
                                {activeAreas.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.name}
                                  </option>
                                ))}
                              </select>

                              <input
                                type="date"
                                value={draft.dueDate}
                                onChange={(e) =>
                                  setInboxDrafts((prev) => ({
                                    ...prev,
                                    [task.id]: {
                                      ...draft,
                                      dueDate: e.target.value,
                                    },
                                  }))
                                }
                                aria-label={`Due date for ${task.title}`}
                                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                              />

                              <button
                                type="button"
                                disabled={!draft.areaId && !draft.dueDate}
                                onClick={() => void handleApplyInboxItem(task)}
                                className="min-h-[36px] px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 disabled:opacity-40"
                              >
                                Assign
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteTaskId(
                                    deleting ? null : task.id
                                  )
                                }
                                aria-label={`Delete ${task.title}`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {deleting && (
                            <div className="flex items-center justify-between gap-3 pt-1 text-xs">
                              <span className="text-rose-700 dark:text-rose-300">
                                Delete this Inbox item permanently?
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTaskId(null)}
                                  className="min-h-[30px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDeleteInboxItem(task.id)
                                  }
                                  className="min-h-[30px] px-2.5 rounded-lg bg-rose-600 text-white font-medium"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ============================================================ */}
            {/* STEP 4: CHECK EACH AREA                                      */}
            {/* ============================================================ */}
            {currentStepMeta.id === 'check_areas' && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                      Check each area
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Review one area at a time, add a next action, and spot stalled projects.
                    </p>
                  </div>

                  {activeAreas.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safeAreaIdx === 0}
                        onClick={() => setAreaWalkIndex((i) => Math.max(0, i - 1))}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-35"
                        aria-label="Previous area"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                        Area {safeAreaIdx + 1} of {activeAreas.length}
                      </span>
                      <button
                        type="button"
                        disabled={safeAreaIdx >= activeAreas.length - 1}
                        onClick={() =>
                          setAreaWalkIndex((i) =>
                            Math.min(activeAreas.length - 1, i + 1)
                          )
                        }
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-35"
                        aria-label="Next area"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Compact area jump strip */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {activeAreas.map((a, idx) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setAreaWalkIndex(idx)}
                      className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 border transition-colors ${
                        idx === safeAreaIdx
                          ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: a.color }}
                      />
                      <span>{a.name}</span>
                    </button>
                  ))}
                </div>

                {currentArea && (
                  <div className="space-y-5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: currentArea.color }}
                        />
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                          {currentArea.name}
                        </h3>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        {currentAreaTasks.open.length} open ·{' '}
                        <span
                          className={
                            currentAreaTasks.overdue.length > 0
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : ''
                          }
                        >
                          {currentAreaTasks.overdue.length} overdue
                        </span>{' '}
                        · {currentAreaTasks.noDate.length} without due date
                      </div>
                    </div>

                    {/* Projects list & weekly writing/study goals for projects-type areas */}
                    {currentArea.type === 'projects' && (() => {
                      const mode = detectAreaProjectMode(currentArea);
                      const writingGoalStatus =
                        mode === 'writing'
                          ? getWeeklyWritingGoalStatus(
                              wordLogs,
                              userSettings?.writingDailyWordGoal ?? 500,
                              userSettings?.writingRestDays ?? [],
                              selectedBounds.weekStart,
                              selectedBounds.weekEnd,
                              currentArea.id
                            )
                          : null;
                      const studyGoalStatus =
                        mode === 'learning'
                          ? getWeeklyStudyGoalStatus(
                              studyLogs,
                              userSettings?.learningWeeklyStudyGoalMinutes ?? 300,
                              selectedBounds.weekStart,
                              selectedBounds.weekEnd,
                              currentArea.id
                            )
                          : null;

                      return (
                        <div className="space-y-3">
                          {/* Weekly Writing / Study Goal Banner */}
                          {writingGoalStatus && (
                            <div
                              className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                                writingGoalStatus.met
                                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <span className="font-semibold">
                                Weekly writing goal:{' '}
                                {writingGoalStatus.met ? 'Met' : 'In progress'}
                              </span>
                              <span className="tabular-nums">
                                {writingGoalStatus.logged.toLocaleString()} /{' '}
                                {writingGoalStatus.goal.toLocaleString()} words (
                                {writingGoalStatus.activeDays}{' '}
                                {writingGoalStatus.activeDays === 1
                                  ? 'day'
                                  : 'days'}{' '}
                                written)
                              </span>
                            </div>
                          )}

                          {studyGoalStatus && (
                            <div
                              className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                                studyGoalStatus.met
                                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <span className="font-semibold">
                                Weekly study goal:{' '}
                                {studyGoalStatus.met ? 'Met' : 'In progress'}
                              </span>
                              <span className="tabular-nums">
                                {formatMinutesCompact(studyGoalStatus.logged)}{' '}
                                / {formatMinutesCompact(studyGoalStatus.goal)} (
                                {studyGoalStatus.percent}%)
                              </span>
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              <FolderKanban className="w-3.5 h-3.5" />
                              <span>Projects in {currentArea.name}</span>
                            </div>
                            {onNavigateArea && (
                              <button
                                type="button"
                                onClick={() => onNavigateArea(currentArea.id)}
                                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                              >
                                Open {currentArea.name}
                              </button>
                            )}
                          </div>

                          {currentAreaProjectStatuses.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              No active projects tracked in this area yet.
                            </p>
                          ) : (
                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                              {currentAreaProjectStatuses.map(
                                ({
                                  project,
                                  openTasksCount,
                                  progress,
                                  isStalled,
                                  stallReason,
                                  wordsThisWeek,
                                  studyMinutesThisWeek,
                                  nextAction,
                                }) => (
                                  <div
                                    key={project.id}
                                    className="px-3.5 py-3 space-y-2"
                                  >
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                          <span
                                            className="w-2 h-2 rounded-full shrink-0"
                                            style={{
                                              backgroundColor: project.color,
                                            }}
                                          />
                                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                            {project.title}
                                          </span>
                                          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                                            {progress.percent}%
                                          </span>
                                        </div>
                                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
                                          <span>
                                            {openTasksCount} open{' '}
                                            {openTasksCount === 1
                                              ? 'task'
                                              : 'tasks'}
                                          </span>
                                          {mode === 'writing' && (
                                            <>
                                              <span aria-hidden="true">·</span>
                                              <span>
                                                {wordsThisWeek.toLocaleString()}{' '}
                                                words this week
                                              </span>
                                            </>
                                          )}
                                          {mode === 'learning' && (
                                            <>
                                              <span aria-hidden="true">·</span>
                                              <span>
                                                {formatMinutesCompact(
                                                  studyMinutesThisWeek
                                                )}{' '}
                                                studied this week
                                              </span>
                                            </>
                                          )}
                                          {isStalled && (
                                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                              · Stalled ({stallReason})
                                            </span>
                                          )}
                                        </div>
                                        {nextAction && (
                                          <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 truncate">
                                            <span className="text-slate-400">
                                              Next action:{' '}
                                            </span>
                                            {nextAction.text}
                                          </div>
                                        )}
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setProjectQuickAddId(
                                            projectQuickAddId === project.id
                                              ? null
                                              : project.id
                                          );
                                          setProjectQuickTaskTitle(
                                            project.nextAction || ''
                                          );
                                        }}
                                        className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-medium shrink-0 self-start sm:self-auto ${
                                          isStalled
                                            ? 'border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                        }`}
                                      >
                                        {projectQuickAddId === project.id
                                          ? 'Cancel'
                                          : 'Set next action'}
                                      </button>
                                    </div>

                                    {projectQuickAddId === project.id && (
                                      <div className="flex items-center gap-2 pt-1">
                                        <input
                                          type="text"
                                          value={projectQuickTaskTitle}
                                          onChange={(e) =>
                                            setProjectQuickTaskTitle(
                                              e.target.value
                                            )
                                          }
                                          placeholder={`What is the next action for ${project.title}?`}
                                          className="flex-1 min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                                        />
                                        <button
                                          type="button"
                                          disabled={
                                            !projectQuickTaskTitle.trim()
                                          }
                                          onClick={() =>
                                            void handleAddProjectTask(project)
                                          }
                                          className="min-h-[34px] px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium disabled:opacity-40"
                                        >
                                          Save
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Coaching-specific check items for coaching-type areas */}
                    {currentArea.type === 'coaching' && (() => {
                      const areaClients = clients.filter(
                        (c) => c.areaId === currentArea.id && !c.archived
                      );
                      const areaSessions = sessions.filter(
                        (s) => s.areaId === currentArea.id
                      );
                      const activeClients = areaClients.filter(
                        (c) => c.status === 'active'
                      );
                      const attentionList = activeClients
                        .map((client) => ({
                          client,
                          info: isClientNeedingAttention(
                            client,
                            areaSessions,
                            todayStr,
                            coachingAttentionDays
                          ),
                        }))
                        .filter((item) => item.info.needsAttention);

                      const missingNotesList = getSessionsNeedingNotes(
                        areaSessions,
                        areaClients
                      );

                      const noNextSessionList = activeClients.filter(
                        (client) =>
                          !getNextScheduledSessionForClient(
                            client.id,
                            areaSessions,
                            todayStr
                          )
                      );

                      return (
                        <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-900/40">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                              <Users className="w-3.5 h-3.5" />
                              <span>Coaching check-in</span>
                            </div>
                            {onNavigateArea && (
                              <button
                                type="button"
                                onClick={() => onNavigateArea(currentArea.id)}
                                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                              >
                                Open {currentArea.name}
                              </button>
                            )}
                          </div>

                          {/* 1. Clients needing attention */}
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                              <span>
                                Clients needing attention (&gt;{coachingAttentionDays}d)
                              </span>
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                                {attentionList.length}
                              </span>
                            </div>
                            {attentionList.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                All active clients have been seen recently.
                              </p>
                            ) : (
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {attentionList.map(({ client, info }) => (
                                  <div
                                    key={client.id}
                                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                      {client.name}
                                    </span>
                                    <span className="text-amber-600 dark:text-amber-400 font-medium tabular-nums shrink-0">
                                      {info.reason}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* 2. Sessions without notes */}
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                              <span>Sessions without notes</span>
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                                {missingNotesList.length}
                              </span>
                            </div>
                            {missingNotesList.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                All past sessions have notes captured.
                              </p>
                            ) : (
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {missingNotesList.map(({ session, client }) => (
                                  <div
                                    key={session.id}
                                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-medium text-slate-800 dark:text-slate-100">
                                        {client.name}
                                      </span>
                                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                                        {' · '}
                                        {formatShortDate(session.date)}
                                        {session.startTime
                                          ? ` ${formatHHMMShort(session.startTime)}`
                                          : ''}
                                      </span>
                                    </div>
                                    {onOpenCoachingSessionNotes && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onOpenCoachingSessionNotes(
                                            currentArea.id,
                                            session.id
                                          )
                                        }
                                        className="min-h-[28px] px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                      >
                                        <FileText className="w-3 h-3" />
                                        Add notes
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* 3. Active clients with no next session scheduled */}
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                              <span>Active clients with no next session scheduled</span>
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                                {noNextSessionList.length}
                              </span>
                            </div>
                            {noNextSessionList.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Every active client has an upcoming session on the calendar.
                              </p>
                            ) : (
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {noNextSessionList.map((client) => (
                                  <div
                                    key={client.id}
                                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                      {client.name}
                                    </span>
                                    {onNavigateArea && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onNavigateArea(currentArea.id)
                                        }
                                        className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 shrink-0"
                                      >
                                        <CalendarPlus className="w-3 h-3" />
                                        Schedule
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Fitness-specific check-in for fitness-type areas */}
                    {currentArea.type === 'fitness' && (() => {
                      const areaWorkouts = workouts.filter(
                        (w) => w.areaId === currentArea.id
                      );
                      const weekWorkouts = areaWorkouts.filter(
                        (w) =>
                          w.date >= selectedBounds.weekStart &&
                          w.date <= selectedBounds.weekEnd
                      );
                      const workoutsGoal =
                        userSettings?.fitnessWeeklyWorkoutsGoal ?? 4;
                      const minutesGoal =
                        userSettings?.fitnessWeeklyMinutesGoal ?? 150;
                      const totalMinutes = weekWorkouts.reduce(
                        (sum, w) => sum + w.duration,
                        0
                      );
                      const newPRs = getNewPRsInDateRange(
                        areaWorkouts,
                        selectedBounds.weekStart,
                        selectedBounds.weekEnd
                      );
                      const weightUnit =
                        userSettings?.fitnessWeightUnit ?? 'lb';

                      return (
                        <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-900/40">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                              <Activity className="w-3.5 h-3.5" />
                              <span>Fitness weekly summary</span>
                            </div>
                            {onOpenFitnessPlan ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenFitnessPlan(currentArea.id)
                                }
                                className="min-h-[30px] px-3 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90"
                              >
                                Adjust next week&apos;s plan
                              </button>
                            ) : onNavigateArea ? (
                              <button
                                type="button"
                                onClick={() => onNavigateArea(currentArea.id)}
                                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                              >
                                Open {currentArea.name}
                              </button>
                            ) : null}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3 py-2.5">
                              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Workouts
                              </div>
                              <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                {weekWorkouts.length}
                                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                                  {' '}
                                  / {workoutsGoal} goal
                                </span>
                              </div>
                            </div>

                            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3 py-2.5">
                              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Active minutes
                              </div>
                              <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                {totalMinutes}
                                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                                  {' '}
                                  / {minutesGoal} min
                                </span>
                              </div>
                            </div>

                            <div className="col-span-2 sm:col-span-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3 py-2.5">
                              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                New strength PRs
                              </div>
                              <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                {newPRs.length}
                              </div>
                            </div>
                          </div>

                          {newPRs.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                                <Trophy className="w-3.5 h-3.5" />
                                <span>Personal records set this week</span>
                              </div>
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {newPRs.map((pr, idx) => (
                                  <div
                                    key={`${pr.exerciseName}-${pr.date}-${pr.metric}-${idx}`}
                                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                      {pr.exerciseName}
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                                      {pr.metric === 'reps'
                                        ? `${pr.value} reps`
                                        : pr.metric === 'e1rm'
                                        ? `Est. 1RM ${pr.value} ${weightUnit}`
                                        : `${pr.value} ${weightUnit}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Home-specific check-in for home-type areas */}
                    {currentArea.type === 'home' && (() => {
                      const areaMaint = maintenanceItems.filter(
                        (m) => m.areaId === currentArea.id && !m.archived
                      );
                      const vMap = new Map(
                        vehicles
                          .filter((v) => v.areaId === currentArea.id)
                          .map((v) => [v.id, v.mileage])
                      );
                      const evaluated = areaMaint.map((item) => ({
                        item,
                        status: evaluateMaintenanceStatus(item, todayStr, vMap),
                      }));
                      const overdueMaint = evaluated.filter(
                        (e) => e.status.group === 'overdue'
                      );
                      const dueSoonMaint = evaluated.filter(
                        (e) => e.status.group === 'due_soon'
                      );
                      const houseProjects = projects.filter(
                        (p) =>
                          p.areaId === currentArea.id &&
                          !p.archived &&
                          p.status !== 'done'
                      );

                      return (
                        <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-900/40">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                              <Wrench className="w-3.5 h-3.5" />
                              <span>Home maintenance &amp; house projects</span>
                            </div>
                            {onNavigateArea && (
                              <button
                                type="button"
                                onClick={() => onNavigateArea(currentArea.id)}
                                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                              >
                                Open {currentArea.name}
                              </button>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                              <span>Overdue maintenance</span>
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                                {overdueMaint.length} overdue · {dueSoonMaint.length} due soon
                              </span>
                            </div>
                            {overdueMaint.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                No overdue home maintenance items.
                              </p>
                            ) : (
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {overdueMaint.map(({ item, status }) => (
                                  <div
                                    key={item.id}
                                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                      {item.title}
                                    </span>
                                    <span className="text-rose-600 dark:text-rose-400 font-medium tabular-nums shrink-0">
                                      {status.dueByMileage &&
                                      status.milesRemaining !== null &&
                                      status.milesRemaining <= 0
                                        ? 'Mileage due'
                                        : status.daysUntilDue !== null
                                        ? `Overdue by ${Math.abs(status.daysUntilDue)}d`
                                        : 'Overdue'}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {houseProjects.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                                <span>Active house projects</span>
                                <span className="tabular-nums text-slate-500 dark:text-slate-400">
                                  {houseProjects.length}
                                </span>
                              </div>
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {houseProjects.map((proj) => {
                                  const openCount = tasks.filter(
                                    (t) =>
                                      t.parentId === null &&
                                      t.status === 'open' &&
                                      t.projectId === proj.id
                                  ).length;
                                  return (
                                    <div
                                      key={proj.id}
                                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                    >
                                      <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                        {proj.title}
                                      </span>
                                      <span className="tabular-nums shrink-0 text-slate-500 dark:text-slate-400">
                                        {openCount === 0 ? (
                                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                                            Stalled (0 open tasks)
                                          </span>
                                        ) : (
                                          `${openCount} open ${openCount === 1 ? 'task' : 'tasks'}`
                                        )}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Family-specific check-in for family-type areas */}
                    {currentArea.type === 'family' && (() => {
                      const areaPeople = people.filter(
                        (p) => p.areaId === currentArea.id && !p.archived
                      );
                      const areaDates = familyDates.filter(
                        (d) => d.areaId === currentArea.id
                      );
                      const upcoming14 = buildUpcomingDatesTimeline(
                        areaPeople,
                        areaDates,
                        todayStr,
                        14
                      );
                      const overduePeople = areaPeople
                        .map((person) => ({
                          person,
                          status: evaluateContactStatus(person, todayStr),
                        }))
                        .filter((e) => e.status.isOverdue)
                        .sort(
                          (a, b) =>
                            (b.status.daysOverdue ?? 0) -
                            (a.status.daysOverdue ?? 0)
                        );

                      return (
                        <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-900/40">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                              <HeartHandshake className="w-3.5 h-3.5" />
                              <span>Family dates &amp; connections</span>
                            </div>
                            {onNavigateArea && (
                              <button
                                type="button"
                                onClick={() => onNavigateArea(currentArea.id)}
                                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                              >
                                Open {currentArea.name}
                              </button>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                              <span className="inline-flex items-center gap-1.5">
                                <Cake className="w-3.5 h-3.5 text-pink-500" />
                                Upcoming dates (next 14 days)
                              </span>
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                                {upcoming14.length}
                              </span>
                            </div>
                            {upcoming14.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                No birthdays, anniversaries, or custom dates in the next 14 days.
                              </p>
                            ) : (
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {upcoming14.map((d) => (
                                  <div
                                    key={d.key}
                                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                      {d.title}
                                      {d.turningAge !== null
                                        ? ` (turning ${d.turningAge})`
                                        : d.yearsCount !== null && d.yearsCount > 0
                                        ? ` (${d.yearsCount} yrs)`
                                        : ''}
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                                      {d.daysUntil === 0
                                        ? 'Today'
                                        : d.daysUntil === 1
                                        ? 'Tomorrow'
                                        : `In ${d.daysUntil}d`}{' '}
                                      · {d.occurrenceDate}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                              <span>People to reach out to</span>
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                                {overduePeople.length}
                              </span>
                            </div>
                            {overduePeople.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                You&apos;re caught up with everyone you track.
                              </p>
                            ) : (
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {overduePeople.map(({ person, status }) => (
                                  <div
                                    key={person.id}
                                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                      {person.name}
                                      {person.relationship
                                        ? ` (${person.relationship})`
                                        : ''}
                                    </span>
                                    <span className="text-amber-600 dark:text-amber-400 font-medium tabular-nums shrink-0">
                                      {status.daysSinceLastContact !== null
                                        ? `${status.daysSinceLastContact}d since last contact`
                                        : 'Not contacted yet'}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Church-specific check-in for church-type areas */}
                    {currentArea.type === 'church' && (() => {
                      const areaPreps = preparations
                        .filter(
                          (p) =>
                            p.areaId === currentArea.id &&
                            !p.archived &&
                            p.status !== 'delivered' &&
                            Boolean(p.dateDelivered) &&
                            (p.dateDelivered as string) >= todayStr &&
                            (p.dateDelivered as string) <= addDaysYmd(todayStr, 21)
                        )
                        .sort((a, b) =>
                          (a.dateDelivered || '').localeCompare(b.dateDelivered || '')
                        );
                      const upcomingServing7d = getUpcomingServingSchedule(
                        serviceRoles.filter(
                          (r) => r.areaId === currentArea.id && !r.archived
                        ),
                        todayStr,
                        7
                      );
                      const areaDevotions = devotionLogs.filter(
                        (l) => l.areaId === currentArea.id
                      );
                      const weekDevotionDays = new Set(
                        areaDevotions
                          .filter(
                            (l) =>
                              l.completed &&
                              l.date >= selectedBounds.weekStart &&
                              l.date <= selectedBounds.weekEnd
                          )
                          .map((l) => l.date)
                      ).size;
                      const devStreak = calculateDevotionStreak(
                        areaDevotions,
                        todayStr,
                        userSettings?.churchDevotionGraceDays ?? 1
                      );
                      const activePrayerCount = prayerRequests.filter(
                        (r) => r.areaId === currentArea.id && r.status === 'active'
                      ).length;

                      return (
                        <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-900/40">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                              <BookOpen className="w-3.5 h-3.5" />
                              <span>Church ministry, serving &amp; devotions</span>
                            </div>
                            {onNavigateArea && (
                              <button
                                type="button"
                                onClick={() => onNavigateArea(currentArea.id)}
                                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                              >
                                Open {currentArea.name}
                              </button>
                            )}
                          </div>

                          {/* Upcoming deliveries & prep status */}
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                              <span className="inline-flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5 text-sky-500" />
                                Upcoming deliveries (next 21 days)
                              </span>
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                                {areaPreps.length}
                              </span>
                            </div>
                            {areaPreps.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                No sermons, lessons, or talks scheduled in the next 3 weeks.
                              </p>
                            ) : (
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {areaPreps.map((prep) => {
                                  const prog = getPrepChecklistProgress(prep, tasks);
                                  return (
                                    <div
                                      key={prep.id}
                                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                    >
                                      <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                        {prep.title}
                                      </span>
                                      <span className="text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                                        {prep.dateDelivered
                                          ? formatShortDateYmd(prep.dateDelivered)
                                          : ''}{' '}
                                        · {PREPARATION_STATUS_LABELS[prep.status]}
                                        {prog.total > 0
                                          ? ` (${prog.completed}/${prog.total})`
                                          : ''}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Coming week's serving schedule */}
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                                Coming week&apos;s serving
                              </span>
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                                {upcomingServing7d.length}
                              </span>
                            </div>
                            {upcomingServing7d.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                No serving roles scheduled in the next 7 days.
                              </p>
                            ) : (
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                                {upcomingServing7d.map((occ) => (
                                  <div
                                    key={`${occ.roleId}_${occ.date}`}
                                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                      {occ.roleTitle}
                                      {occ.ministry ? ` · ${occ.ministry}` : ''}
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                                      {formatShortDateYmd(occ.date)}
                                      {occ.startTime ? ` · ${formatHHMMShort(occ.startTime)}` : ''}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Devotion consistency + Prayer review prompt */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3">
                              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                Devotion consistency
                              </div>
                              <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                                {weekDevotionDays} / 7 days this week
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                Current streak: {devStreak.currentStreak} day
                                {devStreak.currentStreak === 1 ? '' : 's'} · {devStreak.daysReadLast30}/30 last month
                              </div>
                            </div>

                            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2">
                              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                <Heart className="w-3.5 h-3.5 text-rose-500" />
                                Prayer list check-in ({activePrayerCount} active)
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Pause to add any new prayer requests or mark answered prayers from this week.
                              </p>
                              {onQuickAddPrayer && (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    const form = e.currentTarget;
                                    const input = form.elements.namedItem(
                                      'reviewPrayerTitle'
                                    ) as HTMLInputElement | null;
                                    const val = input?.value.trim() || '';
                                    if (!val) return;
                                    void onQuickAddPrayer(
                                      currentArea.id,
                                      val,
                                      'church'
                                    );
                                    if (input) input.value = '';
                                  }}
                                  className="flex items-center gap-1.5"
                                >
                                  <input
                                    type="text"
                                    name="reviewPrayerTitle"
                                    placeholder="Add prayer request..."
                                    className="flex-1 min-w-0 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                                  />
                                  <button
                                    type="submit"
                                    className="px-2.5 py-1 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shrink-0"
                                  >
                                    Add
                                  </button>
                                </form>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Open tasks preview for this area */}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Open tasks
                      </div>
                      {currentAreaTasks.open.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          No open tasks in {currentArea.name}.
                        </p>
                      ) : (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                          {currentAreaTasks.open.slice(0, 8).map((task) => {
                            const isOverdue =
                              task.dueDate && task.dueDate < todayStr;
                            return (
                              <li
                                key={task.id}
                                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm"
                              >
                                <button
                                  type="button"
                                  onClick={() => onSelectTask(task)}
                                  className="text-left text-slate-800 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400 truncate"
                                >
                                  {task.title}
                                </button>
                                <span
                                  className={`text-xs shrink-0 tabular-nums ${
                                    isOverdue
                                      ? 'text-rose-600 dark:text-rose-400 font-medium'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                >
                                  {task.dueDate ?? 'No date'}
                                </span>
                              </li>
                            );
                          })}
                          {currentAreaTasks.open.length > 8 && (
                            <li className="px-3.5 py-2 text-xs text-slate-500 dark:text-slate-400">
                              + {currentAreaTasks.open.length - 8} more open tasks
                            </li>
                          )}
                        </ul>
                      )}
                    </div>

                    {/* Next action for this area */}
                    <form
                      onSubmit={handleAddAreaNextAction}
                      className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800"
                    >
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Next action for this area
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={nextActionTitle}
                          onChange={(e) => setNextActionTitle(e.target.value)}
                          placeholder={`Add a task for ${currentArea.name}...`}
                          className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="date"
                          value={nextActionDueDate}
                          onChange={(e) => setNextActionDueDate(e.target.value)}
                          aria-label="Next action due date"
                          className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="submit"
                          disabled={!nextActionTitle.trim()}
                          className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add task</span>
                        </button>
                      </div>
                    </form>

                    {/* Short note box (or body check-in prompt for Fitness) */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {currentArea.type === 'fitness'
                          ? 'How did my body feel this week?'
                          : `Short note for ${currentArea.name}`}
                      </label>
                      <textarea
                        rows={currentArea.type === 'fitness' ? 3 : 2}
                        maxLength={1500}
                        value={areaNotes[currentArea.id] ?? ''}
                        onChange={(e) =>
                          setAreaNotes((prev) => ({
                            ...prev,
                            [currentArea.id]: e.target.value,
                          }))
                        }
                        placeholder={
                          currentArea.type === 'fitness'
                            ? 'Energy, soreness, sleep, recovery, or adjustments to carry into next week...'
                            : 'Quick check-in note, blocker, or reminder for this area...'
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================ */}
            {/* STEP 5: LOOK AHEAD                                           */}
            {/* ============================================================ */}
            {currentStepMeta.id === 'look_ahead' && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                      Look ahead
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Next week ({formatWeekBoundsLabel(selectedBounds.nextWeekStart)}). Drag tasks between days or use Move to rebalance overloaded days.
                    </p>
                  </div>
                  {overloadedDaysCount > 0 && (
                    <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {overloadedDaysCount} overloaded{' '}
                      {overloadedDaysCount === 1 ? 'day' : 'days'}
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  {nextWeekDays.map((day) => {
                    const isDropTarget = dragOverDate === day.dateStr;
                    return (
                      <div
                        key={day.dateStr}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverDate(day.dateStr);
                        }}
                        onDragLeave={() => {
                          if (dragOverDate === day.dateStr) {
                            setDragOverDate(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const droppedId =
                            e.dataTransfer.getData('text/plain') ||
                            draggedTaskId;
                          setDragOverDate(null);
                          setDraggedTaskId(null);
                          if (droppedId) {
                            void handleMoveTaskToDay(droppedId, day.dateStr);
                          }
                        }}
                        className={`rounded-xl border transition-colors ${
                          isDropTarget
                            ? 'border-sky-500 bg-sky-50/40 dark:bg-sky-950/20'
                            : day.isOverloaded
                            ? 'border-amber-300 dark:border-amber-800/80 bg-amber-50/30 dark:bg-amber-950/15'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40'
                        }`}
                      >
                        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {day.dayFull}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {day.monthDay}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-xs tabular-nums">
                            <span className="text-slate-500 dark:text-slate-400">
                              {day.tasks.length}{' '}
                              {day.tasks.length === 1 ? 'task' : 'tasks'} ·{' '}
                              {day.events.length}{' '}
                              {day.events.length === 1 ? 'event' : 'events'}
                              {day.eventHours > 0 ? ` (${day.eventHours}h)` : ''}
                            </span>
                            {day.isOverloaded && (
                              <span className="font-semibold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Overloaded: {day.overloadReasons.join(', ')}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="p-3 space-y-2">
                          {/* Events */}
                          {day.events.map((ev) => (
                            <div
                              key={ev.id}
                              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {ev.title}
                                </span>
                              </div>
                              <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                                {ev.startTimeLabel}
                                {ev.durationHours > 0
                                  ? ` · ${Math.round(ev.durationHours * 10) / 10}h`
                                  : ''}
                              </span>
                            </div>
                          ))}

                          {/* Draggable / Movable Tasks */}
                          {day.tasks.map((task) => {
                            const area = task.areaId
                              ? areaById.get(task.areaId)
                              : null;
                            return (
                              <div
                                key={task.id}
                                draggable
                                onDragStart={(e) => {
                                  setDraggedTaskId(task.id);
                                  e.dataTransfer.setData('text/plain', task.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onDragEnd={() => {
                                  setDraggedTaskId(null);
                                  setDragOverDate(null);
                                }}
                                className="px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs cursor-grab active:cursor-grabbing"
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <GripVertical className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
                                  {area && (
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: area.color }}
                                    />
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onSelectTask(task)}
                                    className="text-left font-medium text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400 truncate"
                                  >
                                    {task.title}
                                  </button>
                                </div>

                                <select
                                  value={day.dateStr}
                                  onChange={(e) =>
                                    void handleMoveTaskToDay(
                                      task.id,
                                      e.target.value
                                    )
                                  }
                                  aria-label={`Move ${task.title} to another day`}
                                  className="min-h-[28px] px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200 shrink-0"
                                >
                                  {nextWeekDays.map((opt) => (
                                    <option
                                      key={opt.dateStr}
                                      value={opt.dateStr}
                                    >
                                      {opt.dateStr === day.dateStr
                                        ? 'Move to...'
                                        : `${opt.dayShort} ${opt.monthDay}`}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            );
                          })}

                          {day.events.length === 0 && day.tasks.length === 0 && (
                            <p className="text-xs text-slate-400 dark:text-slate-500 px-1 py-1">
                              Clear day — drop a task here to schedule it.
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* STEP 6: CHOOSE PRIORITIES                                    */}
            {/* ============================================================ */}
            {currentStepMeta.id === 'choose_priorities' && (
              <div className="space-y-5">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                      Choose up to 3 priorities for next week
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      These stay pinned at the top of your Today view all next week as &ldquo;This week&apos;s priorities&rdquo;.
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {priorities.length} / 3
                  </span>
                </div>

                {/* Selected Priorities */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedPriorityTasks.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                      Pick from your open tasks below or create a new priority task.
                    </div>
                  ) : (
                    selectedPriorityTasks.map((task, idx) => {
                      const area = task.areaId
                        ? areaById.get(task.areaId)
                        : null;
                      return (
                        <div
                          key={task.id}
                          className="px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Star className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
                            <span className="text-xs font-semibold text-slate-400 tabular-nums">
                              {idx + 1}.
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {task.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {[area?.name, task.dueDate]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleTogglePriority(task.id)}
                            className="min-h-[32px] px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            Remove
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Create New Priority Task Inline */}
                {priorities.length < 3 && (
                  <form
                    onSubmit={handleCreatePriorityTask}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="text"
                      value={newPriorityTitle}
                      onChange={(e) => setNewPriorityTitle(e.target.value)}
                      placeholder="Create a new priority task for next week..."
                      className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <select
                      value={newPriorityAreaId}
                      onChange={(e) => setNewPriorityAreaId(e.target.value)}
                      aria-label="New priority area"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="">No area</option>
                      {activeAreas.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={!newPriorityTitle.trim()}
                      className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add priority</span>
                    </button>
                  </form>
                )}

                {/* Existing Tasks Picker */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Or select from existing open tasks
                    </span>
                    <input
                      type="search"
                      value={prioritySearch}
                      onChange={(e) => setPrioritySearch(e.target.value)}
                      placeholder="Filter tasks..."
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 sm:w-56"
                    />
                  </div>

                  <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredPriorityCandidates.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                        No matching open tasks found.
                      </div>
                    ) : (
                      filteredPriorityCandidates.map((task) => {
                        const area = task.areaId
                          ? areaById.get(task.areaId)
                          : null;
                        return (
                          <button
                            key={task.id}
                            type="button"
                            disabled={priorities.length >= 3}
                            onClick={() => handleTogglePriority(task.id)}
                            className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 disabled:opacity-40"
                          >
                            <div className="min-w-0">
                              <div className="text-sm text-slate-800 dark:text-slate-100 truncate">
                                {task.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {[area?.name ?? 'Inbox', task.dueDate ?? 'No date'].join(
                                  ' · '
                                )}
                              </div>
                            </div>
                            <span className="text-xs font-medium text-sky-600 dark:text-sky-400 shrink-0">
                              + Pick
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* STEP 7: REFLECT                                              */}
            {/* ============================================================ */}
            {currentStepMeta.id === 'reflect' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                    Reflect
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    All three prompts are optional. Your notes are saved with this week&apos;s review snapshot.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      What went well?
                    </label>
                    <textarea
                      rows={3}
                      maxLength={3000}
                      value={reflections.wentWell}
                      onChange={(e) =>
                        setReflections((prev) => ({
                          ...prev,
                          wentWell: e.target.value,
                        }))
                      }
                      placeholder="Wins, moments of momentum, habits that held steady..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      What didn&apos;t?
                    </label>
                    <textarea
                      rows={3}
                      maxLength={3000}
                      value={reflections.didntGoWell}
                      onChange={(e) =>
                        setReflections((prev) => ({
                          ...prev,
                          didntGoWell: e.target.value,
                        }))
                      }
                      placeholder="Friction, overcommitments, distractions to adjust..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      What do I want to focus on next week?
                    </label>
                    <textarea
                      rows={3}
                      maxLength={3000}
                      value={reflections.nextWeekFocus}
                      onChange={(e) =>
                        setReflections((prev) => ({
                          ...prev,
                          nextWeekFocus: e.target.value,
                        }))
                      }
                      placeholder="One theme, boundary, or intention for next week..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* STEP 8: FINISH                                               */}
            {/* ============================================================ */}
            {currentStepMeta.id === 'finish' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                    Review summary
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Ready to lock in your snapshot for the week of{' '}
                    {formatWeekBoundsLabel(selectedBounds.weekStart)}.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Completed
                    </div>
                    <div className="text-xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
                      {completedByArea.total}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Events attended
                    </div>
                    <div className="text-xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
                      {eventsAttended.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Misses cleared
                    </div>
                    <div className="text-xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
                      {missesClearedCount}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Inbox remaining
                    </div>
                    <div className="text-xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
                      {inboxTasks.length}
                    </div>
                  </div>
                </div>

                {/* Priorities summary */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Next week&apos;s priorities ({selectedPriorityTasks.length})
                  </div>
                  {selectedPriorityTasks.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No priorities picked yet — you can jump back to Step 6 or finish without them.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedPriorityTasks.map((t, idx) => (
                        <li
                          key={t.id}
                          className="text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2"
                        >
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                          <span className="tabular-nums text-xs text-slate-400">
                            {idx + 1}.
                          </span>
                          <span>{t.title}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {(reflections.wentWell ||
                  reflections.didntGoWell ||
                  reflections.nextWeekFocus) && (
                  <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    {reflections.nextWeekFocus && (
                      <p>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          Next week focus:{' '}
                        </span>
                        {reflections.nextWeekFocus}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleCompleteReview()}
                    className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {existingReview?.status === 'complete'
                        ? 'Update Completed Snapshot'
                        : 'Complete Weekly Review'}
                    </span>
                  </button>

                  {existingReview?.status === 'complete' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSubTab('history')}
                        className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        View Review History
                      </button>
                      {onNavigateToday && (
                        <button
                          type="button"
                          onClick={onNavigateToday}
                          className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Back to Today
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Step Footer Navigation */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={currentStepIdx === 0 || saving}
              onClick={() => void handleGoToStep(currentStepIdx - 1, false)}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-35"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <div className="flex items-center gap-2">
              {currentStepIdx < STEP_META.length - 1 && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleGoToStep(currentStepIdx + 1, false)}
                    className="min-h-[42px] px-3.5 rounded-xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>Skip</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleGoToStep(currentStepIdx + 1, true)}
                    className="min-h-[42px] px-5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
