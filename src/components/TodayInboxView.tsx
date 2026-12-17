import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Inbox,
  CalendarCheck,
  Clock,
  AlertCircle,
  Plus,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Star,
  Calendar,
  RefreshCw,
  ClipboardCheck,
  Check,
  ArrowRight,
  FileText,
  PenTool,
  BookOpen,
  FolderKanban,
  Activity,
  Play,
  SkipForward,
  CalendarClock,
  Zap,
  Info,
  Wrench,
  Cake,
  HeartHandshake,
  Gift,
  Home,
  Heart,
  ExternalLink,
  Lock,
  Moon,
  X,
  Repeat,
  Flag,
  Tag,
} from 'lucide-react';
import { Area, CreateTaskInput, Task, UserSettings } from '../types/planner';
import {
  CalendarEvent,
  CalendarMapping,
  CalendarSettings,
} from '../types/calendar';
import { WeeklyReview } from '../types/modules';
import { Client, Session } from '../coaching/types';
import {
  detectUnknownCoachingCalendarEvent,
  formatHHMMShort,
  formatShortDate,
  getClientFirstName,
  getSessionsNeedingNotes,
} from '../coaching/coachingUtils';
import { Project, StudyLog, WordLog } from '../projects/types';
import {
  detectAreaProjectMode,
  formatMinutesCompact,
  getEffectiveNextAction,
  getWeeklyStudyGoalStatus,
} from '../projects/projectStats';
import { StudyProgressRing } from '../projects/ProjectCharts';
import {
  FitnessWeeklyPlan,
  Workout,
  WorkoutPrefillDraft,
  WorkoutTemplate,
  WorkoutType,
  WORKOUT_TYPE_META,
} from '../fitness/types';
import { checkConsecutiveHardWorkouts } from '../fitness/fitnessStats';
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
  isMaintenanceDueWithinDays,
  UpcomingFamilyDateItem,
} from '../homeFamily/homeFamilyStats';
import {
  BIBLE_APP_LABELS,
  DEFAULT_CHURCH_PRAYER_CATEGORY_BY_DAY,
  DevotionLog,
  DevotionPlanEntry,
  DevotionReadingPlan,
  PRAYER_CATEGORY_LABELS,
  PREPARATION_STATUS_LABELS,
  PrayerRequest,
  Preparation,
  ServiceRole,
} from '../church/types';
import {
  addDaysYmd,
  buildBiblePassageUrl,
  formatShortDateYmd,
  getDailyPrayerFocus,
  getPrepChecklistProgress,
  getTodaysReadingPlanState,
  getUpcomingServingSchedule,
} from '../church/churchStats';
import { ChurchTabId } from '../church/ChurchModuleHome';
import { getOffsetDateString } from '../utils/plannerUtils';
import {
  doesEventOccurOnLocalDate,
  findOverlappingEventIds,
  getEventLocalStartTimeHHMM,
  sortEventsForDay,
} from '../utils/calendarUtils';
import {
  getWeekBounds,
  getWeekdayFromYMD,
} from '../utils/weeklyReviewStats';
import { BatchTaskUpdatePatch } from '../services/plannerRepository';
import {
  DailyCheckinRecord,
  FocusSessionRecord,
} from '../services/productivitySyncRepository';
import { parseNaturalLanguageTask } from '../utils/naturalLanguageTaskParser';
import { describeRecurrence } from '../utils/recurrence';
import { AreaIcon } from './AreaIcon';
import { TaskRowItem } from './TaskRowItem';
import { CalendarEventRow } from './CalendarEventRow';
import { PomodoroTimerWidget } from './PomodoroTimerWidget';
import { BatchActionToolbar } from './BatchActionToolbar';
import {
  AuthorizationRecord,
  CreateAuthorizationInput,
  UpdateAuthorizationInput,
} from '../services/authorizationRepository';
import { UpcomingAuthorizationsSection } from './UpcomingAuthorizationsSection';

interface TodayInboxViewProps {
  tasks: Task[];
  events: CalendarEvent[];
  areas: Area[];
  reviews: WeeklyReview[];
  weeklyReviewDay: number;
  calendarSettings: CalendarSettings;
  todayStr: string;
  isSyncingCalendar: boolean;
  calendarTokenExpired: boolean;
  calendarSyncError: string | null;
  clients?: Client[];
  sessions?: Session[];
  coachingAreaIds?: Set<string>;
  projects?: Project[];
  wordLogs?: WordLog[];
  studyLogs?: StudyLog[];
  workouts?: Workout[];
  workoutTemplates?: WorkoutTemplate[];
  fitnessPlans?: FitnessWeeklyPlan[];
  maintenanceItems?: MaintenanceItem[];
  vehicles?: Vehicle[];
  people?: Person[];
  familyDates?: FamilyDateRecord[];
  preparations?: Preparation[];
  prayerRequests?: PrayerRequest[];
  serviceRoles?: ServiceRole[];
  devotionLogs?: DevotionLog[];
  devotionPlans?: DevotionReadingPlan[];
  churchPrayerUnlocked?: boolean;
  userSettings?: UserSettings;
  onQuickMarkPrayed?: (request: PrayerRequest) => Promise<void>;
  onQuickCompleteReading?: (
    areaId: string,
    planId: string,
    entry: DevotionPlanEntry
  ) => Promise<void>;
  onNavigateChurchTab?: (areaId: string, tab: ChurchTabId) => void;
  onQuickCompleteMaintenance?: (item: MaintenanceItem) => Promise<void>;
  onQuickLogContact?: (person: Person) => Promise<void>;
  onQuickSnoozeContact?: (person: Person) => Promise<void>;
  onQuickPlanGiftCard?: (dateItem: UpcomingFamilyDateItem) => Promise<void>;
  onOpenQuickWordLog?: (areaId: string, projectId?: string | null) => void;
  onOpenQuickStudyLog?: (areaId: string, projectId?: string | null) => void;
  onOpenQuickWorkoutLog?: (areaId: string) => void;
  onStartPlannedWorkout?: (areaId: string, prefill: WorkoutPrefillDraft) => void;
  onSkipPlannedWorkoutTask?: (task: Task, reason: string) => Promise<void>;
  onOpenProject?: (areaId: string, projectId: string) => void;
  onOpenCoachingSessionNotes?: (areaId: string, sessionId: string) => void;
  onCreateCoachingFromCalendarEvent?: (
    event: CalendarEvent,
    guessedName: string
  ) => void;
  onSyncCalendarNow: () => void;
  onReconnectCalendar: () => void;
  onOpenSettings: () => void;
  onStartWeeklyReview: () => void;
  onMakeTaskFromEvent: (event: CalendarEvent) => Promise<void>;
  onAddTaskToInbox: (title: string) => Promise<void>;
  onToggleStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onQuickAssign: (taskId: string, areaId: string | null, dueDate: string | null) => void;
  onBatchUpdateTasks?: (
    taskIds: string[],
    patch: BatchTaskUpdatePatch
  ) => Promise<void>;
  onToggleStar: (task: Task) => void;
  onNavigateArea: (areaId: string) => void;
  todayFocusSessions?: FocusSessionRecord[];
  todayCheckin?: DailyCheckinRecord | null;
  onCompleteFocusSession?: (info: {
    durationMinutes: number;
    taskId: string | null;
    taskTitle: string;
  }) => Promise<void> | void;
  onOpenEveningShutdown?: () => void;
  onCreateSmartTask?: (input: CreateTaskInput) => Promise<void>;
  onBlockTimeOnCalendar?: (task: Task) => void;
  authorizations?: AuthorizationRecord[];
  onCreateAuthorization?: (input: CreateAuthorizationInput) => Promise<void>;
  onUpdateAuthorization?: (
    authId: string,
    input: UpdateAuthorizationInput
  ) => Promise<void>;
  onDeleteAuthorization?: (authId: string) => Promise<void>;
}

type TodayGroupingMode = 'area' | 'timeOfDay' | 'timeline';
type TimeOfDayBucket = 'morning' | 'afternoon' | 'evening' | 'anytime';

