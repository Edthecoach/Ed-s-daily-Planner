import { TaskPriority } from './planner';

export type ReminderOffsetPreset =
  | 'at_time'
  | '10m_before'
  | '30m_before'
  | '1h_before'
  | '1d_before'
  | 'custom';

export interface TaskReminderRule {
  id: string;
  preset: ReminderOffsetPreset;
  /** Local datetime string "YYYY-MM-DDTHH:MM" or ISO string when preset === 'custom' */
  customIso?: string | null;
}

export type ReminderStatus = 'pending' | 'sent' | 'dismissed';

export type ReminderSourceType =
  | 'task'
  | 'calendar_event'
  | 'session'
  | 'family_date'
  | 'church_serving';

export interface ReminderRecord {
  id: string;
  ownerId: string;
  sourceType: ReminderSourceType;
  taskId: string | null;
  calendarEventId: string | null;
  sessionId: string | null;
  familyDateId?: string | null;
  serviceRoleId?: string | null;
  seriesId: string | null;
  ruleId: string;
  preset: ReminderOffsetPreset;
  title: string;
  priority: TaskPriority;
  remindAt: Date;
  status: ReminderStatus;
  sentAt: Date | null;
  dispatchLockId: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface DeviceTokenEntry {
  id: string;
  token: string;
  label: string;
  platform: string;
  lastSeenAt: string; // ISO string
}

export type CalendarReminderLeadMinutes = 0 | 10 | 30 | 60;

export interface NotificationPreferences {
  defaultReminderTime: string; // HH:MM, default '08:00'
  timezone: string; // IANA timezone, e.g. 'America/Los_Angeles'
  morningDigestEnabled: boolean;
  morningDigestTime: string; // HH:MM, default '07:30'
  lastMorningDigestDate: string | null;
  overdueNudgeEnabled: boolean;
  overdueNudgeTime: string; // HH:MM, default '17:00'
  lastOverdueNudgeDate: string | null;
  calendarReminderMinutes: CalendarReminderLeadMinutes;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:MM, default '22:00'
  quietHoursEnd: string; // HH:MM, default '06:30'
  quietHoursAllowHighPriority: boolean;
  weeklyReviewEnabled: boolean;
  weeklyReviewDay: number; // 0=Sun..6=Sat, default 5 (Friday)
  weeklyReviewTime: string; // HH:MM, default '16:00'
  lastWeeklyReviewReminderDate: string | null;
  deviceTokens: DeviceTokenEntry[];
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  defaultReminderTime: '08:00',
  timezone: 'UTC',
  morningDigestEnabled: false,
  morningDigestTime: '07:30',
  lastMorningDigestDate: null,
  overdueNudgeEnabled: false,
  overdueNudgeTime: '17:00',
  lastOverdueNudgeDate: null,
  calendarReminderMinutes: 0,
  quietHoursEnabled: true,
  quietHoursStart: '22:00',
  quietHoursEnd: '06:30',
  quietHoursAllowHighPriority: true,
  weeklyReviewEnabled: true,
  weeklyReviewDay: 5, // Friday
  weeklyReviewTime: '16:00',
  lastWeeklyReviewReminderDate: null,
  deviceTokens: [],
};

export type DeviceNotificationStatus =
  | 'not_supported'
  | 'embedded_preview'
  | 'not_enabled'
  | 'blocked'
  | 'active';

export interface DeviceNotificationStatusInfo {
  status: DeviceNotificationStatus;
  label: string;
  description: string;
  guidance: string;
  needsIOSHomeScreen: boolean;
  isEmbeddedFrame: boolean;
  hasVapidKey: boolean;
  currentDeviceRegistered: boolean;
}

export interface InAppDueReminder {
  id: string;
  reminderId: string | null;
  taskId: string | null;
  calendarEventId: string | null;
  sessionId?: string | null;
  familyDateId?: string | null;
  serviceRoleId?: string | null;
  sourceType:
    | ReminderSourceType
    | 'digest'
    | 'weekly_review'
    | 'writing_reminder'
    | 'workout_reminder'
    | 'weigh_in_reminder'
    | 'prayer_reminder'
    | 'devotion_reminder';
  title: string;
  body: string;
  priority: TaskPriority;
  receivedAt: number;
}
