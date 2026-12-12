export type ProjectMode = 'writing' | 'learning' | 'home';

export type ProjectStatus = 'idea' | 'planning' | 'active' | 'paused' | 'done';

export type WritingProjectType =
  | 'book'
  | 'article'
  | 'blog'
  | 'sermon_talk'
  | 'devotional'
  | 'other';

export type LearningProjectType =
  | 'course'
  | 'book'
  | 'skill'
  | 'certification'
  | 'other';

export type MilestoneStatus = 'not_started' | 'in_progress' | 'done';

export interface ProjectMilestone {
  id: string;
  title: string;
  targetDate: string | null; // YYYY-MM-DD
  status: MilestoneStatus;
  learnedNotes: string; // "What I learned" notes for learning milestones
  order: number;
}

export type ChapterStatus = 'not_started' | 'drafting' | 'revising' | 'done';

export interface ProjectChapter {
  id: string;
  title: string;
  status: ChapterStatus;
  wordCount: number;
  order: number;
}

export type LearningResourceType = 'link' | 'book' | 'video' | 'other';

export interface ProjectResource {
  id: string;
  title: string;
  type: LearningResourceType;
  url: string;
  done: boolean;
}

export type LearningCompletionMode = 'auto' | 'manual';

export interface ProjectExpense {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number;
  vendor: string;
}

export interface Project {
  id: string;
  ownerId: string;
  areaId: string;
  kind: ProjectMode;
  title: string;
  description: string;
  status: ProjectStatus;
  startDate: string | null; // YYYY-MM-DD
  targetDate: string | null; // YYYY-MM-DD
  color: string;
  pinned: boolean;
  archived: boolean;
  notes: string;
  nextAction: string;
  milestones: ProjectMilestone[];

  // Writing-specific
  writingType: WritingProjectType;
  targetWordCount: number;
  currentWordCount: number;
  dailyWordGoal: number | null; // Optional per-project daily word goal override
  chapters: ProjectChapter[];

  // Learning-specific
  learningType: LearningProjectType;
  sourceUrl: string;
  completionMode: LearningCompletionMode;
  manualCompletionPercent: number;
  resources: ProjectResource[];