function getTimeOfDayBucket(dueTime: string | null): TimeOfDayBucket {
  if (!dueTime) return 'anytime';
  const hour = Number(dueTime.split(':')[0]);
  if (Number.isNaN(hour)) return 'anytime';
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

function getMinutesFromHHMM(hhmm: string | null): number {
  if (!hhmm) return 24 * 60 + 1;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 24 * 60 + 1;
  return h * 60 + m;
}

function getGreetingForCurrentTime(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Deduplicates subtasks when their parent task is also present in the same section.
 * "A subtask due today appears on its own row with its parent's title as a small label.
 *  Don't show it twice if its parent is also due today."
 */
function deduplicateSubtasksWithParentInList(list: Task[]): Task[] {
  const parentIdsInList = new Set(
    list.filter((t) => t.parentId === null).map((t) => t.id)
  );
  return list.filter((t) => !t.parentId || !parentIdsInList.has(t.parentId));
}

export const TodayInboxView: React.FC<TodayInboxViewProps> = ({
  tasks,
  events,
  areas,
  reviews,
  weeklyReviewDay,
  calendarSettings,
  todayStr,
  isSyncingCalendar,
  calendarTokenExpired,
  calendarSyncError,
  clients = [],
  sessions = [],
  coachingAreaIds,
  projects = [],
  wordLogs = [],
  studyLogs = [],
  workouts = [],
  workoutTemplates = [],
  fitnessPlans = [],
  maintenanceItems = [],
  vehicles = [],
  people = [],
  familyDates = [],
  preparations = [],
  prayerRequests = [],
  serviceRoles = [],
  devotionLogs = [],
  devotionPlans = [],
  churchPrayerUnlocked = false,
  userSettings,
  onQuickMarkPrayed,
  onQuickCompleteReading,
  onNavigateChurchTab,
  onQuickCompleteMaintenance,
  onQuickLogContact,
  onQuickSnoozeContact,
  onQuickPlanGiftCard,
  onOpenQuickWordLog,
  onOpenQuickStudyLog,
  onOpenQuickWorkoutLog,
  onStartPlannedWorkout,
  onSkipPlannedWorkoutTask,
  onOpenProject,
  onOpenCoachingSessionNotes,
  onCreateCoachingFromCalendarEvent,
  onSyncCalendarNow,
  onReconnectCalendar,
  onOpenSettings,
  onStartWeeklyReview,
  onMakeTaskFromEvent,
  onAddTaskToInbox,
  onToggleStatus,
  onSelectTask,
  onQuickAssign,
  onBatchUpdateTasks,
  onToggleStar,
  onNavigateArea,
  todayFocusSessions = [],
  todayCheckin = null,
  onCompleteFocusSession,
  onOpenEveningShutdown,
  onCreateSmartTask,
  onBlockTimeOnCalendar,
  authorizations = [],
  onCreateAuthorization,
  onUpdateAuthorization,
  onDeleteAuthorization,
}) => {
  const [inboxDraft, setInboxDraft] = useState('');
  const [dismissedInboxFields, setDismissedInboxFields] = useState<{
    date?: boolean;
    time?: boolean;
    area?: boolean;
    priority?: boolean;
    recurrence?: boolean;
  }>({});
  const [eveningBannerDismissed, setEveningBannerDismissed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [groupingMode, setGroupingMode] = useState<TodayGroupingMode>('area');
  const [overdueCollapsed, setOverdueCollapsed] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(
    () => new Set()
  );
  const [isApplyingBatch, setIsApplyingBatch] = useState(false);
  const lastSelectedTaskIdRef = useRef<string | null>(null);
  const [skippingWorkoutOpen, setSkippingWorkoutOpen] = useState(false);
  const [skipWorkoutReason, setSkipWorkoutReason] = useState('');
  const [skippedPlanOnlyDate, setSkippedPlanOnlyDate] = useState<string | null>(
    null
  );
  const [movingWorkoutOpen, setMovingWorkoutOpen] = useState(false);
  const [moveWorkoutDate, setMoveWorkoutDate] = useState(() =>
    getOffsetDateString(1)
  );

  const activeAreas = areas.filter((a) => !a.archived);
  const areasMap = new Map<string, Area>(areas.map((a) => [a.id, a]));
  const clientsMap = new Map<string, Client>(clients.map((c) => [c.id, c]));
  const projectsMap = new Map<string, Project>(projects.map((p) => [p.id, p]));
  const calendarsMap = new Map<string, CalendarMapping>(
    calendarSettings.calendars.map((c) => [c.calendarId, c])
  );
  const openTasks = tasks.filter((t) => t.status === 'open');

  // Writing & Learning Today summary cards
  const projectAreas = activeAreas.filter((a) => a.type === 'projects');
  const writingArea =
    projectAreas.find((a) => detectAreaProjectMode(a) === 'writing') ?? null;
  const learningArea =
    projectAreas.find((a) => detectAreaProjectMode(a) === 'learning') ?? null;

  const writingDailyGoal = userSettings?.writingDailyWordGoal ?? 500;
  const isTodayRestDay = Boolean(
    userSettings?.writingRestDays?.includes(todayStr)
  );
  const wordsToday = wordLogs
    .filter((l) => l.date === todayStr)
    .reduce((sum, l) => sum + l.words, 0);
  const writingTodayPct =
    writingDailyGoal > 0
      ? Math.min(100, Math.round((wordsToday / writingDailyGoal) * 100))
      : 0;

  const learningWeeklyGoalMin =
    userSettings?.learningWeeklyStudyGoalMinutes ?? 300;
  const currentWeekBoundsForStudy = getWeekBounds(todayStr, 0);
  const weeklyStudyStatus = getWeeklyStudyGoalStatus(
    studyLogs,
    learningWeeklyGoalMin,
    currentWeekBoundsForStudy.weekStart,
    currentWeekBoundsForStudy.weekEnd,
    learningArea?.id
  );
  const studyMinutesToday = studyLogs
    .filter((l) => l.date === todayStr)
    .reduce((sum, l) => sum + l.minutes, 0);

  const activeProjectNextActions = projects
    .filter((p) => !p.archived && p.status === 'active')
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return a.title.localeCompare(b.title);
    })
    .map((project) => ({
      project,
      nextAction: getEffectiveNextAction(project, tasks),
    }))
    .filter((entry) => entry.nextAction !== null);

  // Past scheduled coaching sessions that need notes (privacy: first name only in Today view)
  const sessionsNeedingNotes = getSessionsNeedingNotes(sessions, clients);

  const getCoachingCandidateForEvent = (ev: CalendarEvent) => {
    if (!coachingAreaIds || coachingAreaIds.size === 0 || !onCreateCoachingFromCalendarEvent) {
      return null;
    }
    const res = detectUnknownCoachingCalendarEvent(
      ev,
      clients,
      sessions,
      coachingAreaIds
    );
    return res.isCandidate ? { guessedName: res.guessedName } : null;
  };

  // Weekly Review ready banner (shown on configured review day until current week's review is complete)
  const currentWeekBounds = getWeekBounds(todayStr, 0);
  const prevWeekBounds = getWeekBounds(todayStr, -1);
  const todayWeekday = getWeekdayFromYMD(todayStr);
  const currentWeekReview =
    reviews.find((r) => r.weekStart === currentWeekBounds.weekStart) ?? null;
  const showWeeklyReviewReadyCard =
    todayWeekday === weeklyReviewDay &&
    currentWeekReview?.status !== 'complete';

  // Home & Family Today card data
  const homeArea = activeAreas.find((a) => a.type === 'home') ?? null;
  const familyArea = activeAreas.find((a) => a.type === 'family') ?? null;
  const vehicleMileageMap = new Map<string, number>(
    vehicles.map((v) => [v.id, v.mileage])
  );
  const dueMaintenanceThisWeek = maintenanceItems
    .filter((m) => !m.archived)
    .filter((m) =>
      isMaintenanceDueWithinDays(m, todayStr, 7, vehicleMileageMap)
    )
    .map((item) => ({
      item,
      status: evaluateMaintenanceStatus(item, todayStr, vehicleMileageMap),
    }))
    .sort((a, b) => {
      if (a.status.group !== b.status.group) {
        return a.status.group === 'overdue' ? -1 : 1;
      }
      return (a.item.nextDue ?? '9999-99-99').localeCompare(
        b.item.nextDue ?? '9999-99-99'
      );
    });

  const upcomingFamilyDates7d = buildUpcomingDatesTimeline(
    people.filter((p) => !p.archived),
    familyDates,
    todayStr,
    7
  );

  const overdueReachOutPeople = people
    .filter((p) => !p.archived)
    .map((person) => ({
      person,
      status: evaluateContactStatus(person, todayStr),
    }))
    .filter((entry) => entry.status.isOverdue)
    .sort((a, b) => (b.status.daysOverdue ?? 0) - (a.status.daysOverdue ?? 0));

  const showHomeFamilyCard =
    dueMaintenanceThisWeek.length > 0 ||
    upcomingFamilyDates7d.length > 0 ||
    overdueReachOutPeople.length > 0;

  // Church Today card data
  const churchArea = activeAreas.find((a) => a.type === 'church') ?? null;
  const churchAreaPrayers = churchArea
    ? prayerRequests.filter((r) => r.areaId === churchArea.id)
    : [];
  const churchPrayerFocus = churchArea
    ? getDailyPrayerFocus(
        churchAreaPrayers,
        todayStr,
        userSettings?.churchPrayerCategoryByDay ??
          DEFAULT_CHURCH_PRAYER_CATEGORY_BY_DAY
      )
    : null;
  const churchPrayerLocked = Boolean(
    userSettings?.churchPrayerPinRequired &&
      userSettings?.coachingPinEnabled &&
      userSettings?.coachingPinHash &&
      !churchPrayerUnlocked
  );
  const churchAreaPlans = churchArea
    ? devotionPlans.filter((p) => p.areaId === churchArea.id && !p.archived)
    : [];
  const activeChurchPlan =
    churchAreaPlans.find((p) => p.active) ?? churchAreaPlans[0] ?? null;
  const churchAreaDevotionLogs = churchArea
    ? devotionLogs.filter((l) => l.areaId === churchArea.id)
    : [];
  const churchReadingState = activeChurchPlan
    ? getTodaysReadingPlanState(activeChurchPlan, churchAreaDevotionLogs, todayStr)
    : null;
  const churchServingSoon = churchArea
    ? getUpcomingServingSchedule(
        serviceRoles.filter((r) => r.areaId === churchArea.id && !r.archived),
        todayStr,
        1
      )
    : [];
  const prepHorizonYmd = addDaysYmd(todayStr, 14);
  const churchPrepsDueSoon = churchArea
    ? preparations
        .filter(
          (p) =>
            p.areaId === churchArea.id &&
            !p.archived &&
            p.status !== 'delivered' &&
            Boolean(p.dateDelivered) &&
            (p.dateDelivered as string) >= todayStr &&
            (p.dateDelivered as string) <= prepHorizonYmd
        )
        .sort((a, b) =>
          (a.dateDelivered || '').localeCompare(b.dateDelivered || '')
        )
    : [];
  const showChurchTodayCard = Boolean(
    churchArea &&
      ((churchPrayerFocus && churchPrayerFocus.todaysFocus.length > 0) ||
        Boolean(churchReadingState?.todayEntry) ||
        Boolean(churchReadingState?.nextCatchUpEntry) ||
        churchServingSoon.length > 0 ||
        churchPrepsDueSoon.length > 0)
  );

  // Fitness Today's Workout Card computation
  const fitnessArea = activeAreas.find((a) => a.type === 'fitness') ?? null;
  const fitnessWorkouts = fitnessArea
    ? workouts.filter((w) => w.areaId === fitnessArea.id)
    : [];
  const todayLoggedWorkouts = fitnessWorkouts.filter(
    (w) => w.date === todayStr
  );
  const fitnessWeekWorkouts = fitnessWorkouts.filter(
    (w) =>
      w.date >= currentWeekBounds.weekStart &&
      w.date <= currentWeekBounds.weekEnd
  );
  const fitnessWeekMinutes = fitnessWeekWorkouts.reduce(
    (sum, w) => sum + w.duration,
    0
  );
  const fitnessWeeklyWorkoutsGoal =
    userSettings?.fitnessWeeklyWorkoutsGoal ?? 4;
  const fitnessWeeklyMinutesGoal =
    userSettings?.fitnessWeeklyMinutesGoal ?? 150;
  const consecutiveHardCheck = checkConsecutiveHardWorkouts(
    fitnessWorkouts,
    todayStr,
    3
  );
  const fitnessPlan = fitnessArea
    ? fitnessPlans.find((p) => p.areaId === fitnessArea.id) ?? null
    : null;
  const todayDayPlan =
    fitnessPlan?.days.find((d) => d.dayOfWeek === todayWeekday) ?? null;
  const todayPlannedFitnessTask = fitnessArea
    ? openTasks.find(
        (t) =>
          t.areaId === fitnessArea.id &&
          t.parentId === null &&
          t.dueDate === todayStr &&
          (t.fitnessPlanDay !== null && t.fitnessPlanDay !== undefined
            ? true
            : Boolean(t.fitnessWorkoutType || t.workoutTemplateId))
      ) ?? null
    : null;

  const buildTodayWorkoutPrefill = (): WorkoutPrefillDraft | null => {
    if (!fitnessArea) return null;
    if (todayPlannedFitnessTask) {
      const tpl = todayPlannedFitnessTask.workoutTemplateId
        ? workoutTemplates.find(
            (t) => t.id === todayPlannedFitnessTask.workoutTemplateId
          ) ?? null
        : null;
      return {
        date: todayStr,
        type:
          tpl?.type ||
          ((todayPlannedFitnessTask.fitnessWorkoutType as WorkoutType | null) ||
            'strength'),
        title: tpl?.title || todayPlannedFitnessTask.title,
        duration:
          tpl?.duration || todayPlannedFitnessTask.fitnessDurationMinutes || 30,
        intensity: tpl?.intensity || 'moderate',
        distance: tpl?.distance ?? null,
        distanceUnit:
          tpl?.distanceUnit || userSettings?.fitnessDistanceUnit || 'mi',
        exercises: tpl?.exercises ? tpl.exercises.map((ex) => ({ ...ex })) : [],
        notes: tpl?.notes || '',
        plannedTaskId: todayPlannedFitnessTask.id,
      };
    }
    if (todayDayPlan && todayDayPlan.mode === 'workout') {
      const tpl = todayDayPlan.templateId
        ? workoutTemplates.find((t) => t.id === todayDayPlan.templateId) ?? null
        : null;
      const wType = tpl?.type || todayDayPlan.workoutType || 'strength';
      return {
        date: todayStr,
        type: wType,
        title:
          tpl?.title ||
          todayDayPlan.title ||
          WORKOUT_TYPE_META[wType].label,
        duration:
          tpl?.duration ||
          todayDayPlan.duration ||
          WORKOUT_TYPE_META[wType].defaultDuration,
        intensity: tpl?.intensity || 'moderate',
        distance: tpl?.distance ?? null,
        distanceUnit:
          tpl?.distanceUnit || userSettings?.fitnessDistanceUnit || 'mi',
        exercises: tpl?.exercises ? tpl.exercises.map((ex) => ({ ...ex })) : [],
        notes: tpl?.notes || '',
      };
    }
    return null;
  };

  // "This week's priorities" from last week's review (or current week's completed review as first-week fallback)
  const activePrioritiesReview =
    reviews.find(
      (r) =>
        r.weekStart === prevWeekBounds.weekStart && r.priorities.length > 0
    ) ??
    reviews.find(
      (r) =>
        r.weekStart === currentWeekBounds.weekStart &&
        r.status === 'complete' &&
        r.priorities.length > 0
    ) ??
    null;

  const weeklyPriorityItems = activePrioritiesReview
    ? activePrioritiesReview.priorities
        .slice(0, 3)
        .map((id) => {
          const liveTask = tasks.find((t) => t.id === id) ?? null;
          const snap = activePrioritiesReview.prioritySnapshots.find(
            (s) => s.id === id
          );
          if (!liveTask && !snap) return null;
          return {
            id,
            task: liveTask,
            title: liveTask?.title ?? snap?.title ?? '',
            areaName: liveTask?.areaId
              ? areasMap.get(liveTask.areaId)?.name ?? null
              : snap?.areaName ?? null,
            areaColor: liveTask?.areaId
              ? areasMap.get(liveTask.areaId)?.color ?? null
              : null,
            dueDate: liveTask?.dueDate ?? snap?.dueDate ?? null,
            isDone: liveTask?.status === 'done',
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : [];

  // Today's Calendar Events (all-day first, then chronological) + overlap detection
  const todayEvents = sortEventsForDay(
    events.filter((ev) => doesEventOccurOnLocalDate(ev, todayStr))
  );
  const todayOverlappingEventIds = findOverlappingEventIds(todayEvents);
  const allDayTodayEvents = todayEvents.filter((ev) => ev.allDay);
  const timedTodayEvents = todayEvents.filter((ev) => !ev.allDay);

  // Top 3 Starred Tasks for Today (resets daily because starredDate must match todayStr)
  const topThreeTasks = openTasks
    .filter((t) => t.starredDate === todayStr)
    .slice(0, 3);
  const canStarMore = topThreeTasks.length < 3;

  // 1. Overdue: open tasks with dueDate < todayStr (deduplicated if parent is also overdue)
  const rawOverdue = openTasks
    .filter((t) => Boolean(t.dueDate && t.dueDate < todayStr))
    .sort(
      (a, b) =>
        (a.dueDate || '').localeCompare(b.dueDate || '') ||
        a.position - b.position
    );
  const overdueTasks = deduplicateSubtasksWithParentInList(rawOverdue);

  // 2. Today: open tasks with dueDate === todayStr (deduplicated if parent is also due today)
  const rawDueToday = openTasks
    .filter((t) => t.dueDate === todayStr)
    .sort(
      (a, b) =>
        (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99') ||
        a.position - b.position
    );
  const dueTodayTasks = deduplicateSubtasksWithParentInList(rawDueToday);

  // 3. Later This Week: open tasks due after today within the next 7 days
  const weekEndStr = getOffsetDateString(7);
  const rawLaterThisWeek = openTasks
    .filter((t) => Boolean(t.dueDate && t.dueDate > todayStr && t.dueDate <= weekEndStr))
    .sort(
      (a, b) =>
        (a.dueDate || '').localeCompare(b.dueDate || '') ||
        a.position - b.position
    );
  const laterThisWeekTasks = deduplicateSubtasksWithParentInList(rawLaterThisWeek);

  // 4. Inbox: open top-level tasks with areaId === null
  const inboxTasks = openTasks.filter(
    (t) => t.areaId === null && t.parentId === null
  );

  // Total tasks left for today (Today + Overdue)
  const tasksLeftTodayCount = overdueTasks.length + dueTodayTasks.length;

  // Prioritized task list for Pomodoro focus picker (Today -> Overdue -> Inbox)
  const focusCandidateTasks: Task[] = [];
  const seenFocusTaskIds = new Set<string>();
  for (const list of [dueTodayTasks, overdueTasks, inboxTasks]) {
    for (const t of list) {
      if (!seenFocusTaskIds.has(t.id)) {
        seenFocusTaskIds.add(t.id);
        focusCandidateTasks.push(t);
      }
    }
  }

  // Build Area Groups for Today
  const todayAreaGroups: {
    key: string;
    area: Area | null;
    items: Task[];
  }[] = [];

  const inboxDueToday = dueTodayTasks.filter((t) => !t.areaId);
  if (inboxDueToday.length > 0) {
    todayAreaGroups.push({
      key: 'inbox',
      area: null,
      items: inboxDueToday,
    });
  }

  for (const area of activeAreas) {
    const areaItems = dueTodayTasks.filter((t) => t.areaId === area.id);
    if (areaItems.length > 0) {
      todayAreaGroups.push({
        key: area.id,
        area,
        items: areaItems,
      });
    }
  }

  for (const area of areas.filter((a) => a.archived)) {
    const areaItems = dueTodayTasks.filter((t) => t.areaId === area.id);
    if (areaItems.length > 0) {
      todayAreaGroups.push({
        key: area.id,
        area,
        items: areaItems,
      });
    }
  }

  // Build Time-of-Day Groups for Today
  const timeOfDayDefinitions: {
    key: TimeOfDayBucket;
    label: string;
  }[] = [
    { key: 'morning', label: 'Morning' },
    { key: 'afternoon', label: 'Afternoon' },
    { key: 'evening', label: 'Evening' },
    { key: 'anytime', label: 'Anytime' },
  ];

  const todayTimeGroups = timeOfDayDefinitions
    .map((bucket) => ({
      ...bucket,
      items: dueTodayTasks.filter(
        (t) => getTimeOfDayBucket(t.dueTime) === bucket.key
      ),
    }))
    .filter((g) => g.items.length > 0);

  // Build Combined Chronological Timeline (timed events + timed tasks merged, then untimed tasks)
  type TimelineEntry =
    | { kind: 'event'; sortMinutes: number; event: CalendarEvent }
    | { kind: 'task'; sortMinutes: number; task: Task };

  const timedTimelineEntries: TimelineEntry[] = [
    ...timedTodayEvents.map((ev) => ({
      kind: 'event' as const,
      sortMinutes: getMinutesFromHHMM(getEventLocalStartTimeHHMM(ev)),
      event: ev,
    })),
    ...dueTodayTasks
      .filter((t) => Boolean(t.dueTime))
      .map((t) => ({
        kind: 'task' as const,
        sortMinutes: getMinutesFromHHMM(t.dueTime),
        task: t,
      })),
  ].sort((a, b) => {
    if (a.sortMinutes !== b.sortMinutes) return a.sortMinutes - b.sortMinutes;
    if (a.kind !== b.kind) return a.kind === 'event' ? -1 : 1;
    const aTitle = a.kind === 'event' ? a.event.title : a.task.title;
    const bTitle = b.kind === 'event' ? b.event.title : b.task.title;
    return aTitle.localeCompare(bTitle);
  });

  const untimedTodayTasks = dueTodayTasks.filter((t) => !t.dueTime);

  const parsedInboxTask = useMemo(
    () => parseNaturalLanguageTask(inboxDraft, activeAreas, todayStr),
    [inboxDraft, activeAreas, todayStr]
  );

  const effectiveInboxDate = dismissedInboxFields.date
    ? null
    : parsedInboxTask.dueDate;
  const effectiveInboxTime = dismissedInboxFields.time
    ? null
    : parsedInboxTask.dueTime;
  const effectiveInboxAreaId = dismissedInboxFields.area
    ? null
    : parsedInboxTask.areaId;
  const effectiveInboxPriority = dismissedInboxFields.priority
    ? 'none'
    : parsedInboxTask.priority;
  const effectiveInboxRecurrence = dismissedInboxFields.recurrence
    ? null
    : parsedInboxTask.recurrence;
  const hasParsedInboxMetadata = Boolean(
    effectiveInboxDate ||
      effectiveInboxTime ||
      effectiveInboxAreaId ||
      effectiveInboxPriority !== 'none' ||
      effectiveInboxRecurrence
  );

  const handleInboxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inboxDraft.trim();
    if (!trimmed || isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (onCreateSmartTask && hasParsedInboxMetadata) {
        const finalTitle = parsedInboxTask.cleanTitle.trim() || trimmed;
        await onCreateSmartTask({
          title: finalTitle,
          areaId: effectiveInboxAreaId,
          dueDate: effectiveInboxDate,
          dueTime: effectiveInboxTime,
          priority: effectiveInboxPriority,
          recurrence: effectiveInboxRecurrence,
        });
      } else {
        await onAddTaskToInbox(trimmed);
      }
      setInboxDraft('');
      setDismissedInboxFields({});
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectableTaskIds = useMemo(() => {
    const seen = new Set<string>();
    const ordered: string[] = [];
    const pushList = (list: Task[]) => {
      for (const t of list) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          ordered.push(t.id);
        }
      }
    };

    pushList(topThreeTasks);
    if (!overdueCollapsed) {
      pushList(overdueTasks);
    }
    if (groupingMode === 'timeline') {
      pushList(
        timedTimelineEntries
          .filter((e): e is { kind: 'task'; sortMinutes: number; task: Task } => e.kind === 'task')
          .map((e) => e.task)
      );
      pushList(untimedTodayTasks);
    } else if (groupingMode === 'area') {
      for (const group of todayAreaGroups) {
        pushList(group.items);
      }
    } else {
      for (const group of todayTimeGroups) {
        pushList(group.items);
      }
    }
    pushList(laterThisWeekTasks);
    pushList(inboxTasks);
    return ordered;
  }, [
    topThreeTasks,
    overdueCollapsed,
    overdueTasks,
    groupingMode,
    timedTimelineEntries,
    untimedTodayTasks,
    todayAreaGroups,
    todayTimeGroups,
    laterThisWeekTasks,
    inboxTasks,
  ]);

  const selectableIdsKey = selectableTaskIds.join('|');
  useEffect(() => {
    const visibleSet = new Set(selectableTaskIds);
    setSelectedTaskIds((prev) => {
      let changed = false;
      for (const id of prev) {
        if (!visibleSet.has(id)) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleSet.has(id)) next.add(id);
      }
      return next;
    });
  }, [selectableIdsKey]);

  const handleExitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedTaskIds(new Set());
    lastSelectedTaskIdRef.current = null;
  };

  const handleToggleSelect = (taskId: string, shiftKey?: boolean) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastSelectedTaskIdRef.current) {
        const startIdx = selectableTaskIds.indexOf(
          lastSelectedTaskIdRef.current
        );
        const endIdx = selectableTaskIds.indexOf(taskId);
        if (startIdx !== -1 && endIdx !== -1) {
          const [from, to] =
            startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
          const shouldSelect = !prev.has(taskId);
          for (let i = from; i <= to; i += 1) {
            if (shouldSelect) {
              next.add(selectableTaskIds[i]);
            } else {
              next.delete(selectableTaskIds[i]);
            }
          }
          lastSelectedTaskIdRef.current = taskId;
          return next;
        }
      }
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      lastSelectedTaskIdRef.current = taskId;
      return next;
    });
  };

  const handleToggleGroupSelection = (groupTasks: Task[]) => {
    const ids = groupTasks.map((t) => t.id);
    if (ids.length === 0) return;
    setSelectedTaskIds((prev) => {
      const allSelectedInGroup = ids.every((id) => prev.has(id));
      const next = new Set(prev);
      for (const id of ids) {
        if (allSelectedInGroup) {
          next.delete(id);
        } else {
          next.add(id);
        }
      }
      return next;
    });
  };

  const handleApplyBatchUpdate = async (patch: BatchTaskUpdatePatch) => {
    if (!onBatchUpdateTasks || selectedTaskIds.size === 0 || isApplyingBatch) {
      return;
    }
    setIsApplyingBatch(true);
    try {
      await onBatchUpdateTasks(Array.from(selectedTaskIds), patch);
      handleExitSelectionMode();
    } finally {
      setIsApplyingBatch(false);
    }
  };

  const isEverythingTodayAndWeekDone =
    overdueTasks.length === 0 &&
    dueTodayTasks.length === 0 &&
    laterThisWeekTasks.length === 0;

  const lastSyncedLabel = calendarSettings.lastSyncedAt
    ? `Last synced ${calendarSettings.lastSyncedAt.toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      })}`
    : null;

  return (
    <div
      className={`space-y-8 ${
        selectionMode ? 'pb-44 lg:pb-28' : 'pb-24 lg:pb-12'
      }`}
    >
      {/* Greeting, Today's Date, and Tasks Left Today */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {getGreetingForCurrentTime()}
          </h1>
          <p className="mt-1 text-base sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
            {' · '}
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {tasksLeftTodayCount === 0
                ? '0 tasks left today'
                : `${tasksLeftTodayCount} ${
                    tasksLeftTodayCount === 1 ? 'task' : 'tasks'
                  } left today`}
            </span>
          </p>
        </div>

        {/* Grouping Mode Toggle + Multi-Select Trigger */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
          <div
            role="group"
            aria-label="Group today tasks by"
            className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800"
          >
            <button
              type="button"
              onClick={() => setGroupingMode('area')}
              className={`min-h-[44px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-sm sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 text-center ${
                groupingMode === 'area'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              By Area
            </button>
            <button
              type="button"
              onClick={() => setGroupingMode('timeOfDay')}
              className={`min-h-[44px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-sm sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 text-center ${
                groupingMode === 'timeOfDay'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Time of Day
            </button>
            <button
              type="button"
              onClick={() => setGroupingMode('timeline')}
              className={`min-h-[44px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-sm sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 text-center ${
                groupingMode === 'timeline'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Timeline
            </button>
          </div>

          <div className="flex items-center gap-2">
            {onOpenEveningShutdown && (
              <button
                type="button"
                onClick={onOpenEveningShutdown}
                className={`min-h-[44px] px-3.5 py-1.5 rounded-xl text-sm sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors border ${
                  todayCheckin
                    ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Moon className="w-4 h-4 shrink-0" />
                <span>{todayCheckin ? 'Shutdown done' : 'Shutdown'}</span>
              </button>
            )}

            {onBatchUpdateTasks && (
              <button
                type="button"
                onClick={() => {
                  if (selectionMode) {
                    handleExitSelectionMode();
                  } else {
                    setSelectionMode(true);
                  }
                }}
                disabled={!selectionMode && selectableTaskIds.length === 0}
                className={`min-h-[44px] sm:min-h-[44px] px-3.5 py-1.5 rounded-xl text-sm sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
                  selectionMode
                    ? 'bg-sky-600 text-white hover:bg-sky-700'
                    : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <CheckSquare className="w-4 h-4 shrink-0" />
                <span>{selectionMode ? 'Done selecting' : 'Select'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Integrated Pomodoro Focus Timer */}
      <PomodoroTimerWidget
        todayStr={todayStr}
        focusCandidateTasks={focusCandidateTasks}
        todayCloudSessions={todayFocusSessions}
        onCompleteFocusSession={onCompleteFocusSession}
        onToggleTaskStatus={onToggleStatus}
        onSelectTask={onSelectTask}
      />

      {/* Calm Evening Shutdown prompt after 4 PM when not yet completed today */}
      {onOpenEveningShutdown &&
        !todayCheckin &&
        !eveningBannerDismissed &&
        new Date().getHours() >= 16 && (
          <section
            aria-label="Evening shutdown ritual prompt"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200/90 dark:border-indigo-900/60 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Moon className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ready for your 2-minute evening shutdown?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Sweep unfinished tasks, pick tomorrow’s Top 3, and note a quick win before signing off.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={onOpenEveningShutdown}
                className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>Start Shutdown</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setEveningBannerDismissed(true)}
                aria-label="Dismiss evening shutdown prompt"
                className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </section>
        )}

      {/* Weekly Review Ready Card (shown on review day until completed) */}
      {showWeeklyReviewReadyCard && (
        <section
          aria-label="Weekly review prompt"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900/60 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Your weekly review is ready
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {currentWeekReview?.status === 'in-progress'
                  ? `Resume where you left off (Step ${currentWeekReview.currentStep + 1} of 8).`
                  : 'Take a few minutes to look back, clear misses, and choose next week’s priorities.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onStartWeeklyReview}
            className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center justify-center gap-1.5 shrink-0 self-start sm:self-auto"
          >
            <span>
              {currentWeekReview?.status === 'in-progress'
                ? 'Resume Review'
                : 'Start Weekly Review'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* Coaching Post-Session Notes Prompts (first name only for privacy) */}
      {sessionsNeedingNotes.length > 0 && onOpenCoachingSessionNotes && (
        <section
          aria-label="Coaching session notes needed"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200/90 dark:border-emerald-900/60 overflow-hidden"
        >
          <div className="px-4 py-2.5 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-100 dark:border-emerald-900/40 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              <FileText className="w-4 h-4 shrink-0" />
              <span>Session notes ready</span>
            </div>
            <span className="text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
              {sessionsNeedingNotes.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sessionsNeedingNotes.slice(0, 4).map(({ session, client }) => {
              const firstName = getClientFirstName(client.name);
              return (
                <div
                  key={session.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Add notes for your session with {firstName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {formatShortDate(session.date)}
                      {session.startTime
                        ? ` · ${formatHHMMShort(session.startTime)}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCoachingSessionNotes(session.areaId, session.id)
                    }
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Add notes
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* This Week's Priorities Card (pinned all week from Weekly Review) */}
      {weeklyPriorityItems.length > 0 && (
        <section
          aria-label="This week's priorities"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
        >
          <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
              <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                This week&apos;s priorities
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                ({weeklyPriorityItems.filter((p) => p.isDone).length}/{weeklyPriorityItems.length})
              </span>
            </div>
            <button
              type="button"
              onClick={onStartWeeklyReview}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Weekly Review
            </button>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {weeklyPriorityItems.map((item) => (
              <li
                key={item.id}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                  {item.task ? (
                    <button
                      type="button"
                      onClick={() => onToggleStatus(item.task!)}
                      aria-label={
                        item.isDone
                          ? `Mark ${item.title} open`
                          : `Complete ${item.title}`
                      }
                      className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center shrink-0 rounded-xl"
                    >
                      <span
                        className={`w-6 h-6 sm:w-5 sm:h-5 rounded-md border-2 sm:border flex items-center justify-center transition-colors ${
                          item.isDone
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 hover:border-sky-500'
                        }`}
                      >
                        {item.isDone && <Check className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
                      </span>
                    </button>
                  ) : (
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                  )}

                  <button
                    type="button"
                    disabled={!item.task}
                    onClick={() => item.task && onSelectTask(item.task)}
                    className="text-left min-w-0 flex-1 py-1 disabled:cursor-default"
                  >
                    <span
                      className={`text-base sm:text-sm font-medium block truncate ${
                        item.isDone
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400'
                      }`}
                    >
                      {item.title}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {item.areaColor && (
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.areaColor }}
                    />
                  )}
                  <span>
                    {[item.areaName, item.dueDate].filter(Boolean).join(' · ')}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Today's Workout Card */}
      {fitnessArea && (() => {
        const prefill = buildTodayWorkoutPrefill();
        const hasPlannedToday =
          Boolean(todayPlannedFitnessTask) ||
          (todayDayPlan?.mode === 'workout' && skippedPlanOnlyDate !== todayStr);
        const isRestDayToday =
          !todayPlannedFitnessTask &&
          todayDayPlan?.mode === 'rest' &&
          todayLoggedWorkouts.length === 0;
        const plannedTitle =
          todayPlannedFitnessTask?.title ||
          todayDayPlan?.title ||
          (todayDayPlan?.workoutType
            ? WORKOUT_TYPE_META[todayDayPlan.workoutType].label
            : null);
        const plannedMinutes =
          todayPlannedFitnessTask?.fitnessDurationMinutes ||
          todayDayPlan?.duration ||
          null;

        return (
          <section
            aria-label="Today's workout"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onNavigateArea(fitnessArea.id)}
                className="flex items-center gap-3 text-left min-w-0 group"
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: fitnessArea.color }}
                >
                  <Activity className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:underline">
                      Today&apos;s workout
                    </h2>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {fitnessWeekWorkouts.length}/{fitnessWeeklyWorkoutsGoal}{' '}
                      this week · {fitnessWeekMinutes}/{fitnessWeeklyMinutesGoal}{' '}
                      min
                    </span>
                  </div>
                  <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {todayLoggedWorkouts.length > 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Completed:{' '}
                        {todayLoggedWorkouts
                          .map((w) => `${w.title} (${w.duration} min)`)
                          .join(', ')}
                      </span>
                    ) : hasPlannedToday && plannedTitle ? (
                      <span>
                        {plannedTitle}
                        {plannedMinutes ? (
                          <span className="text-xs font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                            {' '}
                            · {plannedMinutes} min
                          </span>
                        ) : null}
                      </span>
                    ) : isRestDayToday ? (
                      <span className="text-slate-600 dark:text-slate-300">
                        Rest day scheduled
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400 font-normal">
                        No workout scheduled today
                      </span>
                    )}
                  </div>
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {hasPlannedToday && prefill && onStartPlannedWorkout ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onStartPlannedWorkout(fitnessArea.id, prefill)
                      }
                      className="min-h-[34px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Start
                    </button>
                    {todayPlannedFitnessTask && (
                      <button
                        type="button"
                        onClick={() => {
                          setMovingWorkoutOpen((prev) => !prev);
                          setSkippingWorkoutOpen(false);
                        }}
                        className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                      >
                        <CalendarClock className="w-3.5 h-3.5" />
                        Move
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSkippingWorkoutOpen((prev) => !prev);
                        setMovingWorkoutOpen(false);
                      }}
                      className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                      Skip
                    </button>
                  </>
                ) : (
                  onOpenQuickWorkoutLog && (
                    <button
                      type="button"
                      onClick={() => onOpenQuickWorkoutLog(fitnessArea.id)}
                      className="min-h-[34px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      {todayLoggedWorkouts.length > 0
                        ? 'Log another'
                        : 'Quick log'}
                    </button>
                  )
                )}
              </div>
            </div>

            {skippingWorkoutOpen && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={skipWorkoutReason}
                  onChange={(e) => setSkipWorkoutReason(e.target.value)}
                  placeholder="Optional reason (e.g., traveling, low energy, rest day)"
                  className="flex-1 min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setSkippingWorkoutOpen(false);
                      setSkipWorkoutReason('');
                    }}
                    className="min-h-[32px] px-2.5 rounded-lg text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (todayPlannedFitnessTask && onSkipPlannedWorkoutTask) {
                        await onSkipPlannedWorkoutTask(
                          todayPlannedFitnessTask,
                          skipWorkoutReason.trim()
                        );
                      } else {
                        setSkippedPlanOnlyDate(todayStr);
                      }
                      setSkippingWorkoutOpen(false);
                      setSkipWorkoutReason('');
                    }}
                    className="min-h-[32px] px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                  >
                    Confirm skip
                  </button>
                </div>
              </div>
            )}

            {movingWorkoutOpen && todayPlannedFitnessTask && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span>Move workout to:</span>
                  <input
                    type="date"
                    value={moveWorkoutDate}
                    onChange={(e) => setMoveWorkoutDate(e.target.value)}
                    className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMovingWorkoutOpen(false)}
                    className="min-h-[32px] px-2.5 rounded-lg text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!moveWorkoutDate}
                    onClick={() => {
                      onQuickAssign(
                        todayPlannedFitnessTask.id,
                        todayPlannedFitnessTask.areaId,
                        moveWorkoutDate
                      );
                      setMovingWorkoutOpen(false);
                    }}
                    className="min-h-[32px] px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
                  >
                    Move
                  </button>
                </div>
              </div>
            )}

            {consecutiveHardCheck.shouldSuggestRest && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 px-3 py-2 flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  You&apos;ve logged {consecutiveHardCheck.consecutiveHardDays}{' '}
                  hard workouts in a row — you might consider taking a rest or
                  easy day.
                </span>
              </div>
            )}
          </section>
        );
      })()}

      {/* Writing Today & Study This Week Summary Cards */}
      {(writingArea || learningArea) && (
        <div
          className={`grid grid-cols-1 ${
            writingArea && learningArea ? 'md:grid-cols-2' : ''
          } gap-4`}
        >
          {writingArea && (
            <section
              aria-label="Writing today"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateArea(writingArea.id)}
                  className="flex items-center gap-2.5 text-left min-w-0 group"
                >
                  <div
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: writingArea.color }}
                  >
                    <PenTool className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:underline truncate">
                      Writing today
                    </h2>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {wordsToday.toLocaleString()}
                      </span>{' '}
                      / {writingDailyGoal.toLocaleString()} words
                      {isTodayRestDay && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                          {' '}
                          · Rest day
                        </span>
                      )}
                    </div>
                  </div>
                </button>
                {onOpenQuickWordLog && (
                  <button
                    type="button"
                    onClick={() => onOpenQuickWordLog(writingArea.id, null)}
                    className="min-h-[34px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
                  >
                    Log words
                  </button>
                )}
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${writingTodayPct}%`,
                    backgroundColor:
                      wordsToday >= writingDailyGoal
                        ? '#10b981'
                        : writingArea.color,
                  }}
                />
              </div>
            </section>
          )}

          {learningArea && (
            <section
              aria-label="Study this week"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => onNavigateArea(learningArea.id)}
                className="flex items-center gap-3 text-left min-w-0 group"
              >
                <StudyProgressRing
                  loggedMinutes={weeklyStudyStatus.logged}
                  goalMinutes={weeklyStudyStatus.goal}
                  accentColor={learningArea.color}
                  size={44}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <BookOpen
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: learningArea.color }}
                    />
                    <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:underline truncate">
                      Study this week
                    </h2>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatMinutesCompact(weeklyStudyStatus.logged)}
                    </span>{' '}
                    / {formatMinutesCompact(weeklyStudyStatus.goal)}
                    {studyMinutesToday > 0 && (
                      <span> · {formatMinutesCompact(studyMinutesToday)} today</span>
                    )}
                  </div>
                </div>
              </button>
              {onOpenQuickStudyLog && (
                <button
                  type="button"
                  onClick={() => onOpenQuickStudyLog(learningArea.id, null)}
                  className="min-h-[34px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  Log study
                </button>
              )}
            </section>
          )}
        </div>
      )}

      {/* Project Next Actions Card */}
      {activeProjectNextActions.length > 0 && (
        <section
          aria-label="Project next actions"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
        >
          <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Project next actions
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {activeProjectNextActions.length}
            </span>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {activeProjectNextActions.slice(0, 6).map(({ project, nextAction }) => {
              if (!nextAction) return null;
              const linkedTask = nextAction.task ?? null;
              return (
                <li
                  key={project.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {linkedTask ? (
                      <button
                        type="button"
                        onClick={() => onToggleStatus(linkedTask)}
                        aria-label={`Complete ${linkedTask.title}`}
                        className="w-5 h-5 rounded-md border border-slate-300 dark:border-slate-600 hover:border-sky-500 flex items-center justify-center shrink-0"
                      />
                    ) : (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: project.color }}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenProject) {
                          onOpenProject(project.areaId, project.id);
                        } else if (linkedTask) {
                          onSelectTask(linkedTask);
                        } else {
                          onNavigateArea(project.areaId);
                        }
                      }}
                      className="text-left min-w-0 flex-1 group"
                    >
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400 truncate">
                        {nextAction.text}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 truncate">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: project.color }}
                        />
                        <span className="truncate">{project.title}</span>
                      </div>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenProject
                        ? onOpenProject(project.areaId, project.id)
                        : onNavigateArea(project.areaId)
                    }
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                  >
                    Open
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Home & Family Today Card */}
      {showHomeFamilyCard && (
        <section
          aria-label="Home and Family highlights"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
        >
          <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Home className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Home &amp; Family
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs">
              {homeArea && (
                <button
                  type="button"
                  onClick={() => onNavigateArea(homeArea.id)}
                  className="font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  {homeArea.name}
                </button>
              )}
              {familyArea && (
                <button
                  type="button"
                  onClick={() => onNavigateArea(familyArea.id)}
                  className="font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  {familyArea.name}
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {/* Due & overdue home maintenance this week */}
            {dueMaintenanceThisWeek.slice(0, 4).map(({ item, status }) => {
              const statusLabel =
                status.dueByMileage &&
                status.milesRemaining !== null &&
                status.milesRemaining <= 0
                  ? 'Mileage due'
                  : status.group === 'overdue' && status.daysUntilDue !== null
                  ? `Overdue by ${Math.abs(status.daysUntilDue)}d`
                  : status.daysUntilDue === 0
                  ? 'Due today'
                  : status.daysUntilDue !== null
                  ? `Due in ${status.daysUntilDue}d`
                  : status.milesRemaining !== null
                  ? `${status.milesRemaining.toLocaleString()} mi remaining`
                  : 'Due soon';

              return (
                <div
                  key={`hf-maint-${item.id}`}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Wrench
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        status.group === 'overdue'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        <span
                          className={
                            status.group === 'overdue'
                              ? 'text-rose-600 dark:text-rose-400 font-medium'
                              : ''
                          }
                        >
                          {statusLabel}
                        </span>
                        {item.nextDue ? ` · ${item.nextDue}` : ''}
                      </div>
                    </div>
                  </div>
                  {onQuickCompleteMaintenance && (
                    <button
                      type="button"
                      onClick={() => void onQuickCompleteMaintenance(item)}
                      className="min-h-[32px] px-3 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0 self-start sm:self-auto"
                    >
                      Mark done
                    </button>
                  )}
                </div>
              );
            })}

            {/* Birthdays & important family dates today or in next 7 days */}
            {upcomingFamilyDates7d.slice(0, 4).map((d) => (
              <div
                key={`hf-date-${d.key}`}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Cake className="w-4 h-4 mt-0.5 text-pink-600 dark:text-pink-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {d.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      <span
                        className={
                          d.daysUntil === 0
                            ? 'text-pink-600 dark:text-pink-400 font-semibold'
                            : ''
                        }
                      >
                        {d.daysUntil === 0
                          ? 'Today'
                          : d.daysUntil === 1
                          ? 'Tomorrow'
                          : `In ${d.daysUntil} days`}
                      </span>
                      {' · '}
                      {d.occurrenceDate}
                      {d.turningAge !== null
                        ? ` · Turning ${d.turningAge}`
                        : d.yearsCount !== null && d.yearsCount > 0
                        ? ` · ${d.yearsCount} yrs`
                        : ''}
                    </div>
                  </div>
                </div>
                {onQuickPlanGiftCard && (
                  <button
                    type="button"
                    onClick={() => void onQuickPlanGiftCard(d)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    Gift / card
                  </button>
                )}
              </div>
            ))}

            {/* Gentle reach-out reminders for people overdue for contact */}
            {overdueReachOutPeople.slice(0, 3).map(({ person, status }) => (
              <div
                key={`hf-person-${person.id}`}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <HeartHandshake className="w-4 h-4 mt-0.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      Reach out to {person.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {[
                        person.relationship || null,
                        status.daysSinceLastContact !== null
                          ? `Last contacted ${status.daysSinceLastContact}d ago`
                          : 'No contact logged yet',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-auto">
                  {onQuickLogContact && (
                    <button
                      type="button"
                      onClick={() => void onQuickLogContact(person)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                    >
                      Log contact
                    </button>
                  )}
                  {onQuickSnoozeContact && (
                    <button
                      type="button"
                      onClick={() => void onQuickSnoozeContact(person)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Snooze 7d
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Church Today Card */}
      {showChurchTodayCard && churchArea && (
        <section
          aria-label="Church highlights"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
        >
          <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AreaIcon
                name={churchArea.icon}
                className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0"
              />
              <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {churchArea.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateArea(churchArea.id)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Open {churchArea.name}
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {/* Today's Devotion Reading */}
            {churchReadingState &&
              (churchReadingState.todayEntry || churchReadingState.nextCatchUpEntry) && (
                <div className="px-4 py-3 space-y-2">
                  {churchReadingState.todayEntry && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <BookOpen className="w-4 h-4 mt-0.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            Today&apos;s reading: {churchReadingState.todayEntry.passage}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {churchReadingState.plan.title} · Day{' '}
                            {churchReadingState.todayEntry.dayIndex} of{' '}
                            {churchReadingState.totalCount}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-auto">
                        {(() => {
                          const url = buildBiblePassageUrl(
                            churchReadingState.todayEntry.passage,
                            userSettings?.churchBibleApp ?? 'biblegateway',
                            userSettings?.churchBibleCustomUrlTemplate ?? ''
                          );
                          if (!url) return null;
                          return (
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[30px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                            >
                              {BIBLE_APP_LABELS[userSettings?.churchBibleApp ?? 'biblegateway']}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          );
                        })()}
                        {churchReadingState.todayCompleted ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40">
                            <Check className="w-3.5 h-3.5" />
                            Done
                          </span>
                        ) : (
                          onQuickCompleteReading && (
                            <button
                              type="button"
                              onClick={() =>
                                void onQuickCompleteReading(
                                  churchArea.id,
                                  churchReadingState.plan.id,
                                  churchReadingState.todayEntry!
                                )
                              }
                              className="min-h-[30px] px-3 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90"
                            >
                              Done
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {churchReadingState.nextCatchUpEntry && onQuickCompleteReading && (
                    <div className="pl-6 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        Catch up: {churchReadingState.nextCatchUpEntry.passage}
                        {churchReadingState.missedEntries.length > 1
                          ? ` (${churchReadingState.missedEntries.length} earlier)`
                          : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void onQuickCompleteReading(
                            churchArea.id,
                            churchReadingState.plan.id,
                            churchReadingState.nextCatchUpEntry!
                          )
                        }
                        className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
                      >
                        Mark caught up
                      </button>
                    </div>
                  )}
                </div>
              )}

            {/* Today's Prayer Focus */}
            {churchPrayerFocus && churchPrayerFocus.todaysFocus.length > 0 && (
              <div className="px-4 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <Heart className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    <span>
                      Today&apos;s prayer focus
                      {churchPrayerFocus.focusCategories.length > 0
                        ? ` · ${churchPrayerFocus.focusCategories
                            .map((c) => PRAYER_CATEGORY_LABELS[c])
                            .join(', ')}`
                        : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateChurchTab
                        ? onNavigateChurchTab(churchArea.id, 'prayer')
                        : onNavigateArea(churchArea.id)
                    }
                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Prayer list
                  </button>
                </div>

                {churchPrayerLocked ? (
                  <div className="flex items-center justify-between gap-2 pl-5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" />
                      {churchPrayerFocus.todaysFocus.length} private prayer item
                      {churchPrayerFocus.todaysFocus.length === 1 ? '' : 's'} ready (PIN locked)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateChurchTab
                          ? onNavigateChurchTab(churchArea.id, 'prayer')
                          : onNavigateArea(churchArea.id)
                      }
                      className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
                    >
                      Unlock
                    </button>
                  </div>
                ) : (
                  <div className="pl-5 space-y-1.5">
                    {churchPrayerFocus.todaysFocus.slice(0, 3).map((req) => {
                      const prayedToday = req.lastPrayedDate === todayStr;
                      return (
                        <div
                          key={req.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span
                            className={`truncate ${
                              prayedToday
                                ? 'text-slate-400 line-through'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {req.title}
                            {req.personOrGroup ? ` · ${req.personOrGroup}` : ''}
                          </span>
                          {prayedToday ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium shrink-0">
                              Prayed
                            </span>
                          ) : (
                            onQuickMarkPrayed && (
                              <button
                                type="button"
                                onClick={() => void onQuickMarkPrayed(req)}
                                className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                              >
                                Prayed
                              </button>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Serving Today or Tomorrow */}
            {churchServingSoon.map((occ) => (
              <div
                key={`church-serv-${occ.roleId}-${occ.date}`}
                className="px-4 py-3 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Calendar className="w-4 h-4 mt-0.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      Serving: {occ.roleTitle}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {occ.date === todayStr ? 'Today' : 'Tomorrow'}
                      {occ.startTime ? ` · ${formatHHMMShort(occ.startTime)}` : ''}
                      {occ.ministry ? ` · ${occ.ministry}` : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigateChurchTab
                      ? onNavigateChurchTab(churchArea.id, 'serving')
                      : onNavigateArea(churchArea.id)
                  }
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 shrink-0"
                >
                  Schedule
                </button>
              </div>
            ))}

            {/* Prep Due Soon (Next 14 days) */}
            {churchPrepsDueSoon.slice(0, 3).map((prep) => {
              const prog = getPrepChecklistProgress(prep, tasks);
              return (
                <div
                  key={`church-prep-${prep.id}`}
                  className="px-4 py-3 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 mt-0.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        Prep: {prep.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {prep.dateDelivered ? formatShortDateYmd(prep.dateDelivered) : ''}
                        {' · '}
                        {PREPARATION_STATUS_LABELS[prep.status]}
                        {prog.total > 0 ? ` · ${prog.completed}/${prog.total} steps` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateChurchTab
                        ? onNavigateChurchTab(churchArea.id, 'prep')
                        : onNavigateArea(churchArea.id)
                    }
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 shrink-0"
                  >
                    Open prep
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Live Calendar Events Section at top of Today */}
      <section
        aria-label="Calendar events"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
      >
        <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Calendar events
            </h2>
            {calendarSettings.connected && (
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                ({todayEvents.length})
                {lastSyncedLabel ? ` · ${lastSyncedLabel}` : ''}
              </span>
            )}
          </div>

          {!calendarSettings.connected ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              Connect in Settings
            </button>
          ) : calendarTokenExpired ? (
            <button
              type="button"
              onClick={onReconnectCalendar}
              className="min-h-[32px] px-3 py-1 rounded-lg bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 transition-colors whitespace-nowrap shrink-0"
            >
              Reconnect
            </button>
          ) : (
            <button
              type="button"
              onClick={onSyncCalendarNow}
              disabled={isSyncingCalendar}
              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${isSyncingCalendar ? 'animate-spin' : ''}`}
              />
              {isSyncingCalendar ? 'Syncing...' : 'Sync now'}
            </button>
          )}
        </div>

        {calendarSyncError && (
          <div className="px-4 py-2.5 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-100 dark:border-amber-900/40 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{calendarSyncError}</span>
          </div>
        )}

        {!calendarSettings.connected ? (
          <div className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
            Calendar not connected yet. Connect your Google Calendar in Settings to view read-only events alongside your tasks.
          </div>
        ) : groupingMode === 'timeline' ? (
          <div className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            {todayEvents.length === 0
              ? 'No calendar events scheduled for today.'
              : `Showing ${todayEvents.length} ${
                  todayEvents.length === 1 ? 'event' : 'events'
                } merged into Today's chronological timeline below.`}
          </div>
        ) : todayEvents.length === 0 ? (
          <div className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
            No calendar events scheduled for today.
          </div>
        ) : (
          <div>
            {todayEvents.map((ev) => (
              <CalendarEventRow
                key={ev.id}
                event={ev}
                areasMap={areasMap}
                calendarsMap={calendarsMap}
                todayStr={todayStr}
                isOverlapping={todayOverlappingEventIds.has(ev.id)}
                unknownCoachingCandidate={getCoachingCandidateForEvent(ev)}
                onMakeTaskFromEvent={onMakeTaskFromEvent}
                onCreateCoachingFromEvent={onCreateCoachingFromCalendarEvent}
              />
            ))}
          </div>
        )}
      </section>

      {/* Pinned Card: Top 3 for Today */}
      <section
        aria-labelledby="section-top-3"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/90 dark:border-amber-900/50 overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-100 dark:border-amber-900/40 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
            <h2 id="section-top-3">Top 3 for today</h2>
          </div>
          <span className="text-xs text-amber-700 dark:text-amber-400 tabular-nums">
            {topThreeTasks.length} / 3
          </span>
        </div>

        {topThreeTasks.length === 0 ? (
          <div className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
            Star up to three tasks to pin your highest priorities here for today. Stars reset automatically each day.
          </div>
        ) : (
          <div>
            {topThreeTasks.map((task) => (
              <TaskRowItem
                key={`top3-${task.id}`}
                task={task}
                allTasks={tasks}
                areasMap={areasMap}
                clientsMap={clientsMap}
                projectsMap={projectsMap}
                useFirstNameOnly={true}
                todayStr={todayStr}
                showAreaLabel={true}
                canStarMore={canStarMore}
                selectionMode={selectionMode}
                isSelected={selectedTaskIds.has(task.id)}
                onToggleSelect={handleToggleSelect}
                onToggleStatus={onToggleStatus}
                onSelectTask={onSelectTask}
                onQuickAssign={onQuickAssign}
                onToggleStar={onToggleStar}
                onBlockTimeOnCalendar={onBlockTimeOnCalendar}
              />
            ))}
          </div>
        )}
      </section>

      {/* Upcoming Authorizations (Start Date & Expiration Date, Red when Overdue) */}
      {onCreateAuthorization &&
        onUpdateAuthorization &&
        onDeleteAuthorization && (
          <UpcomingAuthorizationsSection
            authorizations={authorizations}
            todayStr={todayStr}
            onCreateAuthorization={onCreateAuthorization}
            onUpdateAuthorization={onUpdateAuthorization}
            onDeleteAuthorization={onDeleteAuthorization}
          />
        )}

      {/* Desktop 2-column layout: Today sections on left, Inbox on right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-8">
          {/* Global "All clear" empty state when Overdue, Today, and Later This Week are all empty */}
          {isEverythingTodayAndWeekDone && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 stroke-[1.75]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                All clear
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Everything scheduled for today and this week is complete.
              </p>
            </div>
          )}

          {/* 1. OVERDUE SECTION (First in order, collapsible, with count beside header) */}
          <section aria-labelledby="section-overdue">
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={() => setOverdueCollapsed((prev) => !prev)}
                className="inline-flex items-center gap-2 text-left group focus-visible:outline-2 focus-visible:outline-sky-500 rounded-lg py-1"
              >
                {overdueCollapsed ? (
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
                <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                <h2
                  id="section-overdue"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Overdue
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums ml-1">
                  ({overdueTasks.length})
                </span>
              </button>

              <div className="flex items-center gap-3">
                {selectionMode && !overdueCollapsed && overdueTasks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleToggleGroupSelection(overdueTasks)}
                    className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    {overdueTasks.every((t) => selectedTaskIds.has(t.id))
                      ? 'Deselect all'
                      : 'Select all'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOverdueCollapsed((prev) => !prev)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  {overdueCollapsed ? 'Expand' : 'Collapse'}
                </button>
              </div>
            </div>

            {!overdueCollapsed && (
              <>
                {overdueTasks.length === 0 ? (
                  <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 text-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      All clear — no overdue tasks.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 overflow-hidden">
                    {overdueTasks.map((task) => (
                      <TaskRowItem
                        key={task.id}
                        task={task}
                        allTasks={tasks}
                        areasMap={areasMap}
                        clientsMap={clientsMap}
                        projectsMap={projectsMap}
                        useFirstNameOnly={true}
                        todayStr={todayStr}
                        showAreaLabel={true}
                        canStarMore={canStarMore}
                        selectionMode={selectionMode}
                        isSelected={selectedTaskIds.has(task.id)}
                        onToggleSelect={handleToggleSelect}
                        onToggleStatus={onToggleStatus}
                        onSelectTask={onSelectTask}
                        onQuickAssign={onQuickAssign}
                        onToggleStar={onToggleStar}
                        onBlockTimeOnCalendar={onBlockTimeOnCalendar}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          {/* 2. TODAY SECTION (Second in order, with count beside header, grouped by Area, Time of Day, or Combined Timeline) */}
          <section aria-labelledby="section-today">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <CalendarCheck className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                <h2
                  id="section-today"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  {groupingMode === 'timeline' ? 'Today Timeline' : 'Today'}
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums ml-1">
                  (
                  {groupingMode === 'timeline'
                    ? dueTodayTasks.length + todayEvents.length
                    : dueTodayTasks.length}
                  )
                </span>
              </div>
              {selectionMode && dueTodayTasks.length > 0 ? (
                <button
                  type="button"
                  onClick={() => handleToggleGroupSelection(dueTodayTasks)}
                  className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                >
                  {dueTodayTasks.every((t) => selectedTaskIds.has(t.id))
                    ? 'Deselect all'
                    : 'Select all'}
                </button>
              ) : (
                <span className="text-[11px] text-slate-400 dark:text-slate-500 sm:hidden">
                  Swipe right to complete · left to reschedule
                </span>
              )}
            </div>

            {groupingMode === 'timeline' ? (
              dueTodayTasks.length === 0 && todayEvents.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-7 text-center">
                  <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2 stroke-[1.75]" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    All clear
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    No events or tasks remaining for today.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* All-day events at top of timeline */}
                  {allDayTodayEvents.length > 0 && (
                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          All Day
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {allDayTodayEvents.length}
                        </span>
                      </div>
                      <div>
                        {allDayTodayEvents.map((ev) => (
                          <CalendarEventRow
                            key={`tl-allday-${ev.id}`}
                            event={ev}
                            areasMap={areasMap}
                            calendarsMap={calendarsMap}
                            todayStr={todayStr}
                            isOverlapping={false}
                            unknownCoachingCandidate={getCoachingCandidateForEvent(ev)}
                            onMakeTaskFromEvent={onMakeTaskFromEvent}
                            onCreateCoachingFromEvent={onCreateCoachingFromCalendarEvent}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Chronological schedule: timed events + timed tasks merged */}
                  {timedTimelineEntries.length > 0 && (
                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Schedule
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {timedTimelineEntries.length}
                        </span>
                      </div>
                      <div>
                        {timedTimelineEntries.map((entry) =>
                          entry.kind === 'event' ? (
                            <CalendarEventRow
                              key={`tl-ev-${entry.event.id}`}
                              event={entry.event}
                              areasMap={areasMap}
                              calendarsMap={calendarsMap}
                              todayStr={todayStr}
                              isOverlapping={todayOverlappingEventIds.has(
                                entry.event.id
                              )}
                              unknownCoachingCandidate={getCoachingCandidateForEvent(
                                entry.event
                              )}
                              onMakeTaskFromEvent={onMakeTaskFromEvent}
                              onCreateCoachingFromEvent={
                                onCreateCoachingFromCalendarEvent
                              }
                            />
                          ) : (
                            <TaskRowItem
                              key={`tl-task-${entry.task.id}`}
                              task={entry.task}
                              allTasks={tasks}
                              areasMap={areasMap}
                              clientsMap={clientsMap}
                              projectsMap={projectsMap}
                              useFirstNameOnly={true}
                              todayStr={todayStr}
                              showAreaLabel={true}
                              canStarMore={canStarMore}
                              selectionMode={selectionMode}
                              isSelected={selectedTaskIds.has(entry.task.id)}
                              onToggleSelect={handleToggleSelect}
                              onToggleStatus={onToggleStatus}
                              onSelectTask={onSelectTask}
                              onQuickAssign={onQuickAssign}
                              onToggleStar={onToggleStar}
                              onBlockTimeOnCalendar={onBlockTimeOnCalendar}
                            />
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {/* Untimed tasks due today under Anytime */}
                  {untimedTodayTasks.length > 0 && (
                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Anytime
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {untimedTodayTasks.length}
                        </span>
                      </div>
                      <div>
                        {untimedTodayTasks.map((task) => (
                          <TaskRowItem
                            key={`tl-any-${task.id}`}
                            task={task}
                            allTasks={tasks}
                            areasMap={areasMap}
                            clientsMap={clientsMap}
                            projectsMap={projectsMap}
                            useFirstNameOnly={true}
                            todayStr={todayStr}
                            showAreaLabel={true}
                            canStarMore={canStarMore}
                            selectionMode={selectionMode}
                            isSelected={selectedTaskIds.has(task.id)}
                            onToggleSelect={handleToggleSelect}
                            onToggleStatus={onToggleStatus}
                            onSelectTask={onSelectTask}
                            onQuickAssign={onQuickAssign}
                            onToggleStar={onToggleStar}
                            onBlockTimeOnCalendar={onBlockTimeOnCalendar}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            ) : dueTodayTasks.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-7 text-center">
                <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2 stroke-[1.75]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  All clear
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  No tasks remaining for today.
                </p>
              </div>
            ) : groupingMode === 'area' ? (
              <div className="space-y-4">
                {todayAreaGroups.map((group) => (
                  <div
                    key={group.key}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      {group.area ? (
                        <button
                          type="button"
                          onClick={() => onNavigateArea(group.area!.id)}
                          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:underline"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: group.area.color }}
                          />
                          <AreaIcon
                            name={group.area.icon}
                            className="w-3.5 h-3.5"
                          />
                          <span>{group.area.name}</span>
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                          <Inbox className="w-3.5 h-3.5 text-slate-400" />
                          <span>Inbox</span>
                        </div>
                      )}
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {group.items.length}
                      </span>
                    </div>

                    <div>
                      {group.items.map((task) => (
                        <TaskRowItem
                          key={task.id}
                          task={task}
                          allTasks={tasks}
                          areasMap={areasMap}
                          clientsMap={clientsMap}
                          projectsMap={projectsMap}
                          useFirstNameOnly={true}
                          todayStr={todayStr}
                          showAreaLabel={true}
                          accentColor={group.area?.color}
                          canStarMore={canStarMore}
                          selectionMode={selectionMode}
                          isSelected={selectedTaskIds.has(task.id)}
                          onToggleSelect={handleToggleSelect}
                          onToggleStatus={onToggleStatus}
                          onSelectTask={onSelectTask}
                          onQuickAssign={onQuickAssign}
                          onToggleStar={onToggleStar}
                          onBlockTimeOnCalendar={onBlockTimeOnCalendar}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {todayTimeGroups.map((group) => (
                  <div
                    key={group.key}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {group.label}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {group.items.length}
                      </span>
                    </div>
                    <div>
                      {group.items.map((task) => (
                        <TaskRowItem
                          key={task.id}
                          task={task}
                          allTasks={tasks}
                          areasMap={areasMap}
                          clientsMap={clientsMap}
                          projectsMap={projectsMap}
                          useFirstNameOnly={true}
                          todayStr={todayStr}
                          showAreaLabel={true}
                          canStarMore={canStarMore}
                          selectionMode={selectionMode}
                          isSelected={selectedTaskIds.has(task.id)}
                          onToggleSelect={handleToggleSelect}
                          onToggleStatus={onToggleStatus}
                          onSelectTask={onSelectTask}
                          onQuickAssign={onQuickAssign}
                          onToggleStar={onToggleStar}
                          onBlockTimeOnCalendar={onBlockTimeOnCalendar}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. LATER THIS WEEK SECTION (Third in order, with count beside header) */}
          <section aria-labelledby="section-later-week">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <h2
                  id="section-later-week"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Later This Week
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums ml-1">
                  ({laterThisWeekTasks.length})
                </span>
              </div>
              {selectionMode && laterThisWeekTasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleToggleGroupSelection(laterThisWeekTasks)}
                  className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                >
                  {laterThisWeekTasks.every((t) => selectedTaskIds.has(t.id))
                    ? 'Deselect all'
                    : 'Select all'}
                </button>
              )}
            </div>

            {laterThisWeekTasks.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  All clear for the rest of the week.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                {laterThisWeekTasks.map((task) => (
                  <TaskRowItem
                    key={task.id}
                    task={task}
                    allTasks={tasks}
                    areasMap={areasMap}
                    clientsMap={clientsMap}
                    projectsMap={projectsMap}
                    useFirstNameOnly={true}
                    todayStr={todayStr}
                    showAreaLabel={true}
                    canStarMore={canStarMore}
                    selectionMode={selectionMode}
                    isSelected={selectedTaskIds.has(task.id)}
                    onToggleSelect={handleToggleSelect}
                    onToggleStatus={onToggleStatus}
                    onSelectTask={onSelectTask}
                    onQuickAssign={onQuickAssign}
                    onToggleStar={onToggleStar}
                    onBlockTimeOnCalendar={onBlockTimeOnCalendar}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: INBOX with 1-tap quick triage */}
        <div className="lg:col-span-5 space-y-4">
          <section aria-labelledby="section-inbox">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Inbox className="w-5 h-5 text-slate-700 dark:text-slate-300" />
                <h2
                  id="section-inbox"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Inbox
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums ml-1">
                  ({inboxTasks.length})
                </span>
              </div>
              {selectionMode && inboxTasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleToggleGroupSelection(inboxTasks)}
                  className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                >
                  {inboxTasks.every((t) => selectedTaskIds.has(t.id))
                    ? 'Deselect all'
                    : 'Select all'}
                </button>
              )}
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
              <form
                onSubmit={handleInboxSubmit}
                className="p-3 border-b border-slate-100 dark:border-slate-800 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={inboxDraft}
                    onChange={(e) => {
                      setInboxDraft(e.target.value);
                      if (!e.target.value.trim()) {
                        setDismissedInboxFields({});
                      }
                    }}
                    placeholder="Add task (e.g. Call dentist tomorrow 2pm #Health !high)"
                    maxLength={300}
                    className="flex-1 min-h-[48px] sm:min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <button
                    type="submit"
                    disabled={!inboxDraft.trim() || isSubmitting}
                    className="min-h-[48px] sm:min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm sm:text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    Add
                  </button>
                </div>

                {onCreateSmartTask && hasParsedInboxMetadata && (
                  <div className="flex flex-wrap items-center gap-1.5 px-1">
                    {effectiveInboxDate && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800/70 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                        <Calendar className="w-3 h-3" />
                        <span>{formatShortDate(effectiveInboxDate)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDismissedInboxFields((p) => ({ ...p, date: true }))
                          }
                          aria-label="Remove parsed date"
                          className="ml-0.5 hover:text-sky-900 dark:hover:text-sky-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                    {effectiveInboxTime && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800/70 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 tabular-nums">
                        <Clock className="w-3 h-3" />
                        <span>{formatHHMMShort(effectiveInboxTime)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDismissedInboxFields((p) => ({ ...p, time: true }))
                          }
                          aria-label="Remove parsed time"
                          className="ml-0.5 hover:text-indigo-900 dark:hover:text-indigo-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                    {effectiveInboxAreaId && areasMap.get(effectiveInboxAreaId) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                        <Tag className="w-3 h-3" />
                        <span>{areasMap.get(effectiveInboxAreaId)!.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDismissedInboxFields((p) => ({ ...p, area: true }))
                          }
                          aria-label="Remove parsed area"
                          className="ml-0.5 hover:text-slate-900 dark:hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                    {effectiveInboxPriority !== 'none' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70 text-[11px] font-medium text-amber-700 dark:text-amber-300 capitalize">
                        <Flag className="w-3 h-3" />
                        <span>{effectiveInboxPriority}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDismissedInboxFields((p) => ({ ...p, priority: true }))
                          }
                          aria-label="Remove parsed priority"
                          className="ml-0.5 hover:text-amber-900 dark:hover:text-amber-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                    {effectiveInboxRecurrence && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        <Repeat className="w-3 h-3" />
                        <span>{describeRecurrence(effectiveInboxRecurrence)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDismissedInboxFields((p) => ({
                              ...p,
                              recurrence: true,
                            }))
                          }
                          aria-label="Remove parsed recurrence"
                          className="ml-0.5 hover:text-emerald-900 dark:hover:text-emerald-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                  </div>
                )}
              </form>

              {inboxTasks.length === 0 ? (
                <div className="p-8 text-center">
                  <Inbox className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-2 stroke-[1.75]" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    All clear
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                    Unassigned tasks land here. Tap any area or date button below a task to file it in one tap.
                  </p>
                </div>
              ) : (
                <div>
                  {inboxTasks.map((task) => (
                    <TaskRowItem
                      key={task.id}
                      task={task}
                      allTasks={tasks}
                      areasMap={areasMap}
                      activeAreas={activeAreas}
                      clientsMap={clientsMap}
                      projectsMap={projectsMap}
                      useFirstNameOnly={true}
                      todayStr={todayStr}
                      showQuickTriage={true}
                      canStarMore={canStarMore}
                      selectionMode={selectionMode}
                      isSelected={selectedTaskIds.has(task.id)}
                      onToggleSelect={handleToggleSelect}
                      onToggleStatus={onToggleStatus}
                      onSelectTask={onSelectTask}
                      onQuickAssign={onQuickAssign}
                      onToggleStar={onToggleStar}
                      onBlockTimeOnCalendar={onBlockTimeOnCalendar}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {selectionMode && onBatchUpdateTasks && (
        <BatchActionToolbar
          selectedCount={selectedTaskIds.size}
          totalSelectableCount={selectableTaskIds.length}
          areas={areas}
          todayStr={todayStr}
          isApplying={isApplyingBatch}
          onSelectAll={() => setSelectedTaskIds(new Set(selectableTaskIds))}
          onClearSelection={() => {
            setSelectedTaskIds(new Set());
            lastSelectedTaskIdRef.current = null;
          }}
          onExitSelectionMode={handleExitSelectionMode}
          onApplyBatchUpdate={handleApplyBatchUpdate}
        />
      )}
    </div>
  );
};
