import { CalendarEvent } from '../types/calendar';
import { TaskPriority } from '../types/planner';
import {
  CalendarReminderLeadMinutes,
  NotificationPreferences,
  ReminderOffsetPreset,
  TaskReminderRule,
} from '../types/reminders';

export const REMINDER_PRESET_OPTIONS: {
  value: ReminderOffsetPreset;
  label: string;
}[] = [
  { value: 'at_time', label: 'At time of task' },
  { value: '10m_before', label: '10 minutes before' },
  { value: '30m_before', label: '30 minutes before' },
  { value: '1h_before', label: '1 hour before' },
  { value: '1d_before', label: '1 day before' },
  { value: 'custom', label: 'Custom time' },
];

export function getBrowserTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz.length <= 80) return tz;
  } catch {
    // fallback
  }
  return 'UTC';
}

export function parseHHMM(timeStr: string | null | undefined, fallback = '08:00'): {
  hours: number;
  minutes: number;
} {
  const source =
    timeStr && /^[0-9]{2}:[0-9]{2}$/.test(timeStr.trim())
      ? timeStr.trim()
      : fallback;
  const [hStr, mStr] = source.split(':');
  const hours = Math.min(23, Math.max(0, Number(hStr) || 0));
  const minutes = Math.min(59, Math.max(0, Number(mStr) || 0));
  return { hours, minutes };
}

export function parseDateYMD(dateStr: string | null | undefined): {
  year: number;
  month: number;
  day: number;
} | null {
  if (!dateStr || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateStr.trim())) {
    return null;
  }
  const [y, m, d] = dateStr.trim().split('-').map(Number);
  if (!y || !m || !d) return null;
  return { year: y, month: m, day: d };
}

/**
 * Parses a local datetime string ("YYYY-MM-DDTHH:MM" or full ISO) into a Date.
 * Local wall-clock strings without timezone offset are interpreted in the user's local timezone
 * using explicit calendar components so DST transitions are handled natively by the JS runtime.
 */
