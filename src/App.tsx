/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { User } from 'firebase/auth';
import {
  Archive,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  Keyboard,
  LayoutGrid,
  MessageSquare,
  Mic,
  Search,
  Settings as SettingsIcon,
  Plus,
  CheckSquare,
  LogIn,
  Activity,
  Heart,
  X,
} from 'lucide-react';
import {
  BatchTaskUpdatePatch,
  TaskUndoSnapshot,
  batchUpdateTasks,
  createArea,
  createTask,
  deleteTaskWithSubtasks,
  ensureUserInitialized,
  getDefaultUserSettings,
  quickAssignTask,
  reorderAreas,
  reorderTasks,
  rescheduleTasksToDate,
  restoreTasksBatch,
  setAreaArchived,
  setTaskSomedayStatus,
  signInWithGoogle,
  signOutUser,
  skipRecurringOccurrence,
  subscribeToAreas,
  subscribeToAuth,
  subscribeToTasks,
  subscribeToUserSettings,
  toggleTaskStarForToday,
  toggleTaskStatus,
  updateArea,
  updateChurchSettings,
  updateCoachingSettings,
  updateFitnessSettings,
  updateProjectSettings,
  updateSafetyAndSearchSettings,
  updateTaskDetails,
  updateUserDeviceTokens,
  updateUserNotificationSettings,
  updateUserSettings,
} from './services/plannerRepository';
import {
  connectGoogleCalendar,
  createGoogleCalendarTimeBlock,
  disconnectGoogleCalendar,
  getDefaultCalendarSettings,
  hasCalendarAccessToken,
  subscribeToCalendarEvents,
  subscribeToCalendarSettings,
  subscribeToCalendarTokenState,
  syncAllEnabledCalendars,
  updateCalendarMappingsAndRules,
} from './services/calendarRepository';
import {
  DailyCheckinRecord,
  FocusSessionRecord,
  logFocusSessionToCloud,
  saveDailyCheckinToCloud,
  subscribeToDailyCheckins,
  subscribeToFocusSessions,
} from './services/productivitySyncRepository';
import {
  AuthorizationRecord,
  CreateAuthorizationInput,
  UpdateAuthorizationInput,
  createAuthorization,
  deleteAuthorization,
  subscribeToAuthorizations,
  updateAuthorization,
} from './services/authorizationRepository';
import { ProposedPlannerAction } from './services/geminiClient';
import {
  cancelPendingRemindersForTaskIds,
  deleteRemindersForSessionIds,
  dismissReminder,
  markReminderSentLocally,
  recalculateAllOpenTaskReminders,
  refreshCoachingSessionReminderTitles,
  snoozeReminderOneHour,
  subscribeToReminders,
  syncCalendarEventReminders,
  syncChurchServingReminders,
  syncFamilyDateReminders,
  syncReminderForCoachingSession,
  syncRemindersForTask,
} from './services/reminderRepository';
import {
  enableNotificationsOnThisDevice,
  sendTestNotification,
  subscribeToForegroundFcmMessages,
} from './services/notificationService';
import {
  Area,
  CreateAreaInput,
  CreateTaskInput,
  RecurringMutationScope,
  SafetyAndSearchSettingsPatch,
  Task,
  UpdateAreaInput,
  UpdateTaskDetailsInput,
  UserSettings,
} from './types/planner';
import {
  CalendarEvent,
  CalendarKeywordRule,
  CalendarMapping,
  CalendarSettings,
} from './types/calendar';
import {
  InAppDueReminder,
  NotificationPreferences,
  ReminderRecord,
} from './types/reminders';
import { formatReadableDate, getTodayDateString } from './utils/plannerUtils';
import {
  getEventLocalStartDate,
  getEventLocalStartTimeHHMM,
} from './utils/calendarUtils';
import { getBrowserTimezone } from './utils/reminderUtils';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AreaIcon } from './components/AreaIcon';
import { TodayInboxView } from './components/TodayInboxView';
import { AreaView } from './components/AreaView';
import { TaskDetailSheet } from './components/TaskDetailSheet';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { LoadingSkeleton } from './components/LoadingSkeleton';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { OnboardingModal } from './components/OnboardingModal';
import { UndoToast, UndoToastItem } from './components/UndoToast';
import { MobileAreasSheet } from './components/MobileAreasSheet';
import { ChatbotDrawer } from './components/ChatbotDrawer';
import { EveningShutdownModal } from './components/EveningShutdownModal';
import {
  ConfirmTimeBlockPayload,
  ConfirmTimeBlockOutcome,
  TimeBlockModal,
} from './components/TimeBlockModal';
import { TrashItem } from './types/trash';
import {
  moveProjectToTrash,
  moveTaskToTrash,
  moveWritingIdeaToTrash,
  permanentlyDeleteTrashItem,
  purgeExpiredTrashItems,
  restoreTrashItem,
  subscribeToTrash,
} from './services/trashRepository';
import { buildSearchIndex, SearchIndexedDoc } from './search/searchEngine';
import {
  buildFullBackupPayload,
  buildTasksCsv,
  buildWordLogsCsv,
  buildWorkoutsCsv,
  CadenceBackupFile,
  downloadTextFile,
} from './backup/backupService';
import { executeBackupRestore } from './backup/backupExecutor';

