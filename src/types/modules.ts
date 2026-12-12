export type WeeklyReviewStatus = 'in-progress' | 'complete';

export type WeeklyReviewStepId =
  | 'look_back'
  | 'clear_misses'
  | 'process_inbox'
  | 'check_areas'
  | 'look_ahead'
  | 'choose_priorities'
  | 'reflect'
  | 'finish';

export const WEEKLY_REVIEW_STEP_ORDER: WeeklyReviewStepId[] = [
  'look_back',
  'clear_misses',
  'process_inbox',
  'check_areas',
  'look_ahead',
  'choose_priorities',
  'reflect',
  'finish',
];

export interface WeeklyReviewAreaStat {
  areaId: string | null;
  areaName: string;
  color: string;
  count: number;
}

export interface WeeklyReviewStatsSnapshot {
  tasksCompletedTotal: number;
  completedByArea: WeeklyReviewAreaStat[];
  eventsAttendedCount: number;
  missesCount: number;
  missesClearedCount: number;
  inboxRemainingCount: number;
  inboxClearedCount: number;
  overloadedDaysCount: number;
  stalledProjectsCount: number;
}

export interface WeeklyReviewPrioritySnapshot {
  id: string;
  title: string;
  areaName: string | null;
  dueDate: string | null;
}

export interface WeeklyReviewReflections {
  wentWell: string;
  didntGoWell: string;
  nextWeekFocus: string;
}

