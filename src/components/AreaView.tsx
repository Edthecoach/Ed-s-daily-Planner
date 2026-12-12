import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Plus,
  CheckCircle2,
  Calendar,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  Area,
  AREA_MODULE_DESCRIPTORS,
  CreateTaskInput,
  Task,
  UserSettings,
} from '../types/planner';
import { CalendarEvent, CalendarMapping } from '../types/calendar';
import {
  BodyMeasurement,
  CreateMeasurementInput,
  CreateWorkoutTemplateInput,
  FitnessDayPlan,
  FitnessSettingsPatch,
  FitnessTab,
  FitnessWeeklyPlan,
  Workout,
  WorkoutPrefillDraft,
  WorkoutTemplate,
} from '../fitness/types';
import {
  CreateProjectInput,
  Project,
  ProjectMilestone,
  ProjectTemplateSpec,
  StudyLog,
  UpdateProjectInput,
  WordLog,
  WritingIdea,
  WritingIdeaKind,
} from '../projects/types';
import {
  Client,
  CreateClientInput,
  CreateSessionInput,
  Session,
  SessionActionItem,
  UpdateClientInput,
  UpdateSessionInput,
} from '../coaching/types';
import { detectUnknownCoachingCalendarEvent } from '../coaching/coachingUtils';
import { CoachingPinGate } from '../coaching/CoachingPinGate';
import { formatReadableDate } from '../utils/plannerUtils';
import {
  findOverlappingEventIds,
  getEventLocalStartDate,
  isEventUpcomingFromDate,
} from '../utils/calendarUtils';
import { ReminderRecord } from '../types/reminders';
import {
  FamilyDateRecord,
  FamilyPlan,
  HomeList,
  MaintenanceItem,
  Person,
  Vehicle,
} from '../homeFamily/types';
import {
  ChurchMeeting,
  ChurchRecurringEvent,
  ChurchSeries,
  DevotionLog,
  DevotionReadingPlan,
  PrayerRequest,
  Preparation,
  ServiceRole,
} from '../church/types';
import type { ChurchTabId } from '../church/ChurchModuleHome';
import { AreaIcon } from './AreaIcon';
import { TaskRowItem } from './TaskRowItem';
import { CalendarEventRow } from './CalendarEventRow';
import { ErrorBoundary } from './ErrorBoundary';
import { LoadingSkeleton } from './LoadingSkeleton';

const CoachingWorkspace = lazy(() =>
  import('../coaching/CoachingWorkspace').then((m) => ({
    default: m.CoachingWorkspace,
  }))
);
const ProjectsModuleHome = lazy(() =>
  import('../projects/ProjectsModuleHome').then((m) => ({
    default: m.ProjectsModuleHome,
  }))
);
const FitnessModuleHome = lazy(() =>
  import('../fitness/FitnessModuleHome').then((m) => ({
    default: m.FitnessModuleHome,
  }))
);
const HomeModuleHome = lazy(() =>
  import('../homeFamily/HomeModuleHome').then((m) => ({
    default: m.HomeModuleHome,
  }))
);
const FamilyModuleHome = lazy(() =>
  import('../homeFamily/FamilyModuleHome').then((m) => ({
    default: m.FamilyModuleHome,
  }))
);
const ChurchModuleHome = lazy(() =>
  import('../church/ChurchModuleHome').then((m) => ({
    default: m.ChurchModuleHome,
  }))
);

