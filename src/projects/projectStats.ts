import { Area, Task } from '../types/planner';
import {
  DEFAULT_PROJECT_STALL_DAYS,
  Project,
  ProjectMode,
  StudyLog,
  WordLog,
} from './types';

// ============================================================================
// Pure DST-safe Calendar Helpers (UTC date math on YYYY-MM-DD strings)
// ============================================================================

export function parseYmdToUtc(ymd: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function formatUtcToYmd(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const dt = parseYmdToUtc(ymd);
  if (!dt) return ymd;
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatUtcToYmd(dt);
}

export function diffCalendarDaysYmd(startYmd: string, endYmd: string): number {
  const a = parseYmdToUtc(startYmd);
  const b = parseYmdToUtc(endYmd);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
}

export function getMonthKey(ymd: string): string {
  return ymd.slice(0, 7); // YYYY-MM
}

export function getMondayOfWeekYmd(ymd: string): string {
  const dt = parseYmdToUtc(ymd);
  if (!dt) return ymd;
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMon);
  return formatUtcToYmd(dt);
}

export function getSundayOfWeekYmd(mondayYmd: string): string {
  return addDaysYmd(mondayYmd, 6);
}

export function formatLocalDateToYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ============================================================================
// Area Mode Detection (Writing vs Learning)
// ============================================================================

export function detectAreaProjectMode(area: Pick<Area, 'name' | 'icon'>): ProjectMode {
  const name = area.name.toLowerCase();
  if (
    name.includes('learn') ||
    name.includes('study') ||
    name.includes('course') ||
    name.includes('read') ||
    name.includes('cert') ||
    name.includes('skill') ||
    area.icon === 'BookOpen'
  ) {
    if (!name.includes('writ')) {
      return 'learning';
    }
  }
  return 'writing';
}

// ============================================================================
// Writing / Study Streak Calculation (Honoring Rest Days & Month Boundaries)
// ============================================================================

export interface StreakResult {
  currentStreak: number;
  bestStreak: number;
  isRestDayToday: boolean;
  wroteToday: boolean;
}

/**
 * Computes consecutive active days written (or studied).
 * - Rest days NEVER break a streak, and rest days do NOT increment the count of active days.
 * - If today has no activity yet (and is not a rest day), the current streak remains alive
 *   if yesterday (skipping any intervening rest days) was an active day.
 * - Crosses month, year, and leap-year boundaries cleanly using UTC calendar arithmetic.
 */
export function calculateStreak(
  activeDatesYmd: string[],
  restDaysYmd: string[],
  todayYmd: string
): StreakResult {
  const activeSet = new Set(
    activeDatesYmd.filter((d) => Boolean(parseYmdToUtc(d)) && d <= todayYmd)
  );
  const restSet = new Set(restDaysYmd.filter((d) => Boolean(parseYmdToUtc(d))));

  const wroteToday = activeSet.has(todayYmd);
  const isRestDayToday = restSet.has(todayYmd);

  // 1. Current streak: walk backward from today (or yesterday if today hasn't been logged yet)
  let currentStreak = 0;
  let cursor = todayYmd;

  if (!wroteToday && !isRestDayToday) {
    // Grace window for today: check starting from yesterday
    cursor = addDaysYmd(todayYmd, -1);
  }

  // Guard loop to 3650 days (10 years) max
  for (let steps = 0; steps < 3650; steps++) {
    if (activeSet.has(cursor)) {
      currentStreak += 1;
      cursor = addDaysYmd(cursor, -1);
    } else if (restSet.has(cursor)) {
      // Rest day bridges the gap without adding to active day count
      cursor = addDaysYmd(cursor, -1);
    } else {
      break;
    }
  }

  // 2. Best streak across all recorded history
  const sortedActive = Array.from(activeSet).sort();
  let bestStreak = 0;
  if (sortedActive.length > 0) {
    let run = 1;
    bestStreak = 1;
    for (let i = 1; i < sortedActive.length; i++) {
      const prev = sortedActive[i - 1];
      const curr = sortedActive[i];
      const gap = diffCalendarDaysYmd(prev, curr);
      if (gap === 1) {
        run += 1;
      } else if (gap > 1) {
        // Check if every day strictly between prev and curr is a rest day
        let allRestBetween = true;
        for (let d = 1; d < gap; d++) {
          if (!restSet.has(addDaysYmd(prev, d))) {
            allRestBetween = false;
            break;
          }
        }
        run = allRestBetween ? run + 1 : 1;
      }
      if (run > bestStreak) bestStreak = run;
    }
  }

  return {
    currentStreak,
    bestStreak,
    isRestDayToday,
    wroteToday,
  };
}