const UpcomingView = lazy(() =>
  import('./components/UpcomingView').then((m) => ({ default: m.UpcomingView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const WeeklyReviewView = lazy(() =>
  import('./components/WeeklyReviewView').then((m) => ({
    default: m.WeeklyReviewView,
  }))
);
const SomedayView = lazy(() =>
  import('./components/SomedayView').then((m) => ({ default: m.SomedayView }))
);
const AssistantView = lazy(() =>
  import('./components/AssistantView').then((m) => ({ default: m.AssistantView }))
);
import type { AssistantTabId } from './components/AssistantView';
import {
  saveWeeklyReview,
  subscribeToWeeklyReviews,
} from './services/modulesRepository';
import {
  SaveWeeklyReviewInput,
  WeeklyReview,
} from './types/modules';
import {
  createMeasurement,
  createWorkout,
  createWorkoutTemplate,
  deleteMeasurement,
  deleteWorkout,
  deleteWorkoutTemplate,
  saveFitnessWeeklyPlan,
  seedStarterWorkoutTemplates,
  subscribeToFitnessPlans,
  subscribeToMeasurements,
  subscribeToWorkouts,
  subscribeToWorkoutTemplates,
  syncFitnessPlanToTasks,
  updateWorkout,
} from './fitness/fitnessRepository';
import {
  BodyMeasurement,
  CreateMeasurementInput,
  CreateWorkoutInput,
  CreateWorkoutTemplateInput,
  FitnessDayPlan,
  FitnessSettingsPatch,
  FitnessTab,
  FitnessWeeklyPlan,
  STARTER_WORKOUT_TEMPLATES,
  UpdateWorkoutInput,
  Workout,
  WorkoutPrefillDraft,
  WorkoutTemplate,
  WorkoutType,
} from './fitness/types';
import { QuickWorkoutModal } from './fitness/QuickWorkoutModal';
import { WorkoutFormModal } from './fitness/WorkoutFormModal';
import {
  applyProjectTemplate,
  createProjectV2,
  createStudyLog,
  createWordLog,
  createWritingIdea,
  deleteProjectV2,
  deleteStudyLog,
  deleteWordLog,
  deleteWritingIdea,
  subscribeToProjectsV2,
  subscribeToStudyLogs,
  subscribeToWordLogs,
  subscribeToWritingIdeas,
  updateProjectV2,
} from './projects/projectsRepository';
import {
  CreateProjectInput,
  Project,
  ProjectMilestone,
  ProjectMode,
  ProjectSettingsPatch,
  ProjectTemplateSpec,
  StudyLog,
  UpdateProjectInput,
  WordLog,
  WritingIdea,
  WritingIdeaKind,
} from './projects/types';
import {
  addDaysYmd,
  detectAreaProjectMode,
} from './projects/projectStats';
import { QuickLogModal } from './projects/QuickLogModal';
import {
  createClient,
  createScheduledSessionsSeries,
  createSession,
  deleteClientWithSessions,
  deleteSession,
  saveClientGoals,
  saveClientNotes,
  setClientArchived,
  subscribeToClients,
  subscribeToSessions,
  syncLinkedSessionsWithCalendarEvents,
  updateClient,
  updateSession,
  updateSessionActionItems,
} from './coaching/coachingRepository';
import {
  Client,
  CreateClientInput,
  CreateSessionInput,
  Session,
  SessionActionItem,
  UpdateClientInput,
  UpdateSessionInput,
} from './coaching/types';
import { CreateFromCalendarEventModal } from './coaching/CreateFromCalendarEventModal';
import {
  completeMaintenanceItem,
  createGiftOrCardTask,
  ensureDueMaintenanceTask,
  logPersonContact,
  subscribeToFamilyDates,
  subscribeToFamilyPlans,
  subscribeToHomeLists,
  subscribeToMaintenanceItems,
  subscribeToPeople,
  subscribeToVehicles,
  updatePerson,
} from './homeFamily/homeFamilyRepository';
import {
  FamilyDateRecord,
  FamilyPlan,
  HomeList,
  MaintenanceItem,
  Person,
  Vehicle,
} from './homeFamily/types';
import {
  addDaysYMD,
  buildUpcomingDatesTimeline,
  evaluateMaintenanceStatus,
  UpcomingFamilyDateItem,
} from './homeFamily/homeFamilyStats';
import { PWAInstallButton } from './components/PWAInstallButton';
import { InAppReminderBanner } from './components/InAppReminderBanner';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  ChurchMeeting,
  ChurchRecurringEvent,
  ChurchSeries,
  ChurchSettingsPatch,
  DevotionLog,
  DevotionPlanEntry,
  DevotionReadingPlan,
  PrayerCategory,
  PrayerRequest,
  Preparation,
  ServiceRole,
} from './church/types';
import {
  createDevotionLog,
  createPrayerRequest,
  markPrayerPrayedToday,
  subscribeToChurchMeetings,
  subscribeToChurchRecurringEvents,
  subscribeToChurchSeries,
  subscribeToDevotionLogs,
  subscribeToDevotionPlans,
  subscribeToPrayerRequests,
  subscribeToPreparations,
  subscribeToServiceRoles,
} from './church/churchRepository';
import { getUpcomingServingSchedule } from './church/churchStats';
import { ChurchTabId } from './church/ChurchModuleHome';
import { QuickPrayerModal } from './church/QuickPrayerModal';

type ActiveRoute =
  | { type: 'today' }
  | { type: 'upcoming' }
  | { type: 'review' }
  | { type: 'someday' }
  | { type: 'assistant'; tab?: AssistantTabId }
  | { type: 'area'; areaId: string }
  | { type: 'settings' };

function PlannerShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [settings, setSettings] = useState<UserSettings>(() =>
    getDefaultUserSettings('')
  );
  const [areas, setAreas] = useState<Area[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [weeklyReviews, setWeeklyReviews] = useState<WeeklyReview[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [wordLogs, setWordLogs] = useState<WordLog[]>([]);
  const [studyLogs, setStudyLogs] = useState<StudyLog[]>([]);
  const [writingIdeas, setWritingIdeas] = useState<WritingIdea[]>([]);
  const [deepLinkProjectId, setDeepLinkProjectId] = useState<string | null>(null);
  const [todayQuickLog, setTodayQuickLog] = useState<{
    mode: ProjectMode;
    areaId: string;
    projectId: string | null;
  } | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [coachingUnlocked, setCoachingUnlocked] = useState(false);
  const [deepLinkCoaching, setDeepLinkCoaching] = useState<{
    sessionId: string;
    quickNote: boolean;
  } | null>(null);
  const [coachingEventModal, setCoachingEventModal] = useState<{
    event: CalendarEvent;
    guessedName: string;
  } | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [workoutTemplates, setWorkoutTemplates] = useState<WorkoutTemplate[]>([]);
  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [fitnessPlans, setFitnessPlans] = useState<FitnessWeeklyPlan[]>([]);
  const [deepLinkFitnessTab, setDeepLinkFitnessTab] = useState<
    FitnessTab | undefined
  >(undefined);
  const [quickWorkoutAreaId, setQuickWorkoutAreaId] = useState<string | null>(
    null
  );
  const [workoutFormState, setWorkoutFormState] = useState<{
    areaId: string;
    editingWorkout?: Workout | null;
    prefill?: WorkoutPrefillDraft | null;
  } | null>(null);
  const [fabMenuOpen, setFabMenuOpen] = useState(false);
  const [maintenanceItems, setMaintenanceItems] = useState<MaintenanceItem[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [homeLists, setHomeLists] = useState<HomeList[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [familyDates, setFamilyDates] = useState<FamilyDateRecord[]>([]);
  const [familyPlans, setFamilyPlans] = useState<FamilyPlan[]>([]);
  const [preparations, setPreparations] = useState<Preparation[]>([]);
  const [churchSeries, setChurchSeries] = useState<ChurchSeries[]>([]);
  const [prayerRequests, setPrayerRequests] = useState<PrayerRequest[]>([]);
  const [serviceRoles, setServiceRoles] = useState<ServiceRole[]>([]);
  const [churchRecurringEvents, setChurchRecurringEvents] = useState<
    ChurchRecurringEvent[]
  >([]);
  const [churchMeetings, setChurchMeetings] = useState<ChurchMeeting[]>([]);
  const [devotionLogs, setDevotionLogs] = useState<DevotionLog[]>([]);
  const [devotionPlans, setDevotionPlans] = useState<DevotionReadingPlan[]>([]);
  const [hasLoadedServiceRoles, setHasLoadedServiceRoles] = useState(false);
  const [churchPrayerUnlocked, setChurchPrayerUnlocked] = useState(false);
  const [deepLinkChurchTab, setDeepLinkChurchTab] = useState<
    ChurchTabId | undefined
  >(undefined);
  const [quickPrayerAreaId, setQuickPrayerAreaId] = useState<string | null>(
    null
  );
  const [hasLoadedTasks, setHasLoadedTasks] = useState(false);
  const [hasLoadedMaintenance, setHasLoadedMaintenance] = useState(false);
  const [hasLoadedPeople, setHasLoadedPeople] = useState(false);
  const [hasLoadedFamilyDates, setHasLoadedFamilyDates] = useState(false);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [inAppReminders, setInAppReminders] = useState<InAppDueReminder[]>([]);
  const [hasLoadedSettings, setHasLoadedSettings] = useState(false);
  const [hasLoadedReminders, setHasLoadedReminders] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [mobileAreasOpen, setMobileAreasOpen] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [undoToast, setUndoToast] = useState<UndoToastItem | null>(null);
  const hasAutoPurgedTrashRef = useRef(false);
  const hasPromptedOnboardingRef = useRef(false);

  const showToast = useCallback(
    (
      message: string,
      onUndo?: () => Promise<void> | void,
      undoLabel?: string
    ) => {
      setUndoToast({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        message,
        onUndo,
        undoLabel,
      });
    },
    []
  );

  // Google Calendar (read-only) state
  const [calendarSettings, setCalendarSettings] = useState<CalendarSettings>(
    getDefaultCalendarSettings('')
  );
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [isSyncingCalendar, setIsSyncingCalendar] = useState(false);
  const [calendarTokenExpired, setCalendarTokenExpired] = useState(false);
  const [calendarSyncError, setCalendarSyncError] = useState<string | null>(null);
  const [hasLoadedCalendarSettings, setHasLoadedCalendarSettings] = useState(false);
  const [hasLoadedCalendarEvents, setHasLoadedCalendarEvents] = useState(false);

  const calendarSettingsRef = useRef<CalendarSettings>(calendarSettings);
  const calendarEventsRef = useRef<CalendarEvent[]>(calendarEvents);
  const tasksRef = useRef<Task[]>(tasks);
  const clientsRef = useRef<Client[]>(clients);
  const sessionsRef = useRef<Session[]>(sessions);
  const areasRef = useRef<Area[]>(areas);
  const remindersRef = useRef<ReminderRecord[]>(reminders);
  const settingsRef = useRef<UserSettings>(settings);
  const wordLogsRef = useRef<WordLog[]>(wordLogs);
  const workoutsRef = useRef<Workout[]>(workouts);
  const devotionLogsRef = useRef<DevotionLog[]>(devotionLogs);
  const handledForegroundReminderIdsRef = useRef<Set<string>>(new Set());
  const handledWritingReminderDateRef = useRef<string | null>(null);
  const handledWorkoutReminderDateRef = useRef<string | null>(null);
  const handledWeighInReminderDateRef = useRef<string | null>(null);
  const handledPrayerReminderDateRef = useRef<string | null>(null);
  const handledDevotionReminderDateRef = useRef<string | null>(null);
  const syncedMaintenanceCyclesRef = useRef<Set<string>>(new Set());
  const lastFamilyDateReminderSigRef = useRef<string>('');
  const lastChurchServingReminderSigRef = useRef<string>('');
  const pendingUrlActionRef = useRef<{
    taskId: string | null;
    reminderId: string | null;
    action: string | null;
    openView: string | null;
    sessionId: string | null;
  } | null>(null);
  const isSyncingCalendarRef = useRef(false);
  const lastAutoSyncMsRef = useRef(0);
  const hasTriggeredInitialSyncRef = useRef(false);

  useEffect(() => {
    calendarSettingsRef.current = calendarSettings;
  }, [calendarSettings]);

  useEffect(() => {
    calendarEventsRef.current = calendarEvents;
  }, [calendarEvents]);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  useEffect(() => {
    clientsRef.current = clients;
  }, [clients]);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  useEffect(() => {
    wordLogsRef.current = wordLogs;
  }, [wordLogs]);

  useEffect(() => {
    workoutsRef.current = workouts;
  }, [workouts]);

  useEffect(() => {
    devotionLogsRef.current = devotionLogs;
  }, [devotionLogs]);

  useEffect(() => {
    areasRef.current = areas;
  }, [areas]);

  useEffect(() => {
    remindersRef.current = reminders;
  }, [reminders]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const [route, setRoute] = useState<ActiveRoute>({ type: 'today' });
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [eveningShutdownOpen, setEveningShutdownOpen] = useState(false);
  const [timeBlockTask, setTimeBlockTask] = useState<Task | null>(null);
  const [focusSessions, setFocusSessions] = useState<FocusSessionRecord[]>([]);
  const [dailyCheckins, setDailyCheckins] = useState<DailyCheckinRecord[]>([]);
  const [authorizations, setAuthorizations] = useState<AuthorizationRecord[]>(
    []
  );

  const todayStr = getTodayDateString();
  const todayFocusSessions = useMemo(
    () => focusSessions.filter((s) => s.date === todayStr),
    [focusSessions, todayStr]
  );
  const todayCheckin = useMemo(
    () => dailyCheckins.find((c) => c.date === todayStr) || null,
    [dailyCheckins, todayStr]
  );

  // Capture notification click deep-link parameters (?taskId=...&notifAction=...&reminderId=...&openView=review|coaching&sessionId=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const taskId = params.get('taskId');
    const reminderId = params.get('reminderId');
    const action = params.get('notifAction');
    const openView = params.get('openView');
    const sessionId = params.get('sessionId');
    if (openView === 'review') {
      setRoute({ type: 'review' });
    } else if (openView === 'capture') {
      setQuickCaptureOpen(true);
    } else if (openView === 'assistant') {
      setRoute({ type: 'assistant', tab: 'chat' });
    } else if (openView === 'transcribe') {
      setRoute({ type: 'assistant', tab: 'transcribe' });
    }
    if (taskId || action || openView || sessionId) {
      if (
        taskId ||
        action ||
        openView === 'coaching' ||
        openView === 'writing' ||
        openView === 'fitness' ||
        openView === 'church' ||
        sessionId
      ) {
        pendingUrlActionRef.current = {
          taskId,
          reminderId,
          action,
          openView,
          sessionId,
        };
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // 1. Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = subscribeToAuth((currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // 2. Sync Light / Dark Mode and Android/Mobile status bar theme-color
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldBeDark =
        settings.themeMode === 'dark' ||
        (settings.themeMode === 'system' && mediaQuery.matches);
      if (shouldBeDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }

      const targetColor = shouldBeDark ? '#0f172a' : '#ffffff';
      const themeMetas = document.querySelectorAll('meta[name="theme-color"]');
      if (themeMetas.length > 0) {
        themeMetas.forEach((meta) => meta.setAttribute('content', targetColor));
      } else {
        const meta = document.createElement('meta');
        meta.name = 'theme-color';
        meta.content = targetColor;
        document.head.appendChild(meta);
      }
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [settings.themeMode]);

  // 3. Initialize default areas on first sign-in & subscribe to user's Firestore data
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setAreas([]);
      setTasks([]);
      setWeeklyReviews([]);
      setProjects([]);
      setWordLogs([]);
      setStudyLogs([]);
      setWritingIdeas([]);
      setDeepLinkProjectId(null);
      setTodayQuickLog(null);
      setClients([]);
      setSessions([]);
      setCoachingUnlocked(false);
      setDeepLinkCoaching(null);
      setCoachingEventModal(null);
      setWorkouts([]);
      setWorkoutTemplates([]);
      setMeasurements([]);
      setFitnessPlans([]);
      setDeepLinkFitnessTab(undefined);
      setQuickWorkoutAreaId(null);
      setWorkoutFormState(null);
      setFabMenuOpen(false);
      setMaintenanceItems([]);
      setVehicles([]);
      setHomeLists([]);
      setPeople([]);
      setFamilyDates([]);
      setFamilyPlans([]);
      setPreparations([]);
      setChurchSeries([]);
      setPrayerRequests([]);
      setServiceRoles([]);
      setChurchRecurringEvents([]);
      setChurchMeetings([]);
      setDevotionLogs([]);
      setDevotionPlans([]);
      setHasLoadedServiceRoles(false);
      setChurchPrayerUnlocked(false);
      setDeepLinkChurchTab(undefined);
      setQuickPrayerAreaId(null);
      setHasLoadedTasks(false);
      setHasLoadedMaintenance(false);
      setHasLoadedPeople(false);
      setHasLoadedFamilyDates(false);
      setReminders([]);
      setInAppReminders([]);
      setHasLoadedSettings(false);
      setHasLoadedReminders(false);
      setCalendarSettings(getDefaultCalendarSettings(''));
      setCalendarEvents([]);
      setCalendarTokenExpired(false);
      setCalendarSyncError(null);
      setHasLoadedCalendarSettings(false);
      setHasLoadedCalendarEvents(false);
      setFocusSessions([]);
      setDailyCheckins([]);
      setAuthorizations([]);
      setEveningShutdownOpen(false);
      setTimeBlockTask(null);
      hasTriggeredInitialSyncRef.current = false;
      handledForegroundReminderIdsRef.current.clear();
      handledWritingReminderDateRef.current = null;
      handledWorkoutReminderDateRef.current = null;
      handledWeighInReminderDateRef.current = null;
      handledPrayerReminderDateRef.current = null;
      handledDevotionReminderDateRef.current = null;
      syncedMaintenanceCyclesRef.current.clear();
      lastFamilyDateReminderSigRef.current = '';
      lastChurchServingReminderSigRef.current = '';
      return;
    }

    let cancelled = false;
    setIsBootstrapping(true);

    ensureUserInitialized(uid)
      .catch((err) => {
        console.error('Initialization error:', err);
      })
      .finally(() => {
        if (!cancelled) {
          setIsBootstrapping(false);
        }
      });

    const unsubSettings = subscribeToUserSettings(uid, (nextSettings) => {
      if (!cancelled) {
        setSettings(nextSettings);
        setHasLoadedSettings(true);
      }
    });

    const unsubAreas = subscribeToAreas(uid, (nextAreas) => {
      if (!cancelled) setAreas(nextAreas);
    });

    const unsubTasks = subscribeToTasks(uid, (nextTasks) => {
      if (!cancelled) {
        setTasks(nextTasks);
        setHasLoadedTasks(true);
      }
    });

    const unsubReminders = subscribeToReminders(uid, (nextReminders) => {
      if (!cancelled) {
        setReminders(nextReminders);
        setHasLoadedReminders(true);
      }
    });

    const unsubCalSettings = subscribeToCalendarSettings(uid, (nextCalSettings) => {
      if (!cancelled) {
        setCalendarSettings(nextCalSettings);
        setHasLoadedCalendarSettings(true);
        if (!nextCalSettings.connected) {
          setCalendarTokenExpired(false);
          setCalendarSyncError(null);
        } else if (!hasCalendarAccessToken()) {
          setCalendarTokenExpired(true);
        }
      }
    });

    const unsubCalEvents = subscribeToCalendarEvents(uid, (nextEvents) => {
      if (!cancelled) {
        setCalendarEvents(nextEvents);
        setHasLoadedCalendarEvents(true);
      }
    });

    const unsubTokenState = subscribeToCalendarTokenState(() => {
      if (!cancelled && calendarSettingsRef.current.connected) {
        setCalendarTokenExpired(!hasCalendarAccessToken());
      }
    });

    const unsubWeeklyReviews = subscribeToWeeklyReviews(uid, (nextReviews) => {
      if (!cancelled) setWeeklyReviews(nextReviews);
    });

    const unsubProjects = subscribeToProjectsV2(uid, (nextProjects) => {
      if (!cancelled) setProjects(nextProjects);
    });

    const unsubWordLogs = subscribeToWordLogs(uid, (nextLogs) => {
      if (!cancelled) setWordLogs(nextLogs);
    });

    const unsubStudyLogs = subscribeToStudyLogs(uid, (nextLogs) => {
      if (!cancelled) setStudyLogs(nextLogs);
    });

    const unsubWritingIdeas = subscribeToWritingIdeas(uid, (nextIdeas) => {
      if (!cancelled) setWritingIdeas(nextIdeas);
    });

    const unsubClients = subscribeToClients(uid, (nextClients) => {
      if (!cancelled) setClients(nextClients);
    });

    const unsubSessions = subscribeToSessions(uid, (nextSessions) => {
      if (!cancelled) setSessions(nextSessions);
    });

    const unsubWorkouts = subscribeToWorkouts(uid, (nextWorkouts) => {
      if (!cancelled) setWorkouts(nextWorkouts);
    });

    const unsubWorkoutTemplates = subscribeToWorkoutTemplates(
      uid,
      (nextTemplates) => {
        if (!cancelled) setWorkoutTemplates(nextTemplates);
      }
    );

    const unsubMeasurements = subscribeToMeasurements(
      uid,
      (nextMeasurements) => {
        if (!cancelled) setMeasurements(nextMeasurements);
      }
    );

    const unsubFitnessPlans = subscribeToFitnessPlans(uid, (nextPlans) => {
      if (!cancelled) setFitnessPlans(nextPlans);
    });

    const unsubMaintenance = subscribeToMaintenanceItems(uid, (nextItems) => {
      if (!cancelled) {
        setMaintenanceItems(nextItems);
        setHasLoadedMaintenance(true);
      }
    });

    const unsubVehicles = subscribeToVehicles(uid, (nextVehicles) => {
      if (!cancelled) setVehicles(nextVehicles);
    });

    const unsubHomeLists = subscribeToHomeLists(uid, (nextLists) => {
      if (!cancelled) setHomeLists(nextLists);
    });

    const unsubPeople = subscribeToPeople(uid, (nextPeople) => {
      if (!cancelled) {
        setPeople(nextPeople);
        setHasLoadedPeople(true);
      }
    });

    const unsubFamilyDates = subscribeToFamilyDates(uid, (nextDates) => {
      if (!cancelled) {
        setFamilyDates(nextDates);
        setHasLoadedFamilyDates(true);
      }
    });

    const unsubFamilyPlans = subscribeToFamilyPlans(uid, (nextPlans) => {
      if (!cancelled) setFamilyPlans(nextPlans);
    });

    const unsubPreparations = subscribeToPreparations(uid, (nextPreps) => {
      if (!cancelled) setPreparations(nextPreps);
    });

    const unsubChurchSeries = subscribeToChurchSeries(uid, (nextSeries) => {
      if (!cancelled) setChurchSeries(nextSeries);
    });

    const unsubPrayerRequests = subscribeToPrayerRequests(uid, (nextPrayers) => {
      if (!cancelled) setPrayerRequests(nextPrayers);
    });

    const unsubServiceRoles = subscribeToServiceRoles(uid, (nextRoles) => {
      if (!cancelled) {
        setServiceRoles(nextRoles);
        setHasLoadedServiceRoles(true);
      }
    });

    const unsubChurchRecurring = subscribeToChurchRecurringEvents(
      uid,
      (nextEvents) => {
        if (!cancelled) setChurchRecurringEvents(nextEvents);
      }
    );

    const unsubChurchMeetings = subscribeToChurchMeetings(
      uid,
      (nextMeetings) => {
        if (!cancelled) setChurchMeetings(nextMeetings);
      }
    );

    const unsubDevotionLogs = subscribeToDevotionLogs(uid, (nextLogs) => {
      if (!cancelled) setDevotionLogs(nextLogs);
    });

    const unsubDevotionPlans = subscribeToDevotionPlans(uid, (nextPlans) => {
      if (!cancelled) setDevotionPlans(nextPlans);
    });

    const unsubTrash = subscribeToTrash(uid, (nextTrash) => {
      if (!cancelled) setTrashItems(nextTrash);
    });

    const unsubFocusSessions = subscribeToFocusSessions(uid, (nextSessions) => {
      if (!cancelled) setFocusSessions(nextSessions);
    });

    const unsubDailyCheckins = subscribeToDailyCheckins(uid, (nextCheckins) => {
      if (!cancelled) setDailyCheckins(nextCheckins);
    });

    const unsubAuthorizations = subscribeToAuthorizations(uid, (nextAuths) => {
      if (!cancelled) setAuthorizations(nextAuths);
    });

    return () => {
      cancelled = true;
      unsubSettings();
      unsubAreas();
      unsubTasks();
      unsubReminders();
      unsubCalSettings();
      unsubCalEvents();
      unsubTokenState();
      unsubWeeklyReviews();
      unsubProjects();
      unsubWordLogs();
      unsubStudyLogs();
      unsubWritingIdeas();
      unsubClients();
      unsubSessions();
      unsubWorkouts();
      unsubWorkoutTemplates();
      unsubMeasurements();
      unsubFitnessPlans();
      unsubMaintenance();
      unsubVehicles();
      unsubHomeLists();
      unsubPeople();
      unsubFamilyDates();
      unsubFamilyPlans();
      unsubPreparations();
      unsubChurchSeries();
      unsubPrayerRequests();
      unsubServiceRoles();
      unsubChurchRecurring();
      unsubChurchMeetings();
      unsubDevotionLogs();
      unsubDevotionPlans();
      unsubTrash();
      unsubFocusSessions();
      unsubDailyCheckins();
      unsubAuthorizations();
    };
  }, [authReady, uid]);

  // Auto-purge expired 30-day Trash items once per session
  useEffect(() => {
    if (!uid || hasAutoPurgedTrashRef.current || trashItems.length === 0) return;
    const now = Date.now();
    const hasExpired = trashItems.some(
      (item) => item.expiresAt && item.expiresAt.getTime() < now
    );
    if (hasExpired) {
      hasAutoPurgedTrashRef.current = true;
      void purgeExpiredTrashItems(trashItems);
    }
  }, [uid, trashItems]);

  // First-run onboarding for brand-new accounts (under 1 minute, skippable)
  useEffect(() => {
    if (
      !uid ||
      isBootstrapping ||
      !hasLoadedSettings ||
      !hasLoadedTasks ||
      hasPromptedOnboardingRef.current
    ) {
      return;
    }
    if (settings.seededAreas && settings.onboardingCompleted === false && tasks.length === 0) {
      hasPromptedOnboardingRef.current = true;
      setOnboardingOpen(true);
    }
  }, [
    uid,
    isBootstrapping,
    hasLoadedSettings,
    hasLoadedTasks,
    settings.seededAreas,
    settings.onboardingCompleted,
    tasks.length,
  ]);

  // Desktop keyboard shortcuts (Cmd/Ctrl+K, /, N, T, ?, Esc)
  useEffect(() => {
    if (!uid) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setChatDrawerOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape') {
        if (chatDrawerOpen) {
          setChatDrawerOpen(false);
          return;
        }
        if (searchOpen) {
          setSearchOpen(false);
          return;
        }
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (fabMenuOpen) {
          setFabMenuOpen(false);
          return;
        }
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setQuickCaptureOpen(true);
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setRoute({ type: 'today' });
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [uid, chatDrawerOpen, searchOpen, shortcutsOpen, fabMenuOpen]);

  // Keep user's local IANA timezone updated in Firestore (for DST-aware Cloud Function digests & quiet hours)
  useEffect(() => {
    if (!uid || !hasLoadedSettings || !settings.seededAreas) return;
    const browserTz = getBrowserTimezone();
    if (browserTz && settings.timezone !== browserTz) {
      void updateUserNotificationSettings(uid, { timezone: browserTz });
    }
  }, [uid, hasLoadedSettings, settings.seededAreas, settings.timezone]);

  // Keep calendar event reminders synchronized whenever events or calendar reminder preferences change
  useEffect(() => {
    if (!uid || !hasLoadedSettings || !hasLoadedReminders || !hasLoadedCalendarEvents) {
      return;
    }
    const timer = window.setTimeout(() => {
      void syncCalendarEventReminders(
        uid,
        calendarEventsRef.current,
        remindersRef.current,
        settingsRef.current
      );
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    uid,
    hasLoadedSettings,
    hasLoadedReminders,
    hasLoadedCalendarEvents,
    calendarEvents,
    settings.calendarReminderMinutes,
    settings.quietHoursEnabled,
    settings.quietHoursStart,
    settings.quietHoursEnd,
    settings.quietHoursAllowHighPriority,
  ]);

  // Auto-surface due/overdue Home maintenance items as Today tasks with push reminders
  useEffect(() => {
    if (
      !uid ||
      !hasLoadedSettings ||
      !hasLoadedReminders ||
      !hasLoadedTasks ||
      !hasLoadedMaintenance
    ) {
      return;
    }
    const todayYmd = getTodayDateString();
    const vMap = new Map<string, number>(vehicles.map((v) => [v.id, v.mileage]));
    const dueNowItems = maintenanceItems.filter((item) => {
      if (item.archived) return false;
      const status = evaluateMaintenanceStatus(item, todayYmd, vMap);
      return status.group === 'overdue' || status.daysUntilDue === 0;
    });
    if (dueNowItems.length === 0) return;

    const timer = window.setTimeout(() => {
      void (async () => {
        for (const item of dueNowItems) {
          const cycleKey = `${item.id}:${item.nextDue ?? ''}:${item.nextDueMileage ?? ''}`;
          if (syncedMaintenanceCyclesRef.current.has(cycleKey)) continue;
          const alreadyOpen = tasksRef.current.some(
            (t) => t.status === 'open' && t.maintenanceItemId === item.id
          );
          if (alreadyOpen) {
            syncedMaintenanceCyclesRef.current.add(cycleKey);
            continue;
          }
          syncedMaintenanceCyclesRef.current.add(cycleKey);
          try {
            const dueTarget =
              item.nextDue && item.nextDue <= todayYmd ? item.nextDue : todayYmd;
            await ensureDueMaintenanceTask(
              uid,
              item,
              dueTarget,
              tasksRef.current,
              remindersRef.current,
              settingsRef.current
            );
          } catch (err) {
            syncedMaintenanceCyclesRef.current.delete(cycleKey);
            console.error('Failed ensuring due maintenance task:', err);
          }
        }
      })();
    }, 650);

    return () => window.clearTimeout(timer);
  }, [
    uid,
    hasLoadedSettings,
    hasLoadedReminders,
    hasLoadedTasks,
    hasLoadedMaintenance,
    maintenanceItems,
    vehicles,
  ]);

  // Keep upcoming Family Date reminders (1 week before & day-of) synced in /reminders
  useEffect(() => {
    if (
      !uid ||
      !hasLoadedSettings ||
      !hasLoadedReminders ||
      !hasLoadedPeople ||
      !hasLoadedFamilyDates
    ) {
      return;
    }
    const todayYmd = getTodayDateString();
    const upcoming90 = buildUpcomingDatesTimeline(
      people.filter((p) => !p.archived),
      familyDates,
      todayYmd,
      90
    );
    const scheduleItems = upcoming90.map((entry) => ({
      key: entry.key,
      familyDateId: entry.familyDateId,
      title: entry.title,
      occurrenceDate: entry.occurrenceDate,
      remindWeekBefore: entry.remindWeekBefore,
      remindOnDay: entry.remindOnDay,
    }));
    const sig = JSON.stringify({
      t: settings.defaultReminderTime,
      q: [
        settings.quietHoursEnabled,
        settings.quietHoursStart,
        settings.quietHoursEnd,
      ],
      items: scheduleItems,
    });
    if (sig === lastFamilyDateReminderSigRef.current) return;

    const timer = window.setTimeout(() => {
      lastFamilyDateReminderSigRef.current = sig;
      void syncFamilyDateReminders(
        uid,
        scheduleItems,
        remindersRef.current,
        settingsRef.current
      );
    }, 700);

    return () => window.clearTimeout(timer);
  }, [
    uid,
    hasLoadedSettings,
    hasLoadedReminders,
    hasLoadedPeople,
    hasLoadedFamilyDates,
    people,
    familyDates,
    settings.defaultReminderTime,
    settings.quietHoursEnabled,
    settings.quietHoursStart,
    settings.quietHoursEnd,
  ]);

  // Keep upcoming Church Serving reminders (day before & morning of) synced in /reminders
  useEffect(() => {
    if (
      !uid ||
      !hasLoadedSettings ||
      !hasLoadedReminders ||
      !hasLoadedServiceRoles
    ) {
      return;
    }
    const todayYmd = getTodayDateString();
    const upcoming21 = getUpcomingServingSchedule(
      serviceRoles.filter((r) => !r.archived),
      todayYmd,
      21
    );
    const sig = JSON.stringify({
      q: [
        settings.quietHoursEnabled,
        settings.quietHoursStart,
        settings.quietHoursEnd,
      ],
      items: upcoming21.map((u) => `${u.roleId}:${u.date}:${u.startTime || ''}:${u.roleTitle}`),
    });
    if (sig === lastChurchServingReminderSigRef.current) return;

    const timer = window.setTimeout(() => {
      lastChurchServingReminderSigRef.current = sig;
      void syncChurchServingReminders(
        uid,
        upcoming21,
        remindersRef.current,
        settingsRef.current
      );
    }, 750);

    return () => window.clearTimeout(timer);
  }, [
    uid,
    hasLoadedSettings,
    hasLoadedReminders,
    hasLoadedServiceRoles,
    serviceRoles,
    settings.quietHoursEnabled,
    settings.quietHoursStart,
    settings.quietHoursEnd,
  ]);

  // Keep coaching sessions linked to Google Calendar events updated whenever synced events change
  useEffect(() => {
    if (!uid || !hasLoadedCalendarEvents || sessions.length === 0 || calendarEvents.length === 0) {
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const updatedSessions = await syncLinkedSessionsWithCalendarEvents(
          sessionsRef.current,
          calendarEventsRef.current
        );
        if (updatedSessions.length > 0) {
          const clientMap = new Map(clientsRef.current.map((c) => [c.id, c]));
          for (const s of updatedSessions) {
            await syncReminderForCoachingSession(
              uid,
              s,
              clientMap.get(s.clientId),
              settingsRef.current,
              settingsRef.current.coachingHideNamesInNotifications,
              remindersRef.current
            );
          }
        }
      } catch (err) {
        console.error('Failed syncing linked coaching sessions:', err);
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [uid, hasLoadedCalendarEvents, calendarEvents, sessions]);

  // Execute notification deep-links & actions (open task, complete, or snooze 1 hour)
  const executeNotificationAction = useCallback(
    async (payload: {
      taskId?: string | null;
      reminderId?: string | null;
      action?: string | null;
      openView?: string | null;
      sessionId?: string | null;
    }) => {
      if (!uid) return;
      if (payload.openView === 'review') {
        setRoute({ type: 'review' });
        return;
      }
      if (payload.openView === 'writing') {
        const writingArea =
          areasRef.current.find(
            (a) =>
              !a.archived &&
              a.type === 'projects' &&
              detectAreaProjectMode(a) === 'writing'
          ) ||
          areasRef.current.find((a) => !a.archived && a.type === 'projects') ||
          null;
        if (writingArea) {
          setRoute({ type: 'area', areaId: writingArea.id });
        }
        return;
      }
      if (payload.openView === 'fitness') {
        const fitnessArea =
          areasRef.current.find((a) => !a.archived && a.type === 'fitness') ||
          null;
        if (fitnessArea) {
          setRoute({ type: 'area', areaId: fitnessArea.id });
        }
        return;
      }
      if (payload.openView === 'church') {
        const churchArea =
          areasRef.current.find((a) => !a.archived && a.type === 'church') ||
          null;
        if (churchArea) {
          setRoute({ type: 'area', areaId: churchArea.id });
        }
        return;
      }
      if (payload.openView === 'coaching' || payload.sessionId) {
        const targetSession = payload.sessionId
          ? sessionsRef.current.find((s) => s.id === payload.sessionId) || null
          : null;
        const coachingArea =
          (targetSession
            ? areasRef.current.find((a) => a.id === targetSession.areaId)
            : null) ||
          areasRef.current.find((a) => !a.archived && a.type === 'coaching') ||
          null;
        if (coachingArea) {
          setRoute({ type: 'area', areaId: coachingArea.id });
          if (payload.sessionId) {
            setDeepLinkCoaching({
              sessionId: payload.sessionId,
              quickNote: false,
            });
          }
        }
        return;
      }
      const targetTask = payload.taskId
        ? tasksRef.current.find((t) => t.id === payload.taskId) || null
        : null;

      if (payload.action === 'complete' && targetTask) {
        if (targetTask.status === 'open') {
          const toggleRes = await toggleTaskStatus(
            targetTask,
            tasksRef.current,
            settingsRef.current.autoCompleteParent
          );
          if (toggleRes.completedTaskIds.length > 0) {
            await cancelPendingRemindersForTaskIds(
              toggleRes.completedTaskIds,
              remindersRef.current
            );
          }
          for (const spawned of toggleRes.createdRecurringTasks) {
            await syncRemindersForTask(
              uid,
              spawned,
              remindersRef.current,
              settingsRef.current
            );
          }
        }
        return;
      }

      if (payload.action === 'snooze_1h') {
        const matchedReminder = payload.reminderId
          ? remindersRef.current.find((r) => r.id === payload.reminderId)
          : null;
        await snoozeReminderOneHour(uid, {
          reminderId: matchedReminder?.id ?? null,
          taskId: targetTask?.id ?? payload.taskId ?? null,
          title:
            targetTask?.title ||
            matchedReminder?.title ||
            'Snoozed reminder',
          priority: targetTask?.priority || matchedReminder?.priority || 'none',
        });
        return;
      }

      if (payload.taskId) {
        setSelectedTaskId(payload.taskId);
      }
    },
    [uid]
  );

  // Process any pending URL deep-link action once tasks are loaded
  useEffect(() => {
    if (!uid || !pendingUrlActionRef.current || tasks.length === 0) return;
    const pending = pendingUrlActionRef.current;
    pendingUrlActionRef.current = null;
    void executeNotificationAction(pending);
  }, [uid, tasks, executeNotificationAction]);

  // Listen for Service Worker postMessages (foreground push routing & notification action clicks)
  useEffect(() => {
    if (!uid) return;

    const pushBannerItem = (item: InAppDueReminder) => {
      setInAppReminders((prev) => {
        if (prev.some((existing) => existing.id === item.id)) return prev;
        return [item, ...prev].slice(0, 5);
      });
    };

    const handleServiceWorkerMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'CADENCE_FOREGROUND_PUSH') {
        const data = msg.payload?.data || {};
        const reminderId = data.reminderId || null;
        if (reminderId) {
          handledForegroundReminderIdsRef.current.add(reminderId);
        }
        pushBannerItem({
          id: reminderId || `push_${Date.now()}`,
          reminderId,
          taskId: data.taskId || null,
          calendarEventId: data.calendarEventId || null,
          sessionId: data.sessionId || null,
          sourceType:
            data.sourceType === 'calendar_event'
              ? 'calendar_event'
              : data.sourceType === 'weekly_review'
              ? 'weekly_review'
              : data.sourceType === 'writing_reminder'
              ? 'writing_reminder'
              : data.sourceType === 'workout_reminder'
              ? 'workout_reminder'
              : data.sourceType === 'weigh_in_reminder'
              ? 'weigh_in_reminder'
              : data.sourceType === 'session'
              ? 'session'
              : data.sourceType === 'family_date'
              ? 'family_date'
              : data.sourceType === 'church_serving'
              ? 'church_serving'
              : data.sourceType === 'prayer_reminder'
              ? 'prayer_reminder'
              : data.sourceType === 'devotion_reminder'
              ? 'devotion_reminder'
              : data.sourceType === 'digest'
              ? 'digest'
              : 'task',
          title: msg.payload?.title || 'Reminder',
          body: msg.payload?.body || '',
          priority: data.priority || 'none',
          receivedAt: Date.now(),
        });
      } else if (msg.type === 'CADENCE_NOTIFICATION_ACTION') {
        void executeNotificationAction({
          taskId: msg.taskId || null,
          reminderId: msg.reminderId || null,
          action: msg.action || null,
          openView: msg.openView || null,
          sessionId: msg.sessionId || null,
        });
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener(
        'message',
        handleServiceWorkerMessage
      );
    }

    let unsubFcm = () => {};
    void subscribeToForegroundFcmMessages((payload) => {
      const data = payload.data || {};
      const reminderId = data.reminderId || null;
      if (reminderId) {
        handledForegroundReminderIdsRef.current.add(reminderId);
      }
      pushBannerItem({
        id: reminderId || `fcm_${Date.now()}`,
        reminderId,
        taskId: data.taskId || null,
        calendarEventId: data.calendarEventId || null,
        sessionId: data.sessionId || null,
        sourceType:
          data.sourceType === 'calendar_event'
            ? 'calendar_event'
            : data.sourceType === 'weekly_review'
            ? 'weekly_review'
            : data.sourceType === 'writing_reminder'
            ? 'writing_reminder'
            : data.sourceType === 'workout_reminder'
            ? 'workout_reminder'
            : data.sourceType === 'weigh_in_reminder'
            ? 'weigh_in_reminder'
            : data.sourceType === 'session'
            ? 'session'
            : data.sourceType === 'family_date'
            ? 'family_date'
            : data.sourceType === 'church_serving'
            ? 'church_serving'
            : data.sourceType === 'prayer_reminder'
            ? 'prayer_reminder'
            : data.sourceType === 'devotion_reminder'
            ? 'devotion_reminder'
            : data.sourceType === 'digest'
            ? 'digest'
            : 'task',
        title: payload.notification?.title || data.title || 'Cadence reminder',
        body: payload.notification?.body || data.body || '',
        priority: (data.priority as InAppDueReminder['priority']) || 'none',
        receivedAt: Date.now(),
      });
    }).then((unsub) => {
      unsubFcm = unsub;
    });

    return () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener(
          'message',
          handleServiceWorkerMessage
        );
      }
      unsubFcm();
    };
  }, [uid, executeNotificationAction]);

  // Foreground due-reminder watcher: shows in-app banner instead of system notification when app is open
  useEffect(() => {
    if (!uid || !hasLoadedReminders) return;

    const checkDueRemindersInForeground = () => {
      if (document.visibilityState !== 'visible') return;
      const nowMs = Date.now();
      const staleCutoffMs = nowMs - 24 * 60 * 60 * 1000;

      const duePending = remindersRef.current.filter(
        (r) =>
          r.status === 'pending' &&
          r.remindAt.getTime() <= nowMs &&
          r.remindAt.getTime() >= staleCutoffMs &&
          !handledForegroundReminderIdsRef.current.has(r.id)
      );

      if (duePending.length === 0) return;

      for (const rem of duePending) {
        handledForegroundReminderIdsRef.current.add(rem.id);
        void markReminderSentLocally(rem.id);

        setInAppReminders((prev) => {
          if (prev.some((existing) => existing.reminderId === rem.id)) {
            return prev;
          }
          return [
            {
              id: rem.id,
              reminderId: rem.id,
              taskId: rem.taskId,
              calendarEventId: rem.calendarEventId,
              sessionId: rem.sessionId,
              sourceType: rem.sourceType,
              title: rem.title || 'Reminder',
              body:
                rem.sourceType === 'calendar_event'
                  ? 'Upcoming calendar event'
                  : rem.sourceType === 'session'
                  ? 'Upcoming coaching session'
                  : rem.sourceType === 'family_date'
                  ? 'Upcoming family date'
                  : 'Due now',
              priority: rem.priority,
              receivedAt: nowMs,
            },
            ...prev,
          ].slice(0, 5);
        });
      }
    };

    checkDueRemindersInForeground();
    const intervalId = window.setInterval(checkDueRemindersInForeground, 15_000);
    return () => window.clearInterval(intervalId);
  }, [uid, hasLoadedReminders, reminders]);

  // Foreground daily writing reminder: skips automatically if daily goal is met or today is a rest day
  useEffect(() => {
    if (!uid || !hasLoadedSettings || !settings.writingReminderEnabled) return;

    const checkWritingReminder = () => {
      if (document.visibilityState !== 'visible') return;
      const todayYmd = getTodayDateString();
      const storageKey = `cadence_writing_reminder_${uid}_${todayYmd}`;
      if (
        handledWritingReminderDateRef.current === todayYmd ||
        settingsRef.current.lastWritingReminderDate === todayYmd ||
        window.localStorage.getItem(storageKey) === '1'
      ) {
        return;
      }
      if (settingsRef.current.writingRestDays.includes(todayYmd)) return;

      const now = new Date();
      const [targetH, targetM] = (
        settingsRef.current.writingReminderTime || '08:00'
      )
        .split(':')
        .map(Number);
      if (Number.isNaN(targetH) || Number.isNaN(targetM)) return;
      const nowMins = now.getHours() * 60 + now.getMinutes();
      const targetMins = targetH * 60 + targetM;
      if (nowMins < targetMins) return;

      const goal = settingsRef.current.writingDailyWordGoal || 500;
      const wordsLoggedToday = wordLogsRef.current
        .filter((l) => l.date === todayYmd)
        .reduce((sum, l) => sum + l.words, 0);
      if (wordsLoggedToday >= goal) return;

      handledWritingReminderDateRef.current = todayYmd;
      window.localStorage.setItem(storageKey, '1');
      const remaining = Math.max(0, goal - wordsLoggedToday);
      setInAppReminders((prev) => {
        const id = `writing_reminder_${todayYmd}`;
        if (prev.some((existing) => existing.id === id)) return prev;
        return [
          {
            id,
            reminderId: null,
            taskId: null,
            calendarEventId: null,
            sessionId: null,
            sourceType: 'writing_reminder' as const,
            title: 'Time to write',
            body:
              wordsLoggedToday > 0
                ? `${wordsLoggedToday.toLocaleString()} / ${goal.toLocaleString()} words today (${remaining.toLocaleString()} left).`
                : `Your daily goal is ${goal.toLocaleString()} words.`,
            priority: 'none' as const,
            receivedAt: Date.now(),
          },
          ...prev,
        ].slice(0, 5);
      });
    };

    checkWritingReminder();
    const intervalId = window.setInterval(checkWritingReminder, 30_000);
    return () => window.clearInterval(intervalId);
  }, [
    uid,
    hasLoadedSettings,
    settings.writingReminderEnabled,
    settings.writingReminderTime,
    settings.writingDailyWordGoal,
    settings.writingRestDays,
    settings.lastWritingReminderDate,
  ]);

  // Foreground daily workout reminder (auto-skipped if a workout is already logged today) & optional weekly weigh-in reminder
  useEffect(() => {
    if (
      !uid ||
      !hasLoadedSettings ||
      (!settings.fitnessWorkoutReminderEnabled &&
        !settings.fitnessWeighInReminderEnabled)
    ) {
      return;
    }

    const checkFitnessReminders = () => {
      if (document.visibilityState !== 'visible') return;
      const todayYmd = getTodayDateString();
      const now = new Date();
      const nowMins = now.getHours() * 60 + now.getMinutes();

      // 1. Daily workout reminder
      if (settingsRef.current.fitnessWorkoutReminderEnabled) {
        const storageKey = `cadence_workout_reminder_${uid}_${todayYmd}`;
        const alreadyHandled =
          handledWorkoutReminderDateRef.current === todayYmd ||
          settingsRef.current.lastFitnessWorkoutReminderDate === todayYmd ||
          window.localStorage.getItem(storageKey) === '1';

        if (!alreadyHandled) {
          const [targetH, targetM] = (
            settingsRef.current.fitnessWorkoutReminderTime || '17:00'
          )
            .split(':')
            .map(Number);
          if (
            !Number.isNaN(targetH) &&
            !Number.isNaN(targetM) &&
            nowMins >= targetH * 60 + targetM
          ) {
            const hasLoggedToday = workoutsRef.current.some(
              (w) => w.date === todayYmd
            );
            if (!hasLoggedToday) {
              handledWorkoutReminderDateRef.current = todayYmd;
              window.localStorage.setItem(storageKey, '1');
              setInAppReminders((prev) => {
                const id = `workout_reminder_${todayYmd}`;
                if (prev.some((existing) => existing.id === id)) return prev;
                return [
                  {
                    id,
                    reminderId: null,
                    taskId: null,
                    calendarEventId: null,
                    sessionId: null,
                    sourceType: 'workout_reminder' as const,
                    title: 'Time to move',
                    body: 'No workout logged today yet. Open Fitness to start or quick-log a session.',
                    priority: 'none' as const,
                    receivedAt: Date.now(),
                  },
                  ...prev,
                ].slice(0, 5);
              });
            }
          }
        }
      }

      // 2. Optional weekly weigh-in reminder
      if (
        settingsRef.current.fitnessWeighInReminderEnabled &&
        now.getDay() === settingsRef.current.fitnessWeighInReminderDay
      ) {
        const storageKey = `cadence_weigh_in_reminder_${uid}_${todayYmd}`;
        const alreadyHandled =
          handledWeighInReminderDateRef.current === todayYmd ||
          settingsRef.current.lastFitnessWeighInReminderDate === todayYmd ||
          window.localStorage.getItem(storageKey) === '1';

        if (!alreadyHandled) {
          const [targetH, targetM] = (
            settingsRef.current.fitnessWeighInReminderTime || '08:00'
          )
            .split(':')
            .map(Number);
          if (
            !Number.isNaN(targetH) &&
            !Number.isNaN(targetM) &&
            nowMins >= targetH * 60 + targetM
          ) {
            handledWeighInReminderDateRef.current = todayYmd;
            window.localStorage.setItem(storageKey, '1');
            setInAppReminders((prev) => {
              const id = `weigh_in_reminder_${todayYmd}`;
              if (prev.some((existing) => existing.id === id)) return prev;
              return [
                {
                  id,
                  reminderId: null,
                  taskId: null,
                  calendarEventId: null,
                  sessionId: null,
                  sourceType: 'weigh_in_reminder' as const,
                  title: 'Weekly measurement check-in',
                  body: 'Log your private body measurements in Fitness.',
                  priority: 'none' as const,
                  receivedAt: Date.now(),
                },
                ...prev,
              ].slice(0, 5);
            });
          }
        }
      }
    };

    checkFitnessReminders();
    const intervalId = window.setInterval(checkFitnessReminders, 30_000);
    return () => window.clearInterval(intervalId);
  }, [
    uid,
    hasLoadedSettings,
    settings.fitnessWorkoutReminderEnabled,
    settings.fitnessWorkoutReminderTime,
    settings.lastFitnessWorkoutReminderDate,
    settings.fitnessWeighInReminderEnabled,
    settings.fitnessWeighInReminderDay,
    settings.fitnessWeighInReminderTime,
    settings.lastFitnessWeighInReminderDate,
  ]);

  // Foreground watcher for daily private Prayer reminder ("Time to pray") and Devotion reminder
  useEffect(() => {
    if (!uid || !hasLoadedSettings) return;
    if (
      !settings.churchPrayerReminderEnabled &&
      !settings.churchDevotionReminderEnabled
    ) {
      return;
    }

    const checkChurchReminders = () => {
      const now = new Date();
      const todayYmd = getTodayDateString();
      const nowMins = now.getHours() * 60 + now.getMinutes();

      // 1. Daily private Prayer reminder — NEVER displays prayer request details
      if (settingsRef.current.churchPrayerReminderEnabled) {
        const storageKey = `cadence_prayer_reminder_${uid}_${todayYmd}`;
        const alreadyHandled =
          handledPrayerReminderDateRef.current === todayYmd ||
          settingsRef.current.lastChurchPrayerReminderDate === todayYmd ||
          window.localStorage.getItem(storageKey) === '1';

        if (!alreadyHandled) {
          const [targetH, targetM] = (
            settingsRef.current.churchPrayerReminderTime || '07:00'
          )
            .split(':')
            .map(Number);
          if (
            !Number.isNaN(targetH) &&
            !Number.isNaN(targetM) &&
            nowMins >= targetH * 60 + targetM
          ) {
            handledPrayerReminderDateRef.current = todayYmd;
            window.localStorage.setItem(storageKey, '1');
            setInAppReminders((prev) => {
              const id = `prayer_reminder_${todayYmd}`;
              if (prev.some((existing) => existing.id === id)) return prev;
              return [
                {
                  id,
                  reminderId: null,
                  taskId: null,
                  calendarEventId: null,
                  sessionId: null,
                  sourceType: 'prayer_reminder' as const,
                  title: 'Time to pray',
                  body: '',
                  priority: 'none' as const,
                  receivedAt: Date.now(),
                },
                ...prev,
              ].slice(0, 5);
            });
          }
        }
      }

      // 2. Daily Devotion reminder — skipped if user already logged a devotion today
      if (settingsRef.current.churchDevotionReminderEnabled) {
        const storageKey = `cadence_devotion_reminder_${uid}_${todayYmd}`;
        const alreadyHandled =
          handledDevotionReminderDateRef.current === todayYmd ||
          settingsRef.current.lastChurchDevotionReminderDate === todayYmd ||
          window.localStorage.getItem(storageKey) === '1';
        const readToday = devotionLogsRef.current.some(
          (l) => l.completed && l.date === todayYmd
        );

        if (!alreadyHandled && !readToday) {
          const [targetH, targetM] = (
            settingsRef.current.churchDevotionReminderTime || '06:30'
          )
            .split(':')
            .map(Number);
          if (
            !Number.isNaN(targetH) &&
            !Number.isNaN(targetM) &&
            nowMins >= targetH * 60 + targetM
          ) {
            handledDevotionReminderDateRef.current = todayYmd;
            window.localStorage.setItem(storageKey, '1');
            setInAppReminders((prev) => {
              const id = `devotion_reminder_${todayYmd}`;
              if (prev.some((existing) => existing.id === id)) return prev;
              return [
                {
                  id,
                  reminderId: null,
                  taskId: null,
                  calendarEventId: null,
                  sessionId: null,
                  sourceType: 'devotion_reminder' as const,
                  title: 'Time for devotions',
                  body: 'Open Church to read today’s passage and jot down notes.',
                  priority: 'none' as const,
                  receivedAt: Date.now(),
                },
                ...prev,
              ].slice(0, 5);
            });
          }
        }
      }
    };

    checkChurchReminders();
    const intervalId = window.setInterval(checkChurchReminders, 30_000);
    return () => window.clearInterval(intervalId);
  }, [
    uid,
    hasLoadedSettings,
    settings.churchPrayerReminderEnabled,
    settings.churchPrayerReminderTime,
    settings.lastChurchPrayerReminderDate,
    settings.churchDevotionReminderEnabled,
    settings.churchDevotionReminderTime,
    settings.lastChurchDevotionReminderDate,
  ]);

  // Core Calendar Sync Runner
  const runCalendarSync = useCallback(
    async (
      options?: {
        uidOverride?: string;
        settingsOverride?: CalendarSettings;
        force?: boolean;
      }
    ) => {
      const targetUid = options?.uidOverride ?? uid;
      if (!targetUid) return;
      const activeCalSettings =
        options?.settingsOverride ?? calendarSettingsRef.current;
      if (!activeCalSettings.connected) return;

      if (!hasCalendarAccessToken()) {
        setCalendarTokenExpired(true);
        return;
      }

      if (isSyncingCalendarRef.current) return;

      const nowMs = Date.now();
      if (!options?.force && nowMs - lastAutoSyncMsRef.current < 30_000) {
        return;
      }

      isSyncingCalendarRef.current = true;
      lastAutoSyncMsRef.current = nowMs;
      setIsSyncingCalendar(true);
      setCalendarSyncError(null);

      try {
        const result = await syncAllEnabledCalendars(
          targetUid,
          activeCalSettings,
          calendarEventsRef.current
        );
        if (result.tokenExpired) {
          setCalendarTokenExpired(true);
        } else {
          setCalendarTokenExpired(false);
        }
        if (result.error) {
          setCalendarSyncError(result.error);
        }
      } catch (err) {
        setCalendarSyncError(
          err instanceof Error
            ? err.message
            : 'Unable to sync Google Calendar right now.'
        );
      } finally {
        isSyncingCalendarRef.current = false;
        setIsSyncingCalendar(false);
      }
    },
    [uid]
  );

  // 4. Sync on app open, when returning to foreground, and every 10 minutes while open
  useEffect(() => {
    if (
      !uid ||
      !hasLoadedCalendarSettings ||
      !hasLoadedCalendarEvents ||
      !calendarSettings.connected
    ) {
      return;
    }

    // Trigger initial sync on app open
    if (!hasTriggeredInitialSyncRef.current) {
      hasTriggeredInitialSyncRef.current = true;
      if (hasCalendarAccessToken()) {
        void runCalendarSync({ force: true });
      } else {
        setCalendarTokenExpired(true);
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void runCalendarSync();
      }
    };

    const handleWindowFocus = () => {
      void runCalendarSync();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);

    const intervalId = window.setInterval(() => {
      void runCalendarSync({ force: true });
    }, 10 * 60 * 1000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
      window.clearInterval(intervalId);
    };
  }, [
    uid,
    hasLoadedCalendarSettings,
    hasLoadedCalendarEvents,
    calendarSettings.connected,
    runCalendarSync,
  ]);

  const activeAreas = useMemo(
    () => areas.filter((a) => !a.archived),
    [areas]
  );

  const coachingAreaIds = useMemo(
    () =>
      new Set(
        areas.filter((a) => !a.archived && a.type === 'coaching').map((a) => a.id)
      ),
    [areas]
  );

  const primaryCoachingAreaId = useMemo(
    () => areas.find((a) => !a.archived && a.type === 'coaching')?.id ?? null,
    [areas]
  );

  const primaryFitnessAreaId = useMemo(
    () => areas.find((a) => !a.archived && a.type === 'fitness')?.id ?? null,
    [areas]
  );

  const primaryChurchAreaId = useMemo(
    () => areas.find((a) => !a.archived && a.type === 'church')?.id ?? null,
    [areas]
  );

  const areasMap = useMemo(
    () => new Map<string, Area>(areas.map((a) => [a.id, a])),
    [areas]
  );

  const calendarsMap = useMemo(
    () =>
      new Map<string, CalendarMapping>(
        calendarSettings.calendars.map((c) => [c.calendarId, c])
      ),
    [calendarSettings.calendars]
  );

  const selectedTask = useMemo(
    () =>
      selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) || null : null,
    [tasks, selectedTaskId]
  );

  const canStarMore = useMemo(() => {
    return (
      tasks.filter((t) => t.status === 'open' && t.starredDate === todayStr)
        .length < 3
    );
  }, [tasks, todayStr]);

  // Count open top-level tasks per area and for Today/Inbox
  const openTasksByArea = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tasks) {
      if (t.status === 'open' && t.parentId === null && t.areaId) {
        counts.set(t.areaId, (counts.get(t.areaId) || 0) + 1);
      }
    }
    return counts;
  }, [tasks]);

  const todayAndInboxCount = useMemo(() => {
    return tasks.filter(
      (t) =>
        t.status === 'open' &&
        ((t.areaId === null && t.parentId === null) ||
          (t.dueDate && t.dueDate <= todayStr))
    ).length;
  }, [tasks, todayStr]);

  const somedayCount = useMemo(() => {
    return tasks.filter((t) => t.parentId === null && t.status === 'someday')
      .length;
  }, [tasks]);

  const handleGoogleSignIn = async () => {
    setSignInError(null);
    setIsSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setSignInError(
        err instanceof Error ? err.message : 'Unable to sign in with Google.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const searchIndex = useMemo(
    () =>
      buildSearchIndex({
        areas,
        tasks,
        events: calendarEvents,
        projects,
        clients,
        sessions,
        writingIdeas,
        people,
        prayerRequests,
        preparations,
        maintenanceItems,
        homeLists,
      }),
    [
      areas,
      tasks,
      calendarEvents,
      projects,
      clients,
      sessions,
      writingIdeas,
      people,
      prayerRequests,
      preparations,
      maintenanceItems,
      homeLists,
    ]
  );

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 px-6 py-12 max-w-4xl mx-auto">
        <LoadingSkeleton variant="page" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-dvh flex flex-col justify-center items-center bg-slate-50 dark:bg-slate-950 px-4 py-12 pt-safe pb-safe">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-8 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 flex items-center justify-center mb-6">
            <CheckSquare className="w-6 h-6" />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Cadence Personal Planner
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            A calm, focused personal workspace for your daily priorities, custom life areas, recurring habits, and subtasks.
          </p>

          <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs text-slate-500 dark:text-slate-400">
            <p>
              On first sign-in, your planner initializes editable areas for Home, Work, Family, Church, Writing Projects, Learning Projects, Coaching, and Fitness.
            </p>
          </div>

          {signInError && (
            <div className="mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {signInError}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isSigningIn}
            className="mt-6 w-full min-h-[48px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold px-5 py-3 hover:opacity-90 disabled:opacity-50 transition-opacity inline-flex items-center justify-center gap-2.5"
          >
            <LogIn className="w-4 h-4" />
            {isSigningIn ? 'Signing in...' : 'Continue with Google'}
          </button>
        </div>
      </div>
    );
  }

  const handleAddTaskToInbox = async (title: string) => {
    await createTask(user.uid, {
      title,
      areaId: null,
      parentId: null,
      position: Date.now(),
    });
  };

  const handleAddTaskToArea = async (
    title: string,
    areaId: string,
    dueDate: string | null
  ) => {
    await createTask(user.uid, {
      title,
      areaId,
      parentId: null,
      dueDate,
      position: Date.now(),
    });
  };

  const handleCreateCoachingTask = async (
    input: CreateTaskInput
  ): Promise<string> => {
    return createTask(user.uid, {
      ...input,
      parentId: null,
      position: Date.now(),
    });
  };

  const handleSaveWeeklyReview = async (input: SaveWeeklyReviewInput) => {
    await saveWeeklyReview(user.uid, input);
  };

  const handleCreateProject = async (
    input: CreateProjectInput,
    template?: ProjectTemplateSpec | null
  ) => {
    const newProjectId = await createProjectV2(user.uid, input);
    if (template) {
      await applyProjectTemplate(
        user.uid,
        newProjectId,
        input.areaId,
        template
      );
    }
  };

  const handleUpdateProject = async (
    projectId: string,
    input: UpdateProjectInput
  ) => {
    await updateProjectV2(projectId, input);
  };

  const handleDeleteProject = async (project: Project) => {
    const trashed = await moveProjectToTrash(user.uid, project);
    const relatedWordLogIds = wordLogs
      .filter((l) => l.projectId === project.id)
      .map((l) => l.id);
    const relatedStudyLogIds = studyLogs
      .filter((l) => l.projectId === project.id)
      .map((l) => l.id);
    const relatedIdeaIds = writingIdeas
      .filter((i) => i.projectId === project.id)
      .map((i) => i.id);
    await deleteProjectV2(
      project.id,
      relatedWordLogIds,
      relatedStudyLogIds,
      relatedIdeaIds
    );
    showToast(`Moved "${project.title}" to Trash (30 days)`, async () => {
      await restoreTrashItem(user.uid, trashed, areasRef.current);
    });
  };

  const handleApplyProjectTemplate = async (
    project: Project,
    template: ProjectTemplateSpec
  ) => {
    await applyProjectTemplate(
      user.uid,
      project.id,
      project.areaId,
      template,
      project.milestones,
      project.chapters
    );
  };

  const handleLogWords = async (input: {
    areaId: string;
    projectId: string | null;
    date: string;
    words: number;
    minutes: number | null;
    notes: string;
  }) => {
    const targetProject = input.projectId
      ? projects.find((p) => p.id === input.projectId) ?? null
      : null;
    await createWordLog(user.uid, input, targetProject);
  };

  const handleDeleteWordLog = async (logId: string) => {
    await deleteWordLog(logId);
  };

  const handleLogStudy = async (input: {
    areaId: string;
    projectId: string | null;
    date: string;
    minutes: number;
    notes: string;
  }) => {
    await createStudyLog(user.uid, input);
  };

  const handleDeleteStudyLog = async (logId: string) => {
    await deleteStudyLog(logId);
  };

  const handleCreateIdea = async (input: {
    areaId: string;
    projectId: string | null;
    title: string;
    content: string;
    kind: WritingIdeaKind;
  }) => {
    await createWritingIdea(user.uid, input);
  };

  const handleDeleteIdea = async (ideaId: string) => {
    const idea = writingIdeas.find((i) => i.id === ideaId) || null;
    const trashed = idea ? await moveWritingIdeaToTrash(user.uid, idea) : null;
    await deleteWritingIdea(ideaId);
    if (trashed && idea) {
      showToast(`Moved "${idea.title}" to Trash (30 days)`, async () => {
        await restoreTrashItem(user.uid, trashed, areasRef.current);
      });
    }
  };

  const handleTurnIdeaIntoTask = async (idea: WritingIdea) => {
    await createTask(user.uid, {
      title: idea.title,
      notes: idea.content,
      areaId: idea.areaId,
      projectId: idea.projectId,
      parentId: null,
      position: Date.now(),
    });
  };

  const handleToggleWritingRestDay = async (dateYmd: string) => {
    const exists = settings.writingRestDays.includes(dateYmd);
    const next = exists
      ? settings.writingRestDays.filter((d) => d !== dateYmd)
      : [...settings.writingRestDays, dateYmd].sort().slice(-365);
    await updateProjectSettings(user.uid, { writingRestDays: next });
  };

  const handleCompleteLearningMilestone = async (
    project: Project,
    milestone: ProjectMilestone
  ) => {
    if (!settings.learningReviewPromptsEnabled) return;
    const notesSnippet = milestone.learnedNotes?.trim()
      ? `What I learned:\n${milestone.learnedNotes.trim()}`
      : `Spaced review for ${project.title} — ${milestone.title}`;
    await createTask(user.uid, {
      title: `Review notes (3d): ${milestone.title}`,
      notes: notesSnippet,
      areaId: project.areaId,
      projectId: project.id,
      milestoneId: milestone.id,
      dueDate: addDaysYmd(todayStr, 3),
      parentId: null,
      position: Date.now(),
    });
    await createTask(user.uid, {
      title: `Review notes (2w): ${milestone.title}`,
      notes: notesSnippet,
      areaId: project.areaId,
      projectId: project.id,
      milestoneId: milestone.id,
      dueDate: addDaysYmd(todayStr, 14),
      parentId: null,
      position: Date.now() + 1,
    });
  };

  const handleUpdateProjectNextActionFromReview = async (
    projectId: string,
    areaId: string,
    nextAction: string,
    dueDate: string
  ) => {
    await updateProjectV2(projectId, { nextAction });
    await createTask(user.uid, {
      title: nextAction,
      areaId,
      projectId,
      dueDate,
      parentId: null,
      position: Date.now(),
    });
  };

  const handleOpenProject = (areaId: string, projectId: string) => {
    setRoute({ type: 'area', areaId });
    setDeepLinkProjectId(projectId);
  };

  const handleCreateClient = async (input: CreateClientInput): Promise<string> => {
    return createClient(user.uid, input);
  };

  const handleUpdateClient = async (
    clientId: string,
    input: UpdateClientInput
  ) => {
    await updateClient(clientId, input);
    const updatedClients = clients.map((c) =>
      c.id === clientId ? { ...c, ...input } : c
    );
    await refreshCoachingSessionReminderTitles(
      user.uid,
      sessions,
      updatedClients,
      settings,
      settings.coachingHideNamesInNotifications,
      reminders
    );
  };

  const handleSaveClientGoals = async (clientId: string, goals: string) => {
    await saveClientGoals(clientId, goals);
  };

  const handleSaveClientNotes = async (clientId: string, notes: string) => {
    await saveClientNotes(clientId, notes);
  };

  const handleArchiveClient = async (clientId: string, archived: boolean) => {
    await setClientArchived(clientId, archived);
  };

  const handleDeleteClient = async (clientId: string) => {
    const clientSessionIds = sessions
      .filter((s) => s.clientId === clientId)
      .map((s) => s.id);
    await deleteClientWithSessions(clientId, sessions);
    await deleteRemindersForSessionIds(clientSessionIds, reminders);
  };

  const handleCreateSessionSeries = async (
    input: CreateSessionInput,
    occurrences: number
  ): Promise<Session[]> => {
    const created = await createScheduledSessionsSeries(
      user.uid,
      input,
      occurrences
    );
    const client = clients.find((c) => c.id === input.clientId) || null;
    for (const s of created) {
      await syncReminderForCoachingSession(
        user.uid,
        s,
        client,
        settings,
        settings.coachingHideNamesInNotifications,
        reminders
      );
    }
    return created;
  };

  const handleUpdateSession = async (
    sessionId: string,
    input: UpdateSessionInput
  ) => {
    await updateSession(sessionId, input);
    const existing = sessions.find((s) => s.id === sessionId);
    if (existing) {
      const merged: Session = { ...existing, ...input };
      const client = clients.find((c) => c.id === existing.clientId) || null;
      await syncReminderForCoachingSession(
        user.uid,
        merged,
        client,
        settings,
        settings.coachingHideNamesInNotifications,
        reminders
      );
    }
  };

  const handleUpdateSessionActionItems = async (
    sessionId: string,
    commitments: SessionActionItem[],
    nextSteps: SessionActionItem[]
  ) => {
    await updateSessionActionItems(sessionId, commitments, nextSteps);
  };

  const handleDeleteSession = async (sessionId: string) => {
    await deleteSession(sessionId);
    await deleteRemindersForSessionIds([sessionId], reminders);
  };

  const handleCreateClientAndSessionFromEvent = async (
    clientInput: CreateClientInput,
    sessionDraft: Omit<CreateSessionInput, 'clientId'>
  ) => {
    // Must await createClient FIRST so Firestore's exists(/clients/{clientId}) check passes on session create
    const newClientId = await createClient(user.uid, clientInput);
    const createdSession = await createSession(user.uid, {
      ...sessionDraft,
      clientId: newClientId,
    });
    const syntheticClient: Client = {
      id: newClientId,
      ownerId: user.uid,
      areaId: clientInput.areaId,
      name: clientInput.name,
      status: clientInput.status ?? 'active',
      startDate: clientInput.startDate ?? null,
      contactEmail: clientInput.contactEmail ?? '',
      contactPhone: clientInput.contactPhone ?? '',
      goals: clientInput.goals ?? '',
      notes: clientInput.notes ?? '',
      colorTag: clientInput.colorTag ?? '#059669',
      archived: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await syncReminderForCoachingSession(
      user.uid,
      createdSession,
      syntheticClient,
      settings,
      settings.coachingHideNamesInNotifications,
      reminders
    );
  };

  const handleCreateSessionForExistingClientFromEvent = async (
    sessionInput: CreateSessionInput
  ) => {
    const createdSession = await createSession(user.uid, sessionInput);
    const client = clients.find((c) => c.id === sessionInput.clientId) || null;
    await syncReminderForCoachingSession(
      user.uid,
      createdSession,
      client,
      settings,
      settings.coachingHideNamesInNotifications,
      reminders
    );
  };

  const handleOpenCoachingSessionNotes = (areaId: string, sessionId: string) => {
    setRoute({ type: 'area', areaId });
    setDeepLinkCoaching({ sessionId, quickNote: true });
  };

  const handleOpenCoachingFromCalendarEvent = (
    event: CalendarEvent,
    guessedName: string
  ) => {
    setCoachingEventModal({ event, guessedName });
  };

  const completeTaskDirectly = async (task: Task) => {
    const res = await toggleTaskStatus(task, tasks, settings.autoCompleteParent);
    if (res.completedTaskIds.length > 0) {
      await cancelPendingRemindersForTaskIds(res.completedTaskIds, reminders);
    }
    for (const reopened of res.reopenedTasks) {
      await syncRemindersForTask(user.uid, reopened, reminders, settings);
    }
    for (const spawned of res.createdRecurringTasks) {
      await syncRemindersForTask(user.uid, spawned, reminders, settings);
    }
    return res;
  };

  const handleCreateWorkout = async (input: CreateWorkoutInput) => {
    await createWorkout(user.uid, input);
    const plannedTaskId = workoutFormState?.prefill?.plannedTaskId;
    if (plannedTaskId) {
      const plannedTask = tasks.find((t) => t.id === plannedTaskId);
      if (plannedTask && plannedTask.status === 'open') {
        await completeTaskDirectly(plannedTask);
      }
    }
  };

  const handleUpdateWorkout = async (
    workoutId: string,
    input: UpdateWorkoutInput
  ) => {
    await updateWorkout(workoutId, input);
  };

  const handleDeleteWorkout = async (workoutId: string) => {
    await deleteWorkout(workoutId);
  };

  const handleCreateWorkoutTemplate = async (
    input: CreateWorkoutTemplateInput
  ) => {
    await createWorkoutTemplate(user.uid, input);
  };

  const handleDeleteWorkoutTemplate = async (templateId: string) => {
    await deleteWorkoutTemplate(templateId);
  };

  const handleSeedStarterWorkoutTemplates = async (areaId: string) => {
    const unitAdjusted = STARTER_WORKOUT_TEMPLATES.map((tpl) => ({
      ...tpl,
      distanceUnit: settings.fitnessDistanceUnit,
    }));
    await seedStarterWorkoutTemplates(user.uid, areaId, unitAdjusted);
  };

  const handleCreateMeasurement = async (input: CreateMeasurementInput) => {
    await createMeasurement(user.uid, input);
  };

  const handleDeleteMeasurement = async (measurementId: string) => {
    await deleteMeasurement(measurementId);
  };

  const handleSaveFitnessWeeklyPlan = async (
    areaId: string,
    days: FitnessDayPlan[]
  ) => {
    const existingPlan = fitnessPlans.find((p) => p.areaId === areaId);
    await saveFitnessWeeklyPlan(user.uid, areaId, days, existingPlan?.id ?? null);
  };

  const handleSyncFitnessPlanToTasks = async (
    areaId: string,
    days: FitnessDayPlan[]
  ) => {
    const existingPlan = fitnessPlans.find((p) => p.areaId === areaId);
    await saveFitnessWeeklyPlan(user.uid, areaId, days, existingPlan?.id ?? null);
    await syncFitnessPlanToTasks(
      user.uid,
      areaId,
      days,
      tasks.filter((t) => t.areaId === areaId),
      tasks,
      todayStr
    );
  };

  const handleUpdateFitnessSettings = async (patch: FitnessSettingsPatch) => {
    await updateFitnessSettings(user.uid, patch);
  };

  const handleUpdateChurchSettings = async (patch: ChurchSettingsPatch) => {
    await updateChurchSettings(user.uid, patch);
  };

  const handleQuickMarkPrayed = async (request: PrayerRequest) => {
    await markPrayerPrayedToday(request, todayStr);
  };

  const handleQuickCompleteReading = async (
    areaId: string,
    planId: string,
    entry: DevotionPlanEntry
  ) => {
    await createDevotionLog(user.uid, {
      areaId,
      date: todayStr,
      passageRead: entry.passage,
      notes: '',
      completed: true,
      planId,
      planDayIndex: entry.dayIndex,
    });
  };

  const handleQuickAddPrayerFromReview = async (
    areaId: string,
    title: string,
    category: PrayerCategory
  ) => {
    await createPrayerRequest(user.uid, {
      areaId,
      title,
      category,
      dateAdded: todayStr,
    });
  };

  const handleNavigateChurchTab = (areaId: string, tab: ChurchTabId) => {
    setDeepLinkChurchTab(tab);
    setRoute({ type: 'area', areaId });
  };

  const handleOpenWorkoutForm = (
    areaId: string,
    opts?: {
      editingWorkout?: Workout | null;
      prefill?: WorkoutPrefillDraft | null;
    }
  ) => {
    setWorkoutFormState({
      areaId,
      editingWorkout: opts?.editingWorkout ?? null,
      prefill: opts?.prefill ?? null,
    });
  };

  const handleSkipPlannedWorkoutTask = async (task: Task, reason: string) => {
    if (reason) {
      const noteLine = `Skipped ${todayStr}: ${reason}`;
      const nextNotes = task.notes ? `${task.notes}\n${noteLine}` : noteLine;
      await updateTaskDetails(
        task,
        {
          title: task.title,
          notes: nextNotes,
          areaId: task.areaId,
          status: task.status,
          dueDate: task.dueDate,
          dueTime: task.dueTime,
          priority: task.priority,
          reminderAt: task.reminderAt,
          reminderRules: task.reminderRules,
          position: task.position,
          recurrence: task.recurrence,
          seriesId: task.seriesId,
          workoutTemplateId: task.workoutTemplateId,
          fitnessWorkoutType: task.fitnessWorkoutType,
          fitnessDurationMinutes: task.fitnessDurationMinutes,
          fitnessPlanDay: task.fitnessPlanDay,
        },
        tasks,
        'this_only'
      );
    }
    if (task.recurrence) {
      await handleSkipOccurrence(task);
    } else {
      await handleMoveToSomeday(task);
    }
  };

  const handleToggleTask = async (task: Task) => {
    const taskArea = task.areaId ? areasMap.get(task.areaId) : null;
    const isPlannedFitnessTask =
      task.status === 'open' &&
      taskArea?.type === 'fitness' &&
      ((task.fitnessPlanDay !== null && task.fitnessPlanDay !== undefined) ||
        Boolean(task.fitnessWorkoutType || task.workoutTemplateId));

    if (isPlannedFitnessTask && task.areaId) {
      const matchedTemplate = task.workoutTemplateId
        ? workoutTemplates.find((t) => t.id === task.workoutTemplateId) ?? null
        : null;
      handleOpenWorkoutForm(task.areaId, {
        prefill: {
          date: todayStr,
          type:
            matchedTemplate?.type ||
            ((task.fitnessWorkoutType as WorkoutType | null) || 'strength'),
          title: matchedTemplate?.title || task.title,
          duration:
            matchedTemplate?.duration || task.fitnessDurationMinutes || 30,
          intensity: matchedTemplate?.intensity || 'moderate',
          distance: matchedTemplate?.distance ?? null,
          distanceUnit:
            matchedTemplate?.distanceUnit || settings.fitnessDistanceUnit,
          exercises: matchedTemplate?.exercises
            ? matchedTemplate.exercises.map((ex) => ({ ...ex }))
            : [],
          notes: matchedTemplate?.notes || '',
          plannedTaskId: task.id,
        },
      });
      return;
    }

    const wasOpen = task.status === 'open';
    const toggleRes = await completeTaskDirectly(task);

    if (wasOpen && task.maintenanceItemId) {
      const maintItem = maintenanceItems.find(
        (m) => m.id === task.maintenanceItemId
      );
      if (maintItem) {
        const linkedVeh = maintItem.vehicleId
          ? vehicles.find((v) => v.id === maintItem.vehicleId) ?? null
          : null;
        await completeMaintenanceItem(
          maintItem,
          {
            date: todayStr,
            cost: maintItem.cost,
            mileage: linkedVeh?.mileage ?? null,
            notes: 'Completed from Today task',
          },
          linkedVeh
        );
      }
    }

    if (wasOpen && task.personId && /^reach out to /i.test(task.title)) {
      const targetPerson = people.find((p) => p.id === task.personId);
      if (targetPerson) {
        await logPersonContact(targetPerson, {
          date: todayStr,
          method: 'Check-in',
          notes: 'Completed reach-out task',
        });
      }
    }

    showToast(
      wasOpen ? `Completed "${task.title}"` : `Reopened "${task.title}"`,
      async () => {
        const latest =
          tasksRef.current.find((t) => t.id === task.id) || {
            ...task,
            status: wasOpen ? ('done' as const) : ('open' as const),
          };
        await toggleTaskStatus(
          latest,
          tasksRef.current,
          settingsRef.current.autoCompleteParent
        );
        if (wasOpen && toggleRes.createdRecurringTasks.length > 0) {
          for (const spawned of toggleRes.createdRecurringTasks) {
            await deleteTaskWithSubtasks(spawned.id, tasksRef.current, 'this_only');
          }
        }
      }
    );
  };

  const handleQuickCompleteMaintenance = async (item: MaintenanceItem) => {
    const linkedVeh = item.vehicleId
      ? vehicles.find((v) => v.id === item.vehicleId) ?? null
      : null;
    await completeMaintenanceItem(
      item,
      {
        date: todayStr,
        cost: item.cost,
        mileage: linkedVeh?.mileage ?? null,
        notes: 'Completed from Today view',
      },
      linkedVeh
    );
    const linkedTask = tasks.find(
      (t) => t.status === 'open' && t.maintenanceItemId === item.id
    );
    if (linkedTask) {
      await completeTaskDirectly(linkedTask);
    }
  };

  const handleQuickLogContact = async (person: Person) => {
    await logPersonContact(person, {
      date: todayStr,
      method: 'Check-in',
      notes: 'Logged from Today view',
    });
  };

  const handleQuickSnoozeContact = async (person: Person) => {
    await updatePerson(person.id, {
      contactSnoozedUntil: addDaysYMD(todayStr, 7),
    });
  };

  const handleQuickPlanGiftCard = async (dateItem: UpcomingFamilyDateItem) => {
    const familyArea =
      areas.find((a) => !a.archived && a.type === 'family') ?? null;
    if (!familyArea) return;
    await createGiftOrCardTask(user.uid, familyArea.id, {
      title: dateItem.title,
      occurrenceDate: dateItem.occurrenceDate,
      todayYMD: todayStr,
      personId: dateItem.personId,
      familyDateId: dateItem.familyDateId,
    });
  };

  const handleToggleStar = async (task: Task) => {
    await toggleTaskStarForToday(task, todayStr, tasks);
  };

  const handleQuickAssign = async (
    taskId: string,
    areaId: string | null,
    dueDate: string | null
  ) => {
    const existingTask = tasks.find((t) => t.id === taskId);
    const prevAreaId = existingTask?.areaId ?? null;
    const prevDueDate = existingTask?.dueDate ?? null;

    await quickAssignTask(taskId, areaId, dueDate);
    if (existingTask && (existingTask.reminderRules?.length ?? 0) > 0) {
      await syncRemindersForTask(
        user.uid,
        { ...existingTask, areaId, dueDate },
        reminders,
        settings
      );
    }
    if (existingTask && (prevAreaId !== areaId || prevDueDate !== dueDate)) {
      showToast(`Moved "${existingTask.title}"`, async () => {
        await quickAssignTask(taskId, prevAreaId, prevDueDate);
      });
    }
  };

  const handleMoveToSomeday = async (task: Task) => {
    const prevDueDate = task.dueDate;
    await setTaskSomedayStatus(task.id, true);
    await cancelPendingRemindersForTaskIds([task.id], reminders);
    showToast(`Moved "${task.title}" to Someday`, async () => {
      await setTaskSomedayStatus(task.id, false, prevDueDate);
    });
  };

  const handleActivateFromSomeday = async (
    task: Task,
    dueDate: string | null
  ) => {
    await setTaskSomedayStatus(task.id, false, dueDate);
    if ((task.reminderRules?.length ?? 0) > 0) {
      await syncRemindersForTask(
        user.uid,
        { ...task, status: 'open', dueDate },
        reminders,
        settings
      );
    }
  };

  const handleRescheduleManyToDate = async (
    taskIds: string[],
    dueDate: string
  ) => {
    await rescheduleTasksToDate(taskIds, dueDate);
    for (const id of taskIds) {
      const existingTask = tasks.find((t) => t.id === id);
      if (existingTask && (existingTask.reminderRules?.length ?? 0) > 0) {
        await syncRemindersForTask(
          user.uid,
          { ...existingTask, dueDate },
          reminders,
          settings
        );
      }
    }
  };

  const handleBatchUpdateTasks = async (
    taskIds: string[],
    patch: BatchTaskUpdatePatch
  ) => {
    if (!user) return;
    const uniqueIds = Array.from(new Set(taskIds));
    const affectedTasks = uniqueIds
      .map((id) => tasks.find((t) => t.id === id))
      .filter((t): t is Task => Boolean(t));
    if (affectedTasks.length === 0) return;

    const snapshots: TaskUndoSnapshot[] = affectedTasks.map((t) => ({
      id: t.id,
      areaId: t.areaId,
      dueDate: t.dueDate,
      status: t.status,
      priority: t.priority,
      starredDate: t.starredDate ?? null,
    }));

    await batchUpdateTasks(
      affectedTasks.map((t) => t.id),
      patch
    );

    if (patch.moveToSomeday) {
      await cancelPendingRemindersForTaskIds(
        affectedTasks.map((t) => t.id),
        reminders
      );
    } else if (patch.dueDate !== undefined) {
      for (const t of affectedTasks) {
        if ((t.reminderRules?.length ?? 0) > 0) {
          await syncRemindersForTask(
            user.uid,
            {
              ...t,
              dueDate: patch.dueDate,
              areaId: patch.areaId !== undefined ? patch.areaId : t.areaId,
              priority:
                patch.priority !== undefined ? patch.priority : t.priority,
            },
            reminders,
            settings
          );
        }
      }
    }

    const countLabel = `${affectedTasks.length} ${
      affectedTasks.length === 1 ? 'task' : 'tasks'
    }`;
    let message = `Updated ${countLabel}`;
    if (patch.moveToSomeday) {
      message = `Moved ${countLabel} to Someday`;
    } else if (patch.dueDate !== undefined) {
      message =
        patch.dueDate === null
          ? `Cleared due date for ${countLabel}`
          : `Rescheduled ${countLabel} to ${formatReadableDate(
              patch.dueDate,
              todayStr
            )}`;
    } else if (patch.areaId !== undefined) {
      const targetArea = patch.areaId
        ? areas.find((a) => a.id === patch.areaId)
        : null;
      message = targetArea
        ? `Assigned ${countLabel} to ${targetArea.name}`
        : `Moved ${countLabel} to Inbox`;
    } else if (patch.priority !== undefined) {
      const pLabel =
        patch.priority === 'none'
          ? 'no priority'
          : `${patch.priority} priority`;
      message = `Set ${pLabel} for ${countLabel}`;
    }

    showToast(message, async () => {
      await restoreTasksBatch(snapshots);
      if (patch.moveToSomeday || patch.dueDate !== undefined) {
        for (const t of affectedTasks) {
          if ((t.reminderRules?.length ?? 0) > 0) {
            await syncRemindersForTask(
              user.uid,
              t,
              remindersRef.current,
              settingsRef.current
            );
          }
        }
      }
    });
  };

  const handleCreateTaskForReview = async (
    input: CreateTaskInput
  ): Promise<string> => {
    return createTask(user.uid, {
      ...input,
      parentId: null,
      position: Date.now(),
    });
  };

  const handleCreateSmartTask = async (input: CreateTaskInput) => {
    const validAreaId =
      input.areaId && areas.some((a) => a.id === input.areaId && !a.archived)
        ? input.areaId
        : null;
    await createTask(user.uid, {
      ...input,
      areaId: validAreaId,
      parentId: null,
      position: Date.now(),
    });
    const targetArea = validAreaId
      ? areas.find((a) => a.id === validAreaId)
      : null;
    const contextParts: string[] = [];
    if (targetArea) contextParts.push(targetArea.name);
    if (input.dueDate) {
      contextParts.push(formatReadableDate(input.dueDate, todayStr));
    }
    showToast(
      contextParts.length > 0
        ? `Added "${input.title}" (${contextParts.join(' · ')})`
        : `Added "${input.title}" to Inbox`
    );
  };

  const handleCompleteFocusSession = async (info: {
    durationMinutes: number;
    taskId: string | null;
    taskTitle: string;
  }) => {
    await logFocusSessionToCloud(user.uid, {
      date: todayStr,
      durationMinutes: info.durationMinutes,
      taskId: info.taskId,
      taskTitle: info.taskTitle,
    });
    showToast(`Logged ${info.durationMinutes}m focus session`);
  };

  const handleCommitTomorrowTop3 = async (
    taskIds: string[],
    tomorrowStr: string
  ) => {
    const validIds = taskIds.filter((id) => tasks.some((t) => t.id === id));
    if (validIds.length === 0) return;
    await batchUpdateTasks(validIds, {
      dueDate: tomorrowStr,
      starredDate: tomorrowStr,
    });
    showToast(
      `Pinned ${validIds.length} ${
        validIds.length === 1 ? 'task' : 'tasks'
      } for tomorrow’s Top 3`
    );
  };

  const handleSaveDailyCheckin = async (input: {
    date: string;
    wins: string;
    gratitude: string;
    tomorrowTop3TaskIds: string[];
    sweptCount: number;
    completedTodayCount: number;
    focusedMinutesToday: number;
  }) => {
    await saveDailyCheckinToCloud(user.uid, input);
    showToast('Evening shutdown saved');
  };

  const handleCreateAuthorization = async (input: CreateAuthorizationInput) => {
    await createAuthorization(user.uid, input);
    showToast(`Added authorization "${input.title.trim()}"`);
  };

  const handleUpdateAuthorization = async (
    authId: string,
    input: UpdateAuthorizationInput
  ) => {
    await updateAuthorization(authId, input);
    showToast(
      input.status === 'renewed'
        ? `Marked "${input.title.trim()}" as renewed`
        : `Updated authorization "${input.title.trim()}"`
    );
  };

  const handleDeleteAuthorization = async (authId: string) => {
    const existing = authorizations.find((a) => a.id === authId);
    await deleteAuthorization(authId);
    showToast(
      existing
        ? `Removed authorization "${existing.title}"`
        : 'Removed authorization'
    );
  };

  const handleExecuteProposedAction = async (
    action: ProposedPlannerAction
  ): Promise<void> => {
    if (action.type === 'create_tasks') {
      const items = action.payload.tasks || [];
      if (items.length === 0) return;
      const createdIds: string[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const validAreaId =
          item.areaId && areas.some((a) => a.id === item.areaId && !a.archived)
            ? item.areaId
            : null;
        const createdId = await createTask(user.uid, {
          title: item.title,
          notes: item.notes || '',
          areaId: validAreaId,
          dueDate: item.dueDate ?? null,
          dueTime: item.dueTime ?? null,
          priority: item.priority ?? 'none',
          parentId: null,
          position: Date.now() + i,
        });
        createdIds.push(createdId);
      }
      const label = `${createdIds.length} ${
        createdIds.length === 1 ? 'task' : 'tasks'
      }`;
      showToast(`Created ${label} from Assistant`, async () => {
        for (const id of createdIds) {
          await deleteTaskWithSubtasks(id, tasksRef.current, 'this_only');
        }
      });
      return;
    }

    const rawTaskIds = action.payload.taskIds || [];
    const validTaskIds = rawTaskIds.filter((id) =>
      tasks.some((t) => t.id === id)
    );
    if (validTaskIds.length === 0) {
      showToast('No matching tasks found to update');
      return;
    }

    if (action.type === 'reschedule_tasks') {
      await handleBatchUpdateTasks(validTaskIds, {
        dueDate: action.payload.dueDate ?? null,
      });
    } else if (action.type === 'assign_area') {
      const validAreaId =
        action.payload.areaId &&
        areas.some((a) => a.id === action.payload.areaId && !a.archived)
          ? action.payload.areaId
          : null;
      await handleBatchUpdateTasks(validTaskIds, { areaId: validAreaId });
    } else if (action.type === 'move_to_someday') {
      await handleBatchUpdateTasks(validTaskIds, { moveToSomeday: true });
    }
  };

  const handleConfirmTimeBlock = async (
    payload: ConfirmTimeBlockPayload
  ): Promise<ConfirmTimeBlockOutcome> => {
    const result = await createGoogleCalendarTimeBlock(
      user.uid,
      calendarSettings,
      {
        calendarId: payload.calendarId,
        title: payload.title,
        description: payload.task.notes || undefined,
        dateYmd: payload.dateYmd,
        startTimeHHMM: payload.startTimeHHMM,
        durationMinutes: payload.durationMinutes,
      }
    );

    if (result.tokenExpired) {
      setCalendarTokenExpired(true);
    }

    if (result.ok) {
      if (payload.updateTaskSchedule) {
        await handleSaveTaskDetails(
          payload.task,
          {
            title: payload.task.title,
            notes: payload.task.notes,
            areaId: payload.task.areaId,
            status: payload.task.status,
            dueDate: payload.dateYmd,
            dueTime: payload.startTimeHHMM,
            priority: payload.task.priority,
            reminderAt: payload.task.reminderAt,
            reminderRules: payload.task.reminderRules,
            position: payload.task.position,
            recurrence: payload.task.recurrence,
            seriesId: payload.task.seriesId,
            clientId: payload.task.clientId ?? null,
            sessionId: payload.task.sessionId ?? null,
            waitingOnClient: payload.task.waitingOnClient ?? false,
            projectId: payload.task.projectId ?? null,
            milestoneId: payload.task.milestoneId ?? null,
          },
          'this_only'
        );
      }
      showToast(`Blocked "${payload.title}" on Google Calendar`);
    }

    return {
      ok: result.ok,
      tokenExpired: result.tokenExpired,
      insufficientScope: result.insufficientScope,
      error: result.error,
    };
  };

  const handleSaveTaskDetails = async (
    task: Task,
    input: UpdateTaskDetailsInput,
    scope: RecurringMutationScope
  ) => {
    const updatedList = await updateTaskDetails(task, input, tasks, scope);
    for (const updated of updatedList) {
      await syncRemindersForTask(user.uid, updated, reminders, settings);
    }
  };

  const handleSkipOccurrence = async (task: Task) => {
    const res = await skipRecurringOccurrence(task, tasks);
    if (res.deletedTaskIds.length > 0) {
      await cancelPendingRemindersForTaskIds(res.deletedTaskIds, reminders);
    }
    if (res.updatedTask) {
      await syncRemindersForTask(user.uid, res.updatedTask, reminders, settings);
    }
  };

  const handleCreateSubtask = async (input: CreateTaskInput) => {
    await createTask(user.uid, input);
  };

  const handleReorderSubtasks = async (orderedSubtasks: Task[]) => {
    await reorderTasks(orderedSubtasks);
  };

  const handleDeleteTask = async (
    taskId: string,
    scope: RecurringMutationScope
  ) => {
    const targetTask = tasks.find((t) => t.id === taskId) || null;
    const targetSubtasks = targetTask
      ? tasks.filter((t) => t.parentId === targetTask.id)
      : [];
    const trashed = targetTask
      ? await moveTaskToTrash(user.uid, targetTask, targetSubtasks)
      : null;

    const res = await deleteTaskWithSubtasks(taskId, tasks, scope);
    if (res.deletedTaskIds.length > 0) {
      await cancelPendingRemindersForTaskIds(res.deletedTaskIds, reminders);
    }
    for (const spawned of res.createdRecurringTasks) {
      await syncRemindersForTask(user.uid, spawned, reminders, settings);
    }
    if (trashed && targetTask) {
      showToast(`Moved "${targetTask.title}" to Trash (30 days)`, async () => {
        await restoreTrashItem(user.uid, trashed, areasRef.current);
      });
    }
  };

  const handleUpdateSettings = async (
    updates: Partial<Pick<UserSettings, 'autoCompleteParent' | 'themeMode'>>
  ) => {
    await updateUserSettings(user.uid, updates);
  };

  const handleUpdateCoachingSettings = async (
    updates: Partial<
      Pick<
        UserSettings,
        | 'coachingAttentionDays'
        | 'coachingNoteTemplate'
        | 'coachingPinEnabled'
        | 'coachingPinHash'
        | 'coachingHideNamesInNotifications'
      >
    >
  ) => {
    await updateCoachingSettings(user.uid, updates);
    if (updates.coachingPinEnabled === false) {
      setCoachingUnlocked(false);
    }
    if (updates.coachingHideNamesInNotifications !== undefined) {
      await refreshCoachingSessionReminderTitles(
        user.uid,
        sessions,
        clients,
        settings,
        updates.coachingHideNamesInNotifications,
        reminders
      );
    }
  };

  const handleUpdateProjectSettings = async (updates: ProjectSettingsPatch) => {
    await updateProjectSettings(user.uid, updates);
  };

  const handleUpdateNotificationSettings = async (
    updates: Partial<
      Pick<
        NotificationPreferences,
        | 'defaultReminderTime'
        | 'timezone'
        | 'morningDigestEnabled'
        | 'morningDigestTime'
        | 'overdueNudgeEnabled'
        | 'overdueNudgeTime'
        | 'calendarReminderMinutes'
        | 'quietHoursEnabled'
        | 'quietHoursStart'
        | 'quietHoursEnd'
        | 'quietHoursAllowHighPriority'
        | 'weeklyReviewEnabled'
        | 'weeklyReviewDay'
        | 'weeklyReviewTime'
      >
    >
  ) => {
    await updateUserNotificationSettings(user.uid, updates);
    const mergedPrefs: NotificationPreferences = {
      ...settings,
      ...updates,
    };

    const timingChanged =
      updates.defaultReminderTime !== undefined ||
      updates.quietHoursEnabled !== undefined ||
      updates.quietHoursStart !== undefined ||
      updates.quietHoursEnd !== undefined ||
      updates.quietHoursAllowHighPriority !== undefined;

    if (timingChanged) {
      await recalculateAllOpenTaskReminders(
        user.uid,
        tasks,
        reminders,
        mergedPrefs
      );
    }

    if (updates.calendarReminderMinutes !== undefined || timingChanged) {
      await syncCalendarEventReminders(
        user.uid,
        calendarEvents,
        reminders,
        mergedPrefs
      );
    }
  };

  const handleEnableNotificationsOnDevice = async (customLabel?: string) => {
    const result = await enableNotificationsOnThisDevice(
      settings.deviceTokens,
      customLabel
    );
    if (result.updatedTokens) {
      await updateUserDeviceTokens(
        user.uid,
        result.updatedTokens,
        result.timezone
      );
    } else if (result.granted) {
      await updateUserNotificationSettings(user.uid, {
        timezone: result.timezone,
      });
    }
    return result;
  };

  const handleRemoveDeviceToken = async (deviceId: string) => {
    const remaining = settings.deviceTokens.filter((d) => d.id !== deviceId);
    await updateUserDeviceTokens(user.uid, remaining, settings.timezone);
  };

  const handleSendTestNotification = async () => {
    return sendTestNotification();
  };

  const handleBannerOpenTask = (item: InAppDueReminder) => {
    setInAppReminders((prev) => prev.filter((r) => r.id !== item.id));
    if (item.sourceType === 'weekly_review') {
      setRoute({ type: 'review' });
      return;
    }
    if (item.sourceType === 'writing_reminder') {
      const writingArea =
        areas.find(
          (a) =>
            !a.archived &&
            a.type === 'projects' &&
            detectAreaProjectMode(a) === 'writing'
        ) ||
        areas.find((a) => !a.archived && a.type === 'projects') ||
        null;
      if (writingArea) {
        setRoute({ type: 'area', areaId: writingArea.id });
      }
      return;
    }
    if (
      item.sourceType === 'workout_reminder' ||
      item.sourceType === 'weigh_in_reminder'
    ) {
      if (primaryFitnessAreaId) {
        setRoute({ type: 'area', areaId: primaryFitnessAreaId });
      }
      return;
    }
    if (item.sourceType === 'session') {
      const targetSession = item.sessionId
        ? sessions.find((s) => s.id === item.sessionId) || null
        : null;
      const targetAreaId = targetSession?.areaId || primaryCoachingAreaId;
      if (targetAreaId) {
        setRoute({ type: 'area', areaId: targetAreaId });
        if (item.sessionId) {
          setDeepLinkCoaching({ sessionId: item.sessionId, quickNote: false });
        }
      }
      return;
    }
    if (item.sourceType === 'family_date') {
      const familyArea =
        areas.find((a) => !a.archived && a.type === 'family') ?? null;
      if (familyArea) {
        setRoute({ type: 'area', areaId: familyArea.id });
      }
      return;
    }
    if (
      item.sourceType === 'church_serving' ||
      item.sourceType === 'prayer_reminder' ||
      item.sourceType === 'devotion_reminder'
    ) {
      if (primaryChurchAreaId) {
        const targetTab: ChurchTabId =
          item.sourceType === 'prayer_reminder'
            ? 'prayer'
            : item.sourceType === 'devotion_reminder'
            ? 'devotions'
            : 'serving';
        setDeepLinkChurchTab(targetTab);
        setRoute({ type: 'area', areaId: primaryChurchAreaId });
      }
      return;
    }
    if (item.taskId) {
      setSelectedTaskId(item.taskId);
    }
  };

  const handleBannerComplete = async (item: InAppDueReminder) => {
    setInAppReminders((prev) => prev.filter((r) => r.id !== item.id));
    if (item.taskId) {
      const target = tasks.find((t) => t.id === item.taskId);
      if (target && target.status === 'open') {
        await handleToggleTask(target);
      }
    }
    if (item.reminderId) {
      await dismissReminder(item.reminderId);
    }
  };

  const handleBannerSnooze = async (item: InAppDueReminder) => {
    setInAppReminders((prev) => prev.filter((r) => r.id !== item.id));
    await snoozeReminderOneHour(user.uid, {
      reminderId: item.reminderId,
      taskId: item.taskId,
      title: item.title,
      priority: item.priority,
    });
  };

  const handleBannerDismiss = async (item: InAppDueReminder) => {
    setInAppReminders((prev) => prev.filter((r) => r.id !== item.id));
    if (item.reminderId) {
      await dismissReminder(item.reminderId);
    }
  };

  const handleCreateArea = async (input: CreateAreaInput) => {
    const newId = await createArea(user.uid, input);
    setRoute({ type: 'area', areaId: newId });
  };

  const handleUpdateArea = async (areaId: string, input: UpdateAreaInput) => {
    await updateArea(areaId, input);
  };

  const handleToggleArchiveArea = async (areaId: string, archived: boolean) => {
    await setAreaArchived(areaId, archived);
    if (archived && route.type === 'area' && route.areaId === areaId) {
      setRoute({ type: 'today' });
    }
  };

  const handleReorderAreas = async (orderedAreas: Area[]) => {
    await reorderAreas(orderedAreas);
  };

  const handleConnectGoogleCalendar = async () => {
    setCalendarSyncError(null);
    try {
      const { uid: activeUid, email, calendars } = await connectGoogleCalendar(
        user.uid
      );
      setCalendarTokenExpired(false);
      const nextSettings: CalendarSettings = {
        ...calendarSettingsRef.current,
        uid: activeUid,
        connected: true,
        connectedEmail: email,
        calendars,
      };
      await runCalendarSync({
        uidOverride: activeUid,
        settingsOverride: nextSettings,
        force: true,
      });
    } catch (err) {
      let message = 'Could not connect Google Calendar.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          message =
            typeof parsed?.error === 'string' && parsed.error
              ? parsed.error
              : err.message;
        } catch {
          message = err.message;
        }
      }
      setCalendarSyncError(message);
    }
  };

  const handleDisconnectGoogleCalendar = async () => {
    setCalendarSyncError(null);
    try {
      await disconnectGoogleCalendar(user.uid);
      setCalendarTokenExpired(false);
    } catch (err) {
      setCalendarSyncError(
        err instanceof Error
          ? err.message
          : 'Could not disconnect Google Calendar.'
      );
    }
  };

  const handleSyncCalendarNow = async () => {
    await runCalendarSync({ force: true });
  };

  const handleUpdateCalendarConfig = async (
    nextCalendars: CalendarMapping[],
    nextKeywordRules: CalendarKeywordRule[]
  ) => {
    const prevEnabled = new Set(
      calendarSettings.calendars
        .filter((c) => c.enabled)
        .map((c) => c.calendarId)
    );
    const hasNewlyEnabled = nextCalendars.some(
      (c) => c.enabled && !prevEnabled.has(c.calendarId)
    );

    await updateCalendarMappingsAndRules(
      user.uid,
      calendarSettings,
      nextCalendars,
      nextKeywordRules,
      calendarEvents
    );

    if (hasNewlyEnabled && hasCalendarAccessToken()) {
      const nextSettings: CalendarSettings = {
        ...calendarSettings,
        calendars: nextCalendars,
        keywordRules: nextKeywordRules,
      };
      await runCalendarSync({ settingsOverride: nextSettings, force: true });
    }
  };

  const handleMakeTaskFromEvent = async (event: CalendarEvent) => {
    const noteLines: string[] = [];
    if (event.htmlLink) {
      noteLines.push(`Google Calendar event: ${event.htmlLink}`);
    }
    if (event.location) {
      noteLines.push(`Location: ${event.location}`);
    }

    await createTask(user.uid, {
      title: event.title || 'Calendar event',
      notes: noteLines.join('\n'),
      areaId: event.areaId,
      parentId: null,
      dueDate: getEventLocalStartDate(event),
      dueTime: getEventLocalStartTimeHHMM(event),
      position: Date.now(),
    });
  };

  const handleUpdateSafetyAndSearch = async (
    patch: SafetyAndSearchSettingsPatch
  ) => {
    await updateSafetyAndSearchSettings(user.uid, patch);
  };

  const handleExportFullJson = async () => {
    const payload = buildFullBackupPayload(
      {
        areas,
        tasks,
        weeklyReviews,
        projects,
        wordLogs,
        studyLogs,
        writingIdeas,
        clients,
        sessions,
        workouts,
        workoutTemplates,
        measurements,
        fitnessPlans,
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
      },
      settings
    );
    downloadTextFile(
      `cadence-backup-${todayStr}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    await updateSafetyAndSearchSettings(user.uid, {
      lastBackupDate: todayStr,
    });
    showToast(`Full JSON backup saved (${todayStr})`);
  };

  const handleExportTasksCsv = () => {
    const csv = buildTasksCsv(tasks, areas);
    downloadTextFile(
      `cadence-tasks-${todayStr}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    showToast('Tasks CSV exported');
  };

  const handleExportWorkoutsCsv = () => {
    const csv = buildWorkoutsCsv(
      workouts,
      settings.fitnessDistanceUnit,
      settings.fitnessWeightUnit
    );
    downloadTextFile(
      `cadence-workouts-${todayStr}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    showToast('Workouts CSV exported');
  };

  const handleExportWordLogsCsv = () => {
    const csv = buildWordLogsCsv(wordLogs, projects, areas);
    downloadTextFile(
      `cadence-word-logs-${todayStr}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    showToast('Word-count logs CSV exported');
  };

  const handleExecuteRestore = async (
    backup: CadenceBackupFile,
    mode: 'merge' | 'replace'
  ) => {
    const summary = await executeBackupRestore(user.uid, backup, mode, {
      areas,
      tasks,
      weeklyReviews,
      projects,
      wordLogs,
      studyLogs,
      writingIdeas,
      clients,
      sessions,
      workouts,
      workoutTemplates,
      measurements,
      fitnessPlans,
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
    });
    showToast(
      `Restore complete: ${summary.createdCount} added, ${summary.updatedCount} updated`
    );
    return summary;
  };

  const handleRestoreTrashItem = async (item: TrashItem) => {
    await restoreTrashItem(user.uid, item, areas);
    showToast(`Restored "${item.title}"`);
  };

  const handlePermanentlyDeleteTrashItem = async (itemId: string) => {
    await permanentlyDeleteTrashItem(itemId);
    showToast('Deleted permanently');
  };

  const handleSelectSearchHit = (doc: SearchIndexedDoc) => {
    setSearchOpen(false);
    if (doc.type === 'task') {
      setSelectedTaskId(doc.id);
      return;
    }
    if (doc.type === 'event') {
      setRoute({ type: doc.dateYmd === todayStr ? 'today' : 'upcoming' });
      return;
    }
    if (doc.type === 'project') {
      const targetProjectId = doc.secondaryId || doc.id;
      const targetAreaId =
        doc.areaId ||
        projects.find((p) => p.id === targetProjectId)?.areaId ||
        null;
      if (targetAreaId) {
        setDeepLinkProjectId(targetProjectId);
        setRoute({ type: 'area', areaId: targetAreaId });
      }
      return;
    }
    if (doc.type === 'client' || doc.type === 'session') {
      const targetAreaId = doc.areaId || primaryCoachingAreaId;
      if (targetAreaId) {
        if (doc.type === 'session') {
          setDeepLinkCoaching({ sessionId: doc.id, quickNote: false });
        }
        setRoute({ type: 'area', areaId: targetAreaId });
      }
      return;
    }
    if (doc.type === 'writing_idea') {
      if (doc.secondaryId) {
        setDeepLinkProjectId(doc.secondaryId);
      }
      if (doc.areaId) {
        setRoute({ type: 'area', areaId: doc.areaId });
      }
      return;
    }
    if (doc.type === 'person') {
      const familyAreaId =
        doc.areaId ||
        areas.find((a) => !a.archived && a.type === 'family')?.id ||
        null;
      if (familyAreaId) {
        setRoute({ type: 'area', areaId: familyAreaId });
      }
      return;
    }
    if (doc.type === 'prayer' || doc.type === 'preparation') {
      const churchAreaId = doc.areaId || primaryChurchAreaId;
      if (churchAreaId) {
        setDeepLinkChurchTab(doc.type === 'prayer' ? 'prayer' : 'prep');
        setRoute({ type: 'area', areaId: churchAreaId });
      }
      return;
    }
    if (doc.type === 'maintenance' || doc.type === 'list_item') {
      const homeAreaId =
        doc.areaId ||
        areas.find((a) => !a.archived && a.type === 'home')?.id ||
        null;
      if (homeAreaId) {
        setRoute({ type: 'area', areaId: homeAreaId });
      }
    }
  };

  const currentArea =
    route.type === 'area' ? areasMap.get(route.areaId) || null : null;

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 z-30">
        <div className="px-5 h-16 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setRoute({ type: 'today' })}
            className="flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 flex items-center justify-center">
              <CheckSquare className="w-4 h-4" />
            </span>
            Cadence
          </button>

          <button
            type="button"
            onClick={() => setQuickCaptureOpen(true)}
            aria-label="Quick capture task to Inbox"
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Capture
          </button>
        </div>

        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Global search (Command or Control K)"
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs font-medium flex items-center justify-between transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              Search planner…
            </span>
            <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-mono text-slate-400">
              ⌘K
            </kbd>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-6">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setRoute({ type: 'today' })}
              className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between text-sm font-medium transition-colors ${
                route.type === 'today'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <CalendarCheck className="w-4 h-4 shrink-0" />
                <span className="truncate">Today & Inbox</span>
              </span>
              {todayAndInboxCount > 0 && (
                <span className="text-xs opacity-75 tabular-nums ml-2">
                  {todayAndInboxCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setRoute({ type: 'upcoming' })}
              className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between text-sm font-medium transition-colors ${
                route.type === 'upcoming'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <CalendarDays className="w-4 h-4 shrink-0" />
                <span className="truncate">Upcoming</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setRoute({ type: 'review' })}
              className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between text-sm font-medium transition-colors ${
                route.type === 'review'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                <span className="truncate">Weekly Review</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setRoute({ type: 'someday' })}
              className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between text-sm font-medium transition-colors ${
                route.type === 'someday'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Archive className="w-4 h-4 shrink-0" />
                <span className="truncate">Someday</span>
              </span>
              {somedayCount > 0 && (
                <span className="text-xs opacity-75 tabular-nums ml-2">
                  {somedayCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setRoute({ type: 'assistant', tab: 'chat' })}
              className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between text-sm font-medium transition-colors ${
                route.type === 'assistant'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span className="truncate">Assistant & Voice</span>
              </span>
            </button>
          </div>

          <div className="space-y-1">
            <div className="px-3 pb-1 text-xs font-semibold text-slate-400 dark:text-slate-500">
              Areas
            </div>
            {isBootstrapping && activeAreas.length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-400">
                Setting up your areas...
              </div>
            ) : (
              activeAreas.map((area) => {
                const isSelected =
                  route.type === 'area' && route.areaId === area.id;
                const count = openTasksByArea.get(area.id) || 0;

                return (
                  <button
                    key={area.id}
                    type="button"
                    onClick={() => setRoute({ type: 'area', areaId: area.id })}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between text-sm font-medium transition-colors ${
                      isSelected
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: area.color }}
                      />
                      <AreaIcon name={area.icon} className="w-4 h-4 shrink-0" />
                      <span className="truncate">{area.name}</span>
                    </span>
                    {count > 0 && (
                      <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums ml-2">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </nav>

        <div className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <PWAInstallButton />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRoute({ type: 'settings' })}
              className={`flex-1 min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-sm font-medium transition-colors ${
                route.type === 'settings'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <SettingsIcon className="w-4 h-4" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              onClick={() => setChatDrawerOpen(true)}
              aria-label="Open Assistant Chat Drawer (Ctrl+J)"
              title="Quick Chat Drawer (Ctrl/Cmd+J)"
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors ${
                chatDrawerOpen
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts (?)"
              title="Keyboard shortcuts (?)"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Keyboard className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 pt-safe bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="h-[54px] px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setRoute({ type: 'today' })}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 flex items-center gap-2.5 min-h-[44px]"
          >
            <span className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 flex items-center justify-center">
              <CheckSquare className="w-4 h-4" />
            </span>
            Cadence
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => {
                if (route.type === 'assistant') {
                  setRoute({ type: 'assistant', tab: 'chat' });
                } else {
                  setChatDrawerOpen(true);
                }
              }}
              aria-label="Open Assistant Chat"
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors ${
                route.type === 'assistant' || chatDrawerOpen
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <MessageSquare className="w-5.5 h-5.5" />
            </button>
            <button
              type="button"
              onClick={() => setRoute({ type: 'settings' })}
              aria-label="Open settings"
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors ${
                route.type === 'settings'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <SettingsIcon className="w-6 h-6" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:pl-72">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 lg:px-10 pt-4 sm:pt-8 pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-12">
          <OfflineIndicator />
          {route.type === 'today' && (
            <ErrorBoundary moduleName="Today & Inbox" resetKey="today">
            <TodayInboxView
              tasks={tasks}
              events={calendarEvents}
              areas={areas}
              reviews={weeklyReviews}
              weeklyReviewDay={settings.weeklyReviewDay}
              calendarSettings={calendarSettings}
              todayStr={todayStr}
              isSyncingCalendar={isSyncingCalendar}
              calendarTokenExpired={calendarTokenExpired}
              calendarSyncError={calendarSyncError}
              clients={clients}
              sessions={sessions}
              coachingAreaIds={coachingAreaIds}
              projects={projects}
              wordLogs={wordLogs}
              studyLogs={studyLogs}
              workouts={workouts}
              workoutTemplates={workoutTemplates}
              fitnessPlans={fitnessPlans}
              maintenanceItems={maintenanceItems}
              vehicles={vehicles}
              people={people}
              familyDates={familyDates}
              preparations={preparations}
              prayerRequests={prayerRequests}
              serviceRoles={serviceRoles}
              devotionLogs={devotionLogs}
              devotionPlans={devotionPlans}
              churchPrayerUnlocked={churchPrayerUnlocked}
              userSettings={settings}
              onQuickMarkPrayed={handleQuickMarkPrayed}
              onQuickCompleteReading={handleQuickCompleteReading}
              onNavigateChurchTab={handleNavigateChurchTab}
              onQuickCompleteMaintenance={handleQuickCompleteMaintenance}
              onQuickLogContact={handleQuickLogContact}
              onQuickSnoozeContact={handleQuickSnoozeContact}
              onQuickPlanGiftCard={handleQuickPlanGiftCard}
              onOpenQuickWordLog={(areaId, projectId = null) =>
                setTodayQuickLog({ mode: 'writing', areaId, projectId })
              }
              onOpenQuickStudyLog={(areaId, projectId = null) =>
                setTodayQuickLog({ mode: 'learning', areaId, projectId })
              }
              onOpenQuickWorkoutLog={(areaId) => setQuickWorkoutAreaId(areaId)}
              onStartPlannedWorkout={(areaId, prefill) =>
                handleOpenWorkoutForm(areaId, { prefill })
              }
              onSkipPlannedWorkoutTask={handleSkipPlannedWorkoutTask}
              onOpenProject={handleOpenProject}
              onOpenCoachingSessionNotes={handleOpenCoachingSessionNotes}
              onCreateCoachingFromCalendarEvent={
                handleOpenCoachingFromCalendarEvent
              }
              onSyncCalendarNow={handleSyncCalendarNow}
              onReconnectCalendar={handleConnectGoogleCalendar}
              onOpenSettings={() => setRoute({ type: 'settings' })}
              onStartWeeklyReview={() => setRoute({ type: 'review' })}
              onMakeTaskFromEvent={handleMakeTaskFromEvent}
              onAddTaskToInbox={handleAddTaskToInbox}
              onToggleStatus={handleToggleTask}
              onSelectTask={(task) => setSelectedTaskId(task.id)}
              onQuickAssign={handleQuickAssign}
              onBatchUpdateTasks={handleBatchUpdateTasks}
              onToggleStar={handleToggleStar}
              onNavigateArea={(areaId) => setRoute({ type: 'area', areaId })}
              todayFocusSessions={todayFocusSessions}
              todayCheckin={todayCheckin}
              onCompleteFocusSession={handleCompleteFocusSession}
              onOpenEveningShutdown={() => setEveningShutdownOpen(true)}
              onCreateSmartTask={handleCreateSmartTask}
              onBlockTimeOnCalendar={(task) => setTimeBlockTask(task)}
              authorizations={authorizations}
              onCreateAuthorization={handleCreateAuthorization}
              onUpdateAuthorization={handleUpdateAuthorization}
              onDeleteAuthorization={handleDeleteAuthorization}
            />
            </ErrorBoundary>
          )}

          {route.type === 'upcoming' && (
            <ErrorBoundary moduleName="Upcoming" resetKey="upcoming">
            <Suspense fallback={<LoadingSkeleton variant="page" />}>
            <UpcomingView
              tasks={tasks}
              events={calendarEvents}
              areas={areas}
              calendarSettings={calendarSettings}
              todayStr={todayStr}
              canStarMore={canStarMore}
              isSyncingCalendar={isSyncingCalendar}
              calendarTokenExpired={calendarTokenExpired}
              calendarSyncError={calendarSyncError}
              clients={clients}
              sessions={sessions}
              coachingAreaIds={coachingAreaIds}
              onCreateCoachingFromCalendarEvent={
                handleOpenCoachingFromCalendarEvent
              }
              onSyncNow={handleSyncCalendarNow}
              onReconnectCalendar={handleConnectGoogleCalendar}
              onToggleStatus={handleToggleTask}
              onSelectTask={(task) => setSelectedTaskId(task.id)}
              onQuickAssign={handleQuickAssign}
              onBatchUpdateTasks={handleBatchUpdateTasks}
              onToggleStar={handleToggleStar}
              onMakeTaskFromEvent={handleMakeTaskFromEvent}
              onBlockTimeOnCalendar={(task) => setTimeBlockTask(task)}
              authorizations={authorizations}
              onCreateAuthorization={handleCreateAuthorization}
              onUpdateAuthorization={handleUpdateAuthorization}
              onDeleteAuthorization={handleDeleteAuthorization}
            />
            </Suspense>
            </ErrorBoundary>
          )}

          {route.type === 'review' && (
            <ErrorBoundary moduleName="Weekly Review" resetKey="review">
            <Suspense fallback={<LoadingSkeleton variant="page" />}>
            <WeeklyReviewView
              todayStr={todayStr}
              timeZone={settings.timezone}
              tasks={tasks}
              areas={areas}
              events={calendarEvents}
              reviews={weeklyReviews}
              projects={projects}
              wordLogs={wordLogs}
              studyLogs={studyLogs}
              userSettings={settings}
              clients={clients}
              sessions={sessions}
              workouts={workouts}
              maintenanceItems={maintenanceItems}
              vehicles={vehicles}
              people={people}
              familyDates={familyDates}
              preparations={preparations}
              prayerRequests={prayerRequests}
              serviceRoles={serviceRoles}
              devotionLogs={devotionLogs}
              focusSessions={focusSessions}
              dailyCheckins={dailyCheckins}
              onQuickAddPrayer={handleQuickAddPrayerFromReview}
              coachingAttentionDays={settings.coachingAttentionDays}
              onSaveWeeklyReview={handleSaveWeeklyReview}
              onUpdateProjectNextAction={handleUpdateProjectNextActionFromReview}
              onToggleTaskStatus={handleToggleTask}
              onQuickAssignTask={handleQuickAssign}
              onMoveToSomeday={handleMoveToSomeday}
              onRescheduleManyToDate={handleRescheduleManyToDate}
              onCreateTask={handleCreateTaskForReview}
              onDeleteTask={(taskId) => handleDeleteTask(taskId, 'this_only')}
              onSelectTask={(task) => setSelectedTaskId(task.id)}
              onNavigateToday={() => setRoute({ type: 'today' })}
              onNavigateArea={(areaId) => setRoute({ type: 'area', areaId })}
              onOpenCoachingSessionNotes={handleOpenCoachingSessionNotes}
              onOpenFitnessPlan={(areaId) => {
                setDeepLinkFitnessTab('plan');
                setRoute({ type: 'area', areaId });
              }}
            />
            </Suspense>
            </ErrorBoundary>
          )}

          {route.type === 'someday' && (
            <ErrorBoundary moduleName="Someday" resetKey="someday">
            <Suspense fallback={<LoadingSkeleton variant="compact" />}>
            <SomedayView
              tasks={tasks}
              areas={areas}
              todayStr={todayStr}
              onActivateTask={handleActivateFromSomeday}
              onSelectTask={(task) => setSelectedTaskId(task.id)}
              onDeleteTask={(taskId) => handleDeleteTask(taskId, 'this_only')}
            />
            </Suspense>
            </ErrorBoundary>
          )}

          {route.type === 'area' && currentArea && (
            <ErrorBoundary moduleName={currentArea.name} resetKey={currentArea.id}>
            <AreaView
              uid={user.uid}
              area={currentArea}
              tasks={tasks}
              events={calendarEvents}
              areasMap={areasMap}
              calendarsMap={calendarsMap}
              calendarConnected={calendarSettings.connected}
              todayStr={todayStr}
              canStarMore={canStarMore}
              userSettings={settings}
              projects={projects}
              wordLogs={wordLogs}
              studyLogs={studyLogs}
              writingIdeas={writingIdeas}
              deepLinkProjectId={deepLinkProjectId}
              onClearDeepLinkProject={() => setDeepLinkProjectId(null)}
              clients={clients}
              sessions={sessions}
              coachingAreaIds={coachingAreaIds}
              coachingAttentionDays={settings.coachingAttentionDays}
              coachingNoteTemplate={settings.coachingNoteTemplate}
              coachingPinEnabled={settings.coachingPinEnabled}
              coachingPinHash={settings.coachingPinHash}
              coachingUnlocked={coachingUnlocked}
              deepLinkCoachingSessionId={deepLinkCoaching?.sessionId ?? null}
              deepLinkCoachingQuickNote={deepLinkCoaching?.quickNote ?? false}
              onClearDeepLinkCoaching={() => setDeepLinkCoaching(null)}
              onUnlockCoaching={() => setCoachingUnlocked(true)}
              onLockCoaching={() => setCoachingUnlocked(false)}
              onOpenSettings={() => setRoute({ type: 'settings' })}
              workouts={workouts}
              workoutTemplates={workoutTemplates}
              measurements={measurements}
              fitnessPlans={fitnessPlans}
              initialFitnessTab={deepLinkFitnessTab}
              onClearInitialFitnessTab={() => setDeepLinkFitnessTab(undefined)}
              maintenanceItems={maintenanceItems}
              vehicles={vehicles}
              homeLists={homeLists}
              people={people}
              familyDates={familyDates}
              familyPlans={familyPlans}
              preparations={preparations}
              churchSeries={churchSeries}
              prayerRequests={prayerRequests}
              serviceRoles={serviceRoles}
              churchRecurringEvents={churchRecurringEvents}
              churchMeetings={churchMeetings}
              devotionLogs={devotionLogs}
              devotionPlans={devotionPlans}
              initialChurchTab={deepLinkChurchTab}
              churchPrayerUnlocked={churchPrayerUnlocked}
              onUnlockChurchPrayer={() => setChurchPrayerUnlocked(true)}
              onLockChurchPrayer={() => setChurchPrayerUnlocked(false)}
              reminders={reminders}
              onOpenQuickCapture={() => setQuickCaptureOpen(true)}
              onAddTaskToArea={handleAddTaskToArea}
              onCreateCoachingTask={handleCreateCoachingTask}
              onToggleStatus={handleToggleTask}
              onSelectTask={(task) => setSelectedTaskId(task.id)}
              onQuickAssign={handleQuickAssign}
              onToggleStar={handleToggleStar}
              onMakeTaskFromEvent={handleMakeTaskFromEvent}
              onCreateCoachingFromCalendarEvent={
                handleOpenCoachingFromCalendarEvent
              }
              onCreateProject={handleCreateProject}
              onUpdateProject={handleUpdateProject}
              onDeleteProject={handleDeleteProject}
              onApplyProjectTemplate={handleApplyProjectTemplate}
              onLogWords={handleLogWords}
              onDeleteWordLog={handleDeleteWordLog}
              onLogStudy={handleLogStudy}
              onDeleteStudyLog={handleDeleteStudyLog}
              onCreateIdea={handleCreateIdea}
              onDeleteIdea={handleDeleteIdea}
              onTurnIdeaIntoTask={handleTurnIdeaIntoTask}
              onToggleRestDay={handleToggleWritingRestDay}
              onCompleteLearningMilestone={handleCompleteLearningMilestone}
              onCreateClient={handleCreateClient}
              onUpdateClient={handleUpdateClient}
              onSaveClientGoals={handleSaveClientGoals}
              onSaveClientNotes={handleSaveClientNotes}
              onArchiveClient={handleArchiveClient}
              onDeleteClient={handleDeleteClient}
              onCreateSessionSeries={handleCreateSessionSeries}
              onUpdateSession={handleUpdateSession}
              onUpdateSessionActionItems={handleUpdateSessionActionItems}
              onDeleteSession={handleDeleteSession}
              onOpenQuickWorkoutLog={(areaId) => setQuickWorkoutAreaId(areaId)}
              onOpenWorkoutForm={handleOpenWorkoutForm}
              onDeleteWorkout={handleDeleteWorkout}
              onCreateWorkoutTemplate={handleCreateWorkoutTemplate}
              onDeleteWorkoutTemplate={handleDeleteWorkoutTemplate}
              onSeedStarterWorkoutTemplates={handleSeedStarterWorkoutTemplates}
              onCreateMeasurement={handleCreateMeasurement}
              onDeleteMeasurement={handleDeleteMeasurement}
              onSaveFitnessWeeklyPlan={handleSaveFitnessWeeklyPlan}
              onSyncFitnessPlanToTasks={handleSyncFitnessPlanToTasks}
              onUpdateFitnessSettings={handleUpdateFitnessSettings}
            />
            </ErrorBoundary>
          )}

          {route.type === 'area' && !currentArea && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                This area could not be found.
              </p>
              <button
                type="button"
                onClick={() => setRoute({ type: 'today' })}
                className="mt-4 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
              >
                Return to Today
              </button>
            </div>
          )}

          {route.type === 'settings' && (
            <ErrorBoundary moduleName="Settings" resetKey="settings">
            <Suspense fallback={<LoadingSkeleton variant="page" />}>
            <SettingsView
              userEmail={user.email}
              settings={settings}
              areas={areas}
              calendarSettings={calendarSettings}
              isSyncingCalendar={isSyncingCalendar}
              calendarTokenExpired={calendarTokenExpired}
              calendarSyncError={calendarSyncError}
              onConnectGoogleCalendar={handleConnectGoogleCalendar}
              onDisconnectGoogleCalendar={handleDisconnectGoogleCalendar}
              onSyncCalendarNow={handleSyncCalendarNow}
              onUpdateCalendarConfig={handleUpdateCalendarConfig}
              onUpdateSettings={handleUpdateSettings}
              onUpdateCoachingSettings={handleUpdateCoachingSettings}
              onUpdateProjectSettings={handleUpdateProjectSettings}
              workouts={workouts}
              measurements={measurements}
              onUpdateFitnessSettings={handleUpdateFitnessSettings}
              onUpdateChurchSettings={handleUpdateChurchSettings}
              onUpdateNotificationSettings={handleUpdateNotificationSettings}
              onEnableNotificationsOnDevice={handleEnableNotificationsOnDevice}
              onRemoveDeviceToken={handleRemoveDeviceToken}
              onSendTestNotification={handleSendTestNotification}
              onCreateArea={handleCreateArea}
              onUpdateArea={handleUpdateArea}
              onToggleArchiveArea={handleToggleArchiveArea}
              onReorderAreas={handleReorderAreas}
              onSignOut={signOutUser}
              trashItems={trashItems}
              onUpdateSafetyAndSearch={handleUpdateSafetyAndSearch}
              onExportFullJson={handleExportFullJson}
              onExportTasksCsv={handleExportTasksCsv}
              onExportWorkoutsCsv={handleExportWorkoutsCsv}
              onExportWordLogsCsv={handleExportWordLogsCsv}
              onExecuteRestore={handleExecuteRestore}
              onRestoreTrashItem={handleRestoreTrashItem}
              onPermanentlyDeleteTrashItem={handlePermanentlyDeleteTrashItem}
              onOpenOnboarding={() => setOnboardingOpen(true)}
              onOpenShortcuts={() => setShortcutsOpen(true)}
            />
            </Suspense>
            </ErrorBoundary>
          )}

          {route.type === 'assistant' && (
            <ErrorBoundary moduleName="Assistant & Voice" resetKey="assistant">
            <Suspense fallback={<LoadingSkeleton variant="page" />}>
            <AssistantView
              uid={user.uid}
              initialTab={route.tab}
              todayStr={todayStr}
              areas={areas}
              tasks={tasks}
              events={calendarEvents}
              onAddTaskToInbox={handleAddTaskToInbox}
              onExecuteProposedAction={handleExecuteProposedAction}
            />
            </Suspense>
            </ErrorBoundary>
          )}
        </div>
      </main>

      {/* Floating "+" Action Menu (New Task / Quick Log Workout) */}
      {fabMenuOpen && (
        <div
          className="fixed inset-0 z-30"
          onClick={() => setFabMenuOpen(false)}
          aria-hidden="true"
        />
      )}
      <div className="fixed right-4 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] lg:right-6 lg:bottom-8 z-40 flex flex-col items-end gap-2">
        {fabMenuOpen && (
          <div
            role="menu"
            aria-label="Quick actions"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-2 min-w-[230px] space-y-1"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setFabMenuOpen(false);
                setQuickCaptureOpen(true);
              }}
              className="w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base sm:text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 flex items-center gap-3"
            >
              <CheckSquare className="w-5 h-5 sm:w-4 sm:h-4 text-slate-500" />
              <span>New task</span>
            </button>
            {primaryFitnessAreaId && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setFabMenuOpen(false);
                  const targetFitnessAreaId =
                    route.type === 'area' && currentArea?.type === 'fitness'
                      ? currentArea.id
                      : primaryFitnessAreaId;
                  setQuickWorkoutAreaId(targetFitnessAreaId);
                }}
                className="w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base sm:text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 flex items-center gap-3"
              >
                <Activity className="w-5 h-5 sm:w-4 sm:h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Quick log workout</span>
              </button>
            )}
            {primaryChurchAreaId && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setFabMenuOpen(false);
                  const targetChurchAreaId =
                    route.type === 'area' && currentArea?.type === 'church'
                      ? currentArea.id
                      : primaryChurchAreaId;
                  setQuickPrayerAreaId(targetChurchAreaId);
                }}
                className="w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base sm:text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 flex items-center gap-3"
              >
                <Heart className="w-5 h-5 sm:w-4 sm:h-4 text-rose-500" />
                <span>Quick add prayer</span>
              </button>
            )}
            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setFabMenuOpen(false);
                if (route.type === 'assistant') {
                  setRoute({ type: 'assistant', tab: 'chat' });
                } else {
                  setChatDrawerOpen(true);
                }
              }}
              className="w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base sm:text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 flex items-center gap-3"
            >
              <MessageSquare className="w-5 h-5 sm:w-4 sm:h-4 text-sky-600 dark:text-sky-400" />
              <span>Ask assistant</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setFabMenuOpen(false);
                setRoute({ type: 'assistant', tab: 'transcribe' });
              }}
              className="w-full min-h-[50px] px-4 py-3 rounded-xl text-left text-base sm:text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 flex items-center gap-3"
            >
              <Mic className="w-5 h-5 sm:w-4 sm:h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Transcribe voice</span>
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => setFabMenuOpen((prev) => !prev)}
          aria-label={fabMenuOpen ? 'Close quick actions' : 'Quick actions'}
          aria-expanded={fabMenuOpen}
          className="w-[60px] h-[60px] lg:w-14 lg:h-14 rounded-2xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 shadow-lg hover:opacity-95 active:scale-95 transition-transform flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
        >
          {fabMenuOpen ? (
            <X className="w-7 h-7 lg:w-6 lg:h-6 stroke-[2.5]" />
          ) : (
            <Plus className="w-7 h-7 lg:w-6 lg:h-6 stroke-[2.5]" />
          )}
        </button>
      </div>

      {/* Mobile Bottom Tab Bar: 5-column one-handed thumb navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 pb-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800"
      >
        <div className="grid grid-cols-5 items-center h-[62px] px-1">
          <button
            type="button"
            onClick={() => setRoute({ type: 'today' })}
            className={`relative min-h-[52px] px-1 py-1 rounded-xl flex flex-col items-center justify-center transition-colors active:scale-95 ${
              route.type === 'today'
                ? 'text-sky-600 dark:text-sky-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <span className="relative">
              <CalendarCheck className="w-[22px] h-[22px]" />
              {todayAndInboxCount > 0 && (
                <span className="absolute -top-1.5 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 text-[10px] leading-none font-bold tabular-nums flex items-center justify-center">
                  {todayAndInboxCount > 99 ? '99+' : todayAndInboxCount}
                </span>
              )}
            </span>
            <span className="text-[11.5px] leading-tight tracking-tight mt-1 whitespace-nowrap">
              Today
            </span>
          </button>

          <button
            type="button"
            onClick={() => setRoute({ type: 'upcoming' })}
            className={`min-h-[52px] px-1 py-1 rounded-xl flex flex-col items-center justify-center transition-colors active:scale-95 ${
              route.type === 'upcoming'
                ? 'text-sky-600 dark:text-sky-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <CalendarDays className="w-[22px] h-[22px]" />
            <span className="text-[11.5px] leading-tight tracking-tight mt-1 whitespace-nowrap">
              Upcoming
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileAreasOpen(true)}
            aria-expanded={mobileAreasOpen}
            aria-label="Open life areas menu"
            className={`min-h-[52px] px-1 py-1 rounded-xl flex flex-col items-center justify-center transition-colors active:scale-95 ${
              route.type === 'area' || route.type === 'someday' || mobileAreasOpen
                ? 'text-slate-900 dark:text-slate-100 font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {route.type === 'area' && currentArea ? (
              <span
                className="flex items-center justify-center"
                style={{ color: currentArea.color }}
              >
                <AreaIcon name={currentArea.icon} className="w-[22px] h-[22px]" />
              </span>
            ) : (
              <LayoutGrid className="w-[22px] h-[22px]" />
            )}
            <span className="text-[11.5px] leading-tight tracking-tight mt-1 whitespace-nowrap max-w-[68px] truncate">
              {route.type === 'area' && currentArea
                ? currentArea.name
                : route.type === 'someday'
                ? 'Someday'
                : 'Areas'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setRoute({ type: 'review' })}
            className={`min-h-[52px] px-1 py-1 rounded-xl flex flex-col items-center justify-center transition-colors active:scale-95 ${
              route.type === 'review'
                ? 'text-sky-600 dark:text-sky-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ClipboardCheck className="w-[22px] h-[22px]" />
            <span className="text-[11.5px] leading-tight tracking-tight mt-1 whitespace-nowrap">
              Review
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search planner"
            className={`min-h-[52px] px-1 py-1 rounded-xl flex flex-col items-center justify-center transition-colors active:scale-95 ${
              searchOpen
                ? 'text-sky-600 dark:text-sky-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Search className="w-[22px] h-[22px]" />
            <span className="text-[11.5px] leading-tight tracking-tight mt-1 whitespace-nowrap">
              Search
            </span>
          </button>
        </div>
      </nav>

      {/* Quick Capture Modal */}
      <QuickCaptureModal
        isOpen={quickCaptureOpen}
        onClose={() => setQuickCaptureOpen(false)}
        areas={areas}
        todayStr={todayStr}
        onCaptureToInbox={handleAddTaskToInbox}
        onCaptureTask={handleCreateSmartTask}
      />

      {/* In-App Due Reminder Banners (shown instead of system push while app is open) */}
      <InAppReminderBanner
        items={inAppReminders}
        onOpenTask={handleBannerOpenTask}
        onComplete={handleBannerComplete}
        onSnoozeOneHour={handleBannerSnooze}
        onDismiss={handleBannerDismiss}
      />

      {/* Task Detail Sheet */}
      <TaskDetailSheet
        task={selectedTask}
        allTasks={tasks}
        areas={areas}
        projects={projects}
        todayStr={todayStr}
        canStarMore={canStarMore}
        notificationPrefs={settings}
        onClose={() => setSelectedTaskId(null)}
        onSelectTask={(t) => setSelectedTaskId(t.id)}
        onSaveTaskDetails={handleSaveTaskDetails}
        onToggleStatus={handleToggleTask}
        onToggleStar={handleToggleStar}
        onSkipOccurrence={handleSkipOccurrence}
        onCreateSubtask={handleCreateSubtask}
        onReorderSubtasks={handleReorderSubtasks}
        onDeleteTask={handleDeleteTask}
        onBlockTimeOnCalendar={(task) => setTimeBlockTask(task)}
      />

      {/* 2-Minute Evening Shutdown Ritual Modal */}
      <EveningShutdownModal
        isOpen={eveningShutdownOpen}
        onClose={() => setEveningShutdownOpen(false)}
        todayStr={todayStr}
        tasks={tasks}
        areas={areas}
        focusSessions={todayFocusSessions}
        existingCheckin={todayCheckin}
        onToggleTaskStatus={handleToggleTask}
        onRescheduleTask={(taskId, dueDate) => {
          const target = tasks.find((t) => t.id === taskId);
          return handleQuickAssign(taskId, target?.areaId ?? null, dueDate);
        }}
        onMoveToSomeday={handleMoveToSomeday}
        onBatchMoveToTomorrow={(taskIds, tomorrowStr) =>
          handleBatchUpdateTasks(taskIds, { dueDate: tomorrowStr })
        }
        onCreateTomorrowTask={handleCreateTaskForReview}
        onCommitTomorrowTop3={handleCommitTomorrowTop3}
        onSaveCheckin={handleSaveDailyCheckin}
      />

      {/* Two-Way Google Calendar Time-Blocking Confirmation Modal */}
      <TimeBlockModal
        task={timeBlockTask}
        todayStr={todayStr}
        calendarSettings={calendarSettings}
        calendarTokenExpired={calendarTokenExpired}
        onClose={() => setTimeBlockTask(null)}
        onReconnectCalendar={handleConnectGoogleCalendar}
        onConfirmTimeBlock={handleConfirmTimeBlock}
      />

      {/* Quick Log Modal for Words or Study (launched from Today view) */}
      {todayQuickLog && (
        <QuickLogModal
          mode={todayQuickLog.mode}
          areaId={todayQuickLog.areaId}
          projects={projects}
          defaultProjectId={todayQuickLog.projectId}
          onClose={() => setTodayQuickLog(null)}
          onLogWords={handleLogWords}
          onLogStudy={handleLogStudy}
        />
      )}

      {/* Create Coaching Client or Session from Synced Google Calendar Event */}
      <CreateFromCalendarEventModal
        event={coachingEventModal?.event ?? null}
        guessedName={coachingEventModal?.guessedName ?? ''}
        coachingAreaId={
          (route.type === 'area' && currentArea?.type === 'coaching'
            ? currentArea.id
            : null) || primaryCoachingAreaId
        }
        clients={clients}
        onClose={() => setCoachingEventModal(null)}
        onCreateClientAndSession={handleCreateClientAndSessionFromEvent}
        onCreateSessionForExistingClient={
          handleCreateSessionForExistingClientFromEvent
        }
      />

      {/* Quick Log Workout Modal (launched from Fitness screen, Today view, or floating "+" menu) */}
      {quickWorkoutAreaId && (
        <QuickWorkoutModal
          areaId={quickWorkoutAreaId}
          distanceUnit={settings.fitnessDistanceUnit}
          onClose={() => setQuickWorkoutAreaId(null)}
          onSave={handleCreateWorkout}
        />
      )}

      {/* Full Workout Log / Edit / Prefilled Plan Modal */}
      {workoutFormState && (
        <WorkoutFormModal
          areaId={workoutFormState.areaId}
          workouts={workouts.filter(
            (w) => w.areaId === workoutFormState.areaId
          )}
          distanceUnit={settings.fitnessDistanceUnit}
          weightUnit={settings.fitnessWeightUnit}
          editingWorkout={workoutFormState.editingWorkout}
          prefill={workoutFormState.prefill}
          onClose={() => setWorkoutFormState(null)}
          onCreate={handleCreateWorkout}
          onUpdate={handleUpdateWorkout}
          onSaveAsTemplate={handleCreateWorkoutTemplate}
        />
      )}

      {/* Quick Add Prayer Modal (launched from floating "+" menu) */}
      {quickPrayerAreaId && (
        <QuickPrayerModal
          uid={user.uid}
          churchAreaId={quickPrayerAreaId}
          people={people}
          todayYmd={todayStr}
          onClose={() => setQuickPrayerAreaId(null)}
        />
      )}

      {/* Global Search Modal (Cmd/Ctrl+K or /) */}
      <GlobalSearchModal
        open={searchOpen}
        index={searchIndex}
        areas={areas}
        excludePrayer={settings.searchExcludePrayer}
        excludeCoaching={settings.searchExcludeCoaching}
        coachingPinLocked={settings.coachingPinEnabled && !coachingUnlocked}
        prayerPinLocked={
          settings.churchPrayerPinRequired &&
          Boolean(settings.coachingPinHash) &&
          !churchPrayerUnlocked
        }
        onClose={() => setSearchOpen(false)}
        onSelectHit={handleSelectSearchHit}
        onRequestUnlockCoaching={() => {
          setSearchOpen(false);
          if (primaryCoachingAreaId) {
            setRoute({ type: 'area', areaId: primaryCoachingAreaId });
          }
        }}
        onRequestUnlockPrayer={() => {
          setSearchOpen(false);
          if (primaryChurchAreaId) {
            setDeepLinkChurchTab('prayer');
            setRoute({ type: 'area', areaId: primaryChurchAreaId });
          }
        }}
      />

      {/* Keyboard Shortcuts Help (?) */}
      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* First-Run Onboarding (<1 min, also re-openable from Settings) */}
      <OnboardingModal
        open={onboardingOpen}
        areas={areas}
        settings={settings}
        calendarConnected={calendarSettings.connected}
        calendarEmail={calendarSettings.connectedEmail}
        notificationsRegistered={settings.deviceTokens.length > 0}
        onConnectCalendar={handleConnectGoogleCalendar}
        onEnableNotifications={async () => {
          await handleEnableNotificationsOnDevice();
        }}
        onSaveQuietHours={async (enabled, start, end) => {
          await handleUpdateNotificationSettings({
            quietHoursEnabled: enabled,
            quietHoursStart: start,
            quietHoursEnd: end,
          });
        }}
        onToggleAreaArchived={handleToggleArchiveArea}
        onFinish={async () => {
          setOnboardingOpen(false);
          await updateSafetyAndSearchSettings(user.uid, {
            onboardingCompleted: true,
          });
        }}
      />

      {/* Consistent Undo Toast */}
      <UndoToast toast={undoToast} onDismiss={() => setUndoToast(null)} />

      {/* Mobile Life Areas Bottom Drawer */}
      <MobileAreasSheet
        open={mobileAreasOpen}
        areas={activeAreas}
        activeAreaId={route.type === 'area' ? route.areaId : null}
        openTasksByArea={openTasksByArea}
        somedayCount={somedayCount}
        isSomedayActive={route.type === 'someday'}
        isSettingsActive={route.type === 'settings'}
        isAssistantActive={route.type === 'assistant'}
        onClose={() => setMobileAreasOpen(false)}
        onSelectArea={(areaId) => setRoute({ type: 'area', areaId })}
        onSelectSomeday={() => setRoute({ type: 'someday' })}
        onSelectSettings={() => setRoute({ type: 'settings' })}
        onSelectAssistant={(tab) => setRoute({ type: 'assistant', tab: tab || 'chat' })}
      />

      {/* Slide-Over Gemini Multi-Turn Chatbot Drawer (accessible from any screen) */}
      <ChatbotDrawer
        uid={user.uid}
        open={chatDrawerOpen}
        onClose={() => setChatDrawerOpen(false)}
        onExpandToFullView={() => setRoute({ type: 'assistant', tab: 'chat' })}
        todayStr={todayStr}
        areas={areas}
        tasks={tasks}
        events={calendarEvents}
        onAddTaskToInbox={handleAddTaskToInbox}
        onExecuteProposedAction={handleExecuteProposedAction}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PlannerShell />
    </ErrorBoundary>
  );
}
