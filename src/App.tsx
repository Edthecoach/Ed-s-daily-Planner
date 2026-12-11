/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  CalendarCheck,
  CalendarDays,
  Settings as SettingsIcon,
  Plus,
  CheckSquare,
  LogIn,
} from 'lucide-react';
import {
  createArea,
  createTask,
  deleteTaskWithSubtasks,
  ensureUserInitialized,
  getDefaultUserSettings,
  quickAssignTask,
  reorderAreas,
  reorderTasks,
  setAreaArchived,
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
  updateTaskDetails,
  updateUserDeviceTokens,
  updateUserNotificationSettings,
  updateUserSettings,
} from './services/plannerRepository';
import {
  connectGoogleCalendar,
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
  cancelPendingRemindersForTaskIds,
  dismissReminder,
  markReminderSentLocally,
  recalculateAllOpenTaskReminders,
  snoozeReminderOneHour,
  subscribeToReminders,
  syncCalendarEventReminders,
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
import { getTodayDateString } from './utils/plannerUtils';
import {
  getEventLocalStartDate,
  getEventLocalStartTimeHHMM,
} from './utils/calendarUtils';
import { getBrowserTimezone } from './utils/reminderUtils';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AreaIcon } from './components/AreaIcon';
import { TodayInboxView } from './components/TodayInboxView';
import { UpcomingView } from './components/UpcomingView';
import { AreaView } from './components/AreaView';
import { TaskDetailSheet } from './components/TaskDetailSheet';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { SettingsView } from './components/SettingsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { InAppReminderBanner } from './components/InAppReminderBanner';
import { OfflineIndicator } from './components/OfflineIndicator';

