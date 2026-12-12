import { CalendarEvent } from '../types/calendar';
import {
  WeeklyReview,
  WeeklyReviewAreaStat,
  WorkspaceProject,
} from '../types/modules';
import { Area, Task } from '../types/planner';

export interface WeekBounds {
  weekStart: string; // YYYY-MM-DD (Monday)
  weekEnd: string; // YYYY-MM-DD (Sunday)
  nextWeekStart: string; // YYYY-MM-DD (following Monday)
  nextWeekEnd: string; // YYYY-MM-DD (following Sunday)
  days: string[]; // 7 YYYY-MM-DD strings Mon..Sun
}

export interface CompletedByAreaResult {
  total: number;
  maxCount: number;
  byArea: (WeeklyReviewAreaStat & { barPercent: number })[];
}

export interface AttendedEventSummary {
  id: string;
  title: string;
  dateStr: string;
  allDay: boolean;
  startTimeLabel: string;
  durationHours: number;
}

export interface DayLoadSummary {
  dateStr: string;
  dayShort: string;
  dayFull: string;
  monthDay: string;
  tasks: Task[];
  events: AttendedEventSummary[];
  eventHours: number;
  isOverloaded: boolean;
  overloadReasons: string[];
}

export interface StalledProjectInfo {
  project: WorkspaceProject;
  openTasksCount: number;
  isStalled: boolean;
}

export interface WeeklyTrendPoint {
  weekStart: string;
  weekEnd: string;
  label: string;
  count: number;
}

const WEEKDAY_SHORT_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const DAY_SHORT_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_FULL_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const MONTH_SHORT_NAMES = [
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

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Pure calendar-date addition using UTC date fields so DST transitions
 * (23-hour spring-forward or 25-hour fall-back days) never cause off-by-one shifts.
 */
export function addCalendarDays(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * Returns 0 (Sunday) .. 6 (Saturday) for a YYYY-MM-DD calendar string,
 * independent of host timezone or DST.
 */
export function getWeekdayFromYMD(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Converts a JS Date instant into a YYYY-MM-DD calendar string in the given
 * IANA timezone (or local system timezone if omitted). DST-safe via Intl.
 */
export function getLocalDateStringInTimeZone(
  date: Date,
  timeZone?: string
): string {
  if (!timeZone) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Returns 0 (Sun) .. 6 (Sat) for a Date instant in the given IANA timezone.
 */
export function getLocalWeekdayInTimeZone(
  date: Date,
  timeZone?: string
): number {
  if (!timeZone) {
    return date.getDay();
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
  });
  const short = formatter.format(date);
  return WEEKDAY_SHORT_TO_INDEX[short] ?? 0;
}

/**
 * Formats a timed instant as a compact local time label (e.g. "9:30 AM")
 * in the specified IANA timezone (or local runtime timezone).
 */
export function formatTimeInTimeZone(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', {
    ...(timeZone ? { timeZone } : {}),
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

/**
 * Computes Monday–Sunday week bounds for a reference YYYY-MM-DD calendar date.
 * weekOffset = 0 returns the current week; -1 returns the previous week; +1 returns next week.
 */
export function getWeekBounds(
  referenceDateStr: string,
  weekOffset = 0
): WeekBounds {
  const weekday = getWeekdayFromYMD(referenceDateStr); // 0=Sun, 1=Mon..6=Sat
  const diffToMonday = weekday === 0 ? -6 : 1 - weekday;
  const baseMonday = addCalendarDays(referenceDateStr, diffToMonday);
  const weekStart = addCalendarDays(baseMonday, weekOffset * 7);
  const weekEnd = addCalendarDays(weekStart, 6);
  const nextWeekStart = addCalendarDays(weekStart, 7);
  const nextWeekEnd = addCalendarDays(nextWeekStart, 6);
  const days = Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i));

  return {
    weekStart,
    weekEnd,
    nextWeekStart,
    nextWeekEnd,
    days,
  };
}

/**
 * Computes Monday–Sunday week bounds directly from a Date instant in an IANA timezone.
 */
export function getWeekBoundsFromInstant(
  instant: Date,
  timeZone?: string,
  weekOffset = 0
): WeekBounds {
  const localYmd = getLocalDateStringInTimeZone(instant, timeZone);
  return getWeekBounds(localYmd, weekOffset);
}

/**
 * Formats a YYYY-MM-DD week range like "Mar 9 – 15" or "Mar 30 – Apr 5".
 */
export function formatWeekBoundsLabel(weekStart: string): string {
  const weekEnd = addCalendarDays(weekStart, 6);
  const [, sm, sd] = weekStart.split('-').map(Number);
  const [, em, ed] = weekEnd.split('-').map(Number);
  const startMonth = MONTH_SHORT_NAMES[(sm || 1) - 1] ?? '';
  const endMonth = MONTH_SHORT_NAMES[(em || 1) - 1] ?? '';
  if (sm === em) {
    return `${startMonth} ${sd} – ${ed}`;
  }
  return `${startMonth} ${sd} – ${endMonth} ${ed}`;
}

/**
 * Returns top-level tasks completed within [weekStart, weekEnd] in the specified timezone.
 */
export function getTasksCompletedInWeek(
  tasks: Task[],
  weekStart: string,
  weekEnd: string,
  timeZone?: string
): Task[] {
  return tasks.filter((task) => {
    if (task.parentId !== null) return false;
    if (task.status !== 'done') return false;
    const completedDate = task.completedAt ?? task.updatedAt;
    if (!completedDate) return false;
    const completedYmd = getLocalDateStringInTimeZone(completedDate, timeZone);
    return completedYmd >= weekStart && completedYmd <= weekEnd;
  });
}

/**
 * Groups completed tasks by area with counts and proportional bar percentages.
 */
export function groupCompletedByArea(
  completedTasks: Task[],
  areas: Area[]
): CompletedByAreaResult {
  const areaMap = new Map<string, Area>();
  for (const area of areas) {
    areaMap.set(area.id, area);
  }

  const counts = new Map<string, WeeklyReviewAreaStat>();

  for (const task of completedTasks) {
    const key = task.areaId ?? '__inbox__';
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      const area = task.areaId ? areaMap.get(task.areaId) : undefined;
      counts.set(key, {
        areaId: area ? area.id : null,
        areaName: area ? area.name : 'Inbox / Unassigned',
        color: area ? area.color : '#64748b',
        count: 1,
      });
    }
  }

  const sorted = Array.from(counts.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.areaName.localeCompare(b.areaName);
  });

  const maxCount = sorted.length > 0 ? sorted[0].count : 0;

  return {
    total: completedTasks.length,
    maxCount,
    byArea: sorted.map((item) => ({
      ...item,
      barPercent: maxCount > 0 ? Math.round((item.count / maxCount) * 100) : 0,
    })),
  };
}

