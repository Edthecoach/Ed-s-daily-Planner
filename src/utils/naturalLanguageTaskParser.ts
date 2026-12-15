import { Area, RecurrenceRule, TaskPriority } from '../types/planner';

export interface ParsedNaturalTask {
  rawInput: string;
  cleanTitle: string;
  dueDate: string | null; // YYYY-MM-DD
  dueTime: string | null; // HH:MM (24h)
  areaId: string | null;
  areaName: string | null;
  areaColor: string | null;
  priority: TaskPriority;
  recurrence: RecurrenceRule | null;
  recurrenceLabel: string | null;
  hasParsedMetadata: boolean;
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

function parseYmdToDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

function formatDateToYmd(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(baseYmd: string, days: number): string {
  const dt = parseYmdToDate(baseYmd);
  dt.setDate(dt.getDate() + days);
  return formatDateToYmd(dt);
}

function getNextWeekdayDate(
  baseYmd: string,
  targetDow: number,
  forceNextWeek: boolean
): string {
  const dt = parseYmdToDate(baseYmd);
  const currentDow = dt.getDay();
  let diff = (targetDow - currentDow + 7) % 7;
  if (diff === 0) {
    diff = 7;
  } else if (forceNextWeek && diff < 7) {
    // If user explicitly says "next Monday" when today is Sunday or Wednesday,
    // advance into next week if target is later in the same week
    if (targetDow > currentDow) {
      diff += 7;
    }
  }
  dt.setDate(dt.getDate() + diff);
  return formatDateToYmd(dt);
}

function getNextMonday(baseYmd: string): string {
  const dt = parseYmdToDate(baseYmd);
  const currentDow = dt.getDay();
  const daysUntilMon = currentDow === 0 ? 1 : 8 - currentDow;
  dt.setDate(dt.getDate() + daysUntilMon);
  return formatDateToYmd(dt);
}

function buildBaseRecurrence(
  frequency: RecurrenceRule['frequency'],
  interval = 1,
  daysOfWeek: number[] | null = null
): RecurrenceRule {
  return {
    frequency,
    interval,
    daysOfWeek,
    dayOfMonth: null,
    nthWeekday: null,
    endType: 'never',
    endDate: null,
    endCount: null,
    basis: 'fixed',
  };
}

function normalizeToken(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Deterministic, zero-latency natural-language parser for quick task capture
 * (typed or live-dictated voice).
 *
 * Examples:
 * - "Call Dr. Smith tomorrow at 2:30pm #Family high priority"
 * - "Write 500 words every weekday at 7am #Writing"
 * - "Pay rent monthly on Dec 1 #Home"
 * - "Prep coaching notes next Tuesday 10am #Coaching !high"
 */
export function parseNaturalLanguageTask(
  rawInput: string,
  areas: Area[],
  todayStr: string
): ParsedNaturalTask {
  let working = rawInput;
  let dueDate: string | null = null;
  let dueTime: string | null = null;
  let areaId: string | null = null;
  let areaName: string | null = null;
  let areaColor: string | null = null;
  let priority: TaskPriority = 'none';
  let recurrence: RecurrenceRule | null = null;
  let recurrenceLabel: string | null = null;

  const activeAreas = areas.filter((a) => !a.archived);

  // 1. Parse #Area hashtag (supports #Home, #Writing, #Writing-Projects, etc.)
  const hashMatches = [...working.matchAll(/(?:^|\s)#([a-zA-Z0-9_-]{2,40})\b/g)];
  for (const match of hashMatches) {
    const rawTag = match[1];
    const normTag = normalizeToken(rawTag);
    const matchedArea =
      activeAreas.find((a) => normalizeToken(a.name) === normTag) ||
      activeAreas.find((a) => {
        const firstWord = normalizeToken(a.name.split(/\s+/)[0] || '');
        return firstWord.length >= 3 && firstWord === normTag;
      }) ||
      activeAreas.find(
        (a) =>
          normTag.length >= 3 && normalizeToken(a.name).startsWith(normTag)
      );

    if (matchedArea) {
      areaId = matchedArea.id;
      areaName = matchedArea.name;
      areaColor = matchedArea.color;
      working = working.replace(match[0], ' ');
      break;
    }
  }

  // 2. Parse priority markers (!high, p1, high priority, urgent, etc.)
  const priorityRules: Array<{ regex: RegExp; value: TaskPriority }> = [
    {
      regex: /(?:^|\s)(?:!high|!urgent|p1|high\s+priority|priority\s+high)\b/i,
      value: 'high',
    },
    {
      regex:
        /(?:^|\s)(?:!med|!medium|p2|medium\s+priority|med\s+priority|priority\s+medium)\b/i,
      value: 'medium',
    },
    {
      regex: /(?:^|\s)(?:!low|p3|low\s+priority|priority\s+low)\b/i,
      value: 'low',
    },
  ];
  for (const rule of priorityRules) {
    const m = working.match(rule.regex);
    if (m) {
      priority = rule.value;
      working = working.replace(rule.regex, ' ');
      break;
    }
  }

  // 3. Parse recurrence phrases BEFORE dates so "every Tuesday" doesn't collide
  const everyWeekdayMatch = working.match(
    /(?:^|\s)every\s+(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/i
  );
  if (everyWeekdayMatch) {
    const dow = WEEKDAY_MAP[everyWeekdayMatch[1].toLowerCase()];
    if (dow !== undefined) {
      recurrence = buildBaseRecurrence('weekly', 1, [dow]);
      recurrenceLabel = `Every ${WEEKDAY_NAMES[dow]}`;
      dueDate = getNextWeekdayDate(todayStr, dow, false);
      working = working.replace(everyWeekdayMatch[0], ' ');
    }
  }

  if (!recurrence) {
    const recurrencePatterns: Array<{
      regex: RegExp;
      rule: RecurrenceRule;
      label: string;
    }> = [
      {
        regex: /(?:^|\s)(?:every\s+weekdays?|on\s+weekdays|weekdays)\b/i,
        rule: buildBaseRecurrence('weekly', 1, [1, 2, 3, 4, 5]),
        label: 'Weekdays',
      },
      {
        regex: /(?:^|\s)(?:every\s+day|daily)\b/i,
        rule: buildBaseRecurrence('daily', 1),
        label: 'Daily',
      },
      {
        regex: /(?:^|\s)(?:every\s+(?:2|two|other)\s+weeks?|biweekly|bi-weekly)\b/i,
        rule: buildBaseRecurrence('weekly', 2),
        label: 'Every 2 weeks',
      },
      {
        regex: /(?:^|\s)(?:every\s+week|weekly)\b/i,
        rule: buildBaseRecurrence('weekly', 1),
        label: 'Weekly',
      },
      {
        regex: /(?:^|\s)(?:every\s+month|monthly)\b/i,
        rule: buildBaseRecurrence('monthly', 1),
        label: 'Monthly',
      },
      {
        regex: /(?:^|\s)(?:every\s+year|yearly|annually)\b/i,
        rule: buildBaseRecurrence('yearly', 1),
        label: 'Yearly',
      },
    ];
    for (const pat of recurrencePatterns) {
      const m = working.match(pat.regex);
      if (m) {
        recurrence = pat.rule;
        recurrenceLabel = pat.label;
        working = working.replace(pat.regex, ' ');
        break;
      }
    }
  }

  // 4. Parse explicit times ("at 2:30pm", "10am", "at 14:30", "at noon")
  const noonMatch = working.match(/(?:^|\s)(?:at\s+)?noon\b/i);
  if (noonMatch) {
    dueTime = '12:00';
    working = working.replace(noonMatch[0], ' ');
  } else {
    const amPmMatch = working.match(
      /(?:^|\s)(?:at\s+)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/i
    );
    if (amPmMatch) {
      let hours = parseInt(amPmMatch[1], 10);
      const mins = amPmMatch[2] ? parseInt(amPmMatch[2], 10) : 0;
      const meridiem = amPmMatch[3].toLowerCase();
      if (hours >= 1 && hours <= 12) {
        if (meridiem === 'pm' && hours < 12) hours += 12;
        if (meridiem === 'am' && hours === 12) hours = 0;
        dueTime = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
        working = working.replace(amPmMatch[0], ' ');
      }
    } else {
      const militaryMatch = working.match(
        /(?:^|\s)at\s+([01]?\d|2[0-3]):([0-5]\d)\b/i
      );
      if (militaryMatch) {
        const hours = parseInt(militaryMatch[1], 10);
        const mins = parseInt(militaryMatch[2], 10);
        dueTime = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
        working = working.replace(militaryMatch[0], ' ');
      }
    }
  }

  // 5. Parse dates (only override if not already set, or let explicit date refine recurrence)
  const todayMatch = working.match(/(?:^|\s)(?:today)\b/i);
  if (todayMatch) {
    dueDate = todayStr;
    working = working.replace(todayMatch[0], ' ');
  }

  if (!dueDate || recurrence) {
    const tomorrowMatch = working.match(/(?:^|\s)(?:tomorrow|tmrw)\b/i);
    if (tomorrowMatch) {
      dueDate = addDays(todayStr, 1);
      working = working.replace(tomorrowMatch[0], ' ');
    }
  }

  const inDaysMatch = working.match(/(?:^|\s)in\s+(\d{1,2})\s+days?\b/i);
  if (inDaysMatch) {
    const n = parseInt(inDaysMatch[1], 10);
    if (n >= 1 && n <= 90) {
      dueDate = addDays(todayStr, n);
      working = working.replace(inDaysMatch[0], ' ');
    }
  }

  const inWeeksMatch = working.match(/(?:^|\s)in\s+(\d{1,2})\s+weeks?\b/i);
  if (inWeeksMatch) {
    const n = parseInt(inWeeksMatch[1], 10);
    if (n >= 1 && n <= 26) {
      dueDate = addDays(todayStr, n * 7);
      working = working.replace(inWeeksMatch[0], ' ');
    }
  }

  const nextWeekMatch = working.match(/(?:^|\s)next\s+week\b/i);
  if (nextWeekMatch) {
    dueDate = getNextMonday(todayStr);
    working = working.replace(nextWeekMatch[0], ' ');
  }

  const thisWeekendMatch = working.match(/(?:^|\s)(?:this\s+)?weekend\b/i);
  if (thisWeekendMatch) {
    dueDate = getNextWeekdayDate(todayStr, 6, false);
    working = working.replace(thisWeekendMatch[0], ' ');
  }

  // Explicit month + day ("on Dec 20", "Jan 5th", "May 14")
  const monthDayMatch = working.match(
    /(?:^|\s)(?:on\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i
  );
  if (monthDayMatch) {
    const monthIdx = MONTH_MAP[monthDayMatch[1].toLowerCase()];
    const dayNum = parseInt(monthDayMatch[2], 10);
    if (monthIdx !== undefined && dayNum >= 1 && dayNum <= 31) {
      const todayDate = parseYmdToDate(todayStr);
      let candidate = new Date(todayDate.getFullYear(), monthIdx, dayNum, 12, 0, 0, 0);
      if (formatDateToYmd(candidate) < todayStr) {
        candidate = new Date(
          todayDate.getFullYear() + 1,
          monthIdx,
          dayNum,
          12,
          0,
          0,
          0
        );
      }
      dueDate = formatDateToYmd(candidate);
      working = working.replace(monthDayMatch[0], ' ');
    }
  }

  // Explicit weekday ("next Tuesday", "on Friday", "Monday")
  const weekdayMatch = working.match(
    /(?:^|\s)(?:(next|this|on)\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/i
  );
  if (weekdayMatch) {
    const modifier = (weekdayMatch[1] || '').toLowerCase();
    const dow = WEEKDAY_MAP[weekdayMatch[2].toLowerCase()];
    if (dow !== undefined) {
      dueDate = getNextWeekdayDate(todayStr, dow, modifier === 'next');
      working = working.replace(weekdayMatch[0], ' ');
    }
  }

  // If user specified a time or recurrence without an explicit date, default dueDate to today
  if (!dueDate && (dueTime || recurrence)) {
    dueDate = todayStr;
  }

  // Clean up stray punctuation and extra spaces
  const cleaned = working
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/^[\s,-]+|[\s,-]+$/g, '')
    .trim();

  const cleanTitle = cleaned.length > 0 ? cleaned : rawInput.trim();
  const hasParsedMetadata = Boolean(
    dueDate || dueTime || areaId || priority !== 'none' || recurrence
  );

  return {
    rawInput,
    cleanTitle,
    dueDate,
    dueTime,
    areaId,
    areaName,
    areaColor,
    priority,
    recurrence,
    recurrenceLabel,
    hasParsedMetadata,
  };
}