interface AreaViewProps {
  uid: string;
  area: Area;
  tasks: Task[];
  events: CalendarEvent[];
  areasMap: Map<string, Area>;
  calendarsMap: Map<string, CalendarMapping>;
  calendarConnected: boolean;
  todayStr: string;
  canStarMore: boolean;
  userSettings: UserSettings;
  projects: Project[];
  wordLogs: WordLog[];
  studyLogs: StudyLog[];
  writingIdeas: WritingIdea[];
  deepLinkProjectId?: string | null;
  onClearDeepLinkProject?: () => void;
  clients: Client[];
  sessions: Session[];
  coachingAreaIds: Set<string>;
  coachingAttentionDays: number;
  coachingNoteTemplate: string;
  coachingPinEnabled: boolean;
  coachingPinHash: string | null;
  coachingUnlocked: boolean;
  deepLinkCoachingSessionId?: string | null;
  deepLinkCoachingQuickNote?: boolean;
  onClearDeepLinkCoaching?: () => void;
  onUnlockCoaching: () => void;
  onLockCoaching: () => void;
  onOpenSettings: () => void;
  workouts: Workout[];
  workoutTemplates: WorkoutTemplate[];
  measurements: BodyMeasurement[];
  fitnessPlans: FitnessWeeklyPlan[];
  initialFitnessTab?: FitnessTab;
  onClearInitialFitnessTab?: () => void;
  maintenanceItems: MaintenanceItem[];
  vehicles: Vehicle[];
  homeLists: HomeList[];
  people: Person[];
  familyDates: FamilyDateRecord[];
  familyPlans: FamilyPlan[];
  preparations: Preparation[];
  churchSeries: ChurchSeries[];
  prayerRequests: PrayerRequest[];
  serviceRoles: ServiceRole[];
  churchRecurringEvents: ChurchRecurringEvent[];
  churchMeetings: ChurchMeeting[];
  devotionLogs: DevotionLog[];
  devotionPlans: DevotionReadingPlan[];
  initialChurchTab?: ChurchTabId;
  churchPrayerUnlocked: boolean;
  onUnlockChurchPrayer: () => void;
  onLockChurchPrayer: () => void;
  reminders: ReminderRecord[];
  onOpenQuickCapture: () => void;
  onAddTaskToArea: (title: string, areaId: string, dueDate: string | null) => Promise<void>;
  onCreateCoachingTask: (input: CreateTaskInput) => Promise<string>;
  onToggleStatus: (task: Task) => Promise<void>;
  onSelectTask: (task: Task) => void;
  onQuickAssign: (taskId: string, areaId: string | null, dueDate: string | null) => void;
  onToggleStar: (task: Task) => Promise<void>;
  onMakeTaskFromEvent: (event: CalendarEvent) => Promise<void>;
  onCreateCoachingFromCalendarEvent: (
    event: CalendarEvent,
    guessedName: string
  ) => void;
  onCreateProject: (
    input: CreateProjectInput,
    template?: ProjectTemplateSpec | null
  ) => Promise<void>;
  onUpdateProject: (projectId: string, input: UpdateProjectInput) => Promise<void>;
  onDeleteProject: (project: Project) => Promise<void>;
  onApplyProjectTemplate: (
    project: Project,
    template: ProjectTemplateSpec
  ) => Promise<void>;
  onLogWords: (input: {
    areaId: string;
    projectId: string | null;
    date: string;
    words: number;
    minutes: number | null;
    notes: string;
  }) => Promise<void>;
  onDeleteWordLog: (logId: string) => Promise<void>;
  onLogStudy: (input: {
    areaId: string;
    projectId: string | null;
    date: string;
    minutes: number;
    notes: string;
  }) => Promise<void>;
  onDeleteStudyLog: (logId: string) => Promise<void>;
  onCreateIdea: (input: {
    areaId: string;
    projectId: string | null;
    title: string;
    content: string;
    kind: WritingIdeaKind;
  }) => Promise<void>;
  onDeleteIdea: (ideaId: string) => Promise<void>;
  onTurnIdeaIntoTask: (idea: WritingIdea) => Promise<void>;
  onToggleRestDay: (dateYmd: string) => Promise<void>;
  onCompleteLearningMilestone: (
    project: Project,
    milestone: ProjectMilestone
  ) => Promise<void>;
  onCreateClient: (input: CreateClientInput) => Promise<string>;
  onUpdateClient: (clientId: string, input: UpdateClientInput) => Promise<void>;
  onSaveClientGoals: (clientId: string, goals: string) => Promise<void>;
  onSaveClientNotes: (clientId: string, notes: string) => Promise<void>;
  onArchiveClient: (clientId: string, archived: boolean) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
  onCreateSessionSeries: (
    input: CreateSessionInput,
    occurrences: number
  ) => Promise<Session[]>;
  onUpdateSession: (
    sessionId: string,
    input: UpdateSessionInput
  ) => Promise<void>;
  onUpdateSessionActionItems: (
    sessionId: string,
    commitments: SessionActionItem[],
    nextSteps: SessionActionItem[]
  ) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onOpenQuickWorkoutLog: (areaId: string) => void;
  onOpenWorkoutForm: (
    areaId: string,
    opts?: {
      editingWorkout?: Workout | null;
      prefill?: WorkoutPrefillDraft | null;
    }
  ) => void;
  onDeleteWorkout: (workoutId: string) => Promise<void>;
  onCreateWorkoutTemplate: (input: CreateWorkoutTemplateInput) => Promise<void>;
  onDeleteWorkoutTemplate: (templateId: string) => Promise<void>;
  onSeedStarterWorkoutTemplates: (areaId: string) => Promise<void>;
  onCreateMeasurement: (input: CreateMeasurementInput) => Promise<void>;
  onDeleteMeasurement: (measurementId: string) => Promise<void>;
  onSaveFitnessWeeklyPlan: (areaId: string, days: FitnessDayPlan[]) => Promise<void>;
  onSyncFitnessPlanToTasks: (areaId: string, days: FitnessDayPlan[]) => Promise<void>;
  onUpdateFitnessSettings: (patch: FitnessSettingsPatch) => Promise<void>;
}