/**
 * Computes event duration in hours for a single calendar event (0 for all-day events).
 */
export function getEventDurationHours(event: CalendarEvent): number {
  if (event.allDay) return 0;
  const startMs = Date.parse(event.start);
  const endMs = Date.parse(event.end);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return 0;
  }
  return (endMs - startMs) / (1000 * 60 * 60);
}

/**
 * Checks whether a calendar event occurs on a specific YYYY-MM-DD local day.
 */
export function doesEventOccurOnDay(
  event: CalendarEvent,
  dayYmd: string,
  timeZone?: string
): boolean {
  if (event.status === 'cancelled') return false;
  if (event.allDay) {
    const startYmd = event.start.slice(0, 10);
    // Google Calendar all-day end dates are exclusive (e.g. start=2026-03-10, end=2026-03-11)
    const endYmd = event.end ? event.end.slice(0, 10) : addCalendarDays(startYmd, 1);
    return dayYmd >= startYmd && dayYmd < endYmd;
  }
  const startDate = new Date(event.start);
  if (Number.isNaN(startDate.getTime())) return false;
  const startYmd = getLocalDateStringInTimeZone(startDate, timeZone);
  return startYmd === dayYmd;
}

/**
 * Returns calendar events attended during [weekStart, weekEnd], stripped to summary fields
 * (no description/notes detail) and sorted chronologically.
 */
