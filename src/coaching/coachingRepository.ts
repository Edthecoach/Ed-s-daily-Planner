import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { CalendarEvent } from '../types/calendar';
import { generateSafeId, VALIDATION_LIMITS } from '../services/plannerRepository';
import {
  Client,
  ClientStatus,
  CreateClientInput,
  CreateSessionInput,
  Session,
  SessionActionItem,
  SessionFormat,
  SessionRecurrence,
  SessionReminderPreset,
  SessionStatus,
  UpdateClientInput,
  UpdateSessionInput,
} from './types';
import {
  buildRecurringSessionDates,
  extractScheduleFromCalendarEvent,
} from './coachingUtils';

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

function sanitizeYmd(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return VALIDATION_LIMITS.DATE_PATTERN.test(trimmed) ? trimmed : null;
}

function sanitizeTime(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return VALIDATION_LIMITS.TIME_PATTERN.test(trimmed) ? trimmed : null;
}

function sanitizeHexColor(val: string | undefined): string {
  if (val && VALIDATION_LIMITS.HEX_COLOR_PATTERN.test(val)) return val;
  return '#059669';
}

function sanitizeActionItems(raw: unknown): SessionActionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 30)
    .map((item, idx) => ({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `act_${idx}_${Date.now().toString(36)}`,
      text: typeof item.text === 'string' ? item.text.trim().slice(0, 300) : '',
      linkedTaskId:
        typeof item.linkedTaskId === 'string' && item.linkedTaskId.trim()
          ? item.linkedTaskId.trim().slice(0, 128)
          : null,
    }))
    .filter((item) => item.text.length > 0);
}

// ============================================================================
// Clients Data Access (/clients)
// ============================================================================

