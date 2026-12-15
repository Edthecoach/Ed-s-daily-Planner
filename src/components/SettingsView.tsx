import React, { useEffect, useState } from 'react';
import {
  Plus,
  ArrowUp,
  ArrowDown,
  Archive,
  ArchiveRestore,
  Pencil,
  Check,
  X,
  Sun,
  Moon,
  Monitor,
  LogOut,
  Calendar,
  RefreshCw,
  Trash2,
  AlertCircle,
  Unlink,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Download,
  ExternalLink,
  MoonStar,
  Send,
  ShieldAlert,
  Smartphone,
  Lock,
  Users,
  RotateCcw,
  FolderKanban,
  Activity,
  BookOpen,
  Heart,
} from 'lucide-react';
import {
  Area,
  AREA_COLOR_PALETTE,
  AREA_ICON_OPTIONS,
  AREA_MODULE_DESCRIPTORS,
  AreaType,
  CreateAreaInput,
  SafetyAndSearchSettingsPatch,
  ThemeMode,
  UpdateAreaInput,
  UserSettings,
} from '../types/planner';
import { TrashItem } from '../types/trash';
import { CadenceBackupFile } from '../backup/backupService';
import { BackupRestoreSummary } from '../backup/backupExecutor';
import { SettingsSafetySections } from './SettingsSafetySections';
import {
  CalendarKeywordRule,
  CalendarMapping,
  CalendarSettings,
} from '../types/calendar';
import {
  CalendarReminderLeadMinutes,
  NotificationPreferences,
} from '../types/reminders';
import { DEFAULT_COACHING_NOTE_TEMPLATE } from '../coaching/types';
import { hashCoachingPin } from '../coaching/coachingUtils';
import { ProjectSettingsPatch } from '../projects/types';
import { formatMinutesCompact } from '../projects/projectStats';
import {
  BodyMeasurement,
  FitnessSettingsPatch,
  Workout,
} from '../fitness/types';
import { buildFitnessCsv, downloadCsvFile } from '../fitness/fitnessStats';
import {
  BIBLE_APP_LABELS,
  BibleAppChoice,
  ChurchSettingsPatch,
  PRAYER_CATEGORY_LABELS,
  PRAYER_CATEGORY_LIST,
  PrayerCategory,
  WEEKDAY_NAMES_SHORT,
} from '../church/types';
import { getDeviceNotificationStatus } from '../services/notificationService';
import { formatHHMMDisplay } from '../utils/reminderUtils';
import {
  applyTextScale,
  getSavedTextScale,
  TextScaleMode,
} from '../utils/displayScale';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { AreaIcon } from './AreaIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  userEmail: string | null;
  settings: UserSettings;
  areas: Area[];
  calendarSettings: CalendarSettings;
  isSyncingCalendar: boolean;
  calendarTokenExpired: boolean;
  calendarSyncError: string | null;
  onConnectGoogleCalendar: () => Promise<void>;
  onDisconnectGoogleCalendar: () => Promise<void>;
  onSyncCalendarNow: () => Promise<void>;
  onUpdateCalendarConfig: (
    nextCalendars: CalendarMapping[],
    nextKeywordRules: CalendarKeywordRule[]
  ) => Promise<void>;
  onUpdateSettings: (
    updates: Partial<Pick<UserSettings, 'autoCompleteParent' | 'themeMode'>>
  ) => Promise<void>;
  onUpdateCoachingSettings: (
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
  ) => Promise<void>;
  onUpdateProjectSettings: (updates: ProjectSettingsPatch) => Promise<void>;
  workouts?: Workout[];
  measurements?: BodyMeasurement[];
  onUpdateFitnessSettings: (updates: FitnessSettingsPatch) => Promise<void>;
  onUpdateChurchSettings: (updates: ChurchSettingsPatch) => Promise<void>;
  onUpdateNotificationSettings: (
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
  ) => Promise<void>;
  onEnableNotificationsOnDevice: (customLabel?: string) => Promise<{
    granted: boolean;
    message: string;
  }>;
  onRemoveDeviceToken: (deviceId: string) => Promise<void>;
  onSendTestNotification: () => Promise<{
    sent: boolean;
    message: string;
  }>;
  onCreateArea: (input: CreateAreaInput) => Promise<void>;
  onUpdateArea: (areaId: string, input: UpdateAreaInput) => Promise<void>;
  onToggleArchiveArea: (areaId: string, archived: boolean) => Promise<void>;
  onReorderAreas: (orderedAreas: Area[]) => Promise<void>;
  onSignOut: () => Promise<void>;
  trashItems: TrashItem[];
  onUpdateSafetyAndSearch: (patch: SafetyAndSearchSettingsPatch) => Promise<void>;
  onExportFullJson: () => Promise<void>;
  onExportTasksCsv: () => void;
  onExportWorkoutsCsv: () => void;
  onExportWordLogsCsv: () => void;
  onExecuteRestore: (
    backup: CadenceBackupFile,
    mode: 'merge' | 'replace'
  ) => Promise<BackupRestoreSummary>;
  onRestoreTrashItem: (item: TrashItem) => Promise<void>;
  onPermanentlyDeleteTrashItem: (itemId: string) => Promise<void>;
  onOpenOnboarding: () => void;
  onOpenShortcuts: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  userEmail,
  settings,
  areas,
  calendarSettings,
  isSyncingCalendar,
  calendarTokenExpired,
  calendarSyncError,
  onConnectGoogleCalendar,
  onDisconnectGoogleCalendar,
  onSyncCalendarNow,
  onUpdateCalendarConfig,
  onUpdateSettings,
  onUpdateCoachingSettings,
  onUpdateProjectSettings,
  workouts = [],
  measurements = [],
  onUpdateFitnessSettings,
  onUpdateChurchSettings,
  onUpdateNotificationSettings,
  onEnableNotificationsOnDevice,
  onRemoveDeviceToken,
  onSendTestNotification,
  onCreateArea,
  onUpdateArea,
  onToggleArchiveArea,
  onReorderAreas,
  onSignOut,
  trashItems,
  onUpdateSafetyAndSearch,
  onExportFullJson,
  onExportTasksCsv,
  onExportWorkoutsCsv,
  onExportWordLogsCsv,
  onExecuteRestore,
  onRestoreTrashItem,
  onPermanentlyDeleteTrashItem,
  onOpenOnboarding,
  onOpenShortcuts,
}) => {
  // New Area Form State
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(AREA_COLOR_PALETTE[0].value);
  const [newIcon, setNewIcon] = useState<string>(AREA_ICON_OPTIONS[0]);
  const [newType, setNewType] = useState<AreaType>('list');
  const [showAddArea, setShowAddArea] = useState(false);

  // Editing Area State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#0d9488');
  const [editIcon, setEditIcon] = useState('Home');
  const [editType, setEditType] = useState<AreaType>('list');

  // Calendar UI State
  const [connectingCalendar, setConnectingCalendar] = useState(false);
  const [disconnectConfirmOpen, setDisconnectConfirmOpen] = useState(false);
  const [disconnectingCalendar, setDisconnectingCalendar] = useState(false);
  const [newKeyword, setNewKeyword] = useState('');
  const [newRuleAreaId, setNewRuleAreaId] = useState('');

  // Notification & PWA State
  const [enablingPush, setEnablingPush] = useState(false);
  const [sendingTestPush, setSendingTestPush] = useState(false);
  const [notificationFeedback, setNotificationFeedback] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [, setStatusRefreshTick] = useState(0);
  const pwaInstall = usePWAInstall();
  const [textScale, setTextScale] = useState<TextScaleMode>(() =>
    getSavedTextScale()
  );

  const handleSelectTextScale = (nextMode: TextScaleMode) => {
    setTextScale(nextMode);
    applyTextScale(nextMode);
  };

  // Coaching Settings State
  const [attentionDaysDraft, setAttentionDaysDraft] = useState<number>(
    settings.coachingAttentionDays
  );
  const [noteTemplateDraft, setNoteTemplateDraft] = useState<string>(
    settings.coachingNoteTemplate
  );
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateSaved, setTemplateSaved] = useState(false);
  const [pinSetupOpen, setPinSetupOpen] = useState(false);
  const [pinDraft, setPinDraft] = useState('');
  const [pinConfirmDraft, setPinConfirmDraft] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  // Writing & Learning Projects Settings State
  const [stallDaysDraft, setStallDaysDraft] = useState<number>(
    settings.projectStallDays
  );
  const [dailyWordGoalDraft, setDailyWordGoalDraft] = useState<number>(
    settings.writingDailyWordGoal
  );
  const [weeklyStudyGoalDraft, setWeeklyStudyGoalDraft] = useState<number>(
    settings.learningWeeklyStudyGoalMinutes
  );

  // Fitness Settings State
  const [fitnessWorkoutsGoalDraft, setFitnessWorkoutsGoalDraft] =
    useState<number>(settings.fitnessWeeklyWorkoutsGoal);
  const [fitnessMinutesGoalDraft, setFitnessMinutesGoalDraft] =
    useState<number>(settings.fitnessWeeklyMinutesGoal);
  const [fitnessDistanceGoalDraft, setFitnessDistanceGoalDraft] =
    useState<string>(
      settings.fitnessWeeklyDistanceGoal > 0
        ? String(settings.fitnessWeeklyDistanceGoal)
        : ''
    );
  const [fitnessTargetWeightDraft, setFitnessTargetWeightDraft] =
    useState<string>(
      settings.fitnessMeasurementTargets.weight !== null
        ? String(settings.fitnessMeasurementTargets.weight)
        : ''
    );
  const [fitnessTargetWaistDraft, setFitnessTargetWaistDraft] =
    useState<string>(
      settings.fitnessMeasurementTargets.waist !== null
        ? String(settings.fitnessMeasurementTargets.waist)
        : ''
    );
  const [fitnessTargetRhrDraft, setFitnessTargetRhrDraft] = useState<string>(
    settings.fitnessMeasurementTargets.restingHeartRate !== null
      ? String(settings.fitnessMeasurementTargets.restingHeartRate)
      : ''
  );

  useEffect(() => {
    setAttentionDaysDraft(settings.coachingAttentionDays);
  }, [settings.coachingAttentionDays]);

  useEffect(() => {
    setNoteTemplateDraft(settings.coachingNoteTemplate);
  }, [settings.coachingNoteTemplate]);

  useEffect(() => {
    setStallDaysDraft(settings.projectStallDays);
  }, [settings.projectStallDays]);

  useEffect(() => {
    setDailyWordGoalDraft(settings.writingDailyWordGoal);
  }, [settings.writingDailyWordGoal]);

  useEffect(() => {
    setWeeklyStudyGoalDraft(settings.learningWeeklyStudyGoalMinutes);
  }, [settings.learningWeeklyStudyGoalMinutes]);

  useEffect(() => {
    setFitnessWorkoutsGoalDraft(settings.fitnessWeeklyWorkoutsGoal);
  }, [settings.fitnessWeeklyWorkoutsGoal]);

  useEffect(() => {
    setFitnessMinutesGoalDraft(settings.fitnessWeeklyMinutesGoal);
  }, [settings.fitnessWeeklyMinutesGoal]);

  useEffect(() => {
    setFitnessDistanceGoalDraft(
      settings.fitnessWeeklyDistanceGoal > 0
        ? String(settings.fitnessWeeklyDistanceGoal)
        : ''
    );
  }, [settings.fitnessWeeklyDistanceGoal]);

  useEffect(() => {
    setFitnessTargetWeightDraft(
      settings.fitnessMeasurementTargets.weight !== null
        ? String(settings.fitnessMeasurementTargets.weight)
        : ''
    );
  }, [settings.fitnessMeasurementTargets.weight]);

  useEffect(() => {
    setFitnessTargetWaistDraft(
      settings.fitnessMeasurementTargets.waist !== null
        ? String(settings.fitnessMeasurementTargets.waist)
        : ''
    );
  }, [settings.fitnessMeasurementTargets.waist]);

  useEffect(() => {
    setFitnessTargetRhrDraft(
      settings.fitnessMeasurementTargets.restingHeartRate !== null
        ? String(settings.fitnessMeasurementTargets.restingHeartRate)
        : ''
    );
  }, [settings.fitnessMeasurementTargets.restingHeartRate]);

  // Keep notification permission status in sync if the user changes browser settings
  useEffect(() => {
    const refresh = () => setStatusRefreshTick((n) => n + 1);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };

    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', handleVisibility);

    let permStatus: PermissionStatus | null = null;
    if (
      typeof navigator !== 'undefined' &&
      'permissions' in navigator &&
      typeof navigator.permissions.query === 'function'
    ) {
      navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((status) => {
          permStatus = status;
          permStatus.addEventListener('change', refresh);
        })
        .catch(() => {
          // Permissions API query for notifications is optional on some browsers
        });
    }

    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (permStatus) {
        permStatus.removeEventListener('change', refresh);
      }
    };
  }, []);

  const deviceNotifStatus = getDeviceNotificationStatus(settings.deviceTokens);

  const activeAreas = areas.filter((a) => !a.archived);
  const archivedAreas = areas.filter((a) => a.archived);

  const startEditing = (area: Area) => {
    setEditingId(area.id);
    setEditName(area.name);
    setEditColor(area.color);
    setEditIcon(area.icon);
    setEditType(area.type);
  };

  const handleSaveEdit = async (area: Area) => {
    if (!editName.trim()) return;
    await onUpdateArea(area.id, {
      name: editName.trim(),
      color: editColor,
      icon: editIcon,
      type: editType,
      sortOrder: area.sortOrder,
      archived: area.archived,
    });
    setEditingId(null);
  };

  const handleCreateAreaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onCreateArea({
      name: newName.trim(),
      color: newColor,
      icon: newIcon,
      type: newType,
      sortOrder: areas.length,
    });
    setNewName('');
    setShowAddArea(false);
  };

  const handleMoveArea = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= activeAreas.length) return;
    const reordered = [...activeAreas];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    await onReorderAreas([...reordered, ...archivedAreas]);
  };

  const handleConnectClick = async () => {
    setConnectingCalendar(true);
    try {
      await onConnectGoogleCalendar();
    } finally {
      setConnectingCalendar(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    setDisconnectingCalendar(true);
    try {
      await onDisconnectGoogleCalendar();
      setDisconnectConfirmOpen(false);
    } finally {
      setDisconnectingCalendar(false);
    }
  };

  const handleToggleCalendarEnabled = async (calendarId: string) => {
    const next = calendarSettings.calendars.map((c) =>
      c.calendarId === calendarId ? { ...c, enabled: !c.enabled } : c
    );
    await onUpdateCalendarConfig(next, calendarSettings.keywordRules);
  };

  const handleCalendarAreaChange = async (
    calendarId: string,
    areaId: string
  ) => {
    const next = calendarSettings.calendars.map((c) =>
      c.calendarId === calendarId
        ? { ...c, defaultAreaId: areaId || null }
        : c
    );
    await onUpdateCalendarConfig(next, calendarSettings.keywordRules);
  };

  const handleCalendarColorChange = async (
    calendarId: string,
    color: string
  ) => {
    const next = calendarSettings.calendars.map((c) =>
      c.calendarId === calendarId ? { ...c, color } : c
    );
    await onUpdateCalendarConfig(next, calendarSettings.keywordRules);
  };

  const handleAddKeywordRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newKeyword.trim();
    if (!clean || !newRuleAreaId) return;
    const nextRule: CalendarKeywordRule = {
      id: `rule_${Date.now().toString(36)}`,
      keyword: clean,
      areaId: newRuleAreaId,
    };
    await onUpdateCalendarConfig(calendarSettings.calendars, [
      ...calendarSettings.keywordRules,
      nextRule,
    ]);
    setNewKeyword('');
  };

  const handleDeleteKeywordRule = async (ruleId: string) => {
    const nextRules = calendarSettings.keywordRules.filter(
      (r) => r.id !== ruleId
    );
    await onUpdateCalendarConfig(calendarSettings.calendars, nextRules);
  };

  const handleEnableNotificationsClick = async () => {
    setEnablingPush(true);
    setNotificationFeedback(null);
    try {
      const res = await onEnableNotificationsOnDevice();
      setNotificationFeedback({
        tone: res.granted ? 'success' : 'error',
        text: res.message,
      });
      setStatusRefreshTick((n) => n + 1);
    } catch (err) {
      setNotificationFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to enable notifications on this device.',
      });
    } finally {
      setEnablingPush(false);
    }
  };

  const handleSendTestClick = async () => {
    setSendingTestPush(true);
    setNotificationFeedback(null);
    try {
      const res = await onSendTestNotification();
      setNotificationFeedback({
        tone: res.sent ? 'success' : 'error',
        text: res.message,
      });
    } finally {
      setSendingTestPush(false);
    }
  };

  const lastSyncedText = calendarSettings.lastSyncedAt
    ? calendarSettings.lastSyncedAt.toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'Not synced yet';

  return (
    <div className="space-y-8 pb-24 lg:pb-12 max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Configure reminders, Google Calendar sync, areas, search privacy, backups, trash, and module preferences.
        </p>
      </div>

      {/* Settings Overview Navigation */}
      <nav
        aria-label="Settings overview"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4"
      >
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
          Overview — Jump to a section
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {[
            { id: 'settings-notifications', label: 'Reminders & Review' },
            { id: 'settings-calendar', label: 'Google Calendar' },
            { id: 'settings-general', label: 'Appearance & Tasks' },
            { id: 'settings-areas', label: 'Areas' },
            { id: 'settings-search', label: 'Search & Privacy' },
            { id: 'settings-backup', label: 'Backup & Exports' },
            { id: 'settings-trash', label: `Trash (${trashItems.length})` },
            { id: 'settings-security', label: 'Security Checklist' },
            { id: 'settings-coaching', label: 'Coaching' },
            { id: 'settings-projects', label: 'Writing & Learning' },
            { id: 'settings-fitness', label: 'Fitness' },
            { id: 'settings-church', label: 'Church' },
            { id: 'settings-about', label: 'About & Setup' },
            { id: 'settings-account', label: 'Account' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                const el = document.getElementById(item.id);
                el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors truncate"
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>

      {/* Notifications & Reminders Section */}
      <section
        id="settings-notifications"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 scroll-mt-20"
      >
        {/* Header & Device Push Status */}
        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Reminders & Push Notifications
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Receive timely task alerts, daily summaries, and upcoming calendar reminders across your devices.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {deviceNotifStatus.status === 'embedded_preview' ? (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in new tab
                </a>
              ) : (
                <button
                  type="button"
                  onClick={handleEnableNotificationsClick}
                  disabled={
                    enablingPush ||
                    deviceNotifStatus.status === 'not_supported' ||
                    deviceNotifStatus.status === 'blocked'
                  }
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  {enablingPush
                    ? 'Enabling...'
                    : deviceNotifStatus.currentDeviceRegistered
                    ? 'Refresh this device'
                    : 'Enable notifications on this device'}
                </button>
              )}

              <button
                type="button"
                onClick={handleSendTestClick}
                disabled={
                  sendingTestPush || deviceNotifStatus.status !== 'active'
                }
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingTestPush ? 'Sending...' : 'Send test notification'}
              </button>
            </div>
          </div>

          {/* Clear Device Status Indicator */}
          <div
            className={`rounded-xl border p-3.5 flex items-start gap-3 text-xs ${
              deviceNotifStatus.status === 'active'
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-900 dark:text-emerald-200'
                : deviceNotifStatus.status === 'blocked'
                ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/50 text-rose-900 dark:text-rose-200'
                : deviceNotifStatus.status === 'not_supported' ||
                  deviceNotifStatus.status === 'embedded_preview'
                ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200'
                : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            {deviceNotifStatus.status === 'active' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            ) : deviceNotifStatus.status === 'blocked' ? (
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            ) : deviceNotifStatus.status === 'embedded_preview' ? (
              <ExternalLink className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            ) : (
              <BellOff className="w-4 h-4 shrink-0 mt-0.5 text-slate-500 dark:text-slate-400" />
            )}
            <div className="space-y-1 flex-1">
              <div className="font-semibold">
                This device status: {deviceNotifStatus.label}
              </div>
              <p className="opacity-90">{deviceNotifStatus.description}</p>
              <p className="opacity-80">{deviceNotifStatus.guidance}</p>
              {deviceNotifStatus.status === 'blocked' && (
                <div className="pt-1.5">
                  <button
                    type="button"
                    onClick={() => setStatusRefreshTick((n) => n + 1)}
                    className="min-h-[34px] px-3 py-1 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/50 inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Recheck status
                  </button>
                </div>
              )}
            </div>
          </div>

          {notificationFeedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                notificationFeedback.tone === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
              }`}
            >
              {notificationFeedback.text}
            </div>
          )}

          {/* Registered Push Devices List */}
          <div className="pt-1 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Registered Devices ({settings.deviceTokens.length})
              </h3>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                Timezone: {settings.timezone}
              </span>
            </div>

            {settings.deviceTokens.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No push devices registered yet. Enable notifications on your phone or computer to add it here.
              </p>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                {settings.deviceTokens.map((dev) => {
                  const lastSeenDate = new Date(dev.lastSeenAt);
                  const lastSeenLabel = Number.isNaN(lastSeenDate.getTime())
                    ? 'Recently'
                    : lastSeenDate.toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      });
                  return (
                    <div
                      key={dev.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {dev.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {dev.platform} · Last active {lastSeenLabel}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveDeviceToken(dev.id)}
                        aria-label={`Remove ${dev.label}`}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Default Reminder Time */}
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Default reminder time
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Used for tasks that have a due date but no specific due time.
            </p>
          </div>
          <input
            type="time"
            value={settings.defaultReminderTime}
            onChange={(e) => {
              if (e.target.value) {
                void onUpdateNotificationSettings({
                  defaultReminderTime: e.target.value,
                });
              }
            }}
            aria-label="Default reminder time"
            className="min-h-[42px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 self-start sm:self-auto"
          />
        </div>

        {/* Daily Digest & Overdue Nudge */}
        <div className="p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Daily digest
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Optional summary notifications calculated in your local timezone.
            </p>
          </div>

          {/* Morning Digest */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Morning briefing
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Example: &ldquo;Today: 4 tasks, 2 events. First up: Team standup&rdquo;
              </p>
            </div>
            <div className="flex items-center gap-3 self-start sm:self-auto">
              <input
                type="time"
                value={settings.morningDigestTime}
                disabled={!settings.morningDigestEnabled}
                onChange={(e) => {
                  if (e.target.value) {
                    void onUpdateNotificationSettings({
                      morningDigestTime: e.target.value,
                    });
                  }
                }}
                aria-label="Morning digest time"
                className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-45"
              />
              <button
                type="button"
                role="switch"
                aria-checked={settings.morningDigestEnabled}
                aria-label="Toggle morning digest"
                onClick={() =>
                  void onUpdateNotificationSettings({
                    morningDigestEnabled: !settings.morningDigestEnabled,
                  })
                }
                className={`min-h-[32px] w-12 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                  settings.morningDigestEnabled
                    ? 'bg-sky-600 justify-end'
                    : 'bg-slate-200 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </button>
            </div>
          </div>

          {/* Overdue Nudge */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Overdue nudge
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sends a brief count if you still have overdue tasks later in the day.
              </p>
            </div>
            <div className="flex items-center gap-3 self-start sm:self-auto">
              <input
                type="time"
                value={settings.overdueNudgeTime}
                disabled={!settings.overdueNudgeEnabled}
                onChange={(e) => {
                  if (e.target.value) {
                    void onUpdateNotificationSettings({
                      overdueNudgeTime: e.target.value,
                    });
                  }
                }}
                aria-label="Overdue nudge time"
                className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-45"
              />
              <button
                type="button"
                role="switch"
                aria-checked={settings.overdueNudgeEnabled}
                aria-label="Toggle overdue nudge"
                onClick={() =>
                  void onUpdateNotificationSettings({
                    overdueNudgeEnabled: !settings.overdueNudgeEnabled,
                  })
                }
                className={`min-h-[32px] w-12 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                  settings.overdueNudgeEnabled
                    ? 'bg-sky-600 justify-end'
                    : 'bg-slate-200 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </button>
            </div>
          </div>

          {/* Weekly Review Reminder */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Weekly review schedule &amp; reminder
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pick your review day and time. Shows a card on Today on your review day and sends a push reminder when enabled.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
              <select
                value={settings.weeklyReviewDay}
                onChange={(e) =>
                  void onUpdateNotificationSettings({
                    weeklyReviewDay: Number(e.target.value),
                  })
                }
                aria-label="Weekly review day"
                className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100"
              >
                <option value={0}>Sunday</option>
                <option value={1}>Monday</option>
                <option value={2}>Tuesday</option>
                <option value={3}>Wednesday</option>
                <option value={4}>Thursday</option>
                <option value={5}>Friday</option>
                <option value={6}>Saturday</option>
              </select>
              <input
                type="time"
                value={settings.weeklyReviewTime}
                disabled={!settings.weeklyReviewEnabled}
                onChange={(e) => {
                  if (e.target.value) {
                    void onUpdateNotificationSettings({
                      weeklyReviewTime: e.target.value,
                    });
                  }
                }}
                aria-label="Weekly review reminder time"
                className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-45"
              />
              <button
                type="button"
                role="switch"
                aria-checked={settings.weeklyReviewEnabled}
                aria-label="Toggle weekly review reminder notification"
                onClick={() =>
                  void onUpdateNotificationSettings({
                    weeklyReviewEnabled: !settings.weeklyReviewEnabled,
                  })
                }
                className={`min-h-[32px] w-12 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                  settings.weeklyReviewEnabled
                    ? 'bg-sky-600 justify-end'
                    : 'bg-slate-200 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </button>
            </div>
          </div>
        </div>

        {/* Calendar Event Reminders */}
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Calendar event reminders
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Remind before synced Google Calendar events. All-day events are skipped automatically.
            </p>
          </div>
          <select
            value={settings.calendarReminderMinutes}
            onChange={(e) =>
              void onUpdateNotificationSettings({
                calendarReminderMinutes: Number(
                  e.target.value
                ) as CalendarReminderLeadMinutes,
              })
            }
            aria-label="Calendar event reminder lead time"
            className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 self-start sm:self-auto"
          >
            <option value={0}>Off</option>
            <option value={10}>10 minutes before</option>
            <option value={30}>30 minutes before</option>
            <option value={60}>1 hour before</option>
          </select>
        </div>

        {/* Quiet Hours */}
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <MoonStar className="w-4 h-4 text-slate-500 dark:text-slate-400 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Quiet hours
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Reminders falling inside quiet hours ({formatHHMMDisplay(settings.quietHoursStart)} – {formatHHMMDisplay(settings.quietHoursEnd)}) are held until quiet hours end.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.quietHoursEnabled}
              aria-label="Toggle quiet hours"
              onClick={() =>
                void onUpdateNotificationSettings({
                  quietHoursEnabled: !settings.quietHoursEnabled,
                })
              }
              className={`min-h-[32px] w-12 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                settings.quietHoursEnabled
                  ? 'bg-sky-600 justify-end'
                  : 'bg-slate-200 dark:bg-slate-700 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
            </button>
          </div>

          {settings.quietHoursEnabled && (
            <div className="pl-0 sm:pl-6 space-y-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span>Start</span>
                  <input
                    type="time"
                    value={settings.quietHoursStart}
                    onChange={(e) => {
                      if (e.target.value) {
                        void onUpdateNotificationSettings({
                          quietHoursStart: e.target.value,
                        });
                      }
                    }}
                    className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span>End</span>
                  <input
                    type="time"
                    value={settings.quietHoursEnd}
                    onChange={(e) => {
                      if (e.target.value) {
                        void onUpdateNotificationSettings({
                          quietHoursEnd: e.target.value,
                        });
                      }
                    }}
                    className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Allow high-priority tasks during quiet hours
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    High-priority reminders deliver immediately instead of waiting.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.quietHoursAllowHighPriority}
                  aria-label="Allow high-priority tasks during quiet hours"
                  onClick={() =>
                    void onUpdateNotificationSettings({
                      quietHoursAllowHighPriority:
                        !settings.quietHoursAllowHighPriority,
                    })
                  }
                  className={`min-h-[30px] w-11 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                    settings.quietHoursAllowHighPriority
                      ? 'bg-sky-600 justify-end'
                      : 'bg-slate-200 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Install App (PWA) Help Screen */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900/5 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Install app
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {pwaInstall.isInstalled
                  ? 'Cadence is currently running installed in standalone app mode with offline support.'
                  : 'Install Cadence on your Home Screen for full-screen focus, offline access, and iOS push notifications.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pwaInstall.isInstalled ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                Running installed
              </span>
            ) : pwaInstall.isInstallable ? (
              <button
                type="button"
                onClick={() => void pwaInstall.promptInstall()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Install Cadence
              </button>
            ) : (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Running in browser
              </span>
            )}
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              iPhone & iPad (Safari)
            </h3>
            <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
              <li>Open Cadence in <strong>Safari</strong>.</li>
              <li>Tap the <strong>Share</strong> button in the bottom toolbar.</li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
              <li>Tap <strong>Add</strong>, then launch Cadence from your Home Screen icon.</li>
            </ol>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              Android (Chrome)
            </h3>
            <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
              <li>Open Cadence in <strong>Chrome</strong>.</li>
              <li>Tap the <strong>three-dot menu</strong> in the top-right corner (or tap <strong>Install Cadence</strong> above).</li>
              <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
              <li>Confirm <strong>Install</strong> to add Cadence to your app drawer.</li>
            </ol>
          </div>
        </div>
      </section>

      {/* Google Calendar Integration Section */}
      <section
        id="settings-calendar"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden scroll-mt-20"
      >
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Google Calendar (Sync &amp; Time-Blocking)
              </h2>
              {calendarSettings.connected ? (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Connected as{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {calendarSettings.connectedEmail || userEmail}
                  </span>
                  {' · '}Last synced {lastSyncedText}
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Sync events into Today and Upcoming, and block focus time for tasks directly onto your calendar.
                </p>
              )}
            </div>
          </div>

          {!calendarSettings.connected ? (
            <button
              type="button"
              onClick={handleConnectClick}
              disabled={connectingCalendar}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 shadow-2xs disabled:opacity-50"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              {connectingCalendar ? 'Connecting...' : 'Connect Google Calendar'}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {calendarTokenExpired ? (
                <button
                  type="button"
                  onClick={handleConnectClick}
                  disabled={connectingCalendar}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 whitespace-nowrap shrink-0"
                >
                  {connectingCalendar ? 'Reconnecting...' : 'Reconnect'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSyncCalendarNow}
                  disabled={isSyncingCalendar}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSyncingCalendar ? 'animate-spin' : ''}`}
                  />
                  {isSyncingCalendar ? 'Syncing...' : 'Sync now'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setDisconnectConfirmOpen(true)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Unlink className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </div>
          )}
        </div>

        {/* Token expired / error notices */}
        {calendarSettings.connected && calendarTokenExpired && (
          <div className="px-5 py-3 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-100 dark:border-amber-900/40 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
            <span>
              Your Google Calendar session has expired. Your last synced events remain visible offline — click Reconnect to resume syncing.
            </span>
          </div>
        )}

        {calendarSyncError && (
          <div className="px-5 py-3 bg-rose-50/70 dark:bg-rose-950/30 border-b border-rose-100 dark:border-rose-900/40 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{calendarSyncError}</span>
          </div>
        )}

        {/* Disconnect Confirmation Dialog */}
        {disconnectConfirmOpen && (
          <div className="p-5 bg-rose-50/60 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-rose-800 dark:text-rose-200">
              <strong>Disconnect Google Calendar?</strong> This will remove the stored connection token and delete all synced calendar events from your planner. Your tasks will remain untouched.
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDisconnectConfirmOpen(false)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDisconnect}
                disabled={disconnectingCalendar}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
              >
                {disconnectingCalendar ? 'Disconnecting...' : 'Confirm Disconnect'}
              </button>
            </div>
          </div>
        )}

        {/* Calendar Picker & Area/Color Mappings */}
        {calendarSettings.connected && (
          <div className="p-5 space-y-6">
            <div className="space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Calendars to Sync
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tick calendars to sync and map each to a default area and color.
                </p>
              </div>

              {calendarSettings.calendars.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No calendars found. Click Reconnect to refresh your calendar list.
                </p>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {calendarSettings.calendars.map((cal) => (
                    <div
                      key={cal.calendarId}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <label className="flex items-center gap-3 cursor-pointer min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={cal.enabled}
                          onChange={() =>
                            handleToggleCalendarEnabled(cal.calendarId)
                          }
                          className="w-4 h-4 rounded accent-sky-600 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {cal.summary}
                            {cal.primary ? ' (Primary)' : ''}
                          </div>
                        </div>
                      </label>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={cal.defaultAreaId || ''}
                          onChange={(e) =>
                            handleCalendarAreaChange(
                              cal.calendarId,
                              e.target.value
                            )
                          }
                          aria-label={`Default area for ${cal.summary}`}
                          className="min-h-[38px] px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
                        >
                          <option value="">No area (Neutral)</option>
                          {activeAreas.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>

                        <input
                          type="color"
                          value={cal.color}
                          onChange={(e) =>
                            handleCalendarColorChange(
                              cal.calendarId,
                              e.target.value
                            )
                          }
                          aria-label={`Color for ${cal.summary}`}
                          className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent cursor-pointer p-0.5"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Optional Keyword Rules */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Keyword Mapping Rules (Optional)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Match event titles to override the calendar's default area (e.g., title contains "Coaching" maps to Coaching).
                </p>
              </div>

              {calendarSettings.keywordRules.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {calendarSettings.keywordRules.map((rule) => {
                    const matchedArea = areas.find((a) => a.id === rule.areaId);
                    return (
                      <div
                        key={rule.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="text-slate-700 dark:text-slate-200">
                          Title contains{' '}
                          <span className="font-semibold">"{rule.keyword}"</span>{' '}
                          →{' '}
                          <span className="font-semibold inline-flex items-center gap-1.5">
                            {matchedArea && (
                              <span
                                className="w-2 h-2 rounded-full inline-block"
                                style={{ backgroundColor: matchedArea.color }}
                              />
                            )}
                            {matchedArea ? matchedArea.name : 'Unknown area'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteKeywordRule(rule.id)}
                          aria-label={`Remove rule for ${rule.keyword}`}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <form
                onSubmit={handleAddKeywordRule}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <input
                  type="text"
                  value={newKeyword}
                  onChange={(e) => setNewKeyword(e.target.value)}
                  placeholder='Title contains (e.g., "Coaching")'
                  maxLength={80}
                  className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
                <select
                  value={newRuleAreaId}
                  onChange={(e) => setNewRuleAreaId(e.target.value)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="">Map to area...</option>
                  {activeAreas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!newKeyword.trim() || !newRuleAreaId}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  Add Rule
                </button>
              </form>
            </div>
          </div>
        )}
      </section>

      {/* Subtask & Theme Preferences */}
      <section
        id="settings-general"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 scroll-mt-20"
      >
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Auto-complete parent task
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-lg">
              Automatically mark a parent task as done when its last open subtask is checked.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoCompleteParent}
            onClick={() =>
              onUpdateSettings({
                autoCompleteParent: !settings.autoCompleteParent,
              })
            }
            className={`min-h-[32px] w-12 rounded-full p-1 transition-colors shrink-0 flex items-center ${
              settings.autoCompleteParent
                ? 'bg-sky-600 justify-end'
                : 'bg-slate-200 dark:bg-slate-700 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
          </button>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Appearance
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Follows your device system setting by default.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 self-start sm:self-auto">
            {(
              [
                { mode: 'system', label: 'System', icon: Monitor },
                { mode: 'light', label: 'Light', icon: Sun },
                { mode: 'dark', label: 'Dark', icon: Moon },
              ] as {
                mode: ThemeMode;
                label: string;
                icon: React.FC<{ className?: string }>;
              }[]
            ).map(({ mode, label, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ themeMode: mode })}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  settings.themeMode === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Text &amp; UI size
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Saved on this device only, so your phone can stay larger than your desktop.
            </p>
          </div>
          <div className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            {(
              [
                { mode: 'compact', label: 'Compact' },
                { mode: 'comfortable', label: 'Comfortable' },
                { mode: 'large', label: 'Large' },
              ] as { mode: TextScaleMode; label: string }[]
            ).map(({ mode, label }) => (
              <button
                key={mode}
                type="button"
                onClick={() => handleSelectTextScale(mode)}
                className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-sm sm:text-xs font-medium inline-flex items-center justify-center transition-colors whitespace-nowrap shrink-0 ${
                  textScale === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Areas Management Section */}
      <section id="settings-areas" className="space-y-4 scroll-mt-20">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Areas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add, rename, recolor, reorder, or archive your areas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddArea((prev) => !prev)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Area
          </button>
        </div>

        {showAddArea && (
          <form
            onSubmit={handleCreateAreaSubmit}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Create New Area
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Area Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Side Projects, Reading..."
                  required
                  maxLength={80}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Area Type
                </label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as AreaType)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                >
                  {Object.values(AREA_MODULE_DESCRIPTORS).map((desc) => (
                    <option key={desc.type} value={desc.type}>
                      {desc.label} ({desc.type})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Color Accent
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {AREA_COLOR_PALETTE.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setNewColor(c.value)}
                    aria-label={c.name}
                    style={{ backgroundColor: c.value }}
                    className={`w-8 h-8 rounded-xl flex items-center justify-center text-white transition-transform ${
                      newColor === c.value
                        ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-105'
                        : ''
                    }`}
                  >
                    {newColor === c.value && <Check className="w-4 h-4" />}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Icon
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {AREA_ICON_OPTIONS.map((iconName) => (
                  <button
                    key={iconName}
                    type="button"
                    onClick={() => setNewIcon(iconName)}
                    className={`min-h-[40px] min-w-[40px] rounded-xl border flex items-center justify-center transition-colors ${
                      newIcon === iconName
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <AreaIcon name={iconName} className="w-4 h-4" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddArea(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
              >
                Create Area
              </button>
            </div>
          </form>
        )}

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {activeAreas.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No active areas. Create a new area above or unarchive an existing one.
            </div>
          ) : (
            activeAreas.map((area, idx) => {
              const isEditing = editingId === area.id;

              if (isEditing) {
                return (
                  <div
                    key={area.id}
                    className="p-4 space-y-4 bg-slate-50/60 dark:bg-slate-800/30"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        maxLength={80}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                      />
                      <select
                        value={editType}
                        onChange={(e) => setEditType(e.target.value as AreaType)}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                      >
                        {Object.values(AREA_MODULE_DESCRIPTORS).map((desc) => (
                          <option key={desc.type} value={desc.type}>
                            {desc.label} ({desc.type})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {AREA_COLOR_PALETTE.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          onClick={() => setEditColor(c.value)}
                          style={{ backgroundColor: c.value }}
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-white ${
                            editColor === c.value
                              ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white'
                              : ''
                          }`}
                        >
                          {editColor === c.value && <Check className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {AREA_ICON_OPTIONS.map((iconName) => (
                        <button
                          key={iconName}
                          type="button"
                          onClick={() => setEditIcon(iconName)}
                          className={`min-h-[36px] min-w-[36px] rounded-lg border flex items-center justify-center ${
                            editIcon === iconName
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <AreaIcon name={iconName} className="w-4 h-4" />
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(area)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Save
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={area.id}
                  className="p-3.5 sm:px-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: area.color }}
                    >
                      <AreaIcon name={area.icon} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {area.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Type: {area.type}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveArea(idx, -1)}
                      aria-label={`Move ${area.name} up`}
                      className="min-h-[40px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === activeAreas.length - 1}
                      onClick={() => handleMoveArea(idx, 1)}
                      aria-label={`Move ${area.name} down`}
                      className="min-h-[40px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditing(area)}
                      aria-label={`Edit ${area.name}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleArchiveArea(area.id, true)}
                      aria-label={`Archive ${area.name}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Archive area"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {archivedAreas.length > 0 && (
          <div className="pt-4 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Archived Areas ({archivedAreas.length})
            </h3>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {archivedAreas.map((area) => (
                <div
                  key={area.id}
                  className="p-3.5 sm:px-4 flex items-center justify-between gap-3 opacity-75"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: area.color }}
                    >
                      <AreaIcon name={area.icon} className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300 truncate">
                      {area.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleArchiveArea(area.id, false)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    <ArchiveRestore className="w-3.5 h-3.5" />
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Coaching Preferences & Privacy */}
      <section id="settings-coaching" className="space-y-4 scroll-mt-20">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Coaching &amp; Privacy
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Configure client check-in alerts, your session note template, notification privacy, and an optional PIN lock for the Coaching area.
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {/* Needs attention threshold */}
          <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                “Needs attention” threshold
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Flag active clients when they have not had a session for more than this many days.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="number"
                min={1}
                max={365}
                value={attentionDaysDraft}
                onChange={(e) =>
                  setAttentionDaysDraft(
                    Math.min(365, Math.max(1, Number(e.target.value) || 21))
                  )
                }
                onBlur={() => {
                  if (attentionDaysDraft !== settings.coachingAttentionDays) {
                    void onUpdateCoachingSettings({
                      coachingAttentionDays: attentionDaysDraft,
                    });
                  }
                }}
                aria-label="Days before flagging client as needs attention"
                className="w-20 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-center text-slate-900 dark:text-slate-100 tabular-nums"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                days
              </span>
            </div>
          </div>

          {/* Hide client names in notifications */}
          <div className="p-4 sm:px-5 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Hide client names in notifications
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                By default, notifications and Today view show a client&apos;s first name only. Enable this to omit names completely in push notifications.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.coachingHideNamesInNotifications}
              onClick={() =>
                void onUpdateCoachingSettings({
                  coachingHideNamesInNotifications:
                    !settings.coachingHideNamesInNotifications,
                })
              }
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                settings.coachingHideNamesInNotifications
                  ? 'bg-slate-900 dark:bg-sky-500'
                  : 'bg-slate-200 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                  settings.coachingHideNamesInNotifications
                    ? 'translate-x-6'
                    : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Coaching PIN Lock */}
          <div className="p-4 sm:px-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  PIN lock for Coaching area
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {settings.coachingPinEnabled
                    ? 'PIN lock is active. Entering your PIN is required before opening Coaching.'
                    : 'Optional extra privacy layer for client records. Off by default.'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {settings.coachingPinEnabled ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setPinDraft('');
                        setPinConfirmDraft('');
                        setPinError(null);
                        setPinSetupOpen((v) => !v);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Change PIN
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPinSetupOpen(false);
                        void onUpdateCoachingSettings({
                          coachingPinEnabled: false,
                          coachingPinHash: null,
                        });
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/70 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap"
                    >
                      Turn off
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setPinDraft('');
                      setPinConfirmDraft('');
                      setPinError(null);
                      setPinSetupOpen((v) => !v);
                    }}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                  >
                    Set PIN
                  </button>
                )}
              </div>
            </div>

            {pinSetupOpen && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      New PIN (4–8 digits)
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={8}
                      value={pinDraft}
                      onChange={(e) => {
                        setPinDraft(e.target.value.replace(/\D/g, ''));
                        setPinError(null);
                      }}
                      placeholder="••••"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm tracking-widest text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Confirm PIN
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={8}
                      value={pinConfirmDraft}
                      onChange={(e) => {
                        setPinConfirmDraft(e.target.value.replace(/\D/g, ''));
                        setPinError(null);
                      }}
                      placeholder="••••"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm tracking-widest text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                {pinError && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {pinError}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPinSetupOpen(false)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingPin}
                    onClick={async () => {
                      if (pinDraft.length < 4 || pinDraft.length > 8) {
                        setPinError('PIN must be 4 to 8 digits.');
                        return;
                      }
                      if (pinDraft !== pinConfirmDraft) {
                        setPinError('PINs do not match.');
                        return;
                      }
                      setSavingPin(true);
                      try {
                        const hashed = await hashCoachingPin(
                          settings.uid,
                          pinDraft
                        );
                        await onUpdateCoachingSettings({
                          coachingPinEnabled: true,
                          coachingPinHash: hashed,
                        });
                        setPinSetupOpen(false);
                        setPinDraft('');
                        setPinConfirmDraft('');
                      } finally {
                        setSavingPin(false);
                      }
                    }}
                    className="min-h-[36px] px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
                  >
                    {savingPin ? 'Saving...' : 'Save PIN'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Session Note Template */}
          <div className="p-4 sm:px-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Session note template
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Used in quick-note mode and when tapping “Insert note template” on a session.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNoteTemplateDraft(DEFAULT_COACHING_NOTE_TEMPLATE)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset default
              </button>
            </div>
            <textarea
              rows={7}
              maxLength={8000}
              value={noteTemplateDraft}
              onChange={(e) => setNoteTemplateDraft(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <div className="flex items-center justify-end gap-2.5">
              {templateSaved && (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  Template saved
                </span>
              )}
              <button
                type="button"
                disabled={
                  savingTemplate ||
                  noteTemplateDraft === settings.coachingNoteTemplate
                }
                onClick={async () => {
                  setSavingTemplate(true);
                  try {
                    await onUpdateCoachingSettings({
                      coachingNoteTemplate: noteTemplateDraft,
                    });
                    setTemplateSaved(true);
                    window.setTimeout(() => setTemplateSaved(false), 2000);
                  } finally {
                    setSavingTemplate(false);
                  }
                }}
                className="min-h-[36px] px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40"
              >
                {savingTemplate ? 'Saving...' : 'Save template'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Writing & Learning Projects Section */}
      <section id="settings-projects" className="space-y-4 scroll-mt-20">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <FolderKanban className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Writing &amp; Learning Projects
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Daily word goals, weekly study targets, stalled project thresholds, and spaced review prompts.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {/* Stalled project threshold */}
          <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Stalled project threshold
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Flag an active project as stalled when no task has been completed for this many days.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="number"
                min={1}
                max={365}
                value={stallDaysDraft}
                onChange={(e) => setStallDaysDraft(Number(e.target.value))}
                onBlur={() => {
                  const clamped = Math.max(
                    1,
                    Math.min(365, Math.round(stallDaysDraft || 14))
                  );
                  setStallDaysDraft(clamped);
                  if (clamped !== settings.projectStallDays) {
                    void onUpdateProjectSettings({ projectStallDays: clamped });
                  }
                }}
                aria-label="Stalled project threshold in days"
                className="w-20 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums text-center"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                days
              </span>
            </div>
          </div>

          {/* Daily writing word goal */}
          <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Daily writing word goal
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Default daily target tracked on the Today view and Writing Projects header. Individual projects can also set their own goal.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="number"
                min={10}
                max={50000}
                step={50}
                value={dailyWordGoalDraft}
                onChange={(e) => setDailyWordGoalDraft(Number(e.target.value))}
                onBlur={() => {
                  const clamped = Math.max(
                    10,
                    Math.min(50000, Math.round(dailyWordGoalDraft || 500))
                  );
                  setDailyWordGoalDraft(clamped);
                  if (clamped !== settings.writingDailyWordGoal) {
                    void onUpdateProjectSettings({
                      writingDailyWordGoal: clamped,
                    });
                  }
                }}
                aria-label="Daily writing word goal"
                className="w-24 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums text-center"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                words / day
              </span>
            </div>
          </div>

          {/* Daily writing reminder */}
          <div className="p-4 sm:px-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Daily writing reminder
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Sends a gentle nudge at your chosen time — automatically skipped if today&apos;s word goal is already met or today is marked as a rest day.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.writingReminderEnabled}
                aria-label="Toggle daily writing reminder"
                onClick={() =>
                  void onUpdateProjectSettings({
                    writingReminderEnabled: !settings.writingReminderEnabled,
                  })
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  settings.writingReminderEnabled
                    ? 'bg-slate-900 dark:bg-sky-500'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                    settings.writingReminderEnabled
                      ? 'translate-x-6'
                      : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            {settings.writingReminderEnabled && (
              <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <span>Reminder time:</span>
                <input
                  type="time"
                  value={settings.writingReminderTime}
                  onChange={(e) => {
                    if (e.target.value) {
                      void onUpdateProjectSettings({
                        writingReminderTime: e.target.value,
                      });
                    }
                  }}
                  aria-label="Daily writing reminder time"
                  className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
                <span className="text-[11px] text-slate-400">
                  ({formatHHMMDisplay(settings.writingReminderTime)})
                </span>
              </div>
            )}
          </div>

          {/* Weekly study-time goal */}
          <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Weekly study-time goal
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Target minutes per week (Mon–Sun), shown as a progress ring in Learning Projects and Today view.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="number"
                min={15}
                max={10000}
                step={15}
                value={weeklyStudyGoalDraft}
                onChange={(e) => setWeeklyStudyGoalDraft(Number(e.target.value))}
                onBlur={() => {
                  const clamped = Math.max(
                    15,
                    Math.min(10000, Math.round(weeklyStudyGoalDraft || 300))
                  );
                  setWeeklyStudyGoalDraft(clamped);
                  if (clamped !== settings.learningWeeklyStudyGoalMinutes) {
                    void onUpdateProjectSettings({
                      learningWeeklyStudyGoalMinutes: clamped,
                    });
                  }
                }}
                aria-label="Weekly study goal in minutes"
                className="w-24 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums text-center"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                min ({formatMinutesCompact(weeklyStudyGoalDraft || 0)})
              </span>
            </div>
          </div>

          {/* Spaced learning review prompts */}
          <div className="p-4 sm:px-5 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Spaced review prompts for learning milestones
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                When you mark a learning milestone done, automatically schedule follow-up review tasks in 3 days and 14 days.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.learningReviewPromptsEnabled}
              aria-label="Toggle spaced learning review prompts"
              onClick={() =>
                void onUpdateProjectSettings({
                  learningReviewPromptsEnabled:
                    !settings.learningReviewPromptsEnabled,
                })
              }
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                settings.learningReviewPromptsEnabled
                  ? 'bg-slate-900 dark:bg-sky-500'
                  : 'bg-slate-200 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                  settings.learningReviewPromptsEnabled
                    ? 'translate-x-6'
                    : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* Fitness Section */}
      <section id="settings-fitness" className="space-y-4 scroll-mt-20">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Fitness
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Units, weekly workout goals, private measurement fields, reminders, and CSV export.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {/* Distance & Weight Units */}
          <div className="p-4 sm:px-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Distance unit
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Used for runs, walks, rides, and weekly distance goals.
                </p>
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 shrink-0">
                {(['mi', 'km'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() =>
                      void onUpdateFitnessSettings({
                        fitnessDistanceUnit: unit,
                      })
                    }
                    className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                      settings.fitnessDistanceUnit === unit
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {unit === 'mi' ? 'Miles' : 'km'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Weight unit
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Used for strength sets and body weight entries.
                </p>
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 shrink-0">
                {(['lb', 'kg'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() =>
                      void onUpdateFitnessSettings({ fitnessWeightUnit: unit })
                    }
                    className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                      settings.fitnessWeightUnit === unit
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Weekly Fitness Goals */}
          <div className="p-4 sm:px-5 space-y-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Weekly targets (Mon–Sun)
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Displayed as progress rings in the Fitness Plan tab and checked during Weekly Review.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Workouts / week
                </label>
                <input
                  type="number"
                  min={1}
                  max={21}
                  value={fitnessWorkoutsGoalDraft}
                  onChange={(e) =>
                    setFitnessWorkoutsGoalDraft(Number(e.target.value))
                  }
                  onBlur={() => {
                    const clamped = Math.max(
                      1,
                      Math.min(21, Math.round(fitnessWorkoutsGoalDraft || 4))
                    );
                    setFitnessWorkoutsGoalDraft(clamped);
                    if (clamped !== settings.fitnessWeeklyWorkoutsGoal) {
                      void onUpdateFitnessSettings({
                        fitnessWeeklyWorkoutsGoal: clamped,
                      });
                    }
                  }}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Active minutes / week
                </label>
                <input
                  type="number"
                  min={15}
                  max={3000}
                  step={15}
                  value={fitnessMinutesGoalDraft}
                  onChange={(e) =>
                    setFitnessMinutesGoalDraft(Number(e.target.value))
                  }
                  onBlur={() => {
                    const clamped = Math.max(
                      15,
                      Math.min(3000, Math.round(fitnessMinutesGoalDraft || 150))
                    );
                    setFitnessMinutesGoalDraft(clamped);
                    if (clamped !== settings.fitnessWeeklyMinutesGoal) {
                      void onUpdateFitnessSettings({
                        fitnessWeeklyMinutesGoal: clamped,
                      });
                    }
                  }}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Target distance ({settings.fitnessDistanceUnit}, optional)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step={0.5}
                  placeholder="Off"
                  value={fitnessDistanceGoalDraft}
                  onChange={(e) => setFitnessDistanceGoalDraft(e.target.value)}
                  onBlur={() => {
                    const trimmed = fitnessDistanceGoalDraft.trim();
                    const parsed =
                      trimmed === '' ? 0 : Math.max(0, Math.min(500, Number(trimmed)));
                    const finalVal = Number.isFinite(parsed)
                      ? Math.round(parsed * 10) / 10
                      : 0;
                    setFitnessDistanceGoalDraft(
                      finalVal > 0 ? String(finalVal) : ''
                    );
                    if (finalVal !== settings.fitnessWeeklyDistanceGoal) {
                      void onUpdateFitnessSettings({
                        fitnessWeeklyDistanceGoal: finalVal,
                      });
                    }
                  }}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Private Body Measurements Field Toggles & Optional Targets */}
          <div className="p-4 sm:px-5 space-y-3.5">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Body measurements (private)
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Stored privately in your account for personal logging only. Turn any field on or off and set optional chart reference lines.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                {
                  key: 'weight' as const,
                  label: `Weight (${settings.fitnessWeightUnit})`,
                  enabled: settings.fitnessMeasurementFields.weight,
                },
                {
                  key: 'waist' as const,
                  label: `Waist (${
                    settings.fitnessWeightUnit === 'kg' ? 'cm' : 'in'
                  })`,
                  enabled: settings.fitnessMeasurementFields.waist,
                },
                {
                  key: 'bloodPressure' as const,
                  label: 'Blood pressure (mmHg)',
                  enabled: settings.fitnessMeasurementFields.bloodPressure,
                },
                {
                  key: 'restingHeartRate' as const,
                  label: 'Resting heart rate (bpm)',
                  enabled: settings.fitnessMeasurementFields.restingHeartRate,
                },
              ].map((field) => (
                <div
                  key={field.key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2.5"
                >
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {field.label}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={field.enabled}
                    aria-label={`Toggle ${field.label}`}
                    onClick={() =>
                      void onUpdateFitnessSettings({
                        fitnessMeasurementFields: {
                          ...settings.fitnessMeasurementFields,
                          [field.key]: !field.enabled,
                        },
                      })
                    }
                    className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
                      field.enabled
                        ? 'bg-slate-900 dark:bg-sky-500'
                        : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        field.enabled ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              {settings.fitnessMeasurementFields.weight && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Weight target ({settings.fitnessWeightUnit}, optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    step={0.5}
                    placeholder="None"
                    value={fitnessTargetWeightDraft}
                    onChange={(e) =>
                      setFitnessTargetWeightDraft(e.target.value)
                    }
                    onBlur={() => {
                      const trimmed = fitnessTargetWeightDraft.trim();
                      const num =
                        trimmed === '' ? null : Number(trimmed);
                      const finalVal =
                        num !== null && Number.isFinite(num) && num > 0
                          ? Math.round(num * 10) / 10
                          : null;
                      setFitnessTargetWeightDraft(
                        finalVal !== null ? String(finalVal) : ''
                      );
                      if (finalVal !== settings.fitnessMeasurementTargets.weight) {
                        void onUpdateFitnessSettings({
                          fitnessMeasurementTargets: {
                            ...settings.fitnessMeasurementTargets,
                            weight: finalVal,
                          },
                        });
                      }
                    }}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              )}

              {settings.fitnessMeasurementFields.waist && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Waist target (
                    {settings.fitnessWeightUnit === 'kg' ? 'cm' : 'in'},
                    optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    step={0.5}
                    placeholder="None"
                    value={fitnessTargetWaistDraft}
                    onChange={(e) => setFitnessTargetWaistDraft(e.target.value)}
                    onBlur={() => {
                      const trimmed = fitnessTargetWaistDraft.trim();
                      const num =
                        trimmed === '' ? null : Number(trimmed);
                      const finalVal =
                        num !== null && Number.isFinite(num) && num > 0
                          ? Math.round(num * 10) / 10
                          : null;
                      setFitnessTargetWaistDraft(
                        finalVal !== null ? String(finalVal) : ''
                      );
                      if (finalVal !== settings.fitnessMeasurementTargets.waist) {
                        void onUpdateFitnessSettings({
                          fitnessMeasurementTargets: {
                            ...settings.fitnessMeasurementTargets,
                            waist: finalVal,
                          },
                        });
                      }
                    }}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              )}

              {settings.fitnessMeasurementFields.restingHeartRate && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Resting HR target (bpm, optional)
                  </label>
                  <input
                    type="number"
                    min={30}
                    max={180}
                    step={1}
                    placeholder="None"
                    value={fitnessTargetRhrDraft}
                    onChange={(e) => setFitnessTargetRhrDraft(e.target.value)}
                    onBlur={() => {
                      const trimmed = fitnessTargetRhrDraft.trim();
                      const num =
                        trimmed === '' ? null : Math.round(Number(trimmed));
                      const finalVal =
                        num !== null && Number.isFinite(num) && num >= 30
                          ? Math.min(180, num)
                          : null;
                      setFitnessTargetRhrDraft(
                        finalVal !== null ? String(finalVal) : ''
                      );
                      if (
                        finalVal !==
                        settings.fitnessMeasurementTargets.restingHeartRate
                      ) {
                        void onUpdateFitnessSettings({
                          fitnessMeasurementTargets: {
                            ...settings.fitnessMeasurementTargets,
                            restingHeartRate: finalVal,
                          },
                        });
                      }
                    }}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Daily Workout Reminder */}
          <div className="p-4 sm:px-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Daily workout reminder
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Sends a reminder at your chosen time — automatically skipped if you already logged a workout today.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.fitnessWorkoutReminderEnabled}
                aria-label="Toggle daily workout reminder"
                onClick={() =>
                  void onUpdateFitnessSettings({
                    fitnessWorkoutReminderEnabled:
                      !settings.fitnessWorkoutReminderEnabled,
                  })
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  settings.fitnessWorkoutReminderEnabled
                    ? 'bg-slate-900 dark:bg-sky-500'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                    settings.fitnessWorkoutReminderEnabled
                      ? 'translate-x-6'
                      : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            {settings.fitnessWorkoutReminderEnabled && (
              <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <span>Reminder time:</span>
                <input
                  type="time"
                  value={settings.fitnessWorkoutReminderTime}
                  onChange={(e) => {
                    if (e.target.value) {
                      void onUpdateFitnessSettings({
                        fitnessWorkoutReminderTime: e.target.value,
                      });
                    }
                  }}
                  aria-label="Daily workout reminder time"
                  className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
                <span className="text-[11px] text-slate-400">
                  ({formatHHMMDisplay(settings.fitnessWorkoutReminderTime)})
                </span>
              </div>
            )}
          </div>

          {/* Optional Weekly Weigh-in Reminder */}
          <div className="p-4 sm:px-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Weekly weigh-in reminder
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Off by default. Optional weekly nudge to log your private body measurements.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.fitnessWeighInReminderEnabled}
                aria-label="Toggle weekly weigh-in reminder"
                onClick={() =>
                  void onUpdateFitnessSettings({
                    fitnessWeighInReminderEnabled:
                      !settings.fitnessWeighInReminderEnabled,
                  })
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  settings.fitnessWeighInReminderEnabled
                    ? 'bg-slate-900 dark:bg-sky-500'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                    settings.fitnessWeighInReminderEnabled
                      ? 'translate-x-6'
                      : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            {settings.fitnessWeighInReminderEnabled && (
              <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <select
                  value={settings.fitnessWeighInReminderDay}
                  onChange={(e) =>
                    void onUpdateFitnessSettings({
                      fitnessWeighInReminderDay: Number(e.target.value),
                    })
                  }
                  aria-label="Weekly weigh-in reminder day"
                  className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                >
                  {[
                    { value: 1, label: 'Monday' },
                    { value: 2, label: 'Tuesday' },
                    { value: 3, label: 'Wednesday' },
                    { value: 4, label: 'Thursday' },
                    { value: 5, label: 'Friday' },
                    { value: 6, label: 'Saturday' },
                    { value: 0, label: 'Sunday' },
                  ].map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <input
                  type="time"
                  value={settings.fitnessWeighInReminderTime}
                  onChange={(e) => {
                    if (e.target.value) {
                      void onUpdateFitnessSettings({
                        fitnessWeighInReminderTime: e.target.value,
                      });
                    }
                  }}
                  aria-label="Weekly weigh-in reminder time"
                  className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
                <span className="text-[11px] text-slate-400">
                  ({formatHHMMDisplay(settings.fitnessWeighInReminderTime)})
                </span>
              </div>
            )}
          </div>

          {/* Export Fitness CSV */}
          <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Export fitness data
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Download your workouts and body measurements as a CSV file ({workouts.length} workouts · {measurements.length} measurements).
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const csv = buildFitnessCsv(
                  workouts,
                  measurements,
                  settings.fitnessDistanceUnit,
                  settings.fitnessWeightUnit
                );
                const today = new Date().toISOString().slice(0, 10);
                downloadCsvFile(`cadence-fitness-${today}.csv`, csv);
              }}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>
      </section>

      {/* Church (Prayer, Devotions & Bible App) */}
      <section
        id="settings-church"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden scroll-mt-20"
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
          <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Church
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Prayer rotation, private prayer notifications, devotion streak grace days, and Bible link target.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {/* Prayer Daily Category Rotation */}
          <div className="p-4 sm:px-5 space-y-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 text-rose-500" />
                Daily prayer category rotation
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Choose which prayer categories are highlighted each day of the week in Prayer and on Today.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {WEEKDAY_NAMES_SHORT.map((dayName, dayIdx) => {
                const key = String(dayIdx);
                const selected: PrayerCategory[] =
                  settings.churchPrayerCategoryByDay[key] || [];
                return (
                  <div
                    key={dayName}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-2.5 bg-slate-50/50 dark:bg-slate-950/30 space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {dayName}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {PRAYER_CATEGORY_LIST.map((cat) => {
                        const active = selected.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => {
                              const nextForDay = active
                                ? selected.filter((c) => c !== cat)
                                : [...selected, cat];
                              void onUpdateChurchSettings({
                                churchPrayerCategoryByDay: {
                                  ...settings.churchPrayerCategoryByDay,
                                  [key]: nextForDay,
                                },
                              });
                            }}
                            className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                              active
                                ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                            }`}
                          >
                            {PRAYER_CATEGORY_LABELS[cat]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Daily Prayer Reminder (Strictly Private) */}
          <div className="p-4 sm:px-5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Daily prayer reminder
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Sends a private notification reading only &ldquo;Time to pray&rdquo; — never shows prayer request details.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.churchPrayerReminderEnabled}
                onClick={() =>
                  void onUpdateChurchSettings({
                    churchPrayerReminderEnabled: !settings.churchPrayerReminderEnabled,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  settings.churchPrayerReminderEnabled
                    ? 'bg-indigo-600'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    settings.churchPrayerReminderEnabled
                      ? 'translate-x-5'
                      : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            {settings.churchPrayerReminderEnabled && (
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={settings.churchPrayerReminderTime}
                  onChange={(e) => {
                    if (e.target.value) {
                      void onUpdateChurchSettings({
                        churchPrayerReminderTime: e.target.value,
                      });
                    }
                  }}
                  aria-label="Daily prayer reminder time"
                  className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
                <span className="text-[11px] text-slate-400">
                  ({formatHHMMDisplay(settings.churchPrayerReminderTime)})
                </span>
              </div>
            )}
          </div>

          {/* Prayer Tab PIN Lock */}
          <div className="p-4 sm:px-5 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                Lock Prayer tab with PIN
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {settings.coachingPinEnabled && settings.coachingPinHash
                  ? 'Reuses your 4–8 digit privacy PIN configured in Coaching above.'
                  : 'Set a privacy PIN in the Coaching section above first to enforce PIN locking.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.churchPrayerPinRequired}
              onClick={() =>
                void onUpdateChurchSettings({
                  churchPrayerPinRequired: !settings.churchPrayerPinRequired,
                })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                settings.churchPrayerPinRequired
                  ? 'bg-indigo-600'
                  : 'bg-slate-200 dark:bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                  settings.churchPrayerPinRequired
                    ? 'translate-x-5'
                    : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Devotion Streak Grace Days */}
          <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Devotion streak grace days
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Allow this many consecutive missed days without resetting your devotion streak.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden self-start sm:self-auto">
              {[0, 1, 2, 3].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() =>
                    void onUpdateChurchSettings({ churchDevotionGraceDays: days })
                  }
                  className={`px-3 py-1.5 text-xs font-medium tabular-nums transition-colors ${
                    settings.churchDevotionGraceDays === days
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {days === 0 ? '0 (strict)' : `${days}d`}
                </button>
              ))}
            </div>
          </div>

          {/* Daily Devotion Reminder */}
          <div className="p-4 sm:px-5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Daily devotion reminder
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Gentle daily reminder if you haven&apos;t logged today&apos;s reading yet.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.churchDevotionReminderEnabled}
                onClick={() =>
                  void onUpdateChurchSettings({
                    churchDevotionReminderEnabled: !settings.churchDevotionReminderEnabled,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  settings.churchDevotionReminderEnabled
                    ? 'bg-indigo-600'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    settings.churchDevotionReminderEnabled
                      ? 'translate-x-5'
                      : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            {settings.churchDevotionReminderEnabled && (
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={settings.churchDevotionReminderTime}
                  onChange={(e) => {
                    if (e.target.value) {
                      void onUpdateChurchSettings({
                        churchDevotionReminderTime: e.target.value,
                      });
                    }
                  }}
                  aria-label="Daily devotion reminder time"
                  className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
                <span className="text-[11px] text-slate-400">
                  ({formatHHMMDisplay(settings.churchDevotionReminderTime)})
                </span>
              </div>
            )}
          </div>

          {/* Preferred Bible App / Website */}
          <div className="p-4 sm:px-5 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Preferred Bible site or app
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Passage links in Prep and Devotions open directly in your chosen Bible site.
                </p>
              </div>
              <select
                value={settings.churchBibleApp}
                onChange={(e) =>
                  void onUpdateChurchSettings({
                    churchBibleApp: e.target.value as BibleAppChoice,
                  })
                }
                aria-label="Preferred Bible site or app"
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
              >
                {(Object.keys(BIBLE_APP_LABELS) as BibleAppChoice[]).map((choice) => (
                  <option key={choice} value={choice}>
                    {BIBLE_APP_LABELS[choice]}
                  </option>
                ))}
              </select>
            </div>
            {settings.churchBibleApp === 'custom' && (
              <div>
                <input
                  type="url"
                  placeholder="https://example.com/bible?q={passage}"
                  value={settings.churchBibleCustomUrlTemplate}
                  onChange={(e) =>
                    void onUpdateChurchSettings({
                      churchBibleCustomUrlTemplate: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Use {'{passage}'} where the URL-encoded reference should be inserted.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Search Privacy, Backup & Restore, 30-Day Trash, Security Checklist, About */}
      <SettingsSafetySections
        settings={settings}
        areas={areas}
        trashItems={trashItems}
        calendarConnected={calendarSettings.connected}
        onUpdateSafetyAndSearch={onUpdateSafetyAndSearch}
        onExportFullJson={onExportFullJson}
        onExportTasksCsv={onExportTasksCsv}
        onExportWorkoutsCsv={onExportWorkoutsCsv}
        onExportWordLogsCsv={onExportWordLogsCsv}
        onExecuteRestore={onExecuteRestore}
        onRestoreTrashItem={onRestoreTrashItem}
        onPermanentlyDeleteTrashItem={onPermanentlyDeleteTrashItem}
        onOpenOnboarding={onOpenOnboarding}
        onOpenShortcuts={onOpenShortcuts}
      />

      {/* Account & Install App */}
      <section
        id="settings-account"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 scroll-mt-20"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Account
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Signed in as {userEmail || 'Authenticated User'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
};