export function getEventsAttendedInWeek(
  events: CalendarEvent[],
  weekStart: string,
  weekEnd: string,
  timeZone?: string
): AttendedEventSummary[] {
  const result: AttendedEventSummary[] = [];

  for (const event of events) {
    if (event.status === 'cancelled') continue;

    if (event.allDay) {
      const startYmd = event.start.slice(0, 10);
      const endExclusive = event.end
        ? event.end.slice(0, 10)
        : addCalendarDays(startYmd, 1);
      const lastInclusive = addCalendarDays(endExclusive, -1);
      if (lastInclusive >= weekStart && startYmd <= weekEnd) {
        const displayDate = startYmd < weekStart ? weekStart : startYmd;
        result.push({
          id: event.id,
          title: event.title || '(No title)',
          dateStr: displayDate,
          allDay: true,
          startTimeLabel: 'All day',
          durationHours: 0,
        });
      }
    } else {
      const startDate = new Date(event.start);
      if (Number.isNaN(startDate.getTime())) continue;
      const startYmd = getLocalDateStringInTimeZone(startDate, timeZone);
      if (startYmd >= weekStart && startYmd <= weekEnd) {
        result.push({
          id: event.id,
          title: event.title || '(No title)',
          dateStr: startYmd,
          allDay: false,
          startTimeLabel: formatTimeInTimeZone(startDate, timeZone),
          durationHours: getEventDurationHours(event),
        });
      }
    }
  }

  result.sort((a, b) => {
    const dateCmp = a.dateStr.localeCompare(b.dateStr);
    if (dateCmp !== 0) return dateCmp;
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    return a.startTimeLabel.localeCompare(b.startTimeLabel);
  });

  return result;
}

/**
 * Returns open top-level tasks that were due in [weekStart, effectiveEnd] and not completed.
 * - Explicitly excludes 'done' and 'someday' tasks.
 * - Explicitly excludes recurring occurrences whose dueDate is in task.skippedDates.
 * - Optional asOfDate caps the upper bound when reviewing mid-week (e.g., Friday doesn't flag Sunday as missed).
 */
export function getMissedTasksInWeek(
  tasks: Task[],
  weekStart: string,
  weekEnd: string,
  asOfDate?: string
): Task[] {
  const effectiveEnd =
    asOfDate && asOfDate < weekEnd ? asOfDate : weekEnd;

  return tasks
    .filter((task) => {
      if (task.parentId !== null) return false;
      if (task.status !== 'open') return false;
      if (!task.dueDate) return false;
      if (task.dueDate < weekStart || task.dueDate > effectiveEnd) return false;
      if (
        Array.isArray(task.skippedDates) &&
        task.skippedDates.includes(task.dueDate)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const dateCmp = (a.dueDate ?? '').localeCompare(b.dueDate ?? '');
      if (dateCmp !== 0) return dateCmp;
      return a.position - b.position;
    });
}

/**
 * Builds day-by-day workload summaries for the 7 days starting at nextWeekStart (Mon–Sun).
 * A day is flagged as overloaded when it has > 6 open tasks OR > 5 hours of timed events.
 */
export function getNextWeekDayLoad(
  tasks: Task[],
  events: CalendarEvent[],
  nextWeekStart: string,
  timeZone?: string
): DayLoadSummary[] {
  const days = Array.from({ length: 7 }, (_, i) =>
    addCalendarDays(nextWeekStart, i)
  );

  const openTopLevel = tasks.filter(
    (t) => t.parentId === null && t.status === 'open'
  );

  return days.map((dateStr) => {
    const [, m, d] = dateStr.split('-').map(Number);
    const weekday = getWeekdayFromYMD(dateStr);
    const dayTasks = openTopLevel
      .filter((t) => t.dueDate === dateStr)
      .sort((a, b) => {
        if (a.dueTime && b.dueTime) return a.dueTime.localeCompare(b.dueTime);
        if (a.dueTime) return -1;
        if (b.dueTime) return 1;
        return a.position - b.position;
      });

    const dayEvents: AttendedEventSummary[] = [];
    let totalHours = 0;

    for (const event of events) {
      if (!doesEventOccurOnDay(event, dateStr, timeZone)) continue;
      const durationHours = getEventDurationHours(event);
      totalHours += durationHours;
      dayEvents.push({
        id: event.id,
        title: event.title || '(No title)',
        dateStr,
        allDay: event.allDay,
        startTimeLabel: event.allDay
          ? 'All day'
          : formatTimeInTimeZone(new Date(event.start), timeZone),
        durationHours,
      });
    }

    dayEvents.sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return a.startTimeLabel.localeCompare(b.startTimeLabel);
    });

    const roundedHours = Math.round(totalHours * 10) / 10;
    const overloadReasons: string[] = [];
    if (dayTasks.length > 6) {
      overloadReasons.push(`${dayTasks.length} tasks (over 6)`);
    }
    if (totalHours > 5) {
      overloadReasons.push(`${roundedHours}h of events (over 5h)`);
    }

    return {
      dateStr,
      dayShort: DAY_SHORT_NAMES[weekday] ?? '',
      dayFull: DAY_FULL_NAMES[weekday] ?? '',
      monthDay: `${MONTH_SHORT_NAMES[(m || 1) - 1] ?? ''} ${d}`,
      tasks: dayTasks,
      events: dayEvents,
      eventHours: roundedHours,
      isOverloaded: overloadReasons.length > 0,
      overloadReasons,
    };
  });
}

