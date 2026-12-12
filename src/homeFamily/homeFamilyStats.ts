import {
  ContactFrequency,
  FamilyDateKind,
  FamilyDateRecord,
  MaintenanceItem,
  MaintenanceIntervalUnit,
  MaintenanceStatusGroup,
  Person,
} from './types';

// ============================================================================
// Pure Date Helpers (timezone-safe YYYY-MM-DD math)
// ============================================================================

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month1Based: number): number {
  switch (month1Based) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function formatYMD(year: number, month1Based: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month1Based).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseYMD(ymd: string): { year: number; month: number; day: number } | null {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  if (m < 1 || m > 12) return null;
  const maxD = daysInMonth(y, m);
  if (d < 1 || d > maxD) return null;
  return { year: y, month: m, day: d };
}

export function addDaysYMD(ymd: string, deltaDays: number): string {
  const parsed = parseYMD(ymd);
  if (!parsed) return ymd;
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + deltaDays));
  return formatYMD(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function diffDaysYMD(startYMD: string, endYMD: string): number {
  const a = parseYMD(startYMD);
  const b = parseYMD(endYMD);
  if (!a || !b) return 0;
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86_400_000);
}

// ============================================================================
// Maintenance Due-Date, Status & Cost Calculations
// ============================================================================

/**
 * Calculates the next maintenance due date from a completion/anchor date.
 * Properly clamps end-of-month dates (e.g., Jan 31 + 1 month -> Feb 28 / Feb 29;
 * Mar 31 + 1 month -> Apr 30) and leap-day yearly intervals (Feb 29 + 1 year -> Feb 28).
 */
export function calculateNextMaintenanceDueDate(
  fromDateYMD: string,
  intervalValue: number,
  intervalUnit: MaintenanceIntervalUnit
): string {
  const parsed = parseYMD(fromDateYMD);
  if (!parsed) return fromDateYMD;
  const step = Math.max(1, Math.floor(intervalValue));

  if (intervalUnit === 'days') {
    return addDaysYMD(fromDateYMD, step);
  }
  if (intervalUnit === 'weeks') {
    return addDaysYMD(fromDateYMD, step * 7);
  }
  if (intervalUnit === 'months') {
    const totalMonths = parsed.year * 12 + (parsed.month - 1) + step;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = (totalMonths % 12) + 1;
    const clampedDay = Math.min(parsed.day, daysInMonth(targetYear, targetMonth));
    return formatYMD(targetYear, targetMonth, clampedDay);
  }
  // years
  const targetYear = parsed.year + step;
  const clampedDay = Math.min(parsed.day, daysInMonth(targetYear, parsed.month));
  return formatYMD(targetYear, parsed.month, clampedDay);
}

/**
 * Resolves the next calendar occurrence of an MM-DD seasonal date on or after `fromDateYMD`.
 */
export function getNextSeasonalDate(monthDay: string, fromDateYMD: string): string {
  const parsedFrom = parseYMD(fromDateYMD);
  if (!parsedFrom) return fromDateYMD;
  const [mStr, dStr] = monthDay.split('-');
  const m = Number(mStr);
  const d = Number(dStr);
  if (!m || !d || m < 1 || m > 12) return fromDateYMD;

  const thisYearDay = Math.min(d, daysInMonth(parsedFrom.year, m));
  const candidateThisYear = formatYMD(parsedFrom.year, m, thisYearDay);
  if (candidateThisYear >= fromDateYMD) {
    return candidateThisYear;
  }
  const nextYear = parsedFrom.year + 1;
  const nextYearDay = Math.min(d, daysInMonth(nextYear, m));
  return formatYMD(nextYear, m, nextYearDay);
}

export interface MaintenanceStatusEvaluation {
  group: MaintenanceStatusGroup;
  dueByDate: boolean;
  dueByMileage: boolean;
  daysUntilDue: number | null;
  milesRemaining: number | null;
}

export const DUE_SOON_DAYS = 30;
export const DUE_SOON_MILES = 500;