export function parseLocalDateTimeInput(raw: string | null | undefined): Date | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const localMatch = /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})(?::([0-9]{2}))?$/.exec(
    trimmed
  );
  if (localMatch) {
    const year = Number(localMatch[1]);
    const month = Number(localMatch[2]);
    const day = Number(localMatch[3]);
    const hour = Number(localMatch[4]);
    const minute = Number(localMatch[5]);
    const second = Number(localMatch[6] || 0);
    const dt = new Date(year, month - 1, day, hour, minute, second, 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Computes the exact UTC Date (as JS Date object) for a task reminder rule
 * in the user's local timezone, properly honoring Daylight Saving Time transitions.
 *
 * - For `1d_before`, we subtract 1 calendar day in local wall-clock time (`day - 1`),
 *   so an 8:00 AM task the day after a spring-forward/fall-back still reminds at 8:00 AM the prior day!
 * - For tasks with a dueDate but no dueTime, uses `defaultReminderTime` (default '08:00').
 */
export function computeTaskReminderUtcDate(
  dueDate: string | null,
  dueTime: string | null,
  defaultReminderTime: string,
  rule: TaskReminderRule
): Date | null {
  if (rule.preset === 'custom') {
    return parseLocalDateTimeInput(rule.customIso);
  }

  const ymd = parseDateYMD(dueDate);
  if (!ymd) return null;

  const { hours, minutes } = parseHHMM(dueTime || defaultReminderTime, '08:00');

  if (rule.preset === '1d_before') {
    // Wall-clock 1 calendar day earlier at the same local hour & minute (DST-safe)
    const dt = new Date(ymd.year, ymd.month - 1, ymd.day - 1, hours, minutes, 0, 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const baseLocal = new Date(ymd.year, ymd.month - 1, ymd.day, hours, minutes, 0, 0);
  if (Number.isNaN(baseLocal.getTime())) return null;

  switch (rule.preset) {
    case 'at_time':
      return baseLocal;
    case '10m_before':
      return new Date(baseLocal.getTime() - 10 * 60 * 1000);
    case '30m_before':
      return new Date(baseLocal.getTime() - 30 * 60 * 1000);
    case '1h_before':
      return new Date(baseLocal.getTime() - 60 * 60 * 1000);
    default:
      return baseLocal;
  }
}

/**
 * Checks whether a local JS Date falls inside quiet hours `[startHHMM, endHHMM)`.
 * Supports both overnight windows (e.g., 22:00 -> 06:30) and same-day windows (e.g., 13:00 -> 15:00).
 */
export function isTimeInQuietHours(
  localDate: Date,
  startHHMM: string,
  endHHMM: string
): boolean {
  const start = parseHHMM(startHHMM, '22:00');
  const end = parseHHMM(endHHMM, '06:30');
  const startMin = start.hours * 60 + start.minutes;
  const endMin = end.hours * 60 + end.minutes;

  if (startMin === endMin) return false;

  const currentMin = localDate.getHours() * 60 + localDate.getMinutes();

  if (startMin > endMin) {
    // Overnight window, e.g., 22:00 to 06:30
    return currentMin >= startMin || currentMin < endMin;
  }

  // Same-day window, e.g., 13:00 to 15:00
  return currentMin >= startMin && currentMin < endMin;
}

/**
 * Adjusts a scheduled reminder time so reminders falling inside Quiet Hours are held
 * until Quiet Hours end in local wall-clock time (DST-safe), unless high-priority
 * breakthrough is enabled and the task is high priority.
 */
export function applyQuietHours(
  scheduledDate: Date,
  prefs: Pick<
    NotificationPreferences,
    | 'quietHoursEnabled'
    | 'quietHoursStart'
    | 'quietHoursEnd'
    | 'quietHoursAllowHighPriority'
  >,
  priority: TaskPriority
): { effectiveDate: Date; deferredByQuietHours: boolean } {
  if (!prefs.quietHoursEnabled) {
    return { effectiveDate: scheduledDate, deferredByQuietHours: false };
  }

  if (priority === 'high' && prefs.quietHoursAllowHighPriority) {
    return { effectiveDate: scheduledDate, deferredByQuietHours: false };
  }

  if (!isTimeInQuietHours(scheduledDate, prefs.quietHoursStart, prefs.quietHoursEnd)) {
    return { effectiveDate: scheduledDate, deferredByQuietHours: false };
  }

  const start = parseHHMM(prefs.quietHoursStart, '22:00');
  const end = parseHHMM(prefs.quietHoursEnd, '06:30');
  const startMin = start.hours * 60 + start.minutes;
  const endMin = end.hours * 60 + end.minutes;
  const currentMin = scheduledDate.getHours() * 60 + scheduledDate.getMinutes();

  const year = scheduledDate.getFullYear();
  const month = scheduledDate.getMonth();
  let day = scheduledDate.getDate();

  if (startMin > endMin && currentMin >= startMin) {
    // Late evening before midnight -> defer to next morning at quietHoursEnd
    day += 1;
  }

  const deferred = new Date(year, month, day, end.hours, end.minutes, 0, 0);
  return { effectiveDate: deferred, deferredByQuietHours: true };
}

/**
 * Computes the reminder time for a synced Google Calendar event.
 * Always skips all-day events and cancelled events.
 */
export function computeCalendarEventReminderUtcDate(
  event: Pick<CalendarEvent, 'allDay' | 'status' | 'start'>,
  leadMinutes: CalendarReminderLeadMinutes,
  prefs: Pick<
    NotificationPreferences,
    | 'quietHoursEnabled'
    | 'quietHoursStart'
    | 'quietHoursEnd'
    | 'quietHoursAllowHighPriority'
  >
): Date | null {
  if (!leadMinutes || leadMinutes <= 0) return null;
  if (event.allDay) return null;
  if (event.status === 'cancelled') return null;

  const startDate = new Date(event.start);
  if (Number.isNaN(startDate.getTime())) return null;

  const rawRemind = new Date(startDate.getTime() - leadMinutes * 60 * 1000);
  const { effectiveDate } = applyQuietHours(rawRemind, prefs, 'none');
  return effectiveDate;
}

/**
 * Shifts a custom reminder rule by the calendar day delta between oldDueDate and newDueDate
 * (for recurring tasks spawning their next occurrence).
 */
export function shiftTaskReminderRulesForNextOccurrence(
  rules: TaskReminderRule[] | undefined,
  oldDueDate: string | null,
  newDueDate: string
): TaskReminderRule[] {
  if (!rules || rules.length === 0) return [];
  const oldYmd = parseDateYMD(oldDueDate);
  const newYmd = parseDateYMD(newDueDate);

  let dayDelta = 0;
  if (oldYmd && newYmd) {
    const oldUtc = Date.UTC(oldYmd.year, oldYmd.month - 1, oldYmd.day);
    const newUtc = Date.UTC(newYmd.year, newYmd.month - 1, newYmd.day);
    dayDelta = Math.round((newUtc - oldUtc) / 86400000);
  }

  return rules.map((rule, idx) => {
    const clonedId = `rem_${Date.now().toString(36)}_${idx}`;
    if (rule.preset !== 'custom' || !rule.customIso) {
      return {
        id: clonedId,
        preset: rule.preset,
        customIso: null,
      };
    }

    const parsed = parseLocalDateTimeInput(rule.customIso);
    if (!parsed || dayDelta === 0) {
      return {
        id: clonedId,
        preset: 'custom',
        customIso: rule.customIso,
      };
    }

    const shifted = new Date(
      parsed.getFullYear(),
      parsed.getMonth(),
      parsed.getDate() + dayDelta,
      parsed.getHours(),
      parsed.getMinutes(),
      0,
      0
    );
    return {
      id: clonedId,
      preset: 'custom',
      customIso: toLocalDateTimeInputValue(shifted),
    };
  });
}

export function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function describeReminderRule(rule: TaskReminderRule): string {
  switch (rule.preset) {
    case 'at_time':
      return 'At time of task';
    case '10m_before':
      return '10 minutes before';
    case '30m_before':
      return '30 minutes before';
    case '1h_before':
      return '1 hour before';
    case '1d_before':
      return '1 day before';
    case 'custom': {
      const dt = parseLocalDateTimeInput(rule.customIso);
      if (!dt) return 'Custom time';
      return `Custom (${formatReminderDateTime(dt)})`;
    }
    default:
      return 'Reminder';
  }
}

export function formatReminderDateTime(date: Date): string {
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatHHMMDisplay(hhmm: string): string {
  const { hours, minutes } = parseHHMM(hhmm, '08:00');
  const d = new Date(2025, 0, 1, hours, minutes);
  return d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function sanitizeTaskReminderRules(
  rules: TaskReminderRule[] | null | undefined
): TaskReminderRule[] {
  if (!Array.isArray(rules)) return [];
  const validPresets: ReminderOffsetPreset[] = [
    'at_time',
    '10m_before',
    '30m_before',
    '1h_before',
    '1d_before',
    'custom',
  ];

  const cleaned: TaskReminderRule[] = [];
  for (const item of rules.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const preset = validPresets.includes(item.preset) ? item.preset : 'at_time';
    const id =
      typeof item.id === 'string' && item.id.trim().length > 0
        ? item.id.trim().slice(0, 64)
        : `rule_${cleaned.length}_${Date.now().toString(36)}`;
    const customIso =
      preset === 'custom' && typeof item.customIso === 'string' && item.customIso.trim()
        ? item.customIso.trim().slice(0, 64)
        : null;
    cleaned.push({ id, preset, customIso });
  }
  return cleaned;
}
