import { CalendarEvent } from '../types/calendar';
import { Task } from '../types/planner';
import { addLocalDays as addDays, parseLocalNoon, toLocalDateString } from '../utils/recurrence';
import {
  getEventLocalStartDate,
  getEventLocalStartTimeHHMM,
} from '../utils/calendarUtils';
import {
  Client,
  MonthlySessionCount,
  Session,
  SessionRecurrence,
  SESSION_FORMAT_LABELS,
  SESSION_STATUS_LABELS,
} from './types';

/**
 * Extracts a privacy-safe first name for notifications and Today prompts.
 */
export function getClientFirstName(fullName: string): string {
  const cleaned = fullName.trim();
  if (!cleaned) return 'Client';
  const parts = cleaned.split(/\s+/);
  return parts[0] || 'Client';
}

/**
 * Formats a notification title for a coaching session respecting privacy rules:
 * - Always uses first name only by default
 * - Completely hides client name when `hideNamesInNotifications` is enabled
 */
export function formatSessionNotificationTitle(
  clientName: string | null | undefined,
  hideNamesInNotifications: boolean,
  startTime?: string | null
): string {
  const timeSuffix = startTime ? ` at ${formatHHMMShort(startTime)}` : '';
  if (hideNamesInNotifications || !clientName || !clientName.trim()) {
    return `Coaching session${timeSuffix}`;
  }
  return `Coaching session with ${getClientFirstName(clientName)}${timeSuffix}`;
}

export function formatHHMMShort(hhmm: string | null | undefined): string {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatShortDate(ymd: string | null | undefined): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '—';
  const d = parseLocalNoon(ymd);
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function daysBetweenYmd(earlierYmd: string, laterYmd: string): number {
  const a = parseLocalNoon(earlierYmd).getTime();
  const b = parseLocalNoon(laterYmd).getTime();
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

export function getLastSessionForClient(
  clientId: string,
  sessions: Session[],
  todayStr: string
): Session | null {
  const past = sessions
    .filter(
      (s) =>
        s.clientId === clientId &&
        s.status !== 'canceled' &&
        (s.status === 'completed' || s.date <= todayStr)
    )
    .sort((a, b) => {
      const cmp = b.date.localeCompare(a.date);
      if (cmp !== 0) return cmp;
      return (b.startTime || '').localeCompare(a.startTime || '');
    });
  return past[0] || null;
}

export function getNextScheduledSessionForClient(
  clientId: string,
  sessions: Session[],
  todayStr: string
): Session | null {
  const upcoming = sessions
    .filter(
      (s) =>
        s.clientId === clientId &&
        s.status === 'scheduled' &&
        s.date >= todayStr
    )
    .sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      if (cmp !== 0) return cmp;
      return (a.startTime || '').localeCompare(b.startTime || '');
    });
  return upcoming[0] || null;
}

/**
 * Flags an active, non-archived client as needing attention if they have had no completed
 * (or attended) session within `attentionDays` days (default 21).
 */
export function isClientNeedingAttention(
  client: Client,
  sessions: Session[],
  todayStr: string,
  attentionDays: number
): { needsAttention: boolean; daysSinceLast: number | null; reason: string } {
  if (client.archived || client.status !== 'active') {
    return { needsAttention: false, daysSinceLast: null, reason: '' };
  }

  const threshold = Math.max(1, Math.floor(attentionDays || 21));
  const completedSessions = sessions
    .filter((s) => s.clientId === client.id && s.status === 'completed')
    .sort((a, b) => b.date.localeCompare(a.date));

  if (completedSessions.length > 0) {
    const lastDate = completedSessions[0].date;
    const diff = daysBetweenYmd(lastDate, todayStr);
    if (diff > threshold) {
      return {
        needsAttention: true,
        daysSinceLast: diff,
        reason: `${diff}d since last session`,
      };
    }
    return { needsAttention: false, daysSinceLast: diff, reason: '' };
  }

  // No completed sessions yet: check days since startDate (or creation)
  const referenceYmd =
    client.startDate ||
    (client.createdAt ? toLocalDateString(client.createdAt) : todayStr);
  const diff = daysBetweenYmd(referenceYmd, todayStr);
  if (diff > threshold) {
    return {
      needsAttention: true,
      daysSinceLast: diff,
      reason: `No session logged in ${diff}d`,
    };
  }
  return { needsAttention: false, daysSinceLast: null, reason: '' };
}