export function evaluateMaintenanceStatus(
  item: Pick<MaintenanceItem, 'nextDue' | 'vehicleId' | 'nextDueMileage'>,
  todayYMD: string,
  vehicleMileageMap: Map<string, number>
): MaintenanceStatusEvaluation {
  const daysUntilDue = item.nextDue ? diffDaysYMD(todayYMD, item.nextDue) : null;
  const vehicleMileage =
    item.vehicleId !== null ? vehicleMileageMap.get(item.vehicleId) : undefined;
  const milesRemaining =
    vehicleMileage !== undefined && item.nextDueMileage !== null
      ? item.nextDueMileage - vehicleMileage
      : null;

  const overdueByDate = daysUntilDue !== null && daysUntilDue < 0;
  const overdueByMileage = milesRemaining !== null && milesRemaining <= 0;

  if (overdueByDate || overdueByMileage) {
    return {
      group: 'overdue',
      dueByDate: overdueByDate,
      dueByMileage: overdueByMileage,
      daysUntilDue,
      milesRemaining,
    };
  }

  const dueSoonByDate = daysUntilDue !== null && daysUntilDue <= DUE_SOON_DAYS;
  const dueSoonByMileage =
    milesRemaining !== null && milesRemaining <= DUE_SOON_MILES;

  if (dueSoonByDate || dueSoonByMileage) {
    return {
      group: 'due_soon',
      dueByDate: dueSoonByDate,
      dueByMileage: dueSoonByMileage,
      daysUntilDue,
      milesRemaining,
    };
  }

  return {
    group: 'later',
    dueByDate: false,
    dueByMileage: false,
    daysUntilDue,
    milesRemaining,
  };
}

export function isMaintenanceDueWithinDays(
  item: Pick<MaintenanceItem, 'nextDue' | 'vehicleId' | 'nextDueMileage'>,
  todayYMD: string,
  withinDays: number,
  vehicleMileageMap: Map<string, number>
): boolean {
  const evalResult = evaluateMaintenanceStatus(item, todayYMD, vehicleMileageMap);
  if (evalResult.group === 'overdue') return true;
  if (evalResult.dueByMileage) return true;
  return evalResult.daysUntilDue !== null && evalResult.daysUntilDue <= withinDays;
}

export interface AnnualCostRow {
  year: number;
  total: number;
  count: number;
}

export function computeItemAnnualCosts(
  item: Pick<MaintenanceItem, 'history'>
): AnnualCostRow[] {
  const map = new Map<number, { total: number; count: number }>();
  for (const entry of item.history) {
    const year = Number(entry.date.slice(0, 4));
    if (!Number.isFinite(year) || year < 1900) continue;
    const prev = map.get(year) || { total: 0, count: 0 };
    const cost = entry.cost !== null && Number.isFinite(entry.cost) ? entry.cost : 0;
    map.set(year, {
      total: Math.round((prev.total + cost) * 100) / 100,
      count: prev.count + 1,
    });
  }
  return Array.from(map.entries())
    .map(([year, val]) => ({ year, total: val.total, count: val.count }))
    .sort((a, b) => b.year - a.year);
}

export function computeMaintenanceAnnualCosts(
  items: Array<Pick<MaintenanceItem, 'history'>>
): AnnualCostRow[] {
  const map = new Map<number, { total: number; count: number }>();
  for (const item of items) {
    for (const entry of item.history) {
      const year = Number(entry.date.slice(0, 4));
      if (!Number.isFinite(year) || year < 1900) continue;
      const prev = map.get(year) || { total: 0, count: 0 };
      const cost = entry.cost !== null && Number.isFinite(entry.cost) ? entry.cost : 0;
      map.set(year, {
        total: Math.round((prev.total + cost) * 100) / 100,
        count: prev.count + 1,
      });
    }
  }
  return Array.from(map.entries())
    .map(([year, val]) => ({ year, total: val.total, count: val.count }))
    .sort((a, b) => b.year - a.year);
}

export function formatIntervalLabel(
  value: number,
  unit: MaintenanceIntervalUnit
): string {
  const singular: Record<MaintenanceIntervalUnit, string> = {
    days: 'day',
    weeks: 'week',
    months: 'month',
    years: 'year',
  };
  return value === 1 ? `Every ${singular[unit]}` : `Every ${value} ${unit}`;
}

// ============================================================================
// Family Dates, Leap-Day Birthdays & Age / Anniversary Calculations
// ============================================================================

/**
 * Resolves the observed date for a yearly event (birthday/anniversary) in a given year.
 * Leap-day events (Feb 29) are observed on Feb 29 in leap years and Feb 28 in non-leap years.
 */
export function getAnnualDateInYear(originDateYMD: string, targetYear: number): string {
  const parsed = parseYMD(originDateYMD);
  if (!parsed) return originDateYMD;
  const day = Math.min(parsed.day, daysInMonth(targetYear, parsed.month));
  return formatYMD(targetYear, parsed.month, day);
}

/**
 * Finds the next annual occurrence of `originDateYMD` on or after `fromDateYMD`.
 * Properly handles leap-day birthdays (Feb 29 -> Feb 28 in non-leap years, Feb 29 in leap years).
 */