// ============================================================================
// Project Progress, Chapter Word Totals & Milestone Completion
// ============================================================================

export function getEffectiveProjectWordCount(project: Project): number {
  if (
    project.kind === 'writing' &&
    project.writingType === 'book' &&
    project.chapters.length > 0
  ) {
    return project.chapters.reduce(
      (sum, ch) => sum + Math.max(0, Math.floor(Number(ch.wordCount) || 0)),
      0
    );
  }
  return Math.max(0, Math.floor(Number(project.currentWordCount) || 0));
}

export interface MilestoneProgressInfo {
  totalTasks: number;
  doneTasks: number;
  percent: number;
}

export function getMilestoneTaskProgress(
  milestoneId: string,
  milestoneStatus: Project['milestones'][number]['status'],
  projectTasks: Task[]
): MilestoneProgressInfo {
  const linked = projectTasks.filter((t) => t.milestoneId === milestoneId);
  const totalTasks = linked.length;
  const doneTasks = linked.filter((t) => t.status === 'done').length;
  if (milestoneStatus === 'done') {
    return { totalTasks, doneTasks, percent: 100 };
  }
  if (totalTasks === 0) {
    return {
      totalTasks: 0,
      doneTasks: 0,
      percent: milestoneStatus === 'in_progress' ? 50 : 0,
    };
  }
  return {
    totalTasks,
    doneTasks,
    percent: Math.round((doneTasks / totalTasks) * 100),
  };
}

export interface ProjectProgressSummary {
  percent: number;
  label: string;
  currentWords: number;
  targetWords: number;
  doneMilestones: number;
  totalMilestones: number;
}

export function computeProjectProgress(
  project: Project,
  tasks: Task[]
): ProjectProgressSummary {
  const projectTasks = tasks.filter(
    (t) => t.projectId === project.id && t.parentId === null
  );
  const totalMilestones = project.milestones.length;
  const doneMilestones = project.milestones.filter(
    (m) => m.status === 'done'
  ).length;
  const currentWords = getEffectiveProjectWordCount(project);
  const targetWords = Math.max(0, Math.floor(Number(project.targetWordCount) || 0));

  if (project.status === 'done') {
    return {
      percent: 100,
      label:
        project.kind === 'writing' && targetWords > 0
          ? `${currentWords.toLocaleString()} / ${targetWords.toLocaleString()} words`
          : 'Complete',
      currentWords,
      targetWords,
      doneMilestones,
      totalMilestones,
    };
  }

  if (project.kind === 'writing') {
    if (targetWords > 0) {
      const pct = Math.min(100, Math.round((currentWords / targetWords) * 100));
      return {
        percent: pct,
        label: `${currentWords.toLocaleString()} / ${targetWords.toLocaleString()} words`,
        currentWords,
        targetWords,
        doneMilestones,
        totalMilestones,
      };
    }
    if (totalMilestones > 0) {
      const avg =
        project.milestones.reduce(
          (sum, m) =>
            sum + getMilestoneTaskProgress(m.id, m.status, projectTasks).percent,
          0
        ) / totalMilestones;
      return {
        percent: Math.round(avg),
        label: `${doneMilestones}/${totalMilestones} milestones`,
        currentWords,
        targetWords,
        doneMilestones,
        totalMilestones,
      };
    }
    return {
      percent: 0,
      label:
        currentWords > 0
          ? `${currentWords.toLocaleString()} words`
          : 'No word target set',
      currentWords,
      targetWords,
      doneMilestones,
      totalMilestones,
    };
  }

  // Learning project
  if (project.completionMode === 'manual') {
    const manualPct = Math.min(
      100,
      Math.max(0, Math.round(Number(project.manualCompletionPercent) || 0))
    );
    return {
      percent: manualPct,
      label: `${manualPct}% complete`,
      currentWords: 0,
      targetWords: 0,
      doneMilestones,
      totalMilestones,
    };
  }

  if (totalMilestones > 0) {
    const avg =
      project.milestones.reduce(
        (sum, m) =>
          sum + getMilestoneTaskProgress(m.id, m.status, projectTasks).percent,
        0
      ) / totalMilestones;
    const pct = Math.round(avg);
    return {
      percent: pct,
      label: `${doneMilestones}/${totalMilestones} milestones`,
      currentWords: 0,
      targetWords: 0,
      doneMilestones,
      totalMilestones,
    };
  }

  if (projectTasks.length > 0) {
    const done = projectTasks.filter((t) => t.status === 'done').length;
    const pct = Math.round((done / projectTasks.length) * 100);
    return {
      percent: pct,
      label: `${done}/${projectTasks.length} tasks`,
      currentWords: 0,
      targetWords: 0,
      doneMilestones,
      totalMilestones,
    };
  }

  return {
    percent: 0,
    label: '0% complete',
    currentWords: 0,
    targetWords: 0,
    doneMilestones,
    totalMilestones,
  };
}

