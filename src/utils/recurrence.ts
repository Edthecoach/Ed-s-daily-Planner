import { RecurrenceRule, Task } from '../types/planner';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAY_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/**
 * Formats a Date object as local YYYY-MM-DD without UTC conversion drift.
 */
export function toLocalDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses a YYYY-MM-DD string into a local Date anchored at 12:00:00 noon
 * to prevent off-by-one errors around midnight and daylight saving changes.
 */
export function parseLocalNoon(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

/**
 * Returns the number of days in a given month (monthIndex is 0..11).
 */
export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0, 12, 0, 0, 0).getDate();
}

/**
 * Adds a signed integer number of days at local noon (DST-safe).
 */
export function addLocalDays(dateStr: string, days: number): string {
  const dt = parseLocalNoon(dateStr);
  dt.setDate(dt.getDate() + days);
  return toLocalDateString(dt);
}

/**
 * Computes the day-of-month (1..31) for an nthWeekday rule (e.g. first Monday or last Friday)
 * within the given year and monthIndex (0..11).
 */
export function getNthWeekdayDayOfMonth(
  year: number,
  monthIndex: number,
  n: number,
  weekday: number
): number {
  const daysInM = getDaysInMonth(year, monthIndex);
  if (n === -1) {
    // Last occurrence of weekday in month
    for (let d = daysInM; d >= 1; d--) {
      const dt = new Date(year, monthIndex, d, 12, 0, 0, 0);
      if (dt.getDay() === weekday) {
        return d;
      }
    }
    return daysInM;
  }

  let count = 0;
  for (let d = 1; d <= daysInM; d++) {
    const dt = new Date(year, monthIndex, d, 12, 0, 0, 0);
    if (dt.getDay() === weekday) {
      count++;
      if (count === n) {
        return d;
      }
    }
  }

  // Fallback to last matching weekday in month if n=4 doesn't exist
  for (let d = daysInM; d >= 1; d--) {
    const dt = new Date(year, monthIndex, d, 12, 0, 0, 0);
    if (dt.getDay() === weekday) {
      return d;
    }
  }
  return 1;
}

function getStartOfWeekSundayNoon(date: Date): Date {
  const copy = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    12,
    0,
    0,
    0
  );
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

function resolveMonthlyDateStr(
  year: number,
  monthIndex: number,
  rule: RecurrenceRule,
  defaultDayOfMonth: number
): string {
  const normalizedDate = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const y = normalizedDate.getFullYear();
  const m = normalizedDate.getMonth();
  const maxDay = getDaysInMonth(y, m);

  let day: number;
  if (rule.nthWeekday) {
    day = getNthWeekdayDayOfMonth(y, m, rule.nthWeekday.n, rule.nthWeekday.weekday);
  } else {
    const targetDay = rule.dayOfMonth ?? defaultDayOfMonth;
    day = Math.min(Math.max(1, targetDay), maxDay);
  }

  return toLocalDateString(new Date(y, m, day, 12, 0, 0, 0));
}

/**
 * Pure function that calculates the next future occurrence date (YYYY-MM-DD) for a recurring task.
 * - Uses local timezone at 12:00 noon to avoid midnight/DST off-by-one bugs.
 * - With basis="fixed", steps along the original schedule and skips any dates that already passed (<= fromDateStr).
 * - With basis="afterCompletion", counts forward from the completion date (fromDate).
 * - Clamps 31st/30th/29th to the last day of shorter months.
 * - Respects endType ("never" | "onDate" | "afterCount").
 */