export function getNextAnnualOccurrence(
  originDateYMD: string,
  fromDateYMD: string
): string {
  const parsedOrigin = parseYMD(originDateYMD);
  const parsedFrom = parseYMD(fromDateYMD);
  if (!parsedOrigin || !parsedFrom) return originDateYMD;

  const candidateThisYear = getAnnualDateInYear(originDateYMD, parsedFrom.year);
  if (candidateThisYear >= fromDateYMD) {
    return candidateThisYear;
  }
  return getAnnualDateInYear(originDateYMD, parsedFrom.year + 1);
}

/**
 * Calculates exact completed age (or years elapsed) on `targetDateYMD` from `originDateYMD`.
 * For a leap-day birthday (Feb 29):
 * - In a non-leap year, observed on Feb 28 (turns age on Feb 28, not Feb 27).
 * - In a leap year, observed on Feb 29 (turns age on Feb 29, not Feb 28).
 */
export function calculateAgeOnDate(
  originDateYMD: string,
  targetDateYMD: string
): number | null {
  const origin = parseYMD(originDateYMD);
  const target = parseYMD(targetDateYMD);
  if (!origin || !target) return null;

  let years = target.year - origin.year;
  const observedInTargetYear = getAnnualDateInYear(originDateYMD, target.year);
  if (targetDateYMD < observedInTargetYear) {
    years -= 1;
  }
  return Math.max(0, years);
}

export interface UpcomingFamilyDateItem {
  key: string; // deterministic key for reminders & React keys
  source: 'person_birthday' | 'person_anniversary' | 'custom_date';
  kind: FamilyDateKind;
  title: string;
  subtitle: string;
  originDate: string; // YYYY-MM-DD
  occurrenceDate: string; // YYYY-MM-DD
  daysUntil: number;
  isToday: boolean;
  isThisWeek: boolean;
  turningAge: number | null;
  yearsCount: number | null;
  personId: string | null;
  personName: string | null;
  familyDateId: string | null;
  remindWeekBefore: boolean;
  remindOnDay: boolean;
  repeatYearly: boolean;
  notes: string;
}

export function buildUpcomingDatesTimeline(
  people: Person[],
  customDates: FamilyDateRecord[],
  todayYMD: string,
  windowDays = 90
): UpcomingFamilyDateItem[] {
  const items: UpcomingFamilyDateItem[] = [];
  const personById = new Map(people.map((p) => [p.id, p]));

  for (const person of people) {
    if (person.archived) continue;

    if (person.birthday && parseYMD(person.birthday)) {
      const occ = getNextAnnualOccurrence(person.birthday, todayYMD);
      const daysUntil = diffDaysYMD(todayYMD, occ);
      if (daysUntil >= 0 && daysUntil <= windowDays) {
        const turningAge = person.birthdayYearKnown
          ? calculateAgeOnDate(person.birthday, occ)
          : null;
        items.push({
          key: `person_${person.id}_birthday`,
          source: 'person_birthday',
          kind: 'birthday',
          title: `${person.name}’s Birthday`,
          subtitle:
            turningAge !== null
              ? `Turning ${turningAge}`
              : person.relationship || 'Birthday',
          originDate: person.birthday,
          occurrenceDate: occ,
          daysUntil,
          isToday: daysUntil === 0,
          isThisWeek: daysUntil >= 0 && daysUntil <= 7,
          turningAge,
          yearsCount: null,
          personId: person.id,
          personName: person.name,
          familyDateId: null,
          remindWeekBefore: person.remindBirthdayWeekBefore,
          remindOnDay: person.remindBirthdayOnDay,
          repeatYearly: true,
          notes: '',
        });
      }
    }

    if (person.anniversary && parseYMD(person.anniversary)) {
      const occ = getNextAnnualOccurrence(person.anniversary, todayYMD);
      const daysUntil = diffDaysYMD(todayYMD, occ);
      if (daysUntil >= 0 && daysUntil <= windowDays) {
        const yearsCount = person.anniversaryYearKnown
          ? calculateAgeOnDate(person.anniversary, occ)
          : null;
        items.push({
          key: `person_${person.id}_anniversary`,
          source: 'person_anniversary',
          kind: 'anniversary',
          title: `${person.name}’s Anniversary`,
          subtitle:
            yearsCount !== null && yearsCount > 0
              ? `${yearsCount} ${yearsCount === 1 ? 'year' : 'years'}`
              : person.relationship || 'Anniversary',
          originDate: person.anniversary,
          occurrenceDate: occ,
          daysUntil,
          isToday: daysUntil === 0,
          isThisWeek: daysUntil >= 0 && daysUntil <= 7,
          turningAge: null,
          yearsCount,
          personId: person.id,
          personName: person.name,
          familyDateId: null,
          remindWeekBefore: person.remindAnniversaryWeekBefore,
          remindOnDay: person.remindAnniversaryOnDay,
          repeatYearly: true,
          notes: '',
        });
      }
    }
  }

  for (const fd of customDates) {
    if (!parseYMD(fd.date)) continue;
    const occ = fd.repeatYearly
      ? getNextAnnualOccurrence(fd.date, todayYMD)
      : fd.date;
    const daysUntil = diffDaysYMD(todayYMD, occ);
    if (daysUntil < 0 || daysUntil > windowDays) continue;

    const linkedPerson = fd.personId ? personById.get(fd.personId) : null;
    const yearsCount =
      fd.repeatYearly && fd.yearKnown
        ? calculateAgeOnDate(fd.date, occ)
        : null;
    const turningAge = fd.kind === 'birthday' ? yearsCount : null;

    items.push({
      key: `fdate_${fd.id}`,
      source: 'custom_date',
      kind: fd.kind,
      title: fd.title,
      subtitle:
        turningAge !== null
          ? `Turning ${turningAge}`
          : yearsCount !== null && yearsCount > 0
          ? `${yearsCount} ${yearsCount === 1 ? 'year' : 'years'}`
          : linkedPerson
          ? linkedPerson.name
          : fd.kind.charAt(0).toUpperCase() + fd.kind.slice(1),
      originDate: fd.date,
      occurrenceDate: occ,
      daysUntil,
      isToday: daysUntil === 0,
      isThisWeek: daysUntil >= 0 && daysUntil <= 7,
      turningAge,
      yearsCount: fd.kind === 'birthday' ? null : yearsCount,
      personId: fd.personId,
      personName: linkedPerson?.name ?? null,
      familyDateId: fd.id,
      remindWeekBefore: fd.remindWeekBefore,
      remindOnDay: fd.remindOnDay,
      repeatYearly: fd.repeatYearly,
      notes: fd.notes,
    });
  }

  items.sort((a, b) => {
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    return a.title.localeCompare(b.title);
  });

  return items;
}