export const AreaView: React.FC<AreaViewProps> = ({
  uid,
  area,
  tasks,
  events,
  areasMap,
  calendarsMap,
  calendarConnected,
  todayStr,
  canStarMore,
  userSettings,
  projects,
  wordLogs,
  studyLogs,
  writingIdeas,
  deepLinkProjectId,
  onClearDeepLinkProject,
  clients,
  sessions,
  coachingAreaIds,
  coachingAttentionDays,
  coachingNoteTemplate,
  coachingPinEnabled,
  coachingPinHash,
  coachingUnlocked,
  deepLinkCoachingSessionId,
  deepLinkCoachingQuickNote,
  onClearDeepLinkCoaching,
  onUnlockCoaching,
  onLockCoaching,
  onOpenSettings,
  workouts,
  workoutTemplates,
  measurements,
  fitnessPlans,
  initialFitnessTab,
  onClearInitialFitnessTab,
  maintenanceItems,
  vehicles,
  homeLists,
  people,
  familyDates,
  familyPlans,
  preparations,
  churchSeries,
  prayerRequests,
  serviceRoles,
  churchRecurringEvents,
  churchMeetings,
  devotionLogs,
  devotionPlans,
  initialChurchTab,
  churchPrayerUnlocked,
  onUnlockChurchPrayer,
  onLockChurchPrayer,
  reminders,
  onOpenQuickCapture,
  onAddTaskToArea,
  onCreateCoachingTask,
  onToggleStatus,
  onSelectTask,
  onQuickAssign,
  onToggleStar,
  onMakeTaskFromEvent,
  onCreateCoachingFromCalendarEvent,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onApplyProjectTemplate,
  onLogWords,
  onDeleteWordLog,
  onLogStudy,
  onDeleteStudyLog,
  onCreateIdea,
  onDeleteIdea,
  onTurnIdeaIntoTask,
  onToggleRestDay,
  onCompleteLearningMilestone,
  onCreateClient,
  onUpdateClient,
  onSaveClientGoals,
  onSaveClientNotes,
  onArchiveClient,
  onDeleteClient,
  onCreateSessionSeries,
  onUpdateSession,
  onUpdateSessionActionItems,
  onDeleteSession,
  onOpenQuickWorkoutLog,
  onOpenWorkoutForm,
  onDeleteWorkout,
  onCreateWorkoutTemplate,
  onDeleteWorkoutTemplate,
  onSeedStarterWorkoutTemplates,
  onCreateMeasurement,
  onDeleteMeasurement,
  onSaveFitnessWeeklyPlan,
  onSyncFitnessPlanToTasks,
  onUpdateFitnessSettings,
}) => {
  const hasSpecializedModule = area.type !== 'list';
  const [activeTab, setActiveTab] = useState<'module' | 'tasks'>(
    hasSpecializedModule ? 'module' : 'tasks'
  );
  const [titleDraft, setTitleDraft] = useState('');
  const [dueDateDraft, setDueDateDraft] = useState<string>('');
  const [showCompleted, setShowCompleted] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [eventsExpanded, setEventsExpanded] = useState(false);

  useEffect(() => {
    setActiveTab(area.type !== 'list' ? 'module' : 'tasks');
  }, [area.id, area.type]);

  // Coaching-type area gets its dedicated 4-tab home screen (Clients, Sessions, Tasks, Overview) behind optional PIN lock
  if (area.type === 'coaching') {
    return (
      <div className="pb-24 lg:pb-12">
        <ErrorBoundary moduleName={area.name} resetKey={area.id}>
          <CoachingPinGate
            uid={uid}
            pinEnabled={coachingPinEnabled}
            pinHash={coachingPinHash}
            unlocked={coachingUnlocked}
            onUnlock={onUnlockCoaching}
            onOpenSettings={onOpenSettings}
          >
            <Suspense fallback={<LoadingSkeleton label={`Loading ${area.name}…`} />}>
              <CoachingWorkspace
                area={area}
                clients={clients}
                sessions={sessions}
                tasks={tasks}
                areasMap={areasMap}
                calendarEvents={events}
                coachingAreaIds={coachingAreaIds}
                todayStr={todayStr}
                attentionDays={coachingAttentionDays}
                noteTemplate={coachingNoteTemplate}
                pinEnabled={coachingPinEnabled}
                canStarMore={canStarMore}
                deepLinkSessionId={deepLinkCoachingSessionId}
                deepLinkQuickNote={deepLinkCoachingQuickNote}
                onClearDeepLink={onClearDeepLinkCoaching}
                onLockNow={onLockCoaching}
                onCreateClient={onCreateClient}
                onUpdateClient={onUpdateClient}
                onSaveClientGoals={onSaveClientGoals}
                onSaveClientNotes={onSaveClientNotes}
                onArchiveClient={onArchiveClient}
                onDeleteClient={onDeleteClient}
                onCreateSession={onCreateSessionSeries}
                onUpdateSession={onUpdateSession}
                onUpdateSessionActionItems={onUpdateSessionActionItems}
                onDeleteSession={onDeleteSession}
                onCreateTask={onCreateCoachingTask}
                onToggleTask={onToggleStatus}
                onToggleStar={onToggleStar}
                onSelectTask={onSelectTask}
                onCreateCoachingFromCalendarEvent={onCreateCoachingFromCalendarEvent}
              />
            </Suspense>
          </CoachingPinGate>
        </ErrorBoundary>
      </div>
    );
  }

  // Projects-type area (Writing Projects / Learning Projects) gets its dedicated 3-tab screen (Projects, Tasks, Progress)
  if (area.type === 'projects') {
    return (
      <div className="pb-24 lg:pb-12">
        <ErrorBoundary moduleName={area.name} resetKey={area.id}>
          <Suspense fallback={<LoadingSkeleton label={`Loading ${area.name}…`} />}>
            <ProjectsModuleHome
              area={area}
              projects={projects}
              allTasks={tasks}
              areasMap={areasMap}
              wordLogs={wordLogs}
              studyLogs={studyLogs}
              writingIdeas={writingIdeas}
              userSettings={userSettings}
              todayStr={todayStr}
              initialProjectId={deepLinkProjectId}
              onClearInitialProject={onClearDeepLinkProject}
              onCreateProject={onCreateProject}
              onUpdateProject={onUpdateProject}
              onDeleteProject={onDeleteProject}
              onApplyTemplate={onApplyProjectTemplate}
              onLogWords={onLogWords}
              onDeleteWordLog={onDeleteWordLog}
              onLogStudy={onLogStudy}
              onDeleteStudyLog={onDeleteStudyLog}
              onCreateIdea={onCreateIdea}
              onDeleteIdea={onDeleteIdea}
              onTurnIdeaIntoTask={onTurnIdeaIntoTask}
              onToggleRestDay={onToggleRestDay}
              onCreateTask={onCreateCoachingTask}
              onToggleTaskStatus={onToggleStatus}
              onSelectTask={onSelectTask}
              onQuickAssignTask={onQuickAssign}
              onToggleStarTask={onToggleStar}
              canStarMore={canStarMore}
              onCompleteLearningMilestone={onCompleteLearningMilestone}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  // Fitness-type area gets its dedicated 4-tab home screen (Log, Plan, Progress, Tasks)
  if (area.type === 'fitness') {
    const activeAreasList = Array.from(areasMap.values()).filter(
      (a) => !a.archived
    );
    const areaWorkouts = workouts.filter((w) => w.areaId === area.id);
    const areaTemplates = workoutTemplates.filter((t) => t.areaId === area.id);
    const areaPlan =
      fitnessPlans.find((p) => p.areaId === area.id) ?? null;

    return (
      <div className="pb-24 lg:pb-12">
        <ErrorBoundary moduleName={area.name} resetKey={area.id}>
          <Suspense fallback={<LoadingSkeleton label={`Loading ${area.name}…`} />}>
            <FitnessModuleHome
              area={area}
              areasMap={areasMap}
              activeAreas={activeAreasList}
              tasks={tasks.filter((t) => t.areaId === area.id)}
              allTasks={tasks}
              todayStr={todayStr}
              userSettings={userSettings}
              workouts={areaWorkouts}
              templates={areaTemplates}
              measurements={measurements}
              weeklyPlan={areaPlan}
              initialTab={initialFitnessTab}
              onTabConsumed={onClearInitialFitnessTab}
              onOpenQuickLog={() => onOpenQuickWorkoutLog(area.id)}
              onOpenWorkoutForm={(opts) => onOpenWorkoutForm(area.id, opts)}
              onDeleteWorkout={onDeleteWorkout}
              onCreateTemplate={onCreateWorkoutTemplate}
              onDeleteTemplate={onDeleteWorkoutTemplate}
              onSeedStarterTemplates={() => onSeedStarterWorkoutTemplates(area.id)}
              onCreateMeasurement={onCreateMeasurement}
              onDeleteMeasurement={onDeleteMeasurement}
              onSaveWeeklyPlan={(days) => onSaveFitnessWeeklyPlan(area.id, days)}
              onSyncPlanToTasks={(days) => onSyncFitnessPlanToTasks(area.id, days)}
              onUpdateFitnessSettings={onUpdateFitnessSettings}
              onCreateTask={onAddTaskToArea}
              onToggleTaskStatus={onToggleStatus}
              onSelectTask={onSelectTask}
              onQuickAssignTask={onQuickAssign}
              onToggleStarTask={onToggleStar}
              canStarMore={canStarMore}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  // Home-type area gets its dedicated 4-tab home screen (Tasks, Maintenance, Lists, Projects)
  if (area.type === 'home') {
    const activeAreasList = Array.from(areasMap.values()).filter(
      (a) => !a.archived
    );
    return (
      <div className="pb-24 lg:pb-12">
        <ErrorBoundary moduleName={area.name} resetKey={area.id}>
          <Suspense fallback={<LoadingSkeleton label={`Loading ${area.name}…`} />}>
            <HomeModuleHome
              uid={uid}
              area={area}
              todayStr={todayStr}
              allTasks={tasks}
              areasMap={areasMap}
              activeAreas={activeAreasList}
              projects={projects}
              maintenanceItems={maintenanceItems}
              vehicles={vehicles}
              homeLists={homeLists}
              reminders={reminders}
              notificationPrefs={userSettings}
              onToggleTask={onToggleStatus}
              onSelectTask={onSelectTask}
              onToggleStarTask={onToggleStar}
              onOpenNewTaskModal={onOpenQuickCapture}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  // Family-type area gets its dedicated 4-tab home screen (Tasks, People, Dates, Plans)
  if (area.type === 'family') {
    const activeAreasList = Array.from(areasMap.values()).filter(
      (a) => !a.archived
    );
    return (
      <div className="pb-24 lg:pb-12">
        <ErrorBoundary moduleName={area.name} resetKey={area.id}>
          <Suspense fallback={<LoadingSkeleton label={`Loading ${area.name}…`} />}>
            <FamilyModuleHome
              uid={uid}
              area={area}
              todayStr={todayStr}
              allTasks={tasks}
              areasMap={areasMap}
              activeAreas={activeAreasList}
              events={events}
              calendarsMap={calendarsMap}
              people={people}
              familyDates={familyDates}
              familyPlans={familyPlans}
              onToggleTask={onToggleStatus}
              onSelectTask={onSelectTask}
              onToggleStarTask={onToggleStar}
              onMakeTaskFromEvent={onMakeTaskFromEvent}
              onOpenNewTaskModal={onOpenQuickCapture}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  // Church-type area gets its dedicated 5-tab home screen (Tasks, Prep, Prayer, Serving, Devotions)
  if (area.type === 'church') {
    const activeAreasList = Array.from(areasMap.values()).filter(
      (a) => !a.archived
    );
    return (
      <div className="pb-24 lg:pb-12">
        <ErrorBoundary moduleName={area.name} resetKey={area.id}>
          <Suspense fallback={<LoadingSkeleton label={`Loading ${area.name}…`} />}>
            <ChurchModuleHome
              uid={uid}
              area={area}
              tasks={tasks.filter((t) => t.areaId === area.id)}
              allTasks={tasks}
              areasMap={areasMap}
              activeAreas={activeAreasList}
              events={events}
              calendarsMap={calendarsMap}
              people={people}
              preparations={preparations}
              churchSeries={churchSeries}
              prayerRequests={prayerRequests}
              serviceRoles={serviceRoles}
              churchRecurringEvents={churchRecurringEvents}
              churchMeetings={churchMeetings}
              devotionLogs={devotionLogs}
              devotionPlans={devotionPlans}
              settings={userSettings}
              todayStr={todayStr}
              initialTab={initialChurchTab}
              prayerUnlocked={churchPrayerUnlocked}
              onUnlockPrayer={onUnlockChurchPrayer}
              onLockPrayer={onLockChurchPrayer}
              onToggleTask={onToggleStatus}
              onSelectTask={onSelectTask}
              onToggleStarTask={onToggleStar}
              onOpenNewTaskModal={onOpenQuickCapture}
              onMakeTaskFromEvent={onMakeTaskFromEvent}
              onOpenSettings={onOpenSettings}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  // Upcoming calendar events mapped to this area (collapsed by default)
  const areaUpcomingEvents = events
    .filter(
      (ev) => ev.areaId === area.id && isEventUpcomingFromDate(ev, todayStr)
    )
    .sort((a, b) => {
      const aDate = getEventLocalStartDate(a);
      const bDate = getEventLocalStartDate(b);
      if (aDate !== bDate) return aDate.localeCompare(bDate);
      if (a.allDay && !b.allDay) return -1;
      if (!a.allDay && b.allDay) return 1;
      const aMs = new Date(a.start).getTime();
      const bMs = new Date(b.start).getTime();
      if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && aMs !== bMs) {
        return aMs - bMs;
      }
      return a.title.localeCompare(b.title);
    });
  const areaOverlappingEventIds = findOverlappingEventIds(areaUpcomingEvents);

  const areaTopTasks = tasks.filter(
    (t) => t.areaId === area.id && t.parentId === null
  );

  const visibleTasks = showCompleted
    ? areaTopTasks
    : areaTopTasks.filter((t) => t.status === 'open');

  const completedCount = areaTopTasks.filter((t) => t.status === 'done').length;
  const openCount = areaTopTasks.filter((t) => t.status === 'open').length;

  const overdueGroup: Task[] = [];
  const datedGroupsMap = new Map<string, Task[]>();
  const undatedGroup: Task[] = [];

  for (const task of visibleTasks) {
    if (!task.dueDate) {
      undatedGroup.push(task);
    } else if (task.dueDate < todayStr && task.status === 'open') {
      overdueGroup.push(task);
    } else {
      const existing = datedGroupsMap.get(task.dueDate) || [];
      existing.push(task);
      datedGroupsMap.set(task.dueDate, existing);
    }
  }

  const sortedDateKeys = Array.from(datedGroupsMap.keys()).sort((a, b) =>
    a.localeCompare(b)
  );

  const dateSections: {
    key: string;
    title: string;
    isOverdue?: boolean;
    items: Task[];
  }[] = [];

  if (overdueGroup.length > 0) {
    dateSections.push({
      key: 'overdue',
      title: 'Overdue',
      isOverdue: true,
      items: overdueGroup,
    });
  }

  for (const dateKey of sortedDateKeys) {
    dateSections.push({
      key: dateKey,
      title: formatReadableDate(dateKey, todayStr),
      items: datedGroupsMap.get(dateKey) || [],
    });
  }

  if (undatedGroup.length > 0) {
    dateSections.push({
      key: 'no-date',
      title: 'No Due Date',
      items: undatedGroup,
    });
  }

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = titleDraft.trim();
    if (!trimmed || isAdding) return;
    setIsAdding(true);
    try {
      await onAddTaskToArea(trimmed, area.id, dueDateDraft || null);
      setTitleDraft('');
    } finally {
      setIsAdding(false);
    }
  };

  const descriptor = AREA_MODULE_DESCRIPTORS[area.type];
  const moduleTabLabel = 'Workspace';

  const showingTasks = !hasSpecializedModule || activeTab === 'tasks';

  return (
    <div className="space-y-6 pb-24 lg:pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3.5">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-sm shrink-0"
            style={{ backgroundColor: area.color }}
          >
            <AreaIcon name={area.icon} className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {area.name}
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {descriptor.label} · {openCount} open · {completedCount} completed
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          {hasSpecializedModule && (
            <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('module')}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'module'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {moduleTabLabel}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('tasks')}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  activeTab === 'tasks'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Tasks ({openCount})
              </button>
            </div>
          )}

          {showingTasks && (
            <button
              type="button"
              onClick={() => setShowCompleted((prev) => !prev)}
              className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {showCompleted ? (
                <>
                  <EyeOff className="w-4 h-4 text-slate-400" />
                  Hide completed ({completedCount})
                </>
              ) : (
                <>
                  <Eye className="w-4 h-4 text-slate-400" />
                  Show completed ({completedCount})
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Collapsed-by-default Upcoming Calendar Events section above workspace/tasks */}
      {(calendarConnected || areaUpcomingEvents.length > 0) && (
        <section
          aria-label={`Upcoming events in ${area.name}`}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
        >
          <button
            type="button"
            onClick={() => setEventsExpanded((prev) => !prev)}
            aria-expanded={eventsExpanded}
            className="w-full px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/70 transition-colors"
          >
            <div className="flex items-center gap-2">
              {eventsExpanded ? (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <Calendar
                className="w-4 h-4 shrink-0"
                style={{ color: area.color }}
              />
              <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Upcoming events
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                ({areaUpcomingEvents.length})
              </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {eventsExpanded ? 'Hide' : 'Show'}
            </span>
          </button>

          {eventsExpanded && (
            <div className="border-t border-slate-100 dark:border-slate-800">
              {areaUpcomingEvents.length === 0 ? (
                <div className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
                  No upcoming events mapped to {area.name}. Map a calendar or add a keyword rule in Settings to route events here.
                </div>
              ) : (
                areaUpcomingEvents.map((ev) => {
                  const candidate =
                    coachingAreaIds.size > 0
                      ? detectUnknownCoachingCalendarEvent(
                          ev,
                          clients,
                          sessions,
                          coachingAreaIds
                        )
                      : null;
                  return (
                    <CalendarEventRow
                      key={ev.id}
                      event={ev}
                      areasMap={areasMap}
                      calendarsMap={calendarsMap}
                      todayStr={todayStr}
                      showDate={true}
                      isOverlapping={areaOverlappingEventIds.has(ev.id)}
                      unknownCoachingCandidate={
                        candidate?.isCandidate
                          ? { guessedName: candidate.guessedName }
                          : null
                      }
                      onMakeTaskFromEvent={onMakeTaskFromEvent}
                      onCreateCoachingFromEvent={
                        coachingAreaIds.size > 0
                          ? onCreateCoachingFromCalendarEvent
                          : undefined
                      }
                    />
                  );
                })
              )}
            </div>
          )}
        </section>
      )}

      {/* Area Task List View */}
      {showingTasks && (
        <>

      <form
        onSubmit={handleAddSubmit}
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shadow-2xs"
      >
        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          placeholder={`Add a task in ${area.name}...`}
          maxLength={300}
          className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <div className="flex items-center gap-2">
          <div className="relative flex items-center">
            <Calendar className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="date"
              value={dueDateDraft}
              onChange={(e) => setDueDateDraft(e.target.value)}
              aria-label="Optional due date"
              className="min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <button
            type="submit"
            disabled={!titleDraft.trim() || isAdding}
            style={{ backgroundColor: area.color }}
            className="min-h-[44px] px-4 py-2 rounded-xl text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Task
          </button>
        </div>
      </form>

      {dateSections.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
          <CheckCircle2
            className="w-9 h-9 mx-auto mb-3 stroke-[1.75]"
            style={{ color: area.color }}
          />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            All clear in {area.name}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            {completedCount > 0 && !showCompleted
              ? `You have ${completedCount} completed ${
                  completedCount === 1 ? 'task' : 'tasks'
                } hidden. Use "Show completed" above to review them.`
              : `Use the field above to add your first task to ${area.name}.`}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {dateSections.map((section) => (
            <section
              key={section.key}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
            >
              <div
                className={`px-4 py-2.5 border-b flex items-center justify-between ${
                  section.isOverdue
                    ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-100 dark:border-rose-900/40 text-rose-700 dark:text-rose-300'
                    : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <h2 className="text-xs font-semibold">{section.title}</h2>
                <span className="text-xs opacity-75 tabular-nums">
                  {section.items.length}
                </span>
              </div>

              <div>
                {section.items.map((task) => (
                  <TaskRowItem
                    key={task.id}
                    task={task}
                    allTasks={tasks}
                    areasMap={areasMap}
                    todayStr={todayStr}
                    showAreaLabel={true}
                    accentColor={area.color}
                    canStarMore={canStarMore}
                    onToggleStatus={onToggleStatus}
                    onSelectTask={onSelectTask}
                    onQuickAssign={onQuickAssign}
                    onToggleStar={onToggleStar}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
        </>
      )}
    </div>
  );
};