// ============================================================================
// Stall Detection & Next Action
// ============================================================================

export function getDaysSinceLastCompletedTask(
  project: Project,
  tasks: Task[],
  todayYmd: string
): number | null {
  const completedProjectTasks = tasks.filter(
    (t) => t.projectId === project.id && t.status === 'done' && t.completedAt
  );

  if (completedProjectTasks.length > 0) {
    let latestYmd = '';
    for (const t of completedProjectTasks) {
      if (!t.completedAt) continue;
      const ymd = formatLocalDateToYmd(t.completedAt);
      if (!latestYmd || ymd > latestYmd) {
        latestYmd = ymd;
      }
    }
    if (latestYmd) {
      return Math.max(0, diffCalendarDaysYmd(latestYmd, todayYmd));
    }
  }

  // Fallback to project startDate or createdAt if no task has ever been completed
  const originYmd =
    project.startDate ||
    (project.createdAt ? formatLocalDateToYmd(project.createdAt) : null);
  if (!originYmd) return null;
  return Math.max(0, diffCalendarDaysYmd(originYmd, todayYmd));
}

export function isProjectStalled(
  project: Project,
  tasks: Task[],
  todayYmd: string,
  stallDays: number = DEFAULT_PROJECT_STALL_DAYS
): boolean {
  if (project.archived) return false;
  if (project.status === 'done' || project.status === 'paused' || project.status === 'idea') {
    return false;
  }
  const days = getDaysSinceLastCompletedTask(project, tasks, todayYmd);
  if (days === null) return false;
  return days >= Math.max(1, stallDays);
}

export function getNextOpenTaskForProject(
  projectId: string,
  tasks: Task[]
): Task | null {
  const open = tasks.filter(
    (t) =>
      t.projectId === projectId &&
      t.parentId === null &&
      t.status === 'open'
  );
  if (open.length === 0) return null;
  open.sort((a, b) => {
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    return a.position - b.position;
  });
  return open[0];
}

export function getEffectiveNextAction(
  project: Project,
  tasks: Task[]
): { text: string; task: Task | null; isExplicit: boolean } {
  const explicit = project.nextAction.trim();
  const nextTask = getNextOpenTaskForProject(project.id, tasks);
  if (explicit) {
    const matchingTask =
      tasks.find(
        (t) =>
          t.projectId === project.id &&
          t.status === 'open' &&
          t.title.trim().toLowerCase() === explicit.toLowerCase()
      ) ?? null;
    return { text: explicit, task: matchingTask, isExplicit: true };
  }
  if (nextTask) {
    return { text: nextTask.title, task: nextTask, isExplicit: false };
  }
  return { text: '', task: null, isExplicit: false };
}

// ============================================================================
// Writing Finish-Date Estimation & Unreachable Target Detection
// ============================================================================

export interface FinishDateEstimate {
  currentWords: number;
  targetWords: number;
  remainingWords: number;
  recentDailyAvg: number; // average words per calendar day over recent window
  estimatedDaysRemaining: number | null;
  estimatedFinishDate: string | null; // YYYY-MM-DD
  isTargetReached: boolean;
  isUnreachable: boolean;
  note: string | null;
}

/**
 * Estimates a writing project's finish date based on the recent 14-day writing average
 * (falling back to 30-day average if 14-day window has no logs).
 */
