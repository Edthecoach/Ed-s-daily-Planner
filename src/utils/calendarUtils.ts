import { Area } from '../types/planner';
import {
  CalendarEvent,
  CalendarKeywordRule,
  CalendarMapping,
} from '../types/calendar';
import { toLocalDateString } from './recurrence';

/**
 * Resolves which Area an event belongs to:
 * 1. Keyword rule match (case-insensitive substring on event title) overrides calendar default.
 * 2. Otherwise falls back to the calendar's defaultAreaId.
 * 3. If neither matches, returns null (no area, neutral display color).
 */
export function resolveEventAreaId(
  title: string,
  calendarMapping: CalendarMapping | undefined,
  keywordRules: CalendarKeywordRule[]
): string | null {
  const lowerTitle = (title || '').toLowerCase();
  for (const rule of keywordRules) {
    const cleanKeyword = rule.keyword.trim().toLowerCase();
    if (cleanKeyword && lowerTitle.includes(cleanKeyword) && rule.areaId) {
      return rule.areaId;
    }
  }
  return calendarMapping?.defaultAreaId ?? null;
}

/**
 * Resolves display color for an event:
 * - If mapped to an Area, use the Area's color (or the calendar's custom color if it matches calendar default).
 * - If not mapped to any Area, show in a neutral slate color (#64748b).
 */
export function resolveEventDisplayColor(
  event: CalendarEvent,
  areasMap: Map<string, Area>,
  calendarsMap: Map<string, CalendarMapping>
): string {
  if (!event.areaId) {
    return '#64748b'; // Neutral color for unmatched events
  }
  const cal = calendarsMap.get(event.calendarId);
  const area = areasMap.get(event.areaId);
  // If event came from calendar default area and user chose a calendar color, respect area color or calendar color
  if (area) {
    if (cal && cal.defaultAreaId === event.areaId && cal.color) {
      return cal.color;
    }
    return area.color;
  }
  return '#64748b';
}

/**
 * Returns the local YYYY-MM-DD start date of a CalendarEvent.
 */
export function getEventLocalStartDate(event: CalendarEvent): string {
  if (event.allDay) {
    return event.start.slice(0, 10);
  }
  const dt = new Date(event.start);
  if (Number.isNaN(dt.getTime())) {
    return event.start.slice(0, 10);
  }
  return toLocalDateString(dt);
}

/**
 * Returns the local HH:MM (24-hour) start time of a timed CalendarEvent, or null if allDay.
 */
export function getEventLocalStartTimeHHMM(event: CalendarEvent): string | null {
  if (event.allDay) return null;
  const dt = new Date(event.start);
  if (Number.isNaN(dt.getTime())) return null;
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Determines whether a CalendarEvent occurs on a specific local date (YYYY-MM-DD).
 * Handles all-day events (exclusive end date in Google Calendar) and timed events in local timezone.
 */
export function doesEventOccurOnLocalDate(
  event: CalendarEvent,
  targetDateStr: string
): boolean {
  if (event.status === 'cancelled') return false;

  if (event.allDay) {
    const startStr = event.start.slice(0, 10);
    const endStr = event.end.slice(0, 10);
    if (endStr <= startStr) {
      return targetDateStr === startStr;
    }
    // Google Calendar all-day end date is exclusive
    return targetDateStr >= startStr && targetDateStr < endStr;
  }

  const startDt = new Date(event.start);
  const endDt = new Date(event.end);
  if (Number.isNaN(startDt.getTime())) return false;

  const startDateStr = toLocalDateString(startDt);
  if (Number.isNaN(endDt.getTime()) || endDt.getTime() <= startDt.getTime()) {
    return targetDateStr === startDateStr;
  }

  // Subtract 1ms from endDt so an event ending exactly at 00:00:00 doesn't spill into the next day
  const inclusiveEndDt = new Date(endDt.getTime() - 1);
  const endDateStr = toLocalDateString(inclusiveEndDt);

  return targetDateStr >= startDateStr && targetDateStr <= endDateStr;
}

/**
 * Returns true if the event ends on or after the given local date string (used for upcoming events).
 */
export function isEventUpcomingFromDate(
  event: CalendarEvent,
  fromDateStr: string
): boolean {
  if (event.status === 'cancelled') return false;
  if (event.allDay) {
    const startStr = event.start.slice(0, 10);
    const endStr = event.end.slice(0, 10);
    if (endStr <= startStr) {
      return startStr >= fromDateStr;
    }
    return endStr > fromDateStr;
  }

  const endDt = new Date(event.end);
  if (Number.isNaN(endDt.getTime())) {
    return getEventLocalStartDate(event) >= fromDateStr;
  }
  const inclusiveEndDt = new Date(endDt.getTime() - 1);
  return toLocalDateString(inclusiveEndDt) >= fromDateStr;
}

/**
 * Sorts events for a day: all-day events first, then chronological by start time, then title.
 */
export function sortEventsForDay(events: CalendarEvent[]): CalendarEvent[] {
  return [...events].sort((a, b) => {
    if (a.allDay && !b.allDay) return -1;
    if (!a.allDay && b.allDay) return 1;
    if (a.allDay && b.allDay) return a.title.localeCompare(b.title);
    const aMs = new Date(a.start).getTime();
    const bMs = new Date(b.start).getTime();
    if (aMs !== bMs) return aMs - bMs;
    return a.title.localeCompare(b.title);
  });
}

/**
 * Formats an event's time range in the user's local timezone (or "All day").
 */
export function formatEventTimeRange(event: CalendarEvent): string {
  if (event.allDay) return 'All day';
  const startDt = new Date(event.start);
  const endDt = new Date(event.end);
  if (Number.isNaN(startDt.getTime())) return '';

  const opts: Intl.DateTimeFormatOptions = {
    hour: 'numeric',
    minute: '2-digit',
  };
  const startStr = startDt.toLocaleTimeString(undefined, opts);
  if (Number.isNaN(endDt.getTime()) || endDt.getTime() <= startDt.getTime()) {
    return startStr;
  }
  const endStr = endDt.toLocaleTimeString(undefined, opts);
  return `${startStr} – ${endStr}`;
}

/**
 * Formats a timed task's HH:MM string into local 12/24h time matching event time formatting.
 */
export function formatLocalTimeFromHHMM(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Detects overlapping timed events within a list of events.
 * Returns a Set of event IDs that overlap with at least one other timed event.
 */
export function findOverlappingEventIds(events: CalendarEvent[]): Set<string> {
  const overlapping = new Set<string>();
  const timed = events
    .filter((e) => !e.allDay && e.status !== 'cancelled')
    .map((e) => ({
      id: e.id,
      startMs: new Date(e.start).getTime(),
      endMs: new Date(e.end).getTime(),
    }))
    .filter(
      (e) =>
        !Number.isNaN(e.startMs) &&
        !Number.isNaN(e.endMs) &&
        e.endMs > e.startMs
    )
    .sort((a, b) => a.startMs - b.startMs);

  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      // Because sorted by startMs, if j starts at or after i ends, no further j can overlap i
      if (timed[j].startMs >= timed[i].endMs) {
        break;
      }
      overlapping.add(timed[i].id);
      overlapping.add(timed[j].id);
    }
  }

  return overlapping;
}
