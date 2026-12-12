// ============================================================================
// Church Module — Types, Constants, Bible Book Chapter Counts & URL Builders
// Zero copyrighted Bible text or generated devotional prose. References only.
// ============================================================================

export type PreparationType =
  | 'sermon'
  | 'bible_study'
  | 'sunday_school'
  | 'talk'
  | 'other';

export type PreparationStatus =
  | 'idea'
  | 'researching'
  | 'outlining'
  | 'drafting'
  | 'ready'
  | 'delivered';

export type PreparationReuseDecision = 'use_again' | 'revise' | null;

export interface PrepOutlineItem {
  id: string;
  text: string;
}

export interface Preparation {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  type: PreparationType;
  dateDelivered: string | null; // YYYY-MM-DD
  audience: string;
  scripturePassages: string;
  theme: string;
  status: PreparationStatus;
  notes: string;
  archived: boolean;
  seriesId: string | null;
  seriesWeek: number | null;
  passageContext: string;
  keyPoints: string;
  outlineItems: PrepOutlineItem[];
  illustrations: string;
  application: string;
  closing: string;
  resources: string;
  targetMinutes: number | null;
  lastRehearsalSeconds: number | null;
  rehearsalCount: number;
  deliveryReflections: string;
  deliveryFeedback: string;
  reuseDecision: PreparationReuseDecision;
  reuseNotes: string;
  linkedTaskId: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface ChurchSeriesWeek {
  id: string;
  weekNumber: number;
  date: string | null; // YYYY-MM-DD
  title: string;
  passage: string;
  preparationId: string | null;
}

export interface ChurchSeries {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  description: string;
  startDate: string | null;
  plannedWeeks: ChurchSeriesWeek[];
  archived: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type PrayerCategory =
  | 'family'
  | 'church'
  | 'personal'
  | 'community'
  | 'world';

export type PrayerStatus = 'active' | 'answered' | 'archived';

export interface PrayerRequest {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  details: string;
  personOrGroup: string;
  linkedPersonId: string | null;
  category: PrayerCategory;
  status: PrayerStatus;
  dateAdded: string; // YYYY-MM-DD
  dateAnswered: string | null; // YYYY-MM-DD
  answerNote: string;
  prayedDates: string[]; // YYYY-MM-DD (most recent up to 90)
  lastPrayedDate: string | null; // YYYY-MM-DD
  createdAt: Date | null;
  updatedAt: Date | null;
}

/** Map of JS weekday string ('0'=Sun .. '6'=Sat) to prayer categories focused on that day */
export type PrayerCategoryByDay = Record<string, PrayerCategory[]>;

export type ServiceScheduleMode =
  | 'dates'
  | 'weekly'
  | 'biweekly'
  | 'monthly_nth'
  | 'both';

export interface ServiceRole {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  ministry: string;
  scheduleMode: ServiceScheduleMode;
  specificDates: string[]; // YYYY-MM-DD
  weekday: number | null; // 0=Sun .. 6=Sat
  nthWeeks: number[]; // e.g., [1, 3] for 1st & 3rd Sunday
  startDate: string | null; // YYYY-MM-DD anchor for biweekly
  startTime: string | null; // HH:MM
  contact: string;
  notes: string;
  linkedCalendarEventIds: string[];
  archived: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type RecurringEventCadence = 'weekly' | 'biweekly' | 'monthly';
export type AttendanceStatus = 'attended' | 'missed';

export interface AttendanceLogEntry {
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  note: string;
}

export interface ChurchRecurringEvent {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  cadence: RecurringEventCadence;
  weekday: number; // 0=Sun .. 6=Sat
  startTime: string | null; // HH:MM
  attendanceLog: AttendanceLogEntry[];
  archived: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface ChurchMeetingActionItem {
  id: string;
  title: string;
  dueDate: string | null;
  linkedTaskId: string | null;
  done: boolean;
}

export interface ChurchMeeting {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  groupName: string;
  date: string; // YYYY-MM-DD
  startTime: string | null; // HH:MM
  agenda: string;
  notes: string;
  actionItems: ChurchMeetingActionItem[];
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface DevotionLog {
  id: string;
  ownerId: string;
  areaId: string;
  date: string; // YYYY-MM-DD
  passageRead: string;
  notes: string;
  completed: boolean;
  planId: string | null;
  planDayIndex: number | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type DevotionPlanMode = 'book' | 'custom';

export interface DevotionPlanEntry {
  dayIndex: number; // 1-based
  date: string; // YYYY-MM-DD
  passage: string;
}

export interface DevotionReadingPlan {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  mode: DevotionPlanMode;
  startDate: string; // YYYY-MM-DD
  bookName: string;
  chaptersPerDay: number;
  skipWeekends: boolean;
  entries: DevotionPlanEntry[];
  active: boolean;
  archived: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type BibleAppChoice =
  | 'biblegateway'
  | 'youversion'
  | 'esv'
  | 'blueletterbible'
  | 'custom';

export interface ChurchSettingsPatch {
  churchPrayerCategoryByDay?: PrayerCategoryByDay;
  churchPrayerReminderEnabled?: boolean;
  churchPrayerReminderTime?: string;
  churchPrayerPinRequired?: boolean;
  churchDevotionGraceDays?: number;
  churchDevotionReminderEnabled?: boolean;
  churchDevotionReminderTime?: string;
  churchBibleApp?: BibleAppChoice;
  churchBibleCustomUrlTemplate?: string;
}

// ============================================================================
// Constants & Labels
// ============================================================================

export const PREPARATION_TYPE_LABELS: Record<PreparationType, string> = {
  sermon: 'Sermon',
  bible_study: 'Bible study',
  sunday_school: 'Sunday school lesson',
  talk: 'Talk',
  other: 'Other',
};

export const PREPARATION_STATUS_ORDER: PreparationStatus[] = [
  'idea',
  'researching',
  'outlining',
  'drafting',
  'ready',
  'delivered',
];

export const PREPARATION_STATUS_LABELS: Record<PreparationStatus, string> = {
  idea: 'Idea',
  researching: 'Researching',
  outlining: 'Outlining',
  drafting: 'Drafting',
  ready: 'Ready',
  delivered: 'Delivered',
};

export interface DefaultPrepChecklistStep {
  title: string;
  daysBefore: number;
}

export const DEFAULT_PREP_CHECKLIST_STEPS: DefaultPrepChecklistStep[] = [
  { title: 'Read and study the passage', daysBefore: 14 },
  { title: 'Research', daysBefore: 11 },
  { title: 'Outline', daysBefore: 8 },
  { title: 'Draft', daysBefore: 5 },
  { title: 'Rehearse', daysBefore: 3 },
  { title: 'Prepare slides or handouts', daysBefore: 2 },
  { title: 'Final review', daysBefore: 1 },
];

export const PRAYER_CATEGORY_LIST: PrayerCategory[] = [
  'family',
  'church',
  'personal',
  'community',
  'world',
];

export const PRAYER_CATEGORY_LABELS: Record<PrayerCategory, string> = {
  family: 'Family',
  church: 'Church',
  personal: 'Personal',
  community: 'Community',
  world: 'World',
};

export const DEFAULT_CHURCH_PRAYER_CATEGORY_BY_DAY: PrayerCategoryByDay = {
  '0': ['church'],
  '1': ['family'],
  '2': ['personal'],
  '3': ['church', 'community'],
  '4': ['family', 'personal'],
  '5': ['community'],
  '6': ['world'],
};

export const DEFAULT_CHURCH_PRAYER_REMINDER_TIME = '07:00';
export const DEFAULT_CHURCH_DEVOTION_REMINDER_TIME = '06:30';
export const DEFAULT_CHURCH_DEVOTION_GRACE_DAYS = 1;
export const DEFAULT_CHURCH_BIBLE_APP: BibleAppChoice = 'biblegateway';

export const BIBLE_APP_LABELS: Record<BibleAppChoice, string> = {
  biblegateway: 'BibleGateway',
  youversion: 'YouVersion (Bible.com)',
  esv: 'ESV.org',
  blueletterbible: 'Blue Letter Bible',
  custom: 'Custom URL template',
};

export const WEEKDAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_NAMES_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export interface BibleBookMeta {
  name: string;
  chapters: number;
}

/** Static chapter counts for the 66 books of the Bible (metadata only — no Bible text) */
export const BIBLE_BOOKS: BibleBookMeta[] = [
  { name: 'Genesis', chapters: 50 },
  { name: 'Exodus', chapters: 40 },
  { name: 'Leviticus', chapters: 27 },
  { name: 'Numbers', chapters: 36 },
  { name: 'Deuteronomy', chapters: 34 },
  { name: 'Joshua', chapters: 24 },
  { name: 'Judges', chapters: 21 },
  { name: 'Ruth', chapters: 4 },
  { name: '1 Samuel', chapters: 31 },
  { name: '2 Samuel', chapters: 24 },
  { name: '1 Kings', chapters: 22 },
  { name: '2 Kings', chapters: 25 },
  { name: '1 Chronicles', chapters: 29 },
  { name: '2 Chronicles', chapters: 36 },
  { name: 'Ezra', chapters: 10 },
  { name: 'Nehemiah', chapters: 13 },
  { name: 'Esther', chapters: 10 },
  { name: 'Job', chapters: 42 },
  { name: 'Psalms', chapters: 150 },
  { name: 'Proverbs', chapters: 31 },
  { name: 'Ecclesiastes', chapters: 12 },
  { name: 'Song of Solomon', chapters: 8 },
  { name: 'Isaiah', chapters: 66 },
  { name: 'Jeremiah', chapters: 52 },
  { name: 'Lamentations', chapters: 5 },
  { name: 'Ezekiel', chapters: 48 },
  { name: 'Daniel', chapters: 12 },
  { name: 'Hosea', chapters: 14 },
  { name: 'Joel', chapters: 3 },
  { name: 'Amos', chapters: 9 },
  { name: 'Obadiah', chapters: 1 },
  { name: 'Jonah', chapters: 4 },
  { name: 'Micah', chapters: 7 },
  { name: 'Nahum', chapters: 3 },
  { name: 'Habakkuk', chapters: 3 },
  { name: 'Zephaniah', chapters: 3 },
  { name: 'Haggai', chapters: 2 },
  { name: 'Zechariah', chapters: 14 },
  { name: 'Malachi', chapters: 4 },
  { name: 'Matthew', chapters: 28 },
  { name: 'Mark', chapters: 16 },
  { name: 'Luke', chapters: 24 },
  { name: 'John', chapters: 21 },
  { name: 'Acts', chapters: 28 },
  { name: 'Romans', chapters: 16 },
  { name: '1 Corinthians', chapters: 16 },
  { name: '2 Corinthians', chapters: 13 },
  { name: 'Galatians', chapters: 6 },
  { name: 'Ephesians', chapters: 6 },
  { name: 'Philippians', chapters: 4 },
  { name: 'Colossians', chapters: 4 },
  { name: '1 Thessalonians', chapters: 5 },
  { name: '2 Thessalonians', chapters: 3 },
  { name: '1 Timothy', chapters: 6 },
  { name: '2 Timothy', chapters: 4 },
  { name: 'Titus', chapters: 3 },
  { name: 'Philemon', chapters: 1 },
  { name: 'Hebrews', chapters: 13 },
  { name: 'James', chapters: 5 },
  { name: '1 Peter', chapters: 5 },
  { name: '2 Peter', chapters: 3 },
  { name: '1 John', chapters: 5 },
  { name: '2 John', chapters: 1 },
  { name: '3 John', chapters: 1 },
  { name: 'Jude', chapters: 1 },
  { name: 'Revelation', chapters: 22 },
];