export function estimateWritingFinishDate(
  project: Project,
  wordLogs: WordLog[],
  todayYmd: string
): FinishDateEstimate {
  const currentWords = getEffectiveProjectWordCount(project);
  const targetWords = Math.max(0, Math.floor(Number(project.targetWordCount) || 0));
  const remainingWords = Math.max(0, targetWords - currentWords);

  if (targetWords <= 0) {
    return {
      currentWords,
      targetWords: 0,
      remainingWords: 0,
      recentDailyAvg: 0,
      estimatedDaysRemaining: null,
      estimatedFinishDate: null,
      isTargetReached: false,
      isUnreachable: false,
      note: null,
    };
  }

  if (remainingWords === 0) {
    return {
      currentWords,
      targetWords,
      remainingWords: 0,
      recentDailyAvg: 0,
      estimatedDaysRemaining: 0,
      estimatedFinishDate: todayYmd,
      isTargetReached: true,
      isUnreachable: false,
      note: 'Word count goal reached.',
    };
  }

  const projectLogs = wordLogs.filter(
    (l) => l.projectId === project.id && l.date <= todayYmd && l.words > 0
  );

  const window14Start = addDaysYmd(todayYmd, -13);
  const window30Start = addDaysYmd(todayYmd, -29);

  const words14 = projectLogs
    .filter((l) => l.date >= window14Start)
    .reduce((sum, l) => sum + l.words, 0);
  const words30 = projectLogs
    .filter((l) => l.date >= window30Start)
    .reduce((sum, l) => sum + l.words, 0);

  let recentDailyAvg = 0;
  if (words14 > 0) {
    recentDailyAvg = Math.round(words14 / 14);
  } else if (words30 > 0) {
    recentDailyAvg = Math.round(words30 / 30);
  }

  if (recentDailyAvg <= 0) {
    const daysToTarget = project.targetDate
      ? diffCalendarDaysYmd(todayYmd, project.targetDate)
      : null;
    const isUnreachable =
      daysToTarget !== null && daysToTarget <= 7 && remainingWords > 0;
    return {
      currentWords,
      targetWords,
      remainingWords,
      recentDailyAvg: 0,
      estimatedDaysRemaining: null,
      estimatedFinishDate: null,
      isTargetReached: false,
      isUnreachable,
      note: isUnreachable
        ? 'Target date is very close with no recent words logged — consider adjusting your target date or daily pace.'
        : 'Log writing sessions to estimate your finish date.',
    };
  }

  const estimatedDaysRemaining = Math.ceil(remainingWords / recentDailyAvg);
  const estimatedFinishDate = addDaysYmd(todayYmd, estimatedDaysRemaining);

  let isUnreachable = false;
  let note: string | null = null;

  if (project.targetDate) {
    const daysUntilTarget = diffCalendarDaysYmd(todayYmd, project.targetDate);
    if (daysUntilTarget <= 0) {
      isUnreachable = true;
      note = `Target date (${project.targetDate}) has passed with ${remainingWords.toLocaleString()} words remaining.`;
    } else if (estimatedFinishDate > project.targetDate) {
      isUnreachable = true;
      const neededPerDay = Math.ceil(remainingWords / daysUntilTarget);
      note = `At ${recentDailyAvg.toLocaleString()} words/day, finish is ~${estimatedFinishDate}. Reaching ${project.targetDate} requires ~${neededPerDay.toLocaleString()} words/day.`;
    }
  }

  return {
    currentWords,
    targetWords,
    remainingWords,
    recentDailyAvg,
    estimatedDaysRemaining,
    estimatedFinishDate,
    isTargetReached: false,
    isUnreachable,
    note,
  };
}

// ============================================================================
// Chart Series Builders (30-Day Words & 6-Month Summary)
// ============================================================================

export interface DailyWordPoint {
  date: string; // YYYY-MM-DD
  shortLabel: string; // e.g., "May 4"
  words: number;
  cumulative: number;
  isRestDay: boolean;
}

export function buildLast30DaysWordSeries(
  wordLogs: WordLog[],
  todayYmd: string,
  restDays: string[],
  options?: {
    areaId?: string;
    projectId?: string;
    baselineWordCount?: number;
  }
): DailyWordPoint[] {
  const startYmd = addDaysYmd(todayYmd, -29);
  const restSet = new Set(restDays);

  const filtered = wordLogs.filter((l) => {
    if (options?.projectId && l.projectId !== options.projectId) return false;
    if (options?.areaId && l.areaId !== options.areaId) return false;
    return l.date <= todayYmd;
  });

  const byDate = new Map<string, number>();
  let priorWords = 0;
  for (const log of filtered) {
    if (log.date < startYmd) {
      priorWords += log.words;
    } else {
      byDate.set(log.date, (byDate.get(log.date) || 0) + log.words);
    }
  }

  // If project has a baseline currentWordCount larger than sum of all logs, anchor ending cumulative to it
  const windowTotal = Array.from(byDate.values()).reduce((a, b) => a + b, 0);
  let running = priorWords;
  if (
    options?.baselineWordCount !== undefined &&
    options.baselineWordCount > priorWords + windowTotal
  ) {
    running = options.baselineWordCount - windowTotal;
  }

  const points: DailyWordPoint[] = [];
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  for (let i = 0; i < 30; i++) {
    const d = addDaysYmd(startYmd, i);
    const words = byDate.get(d) || 0;
    running += words;
    const dt = parseYmdToUtc(d);
    const shortLabel = dt
      ? `${monthNames[dt.getUTCMonth()]} ${dt.getUTCDate()}`
      : d.slice(5);
    points.push({
      date: d,
      shortLabel,
      words,
      cumulative: running,
      isRestDay: restSet.has(d),
    });
  }

  return points;
}

