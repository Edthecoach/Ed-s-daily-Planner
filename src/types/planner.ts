import {
  CalendarReminderLeadMinutes,
  DeviceTokenEntry,
  TaskReminderRule,
} from './reminders';

export type AreaType = 'list' | 'projects' | 'coaching' | 'fitness';

export type TaskStatus = 'open' | 'done';

export type TaskPriority = 'none' | 'low' | 'medium' | 'high';

export type ThemeMode = 'system' | 'light' | 'dark';

export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export type RecurrenceEndType = 'never' | 'onDate' | 'afterCount';

export type RecurrenceBasis = 'fixed' | 'afterCompletion';

export interface NthWeekdayRule {
  n: number; // 1, 2, 3, 4, or -1 (last)
  weekday: number; // 0 (Sunday) to 6 (Saturday)
}

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number; // default 1
  daysOfWeek: number[] | null; // for weekly, 0 to 6
  dayOfMonth: number | null; // 1 to 31
  nthWeekday: NthWeekdayRule | null; // e.g., { n: 1, weekday: 1 } for "first Monday"
  endType: RecurrenceEndType;
  endDate: string | null; // YYYY-MM-DD
  endCount: number | null;
  basis: RecurrenceBasis; // 'fixed' | 'afterCompletion'
}

export interface UserSettings {
  uid: string;
  autoCompleteParent: boolean;
  seededAreas: boolean;
  themeMode: ThemeMode;
  defaultReminderTime: string;
  timezone: string;
  morningDigestEnabled: boolean;
  morningDigestTime: string;
  lastMorningDigestDate: string | null;
  overdueNudgeEnabled: boolean;
  overdueNudgeTime: string;
  lastOverdueNudgeDate: string | null;
  calendarReminderMinutes: CalendarReminderLeadMinutes;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  quietHoursAllowHighPriority: boolean;
  deviceTokens: DeviceTokenEntry[];
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Area {
  id: string;
  ownerId: string;
  name: string;
  color: string;
  icon: string;
  sortOrder: number;
  type: AreaType;
  archived: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Task {
  id: string;
  ownerId: string;
  title: string;
  notes: string;
  areaId: string | null; // null means Inbox
  parentId: string | null; // null for top-level task
  status: TaskStatus;
  dueDate: string | null; // YYYY-MM-DD
  dueTime: string | null; // HH:MM
  priority: TaskPriority;
  reminderAt: string | null; // Legacy/summary ISO string
  reminderRules?: TaskReminderRule[]; // Multi-reminder rules synced to /reminders collection
  position: number;
  recurrence: RecurrenceRule | null;
  seriesId: string | null;
  completedOccurrences?: number;
  starredDate?: string | null; // YYYY-MM-DD when starred for Top 3 Today (resets daily)
  createdAt: Date | null;
  updatedAt: Date | null;
  completedAt: Date | null;
}

export interface CreateTaskInput {
  title: string;
  notes?: string;
  areaId?: string | null;
  parentId?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  priority?: TaskPriority;
  reminderAt?: string | null;
  reminderRules?: TaskReminderRule[];
  position?: number;
  recurrence?: RecurrenceRule | null;
  seriesId?: string | null;
  completedOccurrences?: number;
  starredDate?: string | null;
}

export interface UpdateTaskDetailsInput {
  title: string;
  notes: string;
  areaId: string | null;
  status: TaskStatus;
  dueDate: string | null;
  dueTime: string | null;
  priority: TaskPriority;
  reminderAt: string | null;
  reminderRules?: TaskReminderRule[];
  position: number;
  recurrence: RecurrenceRule | null;
  seriesId: string | null;
}

export type RecurringMutationScope = 'this_only' | 'this_and_future';

export interface CreateAreaInput {
  name: string;
  color: string;
  icon: string;
  type: AreaType;
  sortOrder: number;
}

export interface UpdateAreaInput {
  name: string;
  color: string;
  icon: string;
  type: AreaType;
  sortOrder: number;
  archived: boolean;
}

export interface AreaModuleDescriptor {
  type: AreaType;
  label: string;
  description: string;
}

export const AREA_MODULE_DESCRIPTORS: Record<AreaType, AreaModuleDescriptor> = {
  list: {
    type: 'list',
    label: 'Standard Task List',
    description: 'Clean action items grouped by due date.',
  },
  projects: {
    type: 'projects',
    label: 'Projects Workspace',
    description: 'Structured for multi-step writing and learning initiatives.',
  },
  coaching: {
    type: 'coaching',
    label: 'Coaching Module',
    description: 'Ready for client sessions, notes, and coaching milestones.',
  },
  fitness: {
    type: 'fitness',
    label: 'Fitness Module',
    description: 'Ready for training blocks, habits, and workout logs.',
  },
};

export const AREA_COLOR_PALETTE = [
  { name: 'Teal', value: '#0d9488' },
  { name: 'Blue', value: '#2563eb' },
  { name: 'Rose', value: '#e11d48' },
  { name: 'Amber', value: '#d97706' },
  { name: 'Violet', value: '#7c3aed' },
  { name: 'Sky', value: '#0284c7' },
  { name: 'Emerald', value: '#059669' },
  { name: 'Orange', value: '#ea580c' },
  { name: 'Indigo', value: '#4f46e5' },
  { name: 'Slate', value: '#475569' },
];

export const AREA_ICON_OPTIONS = [
  'Home',
  'Briefcase',
  'Users',
  'HeartHandshake',
  'PenTool',
  'BookOpen',
  'Compass',
  'Activity',
  'FolderKanban',
  'Sparkles',
  'Target',
  'Bookmark',
] as const;
