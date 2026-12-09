export type AreaType = 'list' | 'projects' | 'coaching' | 'fitness';

export type TaskStatus = 'open' | 'done';

export type TaskPriority = 'none' | 'low' | 'medium' | 'high';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface UserSettings {
  uid: string;
  autoCompleteParent: boolean;
  seededAreas: boolean;
  themeMode: ThemeMode;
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
  reminderAt: string | null; // ISO string stored for future reminder service
  position: number;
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
  position?: number;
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
  position: number;
}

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

/**
 * Extension Registry Interfaces
 * Structured so future modules (Google Calendar sync, reminders, recurring tasks,
 * coaching, writing projects, fitness tracking) plug into AreaType without refactoring core planner state.
 */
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