export interface WeeklyReview {
  id: string;
  ownerId: string;
  weekStart: string; // YYYY-MM-DD (Monday of that week)
  status: WeeklyReviewStatus;
  currentStep: number; // 0..7
  completedSteps: WeeklyReviewStepId[];
  stats: WeeklyReviewStatsSnapshot;
  priorities: string[]; // up to 3 task IDs chosen for next week
  prioritySnapshots: WeeklyReviewPrioritySnapshot[];
  reflections: WeeklyReviewReflections;
  areaNotes: Record<string, string>;
  completedAt: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface SaveWeeklyReviewInput {
  weekStart: string;
  status: WeeklyReviewStatus;
  currentStep: number;
  completedSteps: WeeklyReviewStepId[];
  stats: WeeklyReviewStatsSnapshot;
  priorities: string[];
  prioritySnapshots: WeeklyReviewPrioritySnapshot[];
  reflections: WeeklyReviewReflections;
  areaNotes: Record<string, string>;
  markComplete?: boolean;
}

export type ProjectKind = 'writing' | 'learning' | 'general';

export type ProjectStage =
  | 'idea'
  | 'outline'
  | 'drafting'
  | 'editing'
  | 'completed'
  | 'paused';

export interface ProjectMilestone {
  id: string;
  title: string;
  done: boolean;
}

export interface WorkspaceProject {
  id: string;
  ownerId: string;
  areaId: string;
  kind: ProjectKind;
  title: string;
  summary: string;
  stage: ProjectStage;
  targetDate: string | null; // YYYY-MM-DD
  metricLabel: string;
  metricCurrent: number;
  metricTarget: number;
  milestones: ProjectMilestone[];
  notes: string;
  archived: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateProjectInput {
  areaId: string;
  kind: ProjectKind;
  title: string;
  summary?: string;
  stage?: ProjectStage;
  targetDate?: string | null;
  metricLabel?: string;
  metricCurrent?: number;
  metricTarget?: number;
  milestones?: ProjectMilestone[];
  notes?: string;
}

export interface UpdateProjectInput {
  kind?: ProjectKind;
  title?: string;
  summary?: string;
  stage?: ProjectStage;
  targetDate?: string | null;
  metricLabel?: string;
  metricCurrent?: number;
  metricTarget?: number;
  milestones?: ProjectMilestone[];
  notes?: string;
  archived?: boolean;
}

export type CoachingClientStatus = 'active' | 'paused' | 'completed';

export interface CoachingClient {
  id: string;
  ownerId: string;
  areaId: string;
  name: string;
  roleOrFocus: string;
  status: CoachingClientStatus;
  cadence: string;
  nextSessionDate: string | null; // YYYY-MM-DD
  goals: string;
  notes: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateCoachingClientInput {
  areaId: string;
  name: string;
  roleOrFocus?: string;
  status?: CoachingClientStatus;
  cadence?: string;
  nextSessionDate?: string | null;
  goals?: string;
  notes?: string;
}

export interface UpdateCoachingClientInput {
  name?: string;
  roleOrFocus?: string;
  status?: CoachingClientStatus;
  cadence?: string;
  nextSessionDate?: string | null;
  goals?: string;
  notes?: string;
}

export interface CoachingActionItem {
  id: string;
  text: string;
  done: boolean;
  linkedTaskId: string | null;
}

export interface CoachingSession {
  id: string;
  ownerId: string;
  areaId: string;
  clientId: string;
  sessionDate: string; // YYYY-MM-DD
  summary: string;
  wins: string;
  actionItems: CoachingActionItem[];
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateCoachingSessionInput {
  areaId: string;
  clientId: string;
  sessionDate: string;
  summary: string;
  wins?: string;
  actionItems?: CoachingActionItem[];
}

export interface UpdateCoachingSessionInput {
  sessionDate?: string;
  summary?: string;
  wins?: string;
  actionItems?: CoachingActionItem[];
}

export type FitnessCategory =
  | 'strength'
  | 'cardio'
  | 'mobility'
  | 'sport'
  | 'walk'
  | 'other';

export type FitnessIntensity = 'easy' | 'moderate' | 'hard';

export interface FitnessExercise {
  id: string;
  name: string;
  sets: string;
  reps: string;
  weight: string;
}

export interface FitnessLog {
  id: string;
  ownerId: string;
  areaId: string;
  logDate: string; // YYYY-MM-DD
  category: FitnessCategory;
  title: string;
  durationMinutes: number;
  intensity: FitnessIntensity;
  exercises: FitnessExercise[];
  notes: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateFitnessLogInput {
  areaId: string;
  logDate: string;
  category: FitnessCategory;
  title: string;
  durationMinutes: number;
  intensity: FitnessIntensity;
  exercises?: FitnessExercise[];
  notes?: string;
}

export interface UpdateFitnessLogInput {
  logDate?: string;
  category?: FitnessCategory;
  title?: string;
  durationMinutes?: number;
  intensity?: FitnessIntensity;
  exercises?: FitnessExercise[];
  notes?: string;
}

export type FitnessGoalUnit = 'workouts' | 'minutes' | 'sessions';

export interface FitnessGoal {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  targetPerWeek: number;
  unit: FitnessGoalUnit;
  active: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateFitnessGoalInput {
  areaId: string;
  title: string;
  targetPerWeek: number;
  unit: FitnessGoalUnit;
}

export interface UpdateFitnessGoalInput {
  title?: string;
  targetPerWeek?: number;
  unit?: FitnessGoalUnit;
  active?: boolean;
}

export const PROJECT_STAGES: {
  id: ProjectStage;
  writingLabel: string;
  learningLabel: string;
  generalLabel: string;
}[] = [
  { id: 'idea', writingLabel: 'Idea', learningLabel: 'Planned', generalLabel: 'Idea' },
  { id: 'outline', writingLabel: 'Outline', learningLabel: 'Exploring', generalLabel: 'Planning' },
  { id: 'drafting', writingLabel: 'Drafting', learningLabel: 'Studying', generalLabel: 'In Progress' },
  { id: 'editing', writingLabel: 'Editing', learningLabel: 'Practicing', generalLabel: 'Refining' },
  { id: 'completed', writingLabel: 'Completed', learningLabel: 'Completed', generalLabel: 'Completed' },
  { id: 'paused', writingLabel: 'Paused', learningLabel: 'Paused', generalLabel: 'Paused' },
];

export function getProjectStageLabel(stage: ProjectStage, kind: ProjectKind): string {
  const match = PROJECT_STAGES.find((s) => s.id === stage);
  if (!match) return stage;
  if (kind === 'writing') return match.writingLabel;
  if (kind === 'learning') return match.learningLabel;
  return match.generalLabel;
}

export const FITNESS_CATEGORIES: { id: FitnessCategory; label: string }[] = [
  { id: 'strength', label: 'Strength' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'mobility', label: 'Mobility' },
  { id: 'sport', label: 'Sport' },
  { id: 'walk', label: 'Walk' },
  { id: 'other', label: 'Other' },
];

export const FITNESS_INTENSITIES: { id: FitnessIntensity; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'hard', label: 'Hard' },
];

export function getMondayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0=Sun, 1=Mon...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addDaysYMD(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatWeekRange(weekStartDate: string): string {
  const weekEndDate = addDaysYMD(weekStartDate, 6);
  const [sy, sm, sd] = weekStartDate.split('-').map(Number);
  const [ey, em, ed] = weekEndDate.split('-').map(Number);
  const startDt = new Date(sy, sm - 1, sd);
  const endDt = new Date(ey, em - 1, ed);
  const startFmt = startDt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  const endFmt = endDt.toLocaleDateString(undefined, {
    month: sm === em ? undefined : 'short',
    day: 'numeric',
  });
  return `${startFmt} – ${endFmt}`;
}