/**
 * Evaluates active (non-archived, non-completed, non-paused) projects in a projects-type area.
 * Marks a project as stalled when no open top-level task in that area references the project
 * (case-insensitive match on project title in task title or notes).
 */
export function getProjectStallStatusForArea(
  areaId: string,
  projects: WorkspaceProject[],
  tasks: Task[]
): StalledProjectInfo[] {
  const areaProjects = projects.filter(
    (p) =>
      p.areaId === areaId &&
      !p.archived &&
      p.stage !== 'completed' &&
      p.stage !== 'paused'
  );

  const areaOpenTasks = tasks.filter(
    (t) => t.parentId === null && t.status === 'open' && t.areaId === areaId
  );

  return areaProjects.map((project) => {
    const needle = project.title.trim().toLowerCase();
    const matchingTasks = needle
      ? areaOpenTasks.filter(
          (t) =>
            t.title.toLowerCase().includes(needle) ||
            t.notes.toLowerCase().includes(needle)
        )
      : [];

    return {
      project,
      openTasksCount: matchingTasks.length,
      isStalled: matchingTasks.length === 0,
    };
  });
}

/**
 * Counts consecutive weeks with a completed review ending at currentWeekStart
 * (or previousWeekStart if currentWeekStart is still in progress / not yet reviewed).
 */
export function computeReviewStreak(
  reviews: Pick<WeeklyReview, 'weekStart' | 'status'>[],
  currentWeekStart: string
): number {
  const completedWeeks = new Set<string>(
    reviews
      .filter((r) => r.status === 'complete' && Boolean(r.weekStart))
      .map((r) => r.weekStart)
  );

  if (completedWeeks.size === 0) return 0;

  let cursor = currentWeekStart;
  if (!completedWeeks.has(cursor)) {
    const prevWeek = addCalendarDays(currentWeekStart, -7);
    if (!completedWeeks.has(prevWeek)) {
      return 0;
    }
    cursor = prevWeek;
  }

  let streak = 0;
  while (completedWeeks.has(cursor)) {
    streak += 1;
    cursor = addCalendarDays(cursor, -7);
  }

  return streak;
}

/**
 * Computes tasks completed per week for the last `weeksCount` weeks (default 8),
 * ordered oldest -> newest ending on `currentWeekStart`.
 */
export function computeWeeklyCompletionTrend(
  tasks: Task[],
  currentWeekStart: string,
  weeksCount = 8,
  timeZone?: string
): WeeklyTrendPoint[] {
  const countByWeek = new Map<string, number>();

  for (const task of tasks) {
    if (task.parentId !== null || task.status !== 'done') continue;
    const completedDate = task.completedAt ?? task.updatedAt;
    if (!completedDate) continue;
    const ymd = getLocalDateStringInTimeZone(completedDate, timeZone);
    const { weekStart } = getWeekBounds(ymd, 0);
    countByWeek.set(weekStart, (countByWeek.get(weekStart) ?? 0) + 1);
  }

  const points: WeeklyTrendPoint[] = [];
  for (let i = weeksCount - 1; i >= 0; i--) {
    const weekStart = addCalendarDays(currentWeekStart, -i * 7);
    const weekEnd = addCalendarDays(weekStart, 6);
    const [, m, d] = weekStart.split('-').map(Number);
    const label = `${MONTH_SHORT_NAMES[(m || 1) - 1] ?? ''} ${d}`;
    points.push({
      weekStart,
      weekEnd,
      label,
      count: countByWeek.get(weekStart) ?? 0,
    });
  }

  return points;
}