// ============================================================================
// Contact-Overdue Logic
// ============================================================================

export const CONTACT_FREQUENCY_DAYS: Record<ContactFrequency, number | null> = {
  weekly: 7,
  monthly: 30,
  quarterly: 90,
  none: null,
};

export interface ContactStatusEvaluation {
  isOverdue: boolean;
  isSnoozed: boolean;
  thresholdDays: number | null;
  daysSinceLastContact: number | null;
  daysOverdue: number;
  nextDueDate: string | null;
}

export function evaluateContactStatus(
  person: Pick<
    Person,
    'contactFrequency' | 'lastContacted' | 'contactSnoozedUntil' | 'archived'
  >,
  todayYMD: string
): ContactStatusEvaluation {
  const thresholdDays = CONTACT_FREQUENCY_DAYS[person.contactFrequency];

  if (person.archived || thresholdDays === null) {
    return {
      isOverdue: false,
      isSnoozed: false,
      thresholdDays: null,
      daysSinceLastContact: person.lastContacted
        ? Math.max(0, diffDaysYMD(person.lastContacted, todayYMD))
        : null,
      daysOverdue: 0,
      nextDueDate: null,
    };
  }

  const isSnoozed = Boolean(
    person.contactSnoozedUntil && person.contactSnoozedUntil > todayYMD
  );

  if (!person.lastContacted) {
    return {
      isOverdue: !isSnoozed,
      isSnoozed,
      thresholdDays,
      daysSinceLastContact: null,
      daysOverdue: isSnoozed ? 0 : thresholdDays,
      nextDueDate: isSnoozed ? person.contactSnoozedUntil : todayYMD,
    };
  }

  const daysSince = Math.max(0, diffDaysYMD(person.lastContacted, todayYMD));
  const nextDueDate = addDaysYMD(person.lastContacted, thresholdDays);
  const rawOverdue = daysSince >= thresholdDays;
  const isOverdue = rawOverdue && !isSnoozed;

  return {
    isOverdue,
    isSnoozed,
    thresholdDays,
    daysSinceLastContact: daysSince,
    daysOverdue: isOverdue ? Math.max(1, daysSince - thresholdDays) : 0,
    nextDueDate: isSnoozed ? person.contactSnoozedUntil : nextDueDate,
  };
}

// ============================================================================
// Lists Multi-Line Paste Parsing
// ============================================================================

export function parseMultilineListItems(rawText: string): string[] {
  if (!rawText) return [];
  return rawText
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^([-*•]|\d+[.)]|\[[ xX]?\])\s+/, '')
        .trim()
    )
    .filter((line) => line.length > 0)
    .slice(0, 100);
}
