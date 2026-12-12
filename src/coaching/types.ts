export type ClientStatus = 'active' | 'paused' | 'completed';

export type SessionFormat = 'in_person' | 'phone' | 'video';

export type SessionStatus = 'scheduled' | 'completed' | 'canceled' | 'no_show';

export type SessionRecurrence = 'none' | 'weekly' | 'biweekly' | 'monthly';

export type SessionReminderPreset = 'none' | '1h_before' | 'evening_before';

export interface SessionActionItem {
  id: string;
  text: string;
  linkedTaskId: string | null;
}

export interface Client {
  id: string;
  ownerId: string;
  areaId: string;
  name: string;
  status: ClientStatus;
  startDate: string | null; // YYYY-MM-DD
  contactEmail: string;
  contactPhone: string;
  goals: string;
  notes: string;
  colorTag: string; // hex color
  archived: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Session {
  id: string;
  ownerId: string;
  areaId: string;
  clientId: string;
  date: string; // YYYY-MM-DD
  startTime: string | null; // HH:MM
  duration: number; // minutes
  format: SessionFormat;
  topic: string;
  notes: string;
  keyTakeaways: string;
  commitments: SessionActionItem[];
  nextSteps: SessionActionItem[];
  status: SessionStatus;
  linkedCalendarEventId: string | null;
  recurrence: SessionRecurrence;
  reminderPreset: SessionReminderPreset;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateClientInput {
  areaId: string;
  name: string;
  status?: ClientStatus;
  startDate?: string | null;
  contactEmail?: string;
  contactPhone?: string;
  goals?: string;
  notes?: string;
  colorTag?: string;
}

export interface UpdateClientInput {
  name: string;
  status: ClientStatus;
  startDate: string | null;
  contactEmail: string;
  contactPhone: string;
  goals: string;
  notes: string;
  colorTag: string;
  archived: boolean;
}

export interface CreateSessionInput {
  areaId: string;
  clientId: string;
  date: string;
  startTime: string | null;
  duration: number;
  format: SessionFormat;
  topic: string;
  notes: string;
  keyTakeaways: string;
  commitments: SessionActionItem[];
  nextSteps: SessionActionItem[];
  status: SessionStatus;
  linkedCalendarEventId: string | null;
  recurrence: SessionRecurrence;
  reminderPreset: SessionReminderPreset;
}

export interface UpdateSessionInput {
  date: string;
  startTime: string | null;
  duration: number;
  format: SessionFormat;
  topic: string;
  notes: string;
  keyTakeaways: string;
  commitments: SessionActionItem[];
  nextSteps: SessionActionItem[];
  status: SessionStatus;
  linkedCalendarEventId: string | null;
  recurrence: SessionRecurrence;
  reminderPreset: SessionReminderPreset;
}

export interface CoachingSettingsPatch {
  coachingAttentionDays?: number;
  coachingNoteTemplate?: string;
  coachingPinEnabled?: boolean;
  coachingPinHash?: string | null;
  coachingHideNamesInNotifications?: boolean;
}

export interface MonthlySessionCount {
  monthKey: string; // YYYY-MM
  label: string; // e.g., "Oct"
  count: number;
}

export const DEFAULT_COACHING_ATTENTION_DAYS = 21;

export const DEFAULT_COACHING_NOTE_TEMPLATE = [
  'Check-in',
  '- ',
  '',
  'Main topics',
  '- ',
  '',
  'Insights',
  '- ',
  '',
  'Client commitments',
  '- ',
  '',
  'My follow-ups',
  '- ',
].join('\n');

export const CLIENT_COLOR_TAGS = [
  { name: 'Emerald', value: '#059669' },
  { name: 'Teal', value: '#0d9488' },
  { name: 'Blue', value: '#2563eb' },
  { name: 'Indigo', value: '#4f46e5' },
  { name: 'Violet', value: '#7c3aed' },
  { name: 'Amber', value: '#d97706' },
  { name: 'Rose', value: '#e11d48' },
  { name: 'Slate', value: '#475569' },
] as const;

export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
};

export const SESSION_FORMAT_LABELS: Record<SessionFormat, string> = {
  video: 'Video',
  phone: 'Phone',
  in_person: 'In person',
};

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  scheduled: 'Scheduled',
  completed: 'Completed',
  canceled: 'Canceled',
  no_show: 'No-show',
};

export const SESSION_RECURRENCE_LABELS: Record<SessionRecurrence, string> = {
  none: 'Does not repeat',
  weekly: 'Every week',
  biweekly: 'Every 2 weeks',
  monthly: 'Every month',
};

export const SESSION_REMINDER_LABELS: Record<SessionReminderPreset, string> = {
  none: 'No reminder',
  '1h_before': '1 hour before',
  evening_before: 'Evening before (7:00 PM)',
};