type ActiveRoute =
  | { type: 'today' }
  | { type: 'upcoming' }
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
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [inAppReminders, setInAppReminders] = useState<InAppDueReminder[]>([]);
  const [hasLoadedSettings, setHasLoadedSettings] = useState(false);
  const [hasLoadedReminders, setHasLoadedReminders] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(false);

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
  const remindersRef = useRef<ReminderRecord[]>(reminders);
  const settingsRef = useRef<UserSettings>(settings);
  const handledForegroundReminderIdsRef = useRef<Set<string>>(new Set());
  const pendingUrlActionRef = useRef<{
    taskId: string | null;
    reminderId: string | null;
    action: string | null;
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
    remindersRef.current = reminders;
  }, [reminders]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const [route, setRoute] = useState<ActiveRoute>({ type: 'today' });
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);

  const todayStr = getTodayDateString();

  // Capture notification click deep-link parameters (?taskId=...&notifAction=...&reminderId=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const taskId = params.get('taskId');
    const reminderId = params.get('reminderId');
    const action = params.get('notifAction');
    if (taskId || action) {
      pendingUrlActionRef.current = { taskId, reminderId, action };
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

  // 2. Sync Light / Dark Mode with system setting or explicit user setting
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
      hasTriggeredInitialSyncRef.current = false;
      handledForegroundReminderIdsRef.current.clear();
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
      if (!cancelled) setTasks(nextTasks);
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

    return () => {
      cancelled = true;
      unsubSettings();
      unsubAreas();
      unsubTasks();
      unsubReminders();
      unsubCalSettings();
      unsubCalEvents();
      unsubTokenState();
    };
  }, [authReady, uid]);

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

  // Execute notification deep-links & actions (open task, complete, or snooze 1 hour)
  const executeNotificationAction = useCallback(
    async (payload: {
      taskId?: string | null;
      reminderId?: string | null;
      action?: string | null;
    }) => {
      if (!uid) return;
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
          sourceType:
            data.sourceType === 'calendar_event'
              ? 'calendar_event'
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
        sourceType:
          data.sourceType === 'calendar_event'
            ? 'calendar_event'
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
              sourceType: rem.sourceType,
              title: rem.title || 'Reminder',
              body:
                rem.sourceType === 'calendar_event'
                  ? 'Upcoming calendar event'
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

  // Core Calendar Sync Runner
  const runCalendarSync = useCallback(
    async (
      options?: {
        settingsOverride?: CalendarSettings;
        force?: boolean;
      }
    ) => {
      if (!uid) return;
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
          uid,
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

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Loading Cadence...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col justify-center items-center bg-slate-50 dark:bg-slate-950 px-4 py-12">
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

  const handleToggleTask = async (task: Task) => {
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
  };

  const handleToggleStar = async (task: Task) => {
    await toggleTaskStarForToday(task, todayStr, tasks);
  };

  const handleQuickAssign = async (
    taskId: string,
    areaId: string | null,
    dueDate: string | null
  ) => {
    await quickAssignTask(taskId, areaId, dueDate);
    const existingTask = tasks.find((t) => t.id === taskId);
    if (existingTask && (existingTask.reminderRules?.length ?? 0) > 0) {
      await syncRemindersForTask(
        user.uid,
        { ...existingTask, areaId, dueDate },
        reminders,
        settings
      );
    }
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
    const res = await deleteTaskWithSubtasks(taskId, tasks, scope);
    if (res.deletedTaskIds.length > 0) {
      await cancelPendingRemindersForTaskIds(res.deletedTaskIds, reminders);
    }
    for (const spawned of res.createdRecurringTasks) {
      await syncRemindersForTask(user.uid, spawned, reminders, settings);
    }
  };

  const handleUpdateSettings = async (
    updates: Partial<Pick<UserSettings, 'autoCompleteParent' | 'themeMode'>>
  ) => {
    await updateUserSettings(user.uid, updates);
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
      const { email, calendars } = await connectGoogleCalendar(user.uid);
      setCalendarTokenExpired(false);
      const nextSettings: CalendarSettings = {
        ...calendarSettingsRef.current,
        uid: user.uid,
        connected: true,
        connectedEmail: email,
        calendars,
      };
      await runCalendarSync({ settingsOverride: nextSettings, force: true });
    } catch (err) {
      setCalendarSyncError(
        err instanceof Error
          ? err.message
          : 'Could not connect Google Calendar.'
      );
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

  const currentArea =
    route.type === 'area' ? areasMap.get(route.areaId) || null : null;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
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
          <button
            type="button"
            onClick={() => setRoute({ type: 'settings' })}
            className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-sm font-medium transition-colors ${
              route.type === 'settings'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <SettingsIcon className="w-4 h-4" />
            <span>Settings</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 h-13 px-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setRoute({ type: 'today' })}
          className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          <span className="w-6 h-6 rounded-md bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 flex items-center justify-center">
            <CheckSquare className="w-3.5 h-3.5" />
          </span>
          Cadence
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setRoute({ type: 'settings' })}
            aria-label="Open settings"
            className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors ${
              route.type === 'settings'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <SettingsIcon className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:pl-72">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 pt-6 sm:pt-8">
          <OfflineIndicator />
          {route.type === 'today' && (
            <TodayInboxView
              tasks={tasks}
              events={calendarEvents}
              areas={areas}
              calendarSettings={calendarSettings}
              todayStr={todayStr}
              isSyncingCalendar={isSyncingCalendar}
              calendarTokenExpired={calendarTokenExpired}
              calendarSyncError={calendarSyncError}
              onSyncCalendarNow={handleSyncCalendarNow}
              onReconnectCalendar={handleConnectGoogleCalendar}
              onOpenSettings={() => setRoute({ type: 'settings' })}
              onMakeTaskFromEvent={handleMakeTaskFromEvent}
              onAddTaskToInbox={handleAddTaskToInbox}
              onToggleStatus={handleToggleTask}
              onSelectTask={(task) => setSelectedTaskId(task.id)}
              onQuickAssign={handleQuickAssign}
              onToggleStar={handleToggleStar}
              onNavigateArea={(areaId) => setRoute({ type: 'area', areaId })}
            />
          )}

          {route.type === 'upcoming' && (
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
              onSyncNow={handleSyncCalendarNow}
              onReconnectCalendar={handleConnectGoogleCalendar}
              onToggleStatus={handleToggleTask}
              onSelectTask={(task) => setSelectedTaskId(task.id)}
              onQuickAssign={handleQuickAssign}
              onToggleStar={handleToggleStar}
              onMakeTaskFromEvent={handleMakeTaskFromEvent}
            />
          )}

          {route.type === 'area' && currentArea && (
            <AreaView
              area={currentArea}
              tasks={tasks}
              events={calendarEvents}
              areasMap={areasMap}
              calendarsMap={calendarsMap}
              calendarConnected={calendarSettings.connected}
              todayStr={todayStr}
              canStarMore={canStarMore}
              onAddTaskToArea={handleAddTaskToArea}
              onToggleStatus={handleToggleTask}
              onSelectTask={(task) => setSelectedTaskId(task.id)}
              onQuickAssign={handleQuickAssign}
              onToggleStar={handleToggleStar}
              onMakeTaskFromEvent={handleMakeTaskFromEvent}
            />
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
              onUpdateNotificationSettings={handleUpdateNotificationSettings}
              onEnableNotificationsOnDevice={handleEnableNotificationsOnDevice}
              onRemoveDeviceToken={handleRemoveDeviceToken}
              onSendTestNotification={handleSendTestNotification}
              onCreateArea={handleCreateArea}
              onUpdateArea={handleUpdateArea}
              onToggleArchiveArea={handleToggleArchiveArea}
              onReorderAreas={handleReorderAreas}
              onSignOut={signOutUser}
            />
          )}
        </div>
      </main>

      {/* Floating "+" Quick Capture Button */}
      <button
        type="button"
        onClick={() => setQuickCaptureOpen(true)}
        aria-label="Quick capture task to Inbox"
        className="fixed right-5 bottom-20 lg:bottom-8 z-40 w-14 h-14 rounded-2xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 shadow-lg hover:opacity-95 active:scale-95 transition-transform flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
      >
        <Plus className="w-6 h-6 stroke-[2.5]" />
      </button>

      {/* Mobile Bottom Tab Bar listing Today, Upcoming, and all Areas */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-15 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 flex items-center overflow-x-auto px-2 gap-1"
      >
        <button
          type="button"
          onClick={() => setRoute({ type: 'today' })}
          className={`min-h-[48px] px-3.5 py-1.5 rounded-xl flex flex-col items-center justify-center shrink-0 transition-colors ${
            route.type === 'today'
              ? 'text-sky-600 dark:text-sky-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <CalendarCheck className="w-5 h-5" />
          <span className="text-[10px] tracking-tight mt-0.5 whitespace-nowrap">
            Today
          </span>
        </button>

        <button
          type="button"
          onClick={() => setRoute({ type: 'upcoming' })}
          className={`min-h-[48px] px-3.5 py-1.5 rounded-xl flex flex-col items-center justify-center shrink-0 transition-colors ${
            route.type === 'upcoming'
              ? 'text-sky-600 dark:text-sky-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <CalendarDays className="w-5 h-5" />
          <span className="text-[10px] tracking-tight mt-0.5 whitespace-nowrap">
            Upcoming
          </span>
        </button>

        {activeAreas.map((area) => {
          const isSelected = route.type === 'area' && route.areaId === area.id;
          return (
            <button
              key={area.id}
              type="button"
              onClick={() => setRoute({ type: 'area', areaId: area.id })}
              className={`min-h-[48px] px-3 py-1.5 rounded-xl flex flex-col items-center justify-center shrink-0 transition-colors ${
                isSelected
                  ? 'text-slate-900 dark:text-slate-100 font-semibold bg-slate-100/80 dark:bg-slate-800/80'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span
                className="flex items-center justify-center"
                style={{ color: isSelected ? area.color : undefined }}
              >
                <AreaIcon name={area.icon} className="w-5 h-5" />
              </span>
              <span className="text-[10px] tracking-tight mt-0.5 whitespace-nowrap max-w-[76px] truncate">
                {area.name}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setRoute({ type: 'settings' })}
          className={`min-h-[48px] px-3.5 py-1.5 rounded-xl flex flex-col items-center justify-center shrink-0 transition-colors ${
            route.type === 'settings'
              ? 'text-sky-600 dark:text-sky-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <SettingsIcon className="w-5 h-5" />
          <span className="text-[10px] tracking-tight mt-0.5 whitespace-nowrap">
            Settings
          </span>
        </button>
      </nav>

      {/* Quick Capture Modal */}
      <QuickCaptureModal
        isOpen={quickCaptureOpen}
        onClose={() => setQuickCaptureOpen(false)}
        onCaptureToInbox={handleAddTaskToInbox}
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
