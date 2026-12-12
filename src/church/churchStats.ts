import {
  BIBLE_BOOKS,
  BibleAppChoice,
  ChurchRecurringEvent,
  DEFAULT_PREP_CHECKLIST_STEPS,
  DefaultPrepChecklistStep,
  DevotionLog,
  DevotionPlanEntry,
  DevotionReadingPlan,
  PrayerCategory,
  PrayerCategoryByDay,
  PrayerRequest,
  Preparation,
  ServiceRole,
} from './types';
import { Task } from '../types/planner';

// ============================================================================
// Pure Local YYYY-MM-DD Date Helpers
// ============================================================================

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseYmdLocal(ymd: string): Date | null {
  const m = YMD_RE.exec(ymd.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const dt = new Date(year, month, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function formatYmdLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const dt = parseYmdLocal(ymd);
  if (!dt) return ymd;
  dt.setDate(dt.getDate() + deltaDays);
  return formatYmdLocal(dt);
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const a = parseYmdLocal(fromYmd);
  const b = parseYmdLocal(toYmd);
  if (!a || !b) return 0;
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

export function getWeekdayFromYmd(ymd: string): number {
  const dt = parseYmdLocal(ymd);
  return dt ? dt.getDay() : 0;
}

export function getNthOfMonthFromYmd(ymd: string): number {
  const dt = parseYmdLocal(ymd);
  if (!dt) return 1;
  return Math.floor((dt.getDate() - 1) / 7) + 1;
}

export function formatShortDateYmd(ymd: string): string {
  const dt = parseYmdLocal(ymd);
  if (!dt) return ymd;
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDurationMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// ============================================================================
// 1. Prep Backward Scheduling & Search & Progress
// ============================================================================

export interface ScheduledPrepStep {
  title: string;
  daysBefore: number;
  dueDate: string | null;
}

/**
 * Schedules prep checklist steps backward from a delivery date.
 * Example: Final review = deliveryDate - 1d, Draft = deliveryDate - 5d.
 * If clampToMinDateYmd is supplied, dates earlier than that floor are clamped
 * up to min(clampToMinDateYmd, deliveryDateYmd) so newly created tasks are not immediately overdue.
 */
export function generateBackwardPrepSchedule(
  deliveryDateYmd: string | null,
  steps: DefaultPrepChecklistStep[] = DEFAULT_PREP_CHECKLIST_STEPS,
  clampToMinDateYmd?: string
): ScheduledPrepStep[] {
  const parsedDelivery = deliveryDateYmd ? parseYmdLocal(deliveryDateYmd) : null;
  if (!parsedDelivery || !deliveryDateYmd) {
    return steps.map((step) => ({
      title: step.title,
      daysBefore: step.daysBefore,
      dueDate: null,
    }));
  }

  return steps.map((step) => {
    const offset = Math.max(0, Math.floor(step.daysBefore));
    let due = addDaysYmd(deliveryDateYmd, -offset);
    if (clampToMinDateYmd && parseYmdLocal(clampToMinDateYmd)) {
      if (due < clampToMinDateYmd) {
        due = clampToMinDateYmd <= deliveryDateYmd ? clampToMinDateYmd : deliveryDateYmd;
      }
    }
    return {
      title: step.title,
      daysBefore: offset,
      dueDate: due,
    };
  });
}

export interface PrepChecklistProgress {
  total: number;
  completed: number;
  percent: number;
  nextStepTitle: string | null;
  subtasks: Task[];
}

export function getPrepChecklistProgress(
  prep: Preparation,
  allTasks: Task[]
): PrepChecklistProgress {
  if (!prep.linkedTaskId) {
    return { total: 0, completed: 0, percent: 0, nextStepTitle: null, subtasks: [] };
  }
  const subtasks = allTasks
    .filter((t) => t.parentId === prep.linkedTaskId)
    .sort((a, b) => a.position - b.position);
  const total = subtasks.length;
  const completed = subtasks.filter((t) => t.status === 'done').length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  const nextOpen = subtasks.find((t) => t.status === 'open');
  return {
    total,
    completed,
    percent,
    nextStepTitle: nextOpen ? nextOpen.title : null,
    subtasks,
  };
}

export function searchPreparations(
  preparations: Preparation[],
  rawQuery: string
): Preparation[] {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return preparations;
  const terms = trimmed.split(/\s+/).filter(Boolean);
  return preparations.filter((prep) => {
    const haystack = [
      prep.title,
      prep.scripturePassages,
      prep.theme,
      prep.audience,
      prep.notes,
      prep.passageContext,
      prep.keyPoints,
      prep.outlineItems.map((o) => o.text).join(' '),
      prep.illustrations,
      prep.application,
      prep.closing,
      prep.resources,
      prep.deliveryReflections,
      prep.deliveryFeedback,
      prep.reuseNotes,
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

// ============================================================================
// 2. Prayer Daily Rotation
// ============================================================================

export interface DailyPrayerFocusResult {
  weekday: number;
  focusCategories: PrayerCategory[];
  todaysFocus: PrayerRequest[];
  usedFallbackRotation: boolean;
  prayedTodayCount: number;
  activeCount: number;
}

/**
 * Rotates active prayer requests through the week using the user's weekday-to-category map.
 * Unprayed requests today are listed first, ordered by least-recently-prayed.
 * If no active request belongs to today's assigned categories, falls back to a deterministic
 * slice of active requests so the user still has a focused set to pray over today.
 */
export function getDailyPrayerFocus(
  requests: PrayerRequest[],
  dateYmd: string,
  categoryByDay: PrayerCategoryByDay
): DailyPrayerFocusResult {
  const weekday = getWeekdayFromYmd(dateYmd);
  const focusCategories = categoryByDay[String(weekday)] || [];
  const active = requests.filter((r) => r.status === 'active');

  const sortForToday = (list: PrayerRequest[]) =>
    [...list].sort((a, b) => {
      const aPrayedToday = a.lastPrayedDate === dateYmd ? 1 : 0;
      const bPrayedToday = b.lastPrayedDate === dateYmd ? 1 : 0;
      if (aPrayedToday !== bPrayedToday) return aPrayedToday - bPrayedToday;
      const aLast = a.lastPrayedDate || '0000-00-00';
      const bLast = b.lastPrayedDate || '0000-00-00';
      if (aLast !== bLast) return aLast.localeCompare(bLast);
      return a.dateAdded.localeCompare(b.dateAdded) || a.title.localeCompare(b.title);
    });

  const matching = active.filter((r) => focusCategories.includes(r.category));

  let todaysFocus: PrayerRequest[];
  let usedFallbackRotation = false;

  if (matching.length > 0) {
    todaysFocus = sortForToday(matching);
  } else if (active.length > 0) {
    usedFallbackRotation = true;
    // Deterministically rotate through active requests across 7 days
    const sortedStable = [...active].sort(
      (a, b) => a.dateAdded.localeCompare(b.dateAdded) || a.id.localeCompare(b.id)
    );
    const rotated = sortedStable.filter((_, idx) => idx % 7 === weekday % Math.min(7, sortedStable.length));
    todaysFocus = sortForToday(rotated.length > 0 ? rotated : sortedStable.slice(0, 3));
  } else {
    todaysFocus = [];
  }

  const prayedTodayCount = todaysFocus.filter(
    (r) => r.lastPrayedDate === dateYmd
  ).length;

  return {
    weekday,
    focusCategories,
    todaysFocus,
    usedFallbackRotation,
    prayedTodayCount,
    activeCount: active.length,
  };
}

// ============================================================================
// 3. Serving Schedule Expansion (Next 8 Weeks) & Attendance Streak
// ============================================================================

export interface UpcomingServingOccurrence {
  roleId: string;
  roleTitle: string;
  ministry: string;
  date: string; // YYYY-MM-DD
  startTime: string | null;
  contact: string;
}

export function expandServiceRoleDates(
  role: ServiceRole,
  fromYmd: string,
  windowDays = 56
): UpcomingServingOccurrence[] {
  if (role.archived) return [];
  const startDt = parseYmdLocal(fromYmd);
  if (!startDt) return [];

  const endYmd = addDaysYmd(fromYmd, windowDays);
  const dateSet = new Set<string>();

  if (role.scheduleMode === 'dates' || role.scheduleMode === 'both') {
    for (const d of role.specificDates) {
      if (parseYmdLocal(d) && d >= fromYmd && d <= endYmd) {
        dateSet.add(d);
      }
    }
  }

  const usesPattern =
    role.scheduleMode === 'weekly' ||
    role.scheduleMode === 'biweekly' ||
    role.scheduleMode === 'monthly_nth' ||
    role.scheduleMode === 'both';

  if (usesPattern && role.weekday !== null && role.weekday >= 0 && role.weekday <= 6) {
    const anchorYmd =
      role.startDate && parseYmdLocal(role.startDate) ? role.startDate : fromYmd;

    for (let offset = 0; offset <= windowDays; offset++) {
      const candidateYmd = addDaysYmd(fromYmd, offset);
      if (getWeekdayFromYmd(candidateYmd) !== role.weekday) continue;

      if (role.scheduleMode === 'weekly') {
        dateSet.add(candidateYmd);
      } else if (role.scheduleMode === 'biweekly') {
        const delta = diffDaysYmd(anchorYmd, candidateYmd);
        if (delta >= 0) {
          const weeksApart = Math.floor(delta / 7);
          if (weeksApart % 2 === 0) {
            dateSet.add(candidateYmd);
          }
        }
      } else if (role.scheduleMode === 'monthly_nth') {
        const nth = getNthOfMonthFromYmd(candidateYmd);
        if (role.nthWeeks.includes(nth)) {
          dateSet.add(candidateYmd);
        }
      } else if (role.scheduleMode === 'both') {
        if (role.nthWeeks.length > 0) {
          const nth = getNthOfMonthFromYmd(candidateYmd);
          if (role.nthWeeks.includes(nth)) {
            dateSet.add(candidateYmd);
          }
        } else {
          dateSet.add(candidateYmd);
        }
      }
    }
  }

  return Array.from(dateSet)
    .sort()
    .map((date) => ({
      roleId: role.id,
      roleTitle: role.title,
      ministry: role.ministry,
      date,
      startTime: role.startTime,
      contact: role.contact,
    }));
}

export function getUpcomingServingSchedule(
  roles: ServiceRole[],
  fromYmd: string,
  windowDays = 56
): UpcomingServingOccurrence[] {
  const all: UpcomingServingOccurrence[] = [];
  for (const role of roles) {
    if (role.archived) continue;
    all.push(...expandServiceRoleDates(role, fromYmd, windowDays));
  }
  return all.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.startTime || '99:99').localeCompare(b.startTime || '99:99') ||
      a.roleTitle.localeCompare(b.roleTitle)
  );
}

export function calculateAttendanceStreak(event: ChurchRecurringEvent): {
  currentStreak: number;
  attendedCount: number;
  totalLogged: number;
} {
  const sorted = [...event.attendanceLog].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  let currentStreak = 0;
  for (const entry of sorted) {
    if (entry.status === 'attended') {
      currentStreak++;
    } else {
      break;
    }
  }
  const attendedCount = sorted.filter((e) => e.status === 'attended').length;
  return {
    currentStreak,
    attendedCount,
    totalLogged: sorted.length,
  };
}

// ============================================================================
// 4. Devotions Reading Plan Generator, Non-Piling Today State & Grace Streak
// ============================================================================

export interface GenerateReadingPlanInput {
  mode: 'book' | 'custom';
  startDate: string; // YYYY-MM-DD (can start any day of the week)
  bookName?: string;
  chaptersPerDay?: number;
  customPassages?: string[];
  skipWeekends?: boolean;
}

/**
 * Generates a daily reading plan storing ONLY passage references and dates.
 * Handles mid-week start dates cleanly and optionally skips Saturday/Sunday.
 */
export function generateReadingPlanEntries(
  input: GenerateReadingPlanInput
): DevotionPlanEntry[] {
  if (!parseYmdLocal(input.startDate)) return [];

  const passages: string[] = [];

  if (input.mode === 'book') {
    const book = BIBLE_BOOKS.find(
      (b) => b.name.toLowerCase() === (input.bookName || '').trim().toLowerCase()
    );
    if (!book) return [];
    const perDay = Math.max(1, Math.min(20, Math.floor(input.chaptersPerDay || 1)));
    for (let ch = 1; ch <= book.chapters; ch += perDay) {
      const endCh = Math.min(book.chapters, ch + perDay - 1);
      passages.push(
        ch === endCh ? `${book.name} ${ch}` : `${book.name} ${ch}-${endCh}`
      );
    }
  } else {
    for (const raw of input.customPassages || []) {
      const clean = raw.trim().slice(0, 200);
      if (clean) passages.push(clean);
      if (passages.length >= 400) break;
    }
  }

  const entries: DevotionPlanEntry[] = [];
  let cursorDate = input.startDate;

  for (let i = 0; i < passages.length; i++) {
    if (input.skipWeekends) {
      while (
        getWeekdayFromYmd(cursorDate) === 0 ||
        getWeekdayFromYmd(cursorDate) === 6
      ) {
        cursorDate = addDaysYmd(cursorDate, 1);
      }
    }
    entries.push({
      dayIndex: i + 1,
      date: cursorDate,
      passage: passages[i],
    });
    cursorDate = addDaysYmd(cursorDate, 1);
  }

  return entries;
}

export interface TodaysReadingPlanState {
  plan: DevotionReadingPlan;
  todayEntry: DevotionPlanEntry | null;
  todayCompleted: boolean;
  missedEntries: DevotionPlanEntry[];
  nextCatchUpEntry: DevotionPlanEntry | null;
  completedCount: number;
  totalCount: number;
  percentComplete: number;
  isFinished: boolean;
}

/**
 * Evaluates today's scheduled reading without piling up missed days.
 * Missed prior days are counted separately and surfaced as an optional "Catch up" entry.
 */
export function getTodaysReadingPlanState(
  plan: DevotionReadingPlan,
  logs: DevotionLog[],
  todayYmd: string
): TodaysReadingPlanState {
  const completedLogs = logs.filter((l) => l.completed);
  const completedDayIndexes = new Set<number>();
  const completedDates = new Set<string>();
  const completedPassagesLower = new Set<string>();

  for (const log of completedLogs) {
    completedDates.add(log.date);
    if (log.planId === plan.id && typeof log.planDayIndex === 'number') {
      completedDayIndexes.add(log.planDayIndex);
    }
    if (log.passageRead.trim()) {
      completedPassagesLower.add(log.passageRead.trim().toLowerCase());
    }
  }

  const isEntryDone = (entry: DevotionPlanEntry): boolean =>
    completedDayIndexes.has(entry.dayIndex) ||
    completedPassagesLower.has(entry.passage.trim().toLowerCase());

  const todayEntry = plan.entries.find((e) => e.date === todayYmd) || null;
  const todayCompleted = todayEntry
    ? isEntryDone(todayEntry) || completedDates.has(todayYmd)
    : completedDates.has(todayYmd);

  const missedEntries = plan.entries.filter(
    (e) => e.date < todayYmd && !isEntryDone(e)
  );

  const completedCount = plan.entries.filter((e) => isEntryDone(e)).length;
  const totalCount = plan.entries.length;
  const percentComplete =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return {
    plan,
    todayEntry,
    todayCompleted,
    missedEntries,
    nextCatchUpEntry: missedEntries.length > 0 ? missedEntries[0] : null,
    completedCount,
    totalCount,
    percentComplete,
    isFinished: totalCount > 0 && completedCount >= totalCount,
  };
}

export interface DevotionStreakSummary {
  currentStreak: number;
  longestStreak: number;
  readToday: boolean;
  daysReadLast7: number;
  daysReadLast30: number;
  graceDaysUsedInCurrentGap: number;
}

/**
 * Calculates devotion reading streak while allowing up to `graceDays` consecutive missed days
 * between reading days without breaking the streak.
 * Example with graceDays = 1:
 *   Mon (read), Tue (missed - 1 grace day), Wed (read) -> streak = 2 days read.
 *   Mon (read), Tue (missed), Wed (missed), Thu (read) -> gap of 2 > 1 breaks streak -> streak = 1.
 */
export function calculateDevotionStreak(
  logs: DevotionLog[],
  todayYmd: string,
  graceDays = 1
): DevotionStreakSummary {
  const safeGrace = Math.max(0, Math.min(3, Math.floor(graceDays)));
  const uniqueDates = Array.from(
    new Set(
      logs
        .filter((l) => l.completed && parseYmdLocal(l.date) && l.date <= todayYmd)
        .map((l) => l.date)
    )
  ).sort(); // ascending YYYY-MM-DD

  const readToday = uniqueDates.includes(todayYmd);
  const sevenDaysAgo = addDaysYmd(todayYmd, -6);
  const thirtyDaysAgo = addDaysYmd(todayYmd, -29);
  const daysReadLast7 = uniqueDates.filter((d) => d >= sevenDaysAgo).length;
  const daysReadLast30 = uniqueDates.filter((d) => d >= thirtyDaysAgo).length;

  if (uniqueDates.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      readToday: false,
      daysReadLast7: 0,
      daysReadLast30: 0,
      graceDaysUsedInCurrentGap: 0,
    };
  }

  // Longest streak across history
  let longestStreak = 1;
  let running = 1;
  for (let i = 1; i < uniqueDates.length; i++) {
    const gapMissedDays = diffDaysYmd(uniqueDates[i - 1], uniqueDates[i]) - 1;
    if (gapMissedDays <= safeGrace) {
      running++;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 1;
    }
  }

  // Current streak ending at today (within grace window from last completed date)
  const latestDate = uniqueDates[uniqueDates.length - 1];
  const daysSinceLatest = diffDaysYmd(latestDate, todayYmd);
  // If read today: daysSinceLatest = 0 (0 missed days).
  // If read yesterday: daysSinceLatest = 1 (today isn't over yet, 0 full missed days before today).
  // If last read 2 days ago: daysSinceLatest = 2 (1 full missed day yesterday -> allowed if safeGrace >= 1).
  const fullMissedDaysBeforeToday = Math.max(0, daysSinceLatest - 1);

  if (fullMissedDaysBeforeToday > safeGrace) {
    return {
      currentStreak: 0,
      longestStreak,
      readToday,
      daysReadLast7,
      daysReadLast30,
      graceDaysUsedInCurrentGap: fullMissedDaysBeforeToday,
    };
  }

  let currentStreak = 1;
  for (let i = uniqueDates.length - 1; i > 0; i--) {
    const gapMissedDays = diffDaysYmd(uniqueDates[i - 1], uniqueDates[i]) - 1;
    if (gapMissedDays <= safeGrace) {
      currentStreak++;
    } else {
      break;
    }
  }

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    readToday,
    daysReadLast7,
    daysReadLast30,
    graceDaysUsedInCurrentGap: fullMissedDaysBeforeToday,
  };
}

// ============================================================================
// 5. External Bible App / Site Link Builder (References Only — No Text Stored)
// ============================================================================

export function buildBiblePassageUrl(
  passage: string,
  appChoice: BibleAppChoice,
  customTemplate = ''
): string | null {
  const clean = passage.trim();
  if (!clean) return null;
  const encoded = encodeURIComponent(clean);

  switch (appChoice) {
    case 'biblegateway':
      return `https://www.biblegateway.com/passage/?search=${encoded}`;
    case 'youversion':
      return `https://www.bible.com/search/bible?query=${encoded}`;
    case 'esv':
      return `https://www.esv.org/${encoded}/`;
    case 'blueletterbible':
      return `https://www.blueletterbible.org/search/search.cfm?Criteria=${encoded}`;
    case 'custom': {
      const tpl = customTemplate.trim();
      if (!tpl || (!tpl.startsWith('https://') && !tpl.startsWith('http://'))) {
        return `https://www.biblegateway.com/passage/?search=${encoded}`;
      }
      return tpl.includes('{passage}')
        ? tpl.replace(/\{passage\}/g, encoded)
        : `${tpl}${encoded}`;
    }
  }
}