  // Home project budget & expenses
  budget: number | null;
  spent: number;
  expenses: ProjectExpense[];

  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface WordLog {
  id: string;
  ownerId: string;
  areaId: string;
  projectId: string | null;
  date: string; // YYYY-MM-DD
  words: number;
  minutes: number | null;
  notes: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface StudyLog {
  id: string;
  ownerId: string;
  areaId: string;
  projectId: string | null;
  date: string; // YYYY-MM-DD
  minutes: number;
  notes: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type WritingIdeaKind = 'idea' | 'quote' | 'note';

export interface WritingIdea {
  id: string;
  ownerId: string;
  areaId: string;
  projectId: string | null; // null = global Writing ideas inbox
  title: string;
  content: string;
  kind: WritingIdeaKind;
  archived: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateProjectInput {
  areaId: string;
  kind: ProjectMode;
  title: string;
  description?: string;
  status?: ProjectStatus;
  startDate?: string | null;
  targetDate?: string | null;
  color?: string;
  pinned?: boolean;
  notes?: string;
  nextAction?: string;
  milestones?: ProjectMilestone[];
  writingType?: WritingProjectType;
  targetWordCount?: number;
  currentWordCount?: number;
  dailyWordGoal?: number | null;
  chapters?: ProjectChapter[];
  learningType?: LearningProjectType;
  sourceUrl?: string;
  completionMode?: LearningCompletionMode;
  manualCompletionPercent?: number;
  resources?: ProjectResource[];
  budget?: number | null;
  spent?: number;
  expenses?: ProjectExpense[];
}

export type UpdateProjectInput = Partial<Omit<CreateProjectInput, 'areaId'>> & {
  archived?: boolean;
};

export interface CreateWordLogInput {
  areaId: string;
  projectId: string | null;
  date: string;
  words: number;
  minutes?: number | null;
  notes?: string;
}

export interface CreateStudyLogInput {
  areaId: string;
  projectId: string | null;
  date: string;
  minutes: number;
  notes?: string;
}

export interface CreateWritingIdeaInput {
  areaId: string;
  projectId: string | null;
  title: string;
  content?: string;
  kind?: WritingIdeaKind;
}

export interface ProjectSettingsPatch {
  projectStallDays?: number;
  writingDailyWordGoal?: number;
  writingReminderEnabled?: boolean;
  writingReminderTime?: string;
  writingRestDays?: string[];
  learningWeeklyStudyGoalMinutes?: number;
  learningReviewPromptsEnabled?: boolean;
}

export const DEFAULT_PROJECT_STALL_DAYS = 14;
export const DEFAULT_WRITING_DAILY_WORD_GOAL = 500;
export const DEFAULT_WRITING_REMINDER_TIME = '08:00';
export const DEFAULT_LEARNING_WEEKLY_STUDY_GOAL_MINUTES = 300; // 5 hours

export const PROJECT_STATUS_ORDER: ProjectStatus[] = [
  'active',
  'planning',
  'idea',
  'paused',
  'done',
];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  idea: 'Idea',
  planning: 'Planning',
  active: 'Active',
  paused: 'Paused',
  done: 'Done',
};

export const WRITING_TYPE_LABELS: Record<WritingProjectType, string> = {
  book: 'Book',
  article: 'Article',
  blog: 'Blog post',
  sermon_talk: 'Sermon / Talk',
  devotional: 'Devotional',
  other: 'Other',
};

export const LEARNING_TYPE_LABELS: Record<LearningProjectType, string> = {
  course: 'Course',
  book: 'Book',
  skill: 'Skill',
  certification: 'Certification',
  other: 'Other',
};

export const CHAPTER_STATUS_LABELS: Record<ChapterStatus, string> = {
  not_started: 'Not started',
  drafting: 'Drafting',
  revising: 'Revising',
  done: 'Done',
};

export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  done: 'Done',
};

export const PROJECT_COLOR_OPTIONS = [
  '#7c3aed',
  '#2563eb',
  '#0284c7',
  '#0d9488',
  '#059669',
  '#d97706',
  '#ea580c',
  '#e11d48',
  '#4f46e5',
  '#475569',
];

export interface ProjectTemplateMilestoneSpec {
  title: string;
  starterTasks: string[];
}

export interface ProjectTemplateSpec {
  id: string;
  kind: ProjectMode;
  label: string;
  description: string;
  writingType?: WritingProjectType;
  learningType?: LearningProjectType;
  defaultTargetWordCount?: number;
  defaultChapters?: string[];
  milestones: ProjectTemplateMilestoneSpec[];
}

export const PROJECT_TEMPLATES: ProjectTemplateSpec[] = [
  {
    id: 'writing_book',
    kind: 'writing',
    label: 'Book',
    description: 'Outline, research, draft by chapter, revision, editing, and publishing.',
    writingType: 'book',
    defaultTargetWordCount: 50000,
    defaultChapters: ['Chapter 1: Introduction', 'Chapter 2', 'Chapter 3'],
    milestones: [
      {
        title: 'Outline',
        starterTasks: [
          'Define core premise and target reader',
          'Draft chapter-by-chapter outline',
        ],
      },
      {
        title: 'Research',
        starterTasks: ['Collect references, stories, and key quotes'],
      },
      {
        title: 'Draft by chapter',
        starterTasks: ['Write first chapter draft', 'Complete full rough draft'],
      },
      {
        title: 'Revision',
        starterTasks: ['Review structure and flow across chapters'],
      },
      {
        title: 'Editing',
        starterTasks: ['Line edit and polish manuscript'],
      },
      {
        title: 'Publishing',
        starterTasks: ['Format final manuscript and prepare submission/release'],
      },
    ],
  },
  {
    id: 'writing_article',
    kind: 'writing',
    label: 'Article',
    description: 'Outline, first draft, revision, and submit.',
    writingType: 'article',
    defaultTargetWordCount: 1500,
    milestones: [
      {
        title: 'Outline',
        starterTasks: ['Clarify angle and key takeaways', 'Sketch section headings'],
      },
      {
        title: 'First draft',
        starterTasks: ['Write complete rough draft without editing'],
      },
      {
        title: 'Revision',
        starterTasks: ['Tighten opening, transitions, and examples'],
      },
      {
        title: 'Submit',
        starterTasks: ['Proofread and submit or publish article'],
      },
    ],
  },
  {
    id: 'writing_talk',
    kind: 'writing',
    label: 'Talk / Sermon',
    description: 'Theme & outline, research, draft, rehearsal, and delivery.',
    writingType: 'sermon_talk',
    defaultTargetWordCount: 2500,
    milestones: [
      {
        title: 'Outline',
        starterTasks: ['Choose central theme and 3 main points'],
      },
      {
        title: 'First draft',
        starterTasks: ['Write talk script and illustrations'],
      },
      {
        title: 'Rehearsal',
        starterTasks: ['Practice full delivery and check timing'],
      },
      {
        title: 'Deliver',
        starterTasks: ['Finalize speaking notes and slides'],
      },
    ],
  },
  {
    id: 'learning_course',
    kind: 'learning',
    label: 'Course',
    description: 'Modules 1–4 plus a final capstone project.',
    learningType: 'course',
    milestones: [
      {
        title: 'Module 1: Foundations',
        starterTasks: ['Complete Module 1 lessons', 'Summarize key concepts'],
      },
      {
        title: 'Module 2: Core Practice',
        starterTasks: ['Complete Module 2 lessons and exercises'],
      },
      {
        title: 'Module 3: Applied Techniques',
        starterTasks: ['Complete Module 3 lessons and practice drills'],
      },
      {
        title: 'Module 4: Deep Dive',
        starterTasks: ['Finish Module 4 lessons and review notes'],
      },
      {
        title: 'Final Project',
        starterTasks: ['Build and review final course project'],
      },
    ],
  },
  {
    id: 'learning_book',
    kind: 'learning',
    label: 'Book Study',
    description: 'Read through chapters/sections and write a personal summary.',
    learningType: 'book',
    milestones: [
      {
        title: 'Part 1: Early Chapters',
        starterTasks: ['Read opening chapters and highlight key ideas'],
      },
      {
        title: 'Part 2: Core Chapters',
        starterTasks: ['Read middle chapters and capture examples'],
      },
      {
        title: 'Part 3: Final Chapters',
        starterTasks: ['Finish remaining chapters'],
      },
      {
        title: 'Summary & Takeaways',
        starterTasks: ['Write 1-page book summary and 3 action takeaways'],
      },
    ],
  },
];