/**
 * Returns true if a scheduled session's end time (or start time) has already passed.
 */
export function hasSessionTimePassed(session: Session, now: Date = new Date()): boolean {
  const todayStr = toLocalDateString(now);
  if (session.date < todayStr) return true;
  if (session.date > todayStr) return false;

  // Today: compare startTime + duration against current local time
  const [y, m, d] = session.date.split('-').map(Number);
  if (session.startTime && /^\d{2}:\d{2}$/.test(session.startTime)) {
    const [hh, mm] = session.startTime.split(':').map(Number);
    const startDt = new Date(y, m - 1, d, hh, mm, 0, 0);
    const endDt = new Date(startDt.getTime() + Math.max(15, session.duration || 60) * 60 * 1000);
    return now.getTime() >= endDt.getTime();
  }

  // If no start time on today's scheduled session, consider passed after 5:00 PM
  return now.getHours() >= 17;
}

export function isSessionMissingNotes(session: Session): boolean {
  return !session.notes.trim() && !session.keyTakeaways.trim();
}

/**
 * Scheduled sessions whose time has passed and that still don't have notes.
 * Used for Today view prompts ("Add notes for your session with [First Name]") and Weekly Review.
 */
export function getSessionsNeedingNotes(
  sessions: Session[],
  clients: Client[],
  now: Date = new Date()
): Array<{ session: Session; client: Client }> {
  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const cutoffYmd = addDays(toLocalDateString(now), -30);

  return sessions
    .filter((s) => {
      if (s.status !== 'scheduled' && s.status !== 'completed') return false;
      if (!isSessionMissingNotes(s)) return false;
      if (s.date < cutoffYmd) return false;
      if (s.status === 'scheduled' && !hasSessionTimePassed(s, now)) return false;
      const client = clientMap.get(s.clientId);
      return Boolean(client && !client.archived);
    })
    .map((session) => ({
      session,
      client: clientMap.get(session.clientId)!,
    }))
    .sort((a, b) => {
      const cmp = b.session.date.localeCompare(a.session.date);
      if (cmp !== 0) return cmp;
      return (b.session.startTime || '').localeCompare(a.session.startTime || '');
    });
}

/**
 * Generates future session dates for recurring session scheduling.
 */
export function buildRecurringSessionDates(
  startDateYmd: string,
  recurrence: SessionRecurrence,
  occurrences: number
): string[] {
  const count = recurrence === 'none' ? 1 : Math.min(12, Math.max(1, Math.floor(occurrences || 1)));
  const dates: string[] = [startDateYmd];
  if (count <= 1 || recurrence === 'none') return dates;

  const baseDate = parseLocalNoon(startDateYmd);
  const baseDay = baseDate.getDate();

  for (let i = 1; i < count; i++) {
    if (recurrence === 'weekly') {
      dates.push(addDays(startDateYmd, i * 7));
    } else if (recurrence === 'biweekly') {
      dates.push(addDays(startDateYmd, i * 14));
    } else if (recurrence === 'monthly') {
      const targetYear = baseDate.getFullYear();
      const targetMonth = baseDate.getMonth() + i;
      const daysInTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
      const clampedDay = Math.min(baseDay, daysInTargetMonth);
      const next = new Date(targetYear, targetMonth, clampedDay, 12, 0, 0, 0);
      dates.push(toLocalDateString(next));
    }
  }
  return dates;
}

/**
 * Extracts normalized date (YYYY-MM-DD), startTime (HH:MM | null), and duration (minutes)
 * from a synced Google Calendar event.
 */
export function extractScheduleFromCalendarEvent(event: CalendarEvent): {
  date: string;
  startTime: string | null;
  duration: number;
} {
  const date = getEventLocalStartDate(event) || toLocalDateString(new Date());
  const startTime = getEventLocalStartTimeHHMM(event);

  let duration = 60;
  if (!event.allDay) {
    const startMs = new Date(event.start).getTime();
    const endMs = new Date(event.end).getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
      const mins = Math.round((endMs - startMs) / 60000);
      duration = Math.min(600, Math.max(5, mins));
    }
  }

  return { date, startTime, duration };
}