export function subscribeToClients(
  uid: string,
  onData: (clients: Client[]) => void
): () => void {
  const path = 'clients';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Client[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id || docSnap.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          name: d.name || 'Unnamed client',
          status: (d.status as ClientStatus) || 'active',
          startDate: sanitizeYmd(d.startDate),
          contactEmail: typeof d.contactEmail === 'string' ? d.contactEmail : '',
          contactPhone: typeof d.contactPhone === 'string' ? d.contactPhone : '',
          goals: typeof d.goals === 'string' ? d.goals : '',
          notes: typeof d.notes === 'string' ? d.notes : '',
          colorTag: sanitizeHexColor(d.colorTag),
          archived: Boolean(d.archived),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createClient(
  uid: string,
  input: CreateClientInput
): Promise<string> {
  const id = generateSafeId('client');
  const path = `clients/${id}`;
  const cleanName = input.name.trim().slice(0, 120) || 'Unnamed client';

  try {
    await setDoc(doc(db, 'clients', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      name: cleanName,
      status: input.status || 'active',
      startDate: sanitizeYmd(input.startDate),
      contactEmail: (input.contactEmail || '').trim().slice(0, 254),
      contactPhone: (input.contactPhone || '').trim().slice(0, 40),
      goals: (input.goals || '').slice(0, 4000),
      notes: (input.notes || '').slice(0, 10000),
      colorTag: sanitizeHexColor(input.colorTag),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateClient(
  clientId: string,
  input: UpdateClientInput
): Promise<void> {
  const path = `clients/${clientId}`;
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      name: input.name.trim().slice(0, 120) || 'Unnamed client',
      status: input.status,
      startDate: sanitizeYmd(input.startDate),
      contactEmail: input.contactEmail.trim().slice(0, 254),
      contactPhone: input.contactPhone.trim().slice(0, 40),
      goals: input.goals.slice(0, 4000),
      notes: input.notes.slice(0, 10000),
      colorTag: sanitizeHexColor(input.colorTag),
      archived: Boolean(input.archived),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveClientNotes(
  clientId: string,
  notes: string
): Promise<void> {
  const path = `clients/${clientId}`;
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      notes: notes.slice(0, 10000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveClientGoals(
  clientId: string,
  goals: string
): Promise<void> {
  const path = `clients/${clientId}`;
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      goals: goals.slice(0, 4000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setClientArchived(
  clientId: string,
  archived: boolean
): Promise<void> {
  const path = `clients/${clientId}`;
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      archived: Boolean(archived),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteClientWithSessions(
  clientId: string,
  allSessions: Session[]
): Promise<string[]> {
  const path = `clients/${clientId}`;
  const clientSessions = allSessions.filter((s) => s.clientId === clientId);
  const deletedSessionIds = clientSessions.map((s) => s.id);

  try {
    const batch = writeBatch(db);
    for (const s of clientSessions) {
      batch.delete(doc(db, 'sessions', s.id));
    }
    batch.delete(doc(db, 'clients', clientId));
    await batch.commit();
    return deletedSessionIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Sessions Data Access (/sessions)
// ============================================================================

export function subscribeToSessions(
  uid: string,
  onData: (sessions: Session[]) => void
): () => void {
  const path = 'sessions';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Session[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id || docSnap.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          clientId: d.clientId,
          date: sanitizeYmd(d.date) || new Date().toISOString().slice(0, 10),
          startTime: sanitizeTime(d.startTime),
          duration: Math.min(600, Math.max(5, Number(d.duration) || 60)),
          format: (d.format as SessionFormat) || 'video',
          topic: typeof d.topic === 'string' ? d.topic : '',
          notes: typeof d.notes === 'string' ? d.notes : '',
          keyTakeaways: typeof d.keyTakeaways === 'string' ? d.keyTakeaways : '',
          commitments: sanitizeActionItems(d.commitments),
          nextSteps: sanitizeActionItems(d.nextSteps),
          status: (d.status as SessionStatus) || 'scheduled',
          linkedCalendarEventId:
            typeof d.linkedCalendarEventId === 'string' && d.linkedCalendarEventId
              ? d.linkedCalendarEventId
              : null,
          recurrence: (d.recurrence as SessionRecurrence) || 'none',
          reminderPreset: (d.reminderPreset as SessionReminderPreset) || 'none',
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        if (cmp !== 0) return cmp;
        return (b.startTime || '').localeCompare(a.startTime || '');
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createSession(
  uid: string,
  input: CreateSessionInput
): Promise<Session> {
  const id = generateSafeId('sess');
  const path = `sessions/${id}`;
  const cleanDate = sanitizeYmd(input.date) || new Date().toISOString().slice(0, 10);
  const cleanStartTime = sanitizeTime(input.startTime);
  const cleanDuration = Math.min(600, Math.max(5, Math.round(Number(input.duration) || 60)));
  const cleanCommitments = sanitizeActionItems(input.commitments);
  const cleanNextSteps = sanitizeActionItems(input.nextSteps);

  try {
    await setDoc(doc(db, 'sessions', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      clientId: input.clientId,
      date: cleanDate,
      startTime: cleanStartTime,
      duration: cleanDuration,
      format: input.format,
      topic: input.topic.trim().slice(0, 200),
      notes: input.notes.slice(0, 20000),
      keyTakeaways: input.keyTakeaways.slice(0, 5000),
      commitments: cleanCommitments,
      nextSteps: cleanNextSteps,
      status: input.status,
      linkedCalendarEventId: input.linkedCalendarEventId ?? null,
      recurrence: input.recurrence,
      reminderPreset: input.reminderPreset,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id,
      ownerId: uid,
      areaId: input.areaId,
      clientId: input.clientId,
      date: cleanDate,
      startTime: cleanStartTime,
      duration: cleanDuration,
      format: input.format,
      topic: input.topic.trim().slice(0, 200),
      notes: input.notes.slice(0, 20000),
      keyTakeaways: input.keyTakeaways.slice(0, 5000),
      commitments: cleanCommitments,
      nextSteps: cleanNextSteps,
      status: input.status,
      linkedCalendarEventId: input.linkedCalendarEventId ?? null,
      recurrence: input.recurrence,
      reminderPreset: input.reminderPreset,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Schedules a session and (when recurrence !== 'none') creates up to `occurrences`
 * scheduled sessions cleanly in a single batch.
 */
export async function createScheduledSessionsSeries(
  uid: string,
  input: CreateSessionInput,
  occurrences: number
): Promise<Session[]> {
  const dates = buildRecurringSessionDates(input.date, input.recurrence, occurrences);
  const cleanStartTime = sanitizeTime(input.startTime);
  const cleanDuration = Math.min(600, Math.max(5, Math.round(Number(input.duration) || 60)));
  const cleanCommitments = sanitizeActionItems(input.commitments);
  const cleanNextSteps = sanitizeActionItems(input.nextSteps);
  const created: Session[] = [];

  try {
    const batch = writeBatch(db);
    for (let idx = 0; idx < dates.length; idx++) {
      const id = generateSafeId('sess');
      const d = dates[idx];
      const linkedEventId = idx === 0 ? input.linkedCalendarEventId ?? null : null;

      batch.set(doc(db, 'sessions', id), {
        id,
        ownerId: uid,
        areaId: input.areaId,
        clientId: input.clientId,
        date: d,
        startTime: cleanStartTime,
        duration: cleanDuration,
        format: input.format,
        topic: input.topic.trim().slice(0, 200),
        notes: idx === 0 ? input.notes.slice(0, 20000) : '',
        keyTakeaways: idx === 0 ? input.keyTakeaways.slice(0, 5000) : '',
        commitments: idx === 0 ? cleanCommitments : [],
        nextSteps: idx === 0 ? cleanNextSteps : [],
        status: input.status,
        linkedCalendarEventId: linkedEventId,
        recurrence: input.recurrence,
        reminderPreset: input.reminderPreset,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      created.push({
        id,
        ownerId: uid,
        areaId: input.areaId,
        clientId: input.clientId,
        date: d,
        startTime: cleanStartTime,
        duration: cleanDuration,
        format: input.format,
        topic: input.topic.trim().slice(0, 200),
        notes: idx === 0 ? input.notes.slice(0, 20000) : '',
        keyTakeaways: idx === 0 ? input.keyTakeaways.slice(0, 5000) : '',
        commitments: idx === 0 ? cleanCommitments : [],
        nextSteps: idx === 0 ? cleanNextSteps : [],
        status: input.status,
        linkedCalendarEventId: linkedEventId,
        recurrence: input.recurrence,
        reminderPreset: input.reminderPreset,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'sessions');
  }
}

export async function updateSession(
  sessionId: string,
  input: UpdateSessionInput
): Promise<void> {
  const path = `sessions/${sessionId}`;
  const cleanDate = sanitizeYmd(input.date) || new Date().toISOString().slice(0, 10);
  const cleanStartTime = sanitizeTime(input.startTime);
  const cleanDuration = Math.min(600, Math.max(5, Math.round(Number(input.duration) || 60)));

  try {
    await updateDoc(doc(db, 'sessions', sessionId), {
      date: cleanDate,
      startTime: cleanStartTime,
      duration: cleanDuration,
      format: input.format,
      topic: input.topic.trim().slice(0, 200),
      notes: input.notes.slice(0, 20000),
      keyTakeaways: input.keyTakeaways.slice(0, 5000),
      commitments: sanitizeActionItems(input.commitments),
      nextSteps: sanitizeActionItems(input.nextSteps),
      status: input.status,
      linkedCalendarEventId: input.linkedCalendarEventId ?? null,
      recurrence: input.recurrence,
      reminderPreset: input.reminderPreset,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSessionActionItems(
  sessionId: string,
  commitments: SessionActionItem[],
  nextSteps: SessionActionItem[]
): Promise<void> {
  const path = `sessions/${sessionId}`;
  try {
    await updateDoc(doc(db, 'sessions', sessionId), {
      commitments: sanitizeActionItems(commitments),
      nextSteps: sanitizeActionItems(nextSteps),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSession(sessionId: string): Promise<void> {
  const path = `sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'sessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Keeps any sessions linked to a synced Google Calendar event automatically up to date
 * when the calendar event's date, start time, or duration changes after a sync.
 * Writes ONLY when values actually differ (quota-safe).
 */
export async function syncLinkedSessionsWithCalendarEvents(
  sessions: Session[],
  events: CalendarEvent[]
): Promise<Session[]> {
  if (sessions.length === 0 || events.length === 0) return [];
  const eventsById = new Map(events.map((e) => [e.id, e]));
  const updatedSessions: Session[] = [];

  try {
    const batch = writeBatch(db);
    let writeCount = 0;

    for (const session of sessions) {
      if (!session.linkedCalendarEventId) continue;
      const ev = eventsById.get(session.linkedCalendarEventId);
      if (!ev || ev.status === 'cancelled') continue;

      const extracted = extractScheduleFromCalendarEvent(ev);
      if (
        extracted.date !== session.date ||
        extracted.startTime !== session.startTime ||
        extracted.duration !== session.duration
      ) {
        batch.update(doc(db, 'sessions', session.id), {
          date: extracted.date,
          startTime: extracted.startTime,
          duration: extracted.duration,
          updatedAt: serverTimestamp(),
        });
        writeCount++;
        updatedSessions.push({
          ...session,
          date: extracted.date,
          startTime: extracted.startTime,
          duration: extracted.duration,
        });
      }
    }

    if (writeCount > 0) {
      await batch.commit();
    }
    return updatedSessions;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'sessions');
  }
}