export function getNextOccurrence(
  task: Pick<Task, 'recurrence' | 'dueDate' | 'completedOccurrences'>,
  fromDate: Date | string = new Date()
): string | null {
  const rule = task.recurrence;
  if (!rule) return null;

  const interval = Math.max(1, Math.floor(rule.interval || 1));
  const completedCountAfterThis = (task.completedOccurrences ?? 0) + 1;

  if (
    rule.endType === 'afterCount' &&
    rule.endCount !== null &&
    completedCountAfterThis >= rule.endCount
  ) {
    return null;
  }

  const fromStr =
    typeof fromDate === 'string'
      ? fromDate.slice(0, 10)
      : toLocalDateString(fromDate);

  const anchorStr = task.dueDate || fromStr;
  const anchorNoon = parseLocalNoon(anchorStr);
  const fromNoon = parseLocalNoon(fromStr);

  // The next occurrence must be strictly after both the current dueDate (if basis=fixed) and fromDate
  const minThresholdStr =
    rule.basis === 'afterCompletion'
      ? fromStr
      : anchorStr > fromStr
      ? anchorStr
      : fromStr;

  let nextDateStr: string | null = null;

  if (rule.frequency === 'daily') {
    if (rule.basis === 'afterCompletion') {
      nextDateStr = addLocalDays(fromStr, interval);
    } else {
      let candidate = anchorStr;
      let guard = 0;
      while (candidate <= minThresholdStr && guard < 10000) {
        candidate = addLocalDays(candidate, interval);
        guard++;
      }
      nextDateStr = candidate;
    }
  } else if (rule.frequency === 'weekly') {
    const baseNoon = rule.basis === 'afterCompletion' ? fromNoon : anchorNoon;
    const baseStr = rule.basis === 'afterCompletion' ? fromStr : anchorStr;
    const validWeekdays =
      rule.daysOfWeek && rule.daysOfWeek.length > 0
        ? Array.from(new Set(rule.daysOfWeek)).sort((a, b) => a - b)
        : [baseNoon.getDay()];

    if (
      rule.basis === 'afterCompletion' &&
      (!rule.daysOfWeek || rule.daysOfWeek.length <= 1) &&
      validWeekdays[0] === fromNoon.getDay()
    ) {
      nextDateStr = addLocalDays(fromStr, interval * 7);
    } else {
      const baseWeekSunday = getStartOfWeekSundayNoon(baseNoon);
      // Start searching from 1 day after minThresholdStr
      let probeStr = addLocalDays(
        rule.basis === 'afterCompletion' ? fromStr : minThresholdStr,
        1
      );
      let guard = 0;
      while (guard < 4000) {
        const probeNoon = parseLocalNoon(probeStr);
        const probeWeekSunday = getStartOfWeekSundayNoon(probeNoon);
        const weekDiff = Math.round(
          (probeWeekSunday.getTime() - baseWeekSunday.getTime()) /
            (7 * 24 * 60 * 60 * 1000)
        );

        if (
          weekDiff >= 0 &&
          weekDiff % interval === 0 &&
          validWeekdays.includes(probeNoon.getDay()) &&
          probeStr > baseStr &&
          probeStr > minThresholdStr
        ) {
          nextDateStr = probeStr;
          break;
        }
        probeStr = addLocalDays(probeStr, 1);
        guard++;
      }
    }
  } else if (rule.frequency === 'monthly') {
    const baseNoon = rule.basis === 'afterCompletion' ? fromNoon : anchorNoon;
    const defaultDay = baseNoon.getDate();
    const startYear = baseNoon.getFullYear();
    const startMonth = baseNoon.getMonth();

    let step = 1;
    while (step < 1200) {
      const candidate = resolveMonthlyDateStr(
        startYear,
        startMonth + step * interval,
        rule,
        defaultDay
      );
      if (candidate > minThresholdStr) {
        nextDateStr = candidate;
        break;
      }
      step++;
    }
  } else if (rule.frequency === 'yearly') {
    const baseNoon = rule.basis === 'afterCompletion' ? fromNoon : anchorNoon;
    const startYear = baseNoon.getFullYear();
    const targetMonth = baseNoon.getMonth();
    const targetDay = rule.dayOfMonth ?? baseNoon.getDate();

    let step = 1;
    while (step < 200) {
      const y = startYear + step * interval;
      const maxDay = getDaysInMonth(y, targetMonth);
      const clampedDay = Math.min(targetDay, maxDay);
      const candidate = toLocalDateString(
        new Date(y, targetMonth, clampedDay, 12, 0, 0, 0)
      );
      if (candidate > minThresholdStr) {
        nextDateStr = candidate;
        break;
      }
      step++;
    }
  }

  if (!nextDateStr) return null;

  if (rule.endType === 'onDate' && rule.endDate && nextDateStr > rule.endDate) {
    return null;
  }

  return nextDateStr;
}