/**
 * Suggests synced calendar events whose title contains the client's full or first name.
 */
export function suggestCalendarEventsForClient(
  clientName: string,
  events: CalendarEvent[],
  currentlyLinkedEventId?: string | null
): CalendarEvent[] {
  const cleaned = clientName.trim().toLowerCase();
  if (!cleaned) return [];
  const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
  const firstName = tokens[0] || cleaned;

  const matched = events.filter((ev) => {
    if (ev.status === 'cancelled') return false;
    if (currentlyLinkedEventId && ev.id === currentlyLinkedEventId) return true;
    const title = (ev.title || '').toLowerCase();
    if (title.includes(cleaned)) return true;
    // Word-boundary check on first name to avoid noisy substring hits
    const escaped = firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(title);
  });

  return matched.sort((a, b) => b.start.localeCompare(a.start)).slice(0, 20);
}

const COACHING_EVENT_PATTERNS: RegExp[] = [
  /\bcoaching\s*(?:session|call|check-?in)?\s*(?:with|[-–—:])\s*([A-Za-z][A-Za-z.'\- ]{1,40})/i,
  /\b([A-Za-z][A-Za-z.'\- ]{1,40})\s*(?:[-–—:]\s*)?coaching(?:\s+session)?\b/i,
  /\b1[:/]1\s*(?:with|[-–—:])\s*([A-Za-z][A-Za-z.'\- ]{1,40})/i,
  /\b(?:session|check-?in)\s+with\s+([A-Za-z][A-Za-z.'\- ]{1,40})/i,
  /\bmentoring\s*(?:with|[-–—:])\s*([A-Za-z][A-Za-z.'\- ]{1,40})/i,
];

const GENERIC_NON_NAMES = new Set([
  'team',
  'staff',
  'group',
  'all',
  'meeting',
  'sync',
  'call',
  'session',
  'coaching',
  'client',
  'clients',
  'prep',
  'notes',
  'review',
  'weekly',
  'monthly',
]);

/**
 * Detects whether a synced calendar event looks like a coaching session with a person
 * who isn't linked yet and doesn't match any existing client.
 */
export function detectUnknownCoachingCalendarEvent(
  event: CalendarEvent,
  clients: Client[],
  sessions: Session[],
  coachingAreaIds: Set<string>
): { isCandidate: boolean; guessedName: string } {
  if (event.status === 'cancelled' || event.allDay) {
    return { isCandidate: false, guessedName: '' };
  }

  // Already linked to a coaching session?
  if (sessions.some((s) => s.linkedCalendarEventId === event.id)) {
    return { isCandidate: false, guessedName: '' };
  }

  const title = (event.title || '').trim();
  if (!title) return { isCandidate: false, guessedName: '' };
  const titleLower = title.toLowerCase();

  // Check if title already matches an existing client name
  const matchesExistingClient = clients.some((c) => {
    const full = c.name.trim().toLowerCase();
    if (!full) return false;
    if (titleLower.includes(full)) return true;
    const first = getClientFirstName(c.name).toLowerCase();
    if (first.length < 3) return false;
    const escaped = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(title);
  });

  if (matchesExistingClient) {
    return { isCandidate: false, guessedName: '' };
  }

  // Match explicit coaching title patterns
  for (const pattern of COACHING_EVENT_PATTERNS) {
    const m = title.match(pattern);
    if (m && m[1]) {
      const candidate = m[1]
        .replace(/\([^)]*\)/g, '')
        .replace(/\b(call|session|meeting|zoom|video|phone|1:1)\b/gi, '')
        .trim();
      const firstWord = candidate.split(/\s+/)[0]?.toLowerCase() || '';
      if (candidate.length >= 2 && !GENERIC_NON_NAMES.has(firstWord)) {
        return { isCandidate: true, guessedName: candidate };
      }
    }
  }

  // Fallback: if the event is already mapped to a Coaching area, suggest creating a client/session
  if (event.areaId && coachingAreaIds.has(event.areaId)) {
    const stripped = title
      .replace(/\b(coaching|session|call|meeting|zoom|video|phone|check-?in|with)\b/gi, '')
      .replace(/[-–—:|/]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      isCandidate: true,
      guessedName: stripped.length >= 2 ? stripped.slice(0, 60) : title.slice(0, 60),
    };
  }

  return { isCandidate: false, guessedName: '' };
}

/**
 * Computes overview tab statistics: active clients, sessions this week & month,
 * attention list, upcoming 7 days, open follow-ups by client, and 6-month trend.
 */
export function computeCoachingOverviewStats(
  clients: Client[],
  sessions: Session[],
  tasks: Task[],
  todayStr: string,
  attentionDays: number
) {
  const nonArchivedClients = clients.filter((c) => !c.archived);
  const activeClients = nonArchivedClients.filter((c) => c.status === 'active');

  // Week bounds (Monday to Sunday in local time)
  const todayNoon = parseLocalNoon(todayStr);
  const dayOfWeek = todayNoon.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const weekStartYmd = addDays(todayStr, diffToMonday);
  const weekEndYmd = addDays(weekStartYmd, 6);

  const currentMonthPrefix = todayStr.slice(0, 7); // YYYY-MM

  const nonCanceledSessions = sessions.filter(
    (s) => s.status !== 'canceled' && s.status !== 'no_show'
  );

  const sessionsThisWeek = nonCanceledSessions.filter(
    (s) => s.date >= weekStartYmd && s.date <= weekEndYmd
  ).length;

  const sessionsThisMonth = nonCanceledSessions.filter((s) =>
    s.date.startsWith(currentMonthPrefix)
  ).length;

  const clientsNeedingAttention = activeClients
    .map((client) => ({
      client,
      ...isClientNeedingAttention(client, sessions, todayStr, attentionDays),
    }))
    .filter((entry) => entry.needsAttention)
    .sort((a, b) => (b.daysSinceLast ?? 0) - (a.daysSinceLast ?? 0));

  const next7EndYmd = addDays(todayStr, 7);
  const clientMap = new Map(clients.map((c) => [c.id, c]));

  const upcomingSessions7Days = sessions
    .filter(
      (s) =>
        s.status === 'scheduled' &&
        s.date >= todayStr &&
        s.date <= next7EndYmd &&
        clientMap.has(s.clientId) &&
        !clientMap.get(s.clientId)!.archived
    )
    .map((session) => ({
      session,
      client: clientMap.get(session.clientId)!,
    }))
    .sort((a, b) => {
      const cmp = a.session.date.localeCompare(b.session.date);
      if (cmp !== 0) return cmp;
      return (a.session.startTime || '').localeCompare(b.session.startTime || '');
    });

  // Open follow-up tasks linked to clients, grouped by client
  const openFollowUpsByClientMap = new Map<string, { client: Client; tasks: Task[] }>();
  for (const task of tasks) {
    if (task.status !== 'open' || !task.clientId) continue;
    const client = clientMap.get(task.clientId);
    if (!client || client.archived) continue;
    if (!openFollowUpsByClientMap.has(client.id)) {
      openFollowUpsByClientMap.set(client.id, { client, tasks: [] });
    }
    openFollowUpsByClientMap.get(client.id)!.tasks.push(task);
  }
  const openFollowUpsByClient = Array.from(openFollowUpsByClientMap.values()).sort(
    (a, b) => a.client.name.localeCompare(b.client.name)
  );

  // Sessions per month for the last 6 months (including current month)
  const monthlySeries: MonthlySessionCount[] = [];
  const baseYear = todayNoon.getFullYear();
  const baseMonth = todayNoon.getMonth();

  for (let offset = 5; offset >= 0; offset--) {
    const dt = new Date(baseYear, baseMonth - offset, 1, 12, 0, 0, 0);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const monthKey = `${yyyy}-${mm}`;
    const label = dt.toLocaleDateString(undefined, { month: 'short' });
    const count = nonCanceledSessions.filter((s) =>
      s.date.startsWith(monthKey)
    ).length;
    monthlySeries.push({ monthKey, label, count });
  }

  return {
    activeClientsCount: activeClients.length,
    totalClientsCount: nonArchivedClients.length,
    sessionsThisWeek,
    sessionsThisMonth,
    clientsNeedingAttention,
    upcomingSessions7Days,
    openFollowUpsByClient,
    monthlySeries,
  };
}

/**
 * Hashes a coaching PIN with SHA-256 (client-side salted per user ID).
 */
export async function hashCoachingPin(uid: string, pin: string): Promise<string> {
  const clean = pin.trim();
  const payload = new TextEncoder().encode(`cadence_coaching_pin_v1:${uid}:${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', payload);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Builds a clean plain-text export of one client's profile, sessions, notes, and linked tasks.
 */
export function buildClientExportText(
  client: Client,
  sessions: Session[],
  linkedTasks: Task[]
): string {
  const sortedSessions = [...sessions].sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    if (cmp !== 0) return cmp;
    return (b.startTime || '').localeCompare(a.startTime || '');
  });

  const lines: string[] = [];
  lines.push(`CLIENT RECORD: ${client.name}`);
  lines.push(`Exported: ${new Date().toLocaleString()}`);
  lines.push('============================================================');
  lines.push(`Status: ${client.status}`);
  if (client.startDate) lines.push(`Start Date: ${client.startDate}`);
  if (client.contactEmail) lines.push(`Email: ${client.contactEmail}`);
  if (client.contactPhone) lines.push(`Phone: ${client.contactPhone}`);
  lines.push('');

  lines.push('GOALS');
  lines.push('------------------------------------------------------------');
  lines.push(client.goals.trim() || '(None recorded)');
  lines.push('');

  lines.push('GENERAL NOTES');
  lines.push('------------------------------------------------------------');
  lines.push(client.notes.trim() || '(None recorded)');
  lines.push('');

  lines.push(`LINKED FOLLOW-UP TASKS (${linkedTasks.length})`);
  lines.push('------------------------------------------------------------');
  if (linkedTasks.length === 0) {
    lines.push('(None)');
  } else {
    for (const t of linkedTasks) {
      const box = t.status === 'done' ? '[x]' : '[ ]';
      const waiting = t.waitingOnClient ? ' [Waiting on client]' : '';
      const due = t.dueDate ? ` (Due ${t.dueDate})` : '';
      lines.push(`${box} ${t.title}${waiting}${due}`);
    }
  }
  lines.push('');

  lines.push(`SESSIONS (${sortedSessions.length})`);
  lines.push('============================================================');
  if (sortedSessions.length === 0) {
    lines.push('(No sessions recorded)');
  } else {
    for (const s of sortedSessions) {
      const timePart = s.startTime ? ` at ${formatHHMMShort(s.startTime)}` : '';
      lines.push(
        `\n${s.date}${timePart} | ${s.duration} min | ${SESSION_FORMAT_LABELS[s.format]} | ${SESSION_STATUS_LABELS[s.status]}`
      );
      if (s.topic.trim()) lines.push(`Topic: ${s.topic.trim()}`);
      if (s.notes.trim()) {
        lines.push('Notes:');
        lines.push(s.notes.trim());
      }
      if (s.keyTakeaways.trim()) {
        lines.push('Key Takeaways:');
        lines.push(s.keyTakeaways.trim());
      }
      if (s.commitments.length > 0) {
        lines.push('Client Commitments:');
        s.commitments.forEach((c) => lines.push(`  - ${c.text}`));
      }
      if (s.nextSteps.length > 0) {
        lines.push('My Follow-ups / Next Steps:');
        s.nextSteps.forEach((n) => lines.push(`  - ${n.text}`));
      }
      lines.push('------------------------------------------------------------');
    }
  }

  return lines.join('\n');
}

/**
 * Triggers a direct `.txt` file download for one client's record.
 */
export function downloadClientExportText(
  client: Client,
  sessions: Session[],
  linkedTasks: Task[]
): void {
  const content = buildClientExportText(client, sessions, linkedTasks);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeName = client.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'client';
  const a = document.createElement('a');
  a.href = url;
  a.download = `coaching-${safeName}-${toLocalDateString(new Date())}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a print-to-PDF view inside a hidden iframe (never uses window.open).
 */
export function exportClientAsPrintablePdf(
  client: Client,
  sessions: Session[],
  linkedTasks: Task[]
): void {
  const sortedSessions = [...sessions].sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    if (cmp !== 0) return cmp;
    return (b.startTime || '').localeCompare(a.startTime || '');
  });

  const sessionsHtml =
    sortedSessions.length === 0
      ? '<p style="color:#64748b;">No sessions recorded.</p>'
      : sortedSessions
          .map((s) => {
            const timePart = s.startTime ? ` · ${formatHHMMShort(s.startTime)}` : '';
            const commitmentsHtml =
              s.commitments.length > 0
                ? `<div class="sub"><strong>Client commitments</strong><ul>${s.commitments
                    .map((c) => `<li>${escapeHtml(c.text)}</li>`)
                    .join('')}</ul></div>`
                : '';
            const nextStepsHtml =
              s.nextSteps.length > 0
                ? `<div class="sub"><strong>My follow-ups</strong><ul>${s.nextSteps
                    .map((n) => `<li>${escapeHtml(n.text)}</li>`)
                    .join('')}</ul></div>`
                : '';
            return `
              <div class="session">
                <div class="session-meta">${escapeHtml(s.date)}${escapeHtml(timePart)} · ${s.duration} min · ${escapeHtml(SESSION_FORMAT_LABELS[s.format])} · ${escapeHtml(SESSION_STATUS_LABELS[s.status])}</div>
                ${s.topic.trim() ? `<div class="session-topic">${escapeHtml(s.topic.trim())}</div>` : ''}
                ${s.notes.trim() ? `<div class="pre">${escapeHtml(s.notes.trim())}</div>` : ''}
                ${s.keyTakeaways.trim() ? `<div class="sub"><strong>Key takeaways</strong><div class="pre">${escapeHtml(s.keyTakeaways.trim())}</div></div>` : ''}
                ${commitmentsHtml}
                ${nextStepsHtml}
              </div>`;
          })
          .join('');

  const tasksHtml =
    linkedTasks.length === 0
      ? '<p style="color:#64748b;">No linked tasks.</p>'
      : `<ul>${linkedTasks
          .map((t) => {
            const statusMark = t.status === 'done' ? '✓' : '○';
            const waiting = t.waitingOnClient ? ' (Waiting on client)' : '';
            const due = t.dueDate ? ` — Due ${t.dueDate}` : '';
            return `<li>${statusMark} ${escapeHtml(t.title)}${escapeHtml(waiting)}${escapeHtml(due)}</li>`;
          })
          .join('')}</ul>`;

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Client Record — ${escapeHtml(client.name)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; font-size: 13px; }
    h1 { font-size: 22px; margin: 0 0 4px 0; }
    .meta { color: #475569; font-size: 12px; margin-bottom: 20px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #475569; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin: 22px 0 10px 0; }
    .pre { white-space: pre-wrap; margin: 6px 0; }
    .session { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; page-break-inside: avoid; }
    .session-meta { font-size: 11px; color: #475569; font-weight: 600; }
    .session-topic { font-size: 14px; font-weight: 600; margin-top: 4px; }
    .sub { margin-top: 8px; }
    ul { margin: 4px 0 0 18px; padding: 0; }
    li { margin: 2px 0; }
  </style>
</head>
<body>
  <h1>${escapeHtml(client.name)}</h1>
  <div class="meta">
    Status: ${escapeHtml(client.status)}
    ${client.startDate ? ` · Start: ${escapeHtml(client.startDate)}` : ''}
    ${client.contactEmail ? ` · ${escapeHtml(client.contactEmail)}` : ''}
    ${client.contactPhone ? ` · ${escapeHtml(client.contactPhone)}` : ''}
    · Exported ${escapeHtml(new Date().toLocaleDateString())}
  </div>
  <h2>Goals</h2>
  <div class="pre">${escapeHtml(client.goals.trim() || 'None recorded.')}</div>
  <h2>General Notes</h2>
  <div class="pre">${escapeHtml(client.notes.trim() || 'None recorded.')}</div>
  <h2>Linked Follow-up Tasks (${linkedTasks.length})</h2>
  ${tasksHtml}
  <h2>Sessions (${sortedSessions.length})</h2>
  ${sessionsHtml}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(cleanup, 1500);
    }
  }, 150);
}