export interface MonthlySummaryPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g., "Nov"
  value: number; // words or minutes
  activeDays: number;
}

export function buildLast6MonthsSummary(
  mode: ProjectMode,
  wordLogs: WordLog[],
  studyLogs: StudyLog[],
  areaId: string,
  todayYmd: string
): MonthlySummaryPoint[] {
  const dt = parseYmdToUtc(todayYmd);
  const baseYear = dt ? dt.getUTCFullYear() : new Date().getFullYear();
  const baseMonth = dt ? dt.getUTCMonth() : new Date().getMonth();
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  const months: { monthKey: string; label: string }[] = [];
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(baseYear, baseMonth - offset, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    months.push({
      monthKey: `${y}-${String(m + 1).padStart(2, '0')}`,
      label: monthNames[m],
    });
  }

  const valueMap = new Map<string, number>();
  const daysMap = new Map<string, Set<string>>();

  if (mode === 'writing') {
    for (const log of wordLogs) {
      if (log.areaId !== areaId) continue;
      const mk = getMonthKey(log.date);
      valueMap.set(mk, (valueMap.get(mk) || 0) + log.words);
      if (log.words > 0) {
        if (!daysMap.has(mk)) daysMap.set(mk, new Set());
        daysMap.get(mk)!.add(log.date);
      }
    }
  } else {
    for (const log of studyLogs) {
      if (log.areaId !== areaId) continue;
      const mk = getMonthKey(log.date);
      valueMap.set(mk, (valueMap.get(mk) || 0) + log.minutes);
      if (log.minutes > 0) {
        if (!daysMap.has(mk)) daysMap.set(mk, new Set());
        daysMap.get(mk)!.add(log.date);
      }
    }
  }

  return months.map((m) => ({
    monthKey: m.monthKey,
    label: m.label,
    value: valueMap.get(m.monthKey) || 0,
    activeDays: daysMap.get(m.monthKey)?.size || 0,
  }));
}

// ============================================================================
// Weekly Goal Summaries (Today view, Progress tab & Weekly Review)
// ============================================================================

export interface WeeklyGoalStatus {
  logged: number;
  goal: number;
  percent: number;
  met: boolean;
  activeDays: number;
  restDaysCount: number;
}

export function getWeeklyWritingGoalStatus(
  wordLogs: WordLog[],
  dailyWordGoal: number,
  restDays: string[],
  weekStartYmd: string,
  weekEndYmd: string,
  areaId?: string
): WeeklyGoalStatus {
  const restSet = new Set(restDays);
  let restDaysCount = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDaysYmd(weekStartYmd, i);
    if (d > weekEndYmd) break;
    if (restSet.has(d)) restDaysCount += 1;
  }

  const targetDays = Math.max(1, 7 - restDaysCount);
  const goal = Math.max(10, dailyWordGoal) * targetDays;

  const matching = wordLogs.filter(
    (l) =>
      (!areaId || l.areaId === areaId) &&
      l.date >= weekStartYmd &&
      l.date <= weekEndYmd
  );
  const logged = matching.reduce((sum, l) => sum + l.words, 0);
  const activeDays = new Set(matching.filter((l) => l.words > 0).map((l) => l.date))
    .size;
  const percent = goal > 0 ? Math.min(100, Math.round((logged / goal) * 100)) : 0;

  return {
    logged,
    goal,
    percent,
    met: logged >= goal,
    activeDays,
    restDaysCount,
  };
}

export function getWeeklyStudyGoalStatus(
  studyLogs: StudyLog[],
  weeklyGoalMinutes: number,
  weekStartYmd: string,
  weekEndYmd: string,
  areaId?: string
): WeeklyGoalStatus {
  const goal = Math.max(15, weeklyGoalMinutes);
  const matching = studyLogs.filter(
    (l) =>
      (!areaId || l.areaId === areaId) &&
      l.date >= weekStartYmd &&
      l.date <= weekEndYmd
  );
  const logged = matching.reduce((sum, l) => sum + l.minutes, 0);
  const activeDays = new Set(
    matching.filter((l) => l.minutes > 0).map((l) => l.date)
  ).size;
  const percent = goal > 0 ? Math.min(100, Math.round((logged / goal) * 100)) : 0;

  return {
    logged,
    goal,
    percent,
    met: logged >= goal,
    activeDays,
    restDaysCount: 0,
  };
}

export function formatMinutesCompact(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
}