function formatOrdinal(n: number): string {
  if (n === -1) return 'last';
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n}st`;
  if (mod10 === 2 && mod100 !== 12) return `${n}nd`;
  if (mod10 === 3 && mod100 !== 13) return `${n}rd`;
  return `${n}th`;
}

function formatNthWord(n: number): string {
  switch (n) {
    case 1:
      return 'first';
    case 2:
      return 'second';
    case 3:
      return 'third';
    case 4:
      return 'fourth';
    case -1:
      return 'last';
    default:
      return formatOrdinal(n);
  }
}

/**
 * Pure function that produces a human-friendly plain-language summary of a RecurrenceRule,
 * such as "Every week on Tue and Thu" or "Every month on the 31st".
 */
export function describeRecurrence(rule: RecurrenceRule | null | undefined): string {
  if (!rule) return 'Does not repeat';

  const interval = Math.max(1, Math.floor(rule.interval || 1));
  let base = '';

  if (rule.frequency === 'daily') {
    base = interval === 1 ? 'Every day' : `Every ${interval} days`;
  } else if (rule.frequency === 'weekly') {
    const days = rule.daysOfWeek
      ? Array.from(new Set(rule.daysOfWeek)).sort((a, b) => a - b)
      : [];

    const isWeekdays =
      interval === 1 &&
      days.length === 5 &&
      days[0] === 1 &&
      days[1] === 2 &&
      days[2] === 3 &&
      days[3] === 4 &&
      days[4] === 5;

    if (isWeekdays) {
      base = 'Every weekday (Mon–Fri)';
    } else {
      const prefix = interval === 1 ? 'Every week' : `Every ${interval} weeks`;
      if (days.length === 0) {
        base = prefix;
      } else {
        const names = days.map((d) => WEEKDAY_SHORT[d] || '');
        const dayList =
          names.length === 1
            ? names[0]
            : names.length === 2
            ? `${names[0]} and ${names[1]}`
            : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
        base = `${prefix} on ${dayList}`;
      }
    }
  } else if (rule.frequency === 'monthly') {
    const prefix = interval === 1 ? 'Every month' : `Every ${interval} months`;
    if (rule.nthWeekday) {
      const word = formatNthWord(rule.nthWeekday.n);
      const wName = WEEKDAY_LONG[rule.nthWeekday.weekday] || 'Monday';
      base = `${prefix} on the ${word} ${wName}`;
    } else if (rule.dayOfMonth) {
      base = `${prefix} on the ${formatOrdinal(rule.dayOfMonth)}`;
    } else {
      base = prefix;
    }
  } else if (rule.frequency === 'yearly') {
    base = interval === 1 ? 'Every year' : `Every ${interval} years`;
  }

  const suffixes: string[] = [];
  if (rule.basis === 'afterCompletion') {
    suffixes.push('after completion');
  }
  if (rule.endType === 'onDate' && rule.endDate) {
    suffixes.push(`until ${rule.endDate}`);
  } else if (rule.endType === 'afterCount' && rule.endCount) {
    suffixes.push(
      `for ${rule.endCount} ${rule.endCount === 1 ? 'occurrence' : 'occurrences'}`
    );
  }

  if (suffixes.length > 0) {
    return `${base} (${suffixes.join(', ')})`;
  }
  return base;
}

/**
 * Shifts an ISO or datetime-local reminder string by the same day offset between
 * previousDueDate and nextDueDate so reminder offsets are preserved across occurrences.
 */
export function shiftReminderWithOffset(
  reminderAt: string | null,
  previousDueDate: string | null,
  nextDueDate: string | null
): string | null {
  if (!reminderAt || !previousDueDate || !nextDueDate) return reminderAt;
  const prevNoon = parseLocalNoon(previousDueDate);
  const nextNoon = parseLocalNoon(nextDueDate);
  const dayDelta = Math.round(
    (nextNoon.getTime() - prevNoon.getTime()) / (24 * 60 * 60 * 1000)
  );
  if (dayDelta === 0) return reminderAt;

  // Support "YYYY-MM-DDTHH:mm" (datetime-local) or full ISO strings
  const hasTimePart = reminderAt.includes('T');
  const datePart = reminderAt.slice(0, 10);
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(datePart)) {
    return reminderAt;
  }
  const shiftedDatePart = addLocalDays(datePart, dayDelta);
  return hasTimePart ? `${shiftedDatePart}${reminderAt.slice(10)}` : shiftedDatePart;
}
