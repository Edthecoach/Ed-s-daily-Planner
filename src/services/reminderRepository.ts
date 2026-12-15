import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDocs,
  getDocsFromServer,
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
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { CalendarEvent } from '../types/calendar';
import { Task, TaskPriority } from '../types/planner';
import {
  NotificationPreferences,
  ReminderOffsetPreset,
  ReminderRecord,
  ReminderSourceType,
  ReminderStatus,
} from '../types/reminders';
import {
  applyQuietHours,
  computeCalendarEventReminderUtcDate,
  computeTaskReminderUtcDate,
} from '../utils/reminderUtils';
import { Client, Session } from '../coaching/types';
import { formatSessionNotificationTitle } from '../coaching/coachingUtils';
import { addLocalDays as addDays } from '../utils/recurrence';

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

function makeSafeDocId(raw: string): string {
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  const cleanPrefix = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return `rem_${cleanPrefix}_${hash.toString(36)}`.slice(0, 128);
}

function isFirestorePermissionOrNotFound(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code === 'permission-denied' ||
    code === 'firestore/permission-denied' ||
    code === 'not-found' ||
    code === 'firestore/not-found' ||
    /missing or insufficient permissions|no document to update/i.test(msg)
  );
}

/**
 * Queries the user's reminders collection (which always satisfies `allow list`)
 * to safely check whether a specific reminder document still exists on the server
 * without triggering a `resource == null` denial on single-document `allow get`.
 */
async function fetchServerRemindersMap(
  uid: string
): Promise<Map<string, DocumentData> | null> {
  const q = query(
    collection(db, 'reminders'),
    where('ownerId', '==', uid),
    limit(500)
  );
  try {
    const snap = await getDocsFromServer(q);
    const map = new Map<string, DocumentData>();
    for (const d of snap.docs) {
      map.set(d.id, d.data());
    }
    return map;
  } catch {
    try {
      const snap = await getDocs(q);
      const map = new Map<string, DocumentData>();
      for (const d of snap.docs) {
        map.set(d.id, d.data());
      }
      return map;
    } catch {
      return null;
    }
  }
}

async function findServerReminderDoc(
  uid: string,
  reminderId: string
): Promise<{ found: boolean; data?: DocumentData } | null> {
  const map = await fetchServerRemindersMap(uid);
  if (!map) return null;
  const data = map.get(reminderId);
  return data ? { found: true, data } : { found: false };
}

export function subscribeToReminders(
  uid: string,
  onData: (reminders: ReminderRecord[]) => void
): () => void {
  const path = 'reminders';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ReminderRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          sourceType: (d.sourceType as ReminderSourceType) || 'task',
          taskId: d.taskId ?? null,
          calendarEventId: d.calendarEventId ?? null,
          sessionId: d.sessionId ?? null,
          familyDateId: d.familyDateId ?? null,
          serviceRoleId: d.serviceRoleId ?? null,
          seriesId: d.seriesId ?? null,
          ruleId: d.ruleId || 'default',
          preset: (d.preset as ReminderOffsetPreset) || 'at_time',
          title: d.title || '',
          priority: (d.priority as TaskPriority) || 'none',
          remindAt: toDateOrNull(d.remindAt) || new Date(),
          status: (d.status as ReminderStatus) || 'pending',
          sentAt: toDateOrNull(d.sentAt),
          dispatchLockId: d.dispatchLockId ?? null,
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => a.remindAt.getTime() - b.remindAt.getTime());
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

/**
 * Synchronizes the `/reminders` documents for a single task based on its `reminderRules`,
 * status, dueDate/dueTime, priority, and user notification preferences.
 *
 * - If task is done or has no rules, deletes all pending reminders for that task.
 * - Creates/updates pending reminders for active rules.
 * - Removes stale pending reminders whose rules were removed.
 */
export async function syncRemindersForTask(
  uid: string,
  task: Task,
  existingReminders: ReminderRecord[],
  prefs: NotificationPreferences
): Promise<void> {
  const path = `reminders`;
  const existingForTask = existingReminders.filter(
    (r) => r.sourceType === 'task' && r.taskId === task.id
  );

  try {
    const batch = writeBatch(db);
    let opCount = 0;

    // If task is completed, cancel all pending reminders for it
    if (task.status !== 'open') {
      for (const rem of existingForTask) {
        if (rem.status === 'pending') {
          batch.delete(doc(db, 'reminders', rem.id));
          opCount++;
        }
      }
      if (opCount > 0) {
        await batch.commit();
      }
      return;
    }

    const rules = task.reminderRules || [];
    const desiredIds = new Set<string>();

    for (const rule of rules) {
      const rawUtc = computeTaskReminderUtcDate(
        task.dueDate,
        task.dueTime,
        prefs.defaultReminderTime,
        rule
      );
      if (!rawUtc) continue;

      const { effectiveDate } = applyQuietHours(rawUtc, prefs, task.priority);
      const reminderId = makeSafeDocId(`${uid}_${task.id}_${rule.id}`);
      desiredIds.add(reminderId);

      const existing = existingForTask.find((r) => r.id === reminderId);
      const cleanTitle = task.title.trim().slice(0, 500) || 'Task reminder';

      if (!existing) {
        batch.set(doc(db, 'reminders', reminderId), {
          id: reminderId,
          ownerId: uid,
          sourceType: 'task',
          taskId: task.id,
          calendarEventId: null,
          seriesId: task.seriesId ?? null,
          ruleId: rule.id.slice(0, 64),
          preset: rule.preset,
          title: cleanTitle,
          priority: task.priority,
          remindAt: Timestamp.fromDate(effectiveDate),
          status: 'pending',
          sentAt: null,
          dispatchLockId: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        opCount++;
      } else {
        const timeChanged =
          Math.abs(existing.remindAt.getTime() - effectiveDate.getTime()) > 30_000;
        const metaChanged =
          existing.title !== cleanTitle ||
          existing.priority !== task.priority ||
          existing.preset !== rule.preset ||
          existing.seriesId !== (task.seriesId ?? null);

        // If rescheduled into the future, re-arm even if previously sent/dismissed
        const shouldRearm =
          timeChanged && effectiveDate.getTime() > Date.now() - 60_000;

        if (timeChanged || metaChanged || shouldRearm) {
          batch.update(doc(db, 'reminders', reminderId), {
            title: cleanTitle,
            priority: task.priority,
            preset: rule.preset,
            seriesId: task.seriesId ?? null,
            remindAt: Timestamp.fromDate(effectiveDate),
            status: shouldRearm ? 'pending' : existing.status,
            sentAt: shouldRearm ? null : existing.sentAt ? Timestamp.fromDate(existing.sentAt) : null,
            dispatchLockId: shouldRearm ? null : existing.dispatchLockId,
            updatedAt: serverTimestamp(),
          });
          opCount++;
        }
      }
    }

    // Delete any pending reminders whose rule was removed or became invalid
    for (const rem of existingForTask) {
      if (rem.status === 'pending' && !desiredIds.has(rem.id)) {
        // Keep ad-hoc snoozed reminders unless task was completed/deleted
        if (rem.ruleId.startsWith('snooze_')) continue;
        batch.delete(doc(db, 'reminders', rem.id));
        opCount++;
      }
    }

    if (opCount > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Cancels (deletes) all pending reminders belonging to any of the provided taskIds.
 */
export async function cancelPendingRemindersForTaskIds(
  taskIds: string[],
  existingReminders: ReminderRecord[]
): Promise<void> {
  if (taskIds.length === 0) return;
  const idSet = new Set(taskIds);
  const targets = existingReminders.filter(
    (r) =>
      r.sourceType === 'task' &&
      r.taskId !== null &&
      idSet.has(r.taskId) &&
      r.status === 'pending'
  );
  if (targets.length === 0) return;

  try {
    const batch = writeBatch(db);
    for (const rem of targets) {
      batch.delete(doc(db, 'reminders', rem.id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'reminders');
  }
}

/**
 * Re-calculates all pending task reminders for a user when global settings
 * (defaultReminderTime or quiet hours) change.
 */
export async function recalculateAllOpenTaskReminders(
  uid: string,
  tasks: Task[],
  existingReminders: ReminderRecord[],
  prefs: NotificationPreferences
): Promise<void> {
  const openWithRules = tasks.filter(
    (t) => t.status === 'open' && (t.reminderRules?.length ?? 0) > 0
  );
  for (const t of openWithRules) {
    await syncRemindersForTask(uid, t, existingReminders, prefs);
  }
}

/**
 * Marks a pending reminder as sent when handled in-app (prevents duplicate Cloud Function push).
 */
export async function markReminderSentLocally(reminderId: string): Promise<void> {
  const path = `reminders/${reminderId}`;
  try {
    await updateDoc(doc(db, 'reminders', reminderId), {
      status: 'sent',
      sentAt: serverTimestamp(),
      dispatchLockId: 'in_app',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isFirestorePermissionOrNotFound(error)) {
      const uid = auth.currentUser?.uid;
      if (uid) {
        const lookup = await findServerReminderDoc(uid, reminderId);
        // Document was already deleted concurrently (e.g., calendar/task sync cleanup)
        // or already marked sent/dismissed on another tab/device.
        if (
          lookup &&
          (!lookup.found ||
            lookup.data?.status === 'sent' ||
            lookup.data?.status === 'dismissed')
        ) {
          return;
        }
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Marks a reminder as dismissed.
 */
export async function dismissReminder(reminderId: string): Promise<void> {
  const path = `reminders/${reminderId}`;
  try {
    await updateDoc(doc(db, 'reminders', reminderId), {
      status: 'dismissed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isFirestorePermissionOrNotFound(error)) {
      const uid = auth.currentUser?.uid;
      if (uid) {
        const lookup = await findServerReminderDoc(uid, reminderId);
        if (lookup && (!lookup.found || lookup.data?.status === 'dismissed')) {
          return;
        }
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Snoozes a reminder by 1 hour. Re-arms the existing reminder doc if provided,
 * or creates a new pending snooze reminder doc for the task.
 */
export async function snoozeReminderOneHour(
  uid: string,
  options: {
    reminderId?: string | null;
    taskId?: string | null;
    title: string;
    priority?: TaskPriority;
  }
): Promise<Date> {
  const snoozedAt = new Date(Date.now() + 60 * 60 * 1000);
  const path = options.reminderId
    ? `reminders/${options.reminderId}`
    : 'reminders';

  try {
    if (options.reminderId) {
      try {
        await updateDoc(doc(db, 'reminders', options.reminderId), {
          status: 'pending',
          sentAt: null,
          dispatchLockId: null,
          remindAt: Timestamp.fromDate(snoozedAt),
          updatedAt: serverTimestamp(),
        });
        return snoozedAt;
      } catch (updateErr) {
        if (isFirestorePermissionOrNotFound(updateErr)) {
          const lookup = await findServerReminderDoc(uid, options.reminderId);
          if (lookup && !lookup.found) {
            // Original reminder doc was already cleaned up; fall through to create a fresh snooze doc.
          } else {
            throw updateErr;
          }
        } else {
          throw updateErr;
        }
      }
    }

    const newId = makeSafeDocId(
      `${uid}_${options.taskId || 'snooze'}_snooze_${Date.now().toString(36)}`
    );
    const batch = writeBatch(db);
    batch.set(doc(db, 'reminders', newId), {
      id: newId,
      ownerId: uid,
      sourceType: 'task',
      taskId: options.taskId ?? null,
      calendarEventId: null,
      seriesId: null,
      ruleId: `snooze_${Date.now().toString(36)}`,
      preset: 'custom',
      title: options.title.trim().slice(0, 500) || 'Snoozed reminder',
      priority: options.priority || 'none',
      remindAt: Timestamp.fromDate(snoozedAt),
      status: 'pending',
      sentAt: null,
      dispatchLockId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return snoozedAt;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Syncs pending reminders for timed Google Calendar events (next 30 days)
 * according to `prefs.calendarReminderMinutes`.
 *
 * - Always skips all-day events and cancelled events.
 * - Deletes pending reminders if lead time is turned Off or if an event was deleted/moved.
 */
export async function syncCalendarEventReminders(
  uid: string,
  events: CalendarEvent[],
  existingReminders: ReminderRecord[],
  prefs: NotificationPreferences
): Promise<void> {
  // Fetch authoritative server calendar reminders so we never call batch.set() on an existing doc
  const existingById = new Map<string, ReminderRecord>();
  for (const r of existingReminders) {
    if (r.sourceType === 'calendar_event') {
      existingById.set(r.id, r);
    }
  }

  try {
    const serverSnap = await getDocsFromServer(
      query(collection(db, 'reminders'), where('ownerId', '==', uid), limit(500))
    );
    for (const docSnap of serverSnap.docs) {
      const d = docSnap.data();
      if (d.sourceType !== 'calendar_event') continue;
      existingById.set(docSnap.id, {
        id: d.id || docSnap.id,
        ownerId: d.ownerId,
        sourceType: 'calendar_event',
        taskId: d.taskId ?? null,
        calendarEventId: d.calendarEventId ?? null,
        sessionId: d.sessionId ?? null,
        seriesId: d.seriesId ?? null,
        ruleId: d.ruleId || 'default',
        preset: (d.preset as ReminderOffsetPreset) || 'at_time',
        title: d.title || '',
        priority: (d.priority as TaskPriority) || 'none',
        remindAt: toDateOrNull(d.remindAt) || new Date(),
        status: (d.status as ReminderStatus) || 'pending',
        sentAt: toDateOrNull(d.sentAt),
        dispatchLockId: d.dispatchLockId ?? null,
        createdAt: toDateOrNull(d.createdAt),
        updatedAt: toDateOrNull(d.updatedAt),
      });
    }
  } catch {
    // Offline fallback: use existingReminders passed from snapshot
    try {
      const cacheSnap = await getDocs(
        query(collection(db, 'reminders'), where('ownerId', '==', uid), limit(500))
      );
      for (const docSnap of cacheSnap.docs) {
        const d = docSnap.data();
        if (d.sourceType !== 'calendar_event' || existingById.has(docSnap.id)) continue;
        existingById.set(docSnap.id, {
          id: d.id || docSnap.id,
          ownerId: d.ownerId,
          sourceType: 'calendar_event',
          taskId: d.taskId ?? null,
          calendarEventId: d.calendarEventId ?? null,
          sessionId: d.sessionId ?? null,
          seriesId: d.seriesId ?? null,
          ruleId: d.ruleId || 'default',
          preset: (d.preset as ReminderOffsetPreset) || 'at_time',
          title: d.title || '',
          priority: (d.priority as TaskPriority) || 'none',
          remindAt: toDateOrNull(d.remindAt) || new Date(),
          status: (d.status as ReminderStatus) || 'pending',
          sentAt: toDateOrNull(d.sentAt),
          dispatchLockId: d.dispatchLockId ?? null,
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        });
      }
    } catch {
      // Ignore fallback cache read failure
    }
  }

  const existingCalReminders = Array.from(existingById.values());

  const leadMinutes = prefs.calendarReminderMinutes;
  const nowMs = Date.now();
  const horizonMs = nowMs + 30 * 24 * 60 * 60 * 1000;

  type ReminderOp =
    | { type: 'delete'; id: string }
    | {
        type: 'upsert';
        mode: 'set' | 'update';
        id: string;
        createData: Record<string, unknown>;
        updateData: Record<string, unknown>;
      };

  const opsById = new Map<string, ReminderOp>();

  if (!leadMinutes || leadMinutes <= 0) {
    for (const rem of existingCalReminders) {
      if (rem.status === 'pending') {
        opsById.set(rem.id, { type: 'delete', id: rem.id });
      }
    }
  } else {
    const preset: ReminderOffsetPreset =
      leadMinutes === 10
        ? '10m_before'
        : leadMinutes === 30
        ? '30m_before'
        : '1h_before';

    const activeDesiredIds = new Set<string>();

    for (const ev of events) {
      if (ev.allDay || ev.status === 'cancelled') continue;
      const remindDate = computeCalendarEventReminderUtcDate(
        ev,
        leadMinutes,
        prefs
      );
      if (!remindDate) continue;

      const remindMs = remindDate.getTime();
      const reminderId = makeSafeDocId(`${uid}_cal_${ev.id}`);
      const existing = existingById.get(reminderId);
      const recentDueCutoffMs = nowMs - 24 * 60 * 60 * 1000;

      // Only maintain reminders for upcoming events within the next 30 days.
      // Preserve already-created reminders within the 24h foreground delivery window
      // so sync cleanup does not delete a due reminder while markReminderSentLocally runs.
      if (remindMs > horizonMs) continue;
      if (remindMs < nowMs - 60_000) {
        if (existing && remindMs >= recentDueCutoffMs) {
          activeDesiredIds.add(reminderId);
        }
        continue;
      }

      activeDesiredIds.add(reminderId);
      const cleanTitle = (ev.title || 'Calendar event').trim().slice(0, 500);

      const createData: Record<string, unknown> = {
        id: reminderId,
        ownerId: uid,
        sourceType: 'calendar_event',
        taskId: null,
        calendarEventId: ev.id,
        seriesId: null,
        ruleId: `cal_${leadMinutes}m`,
        preset,
        title: cleanTitle,
        priority: 'none',
        remindAt: Timestamp.fromDate(remindDate),
        status: 'pending',
        sentAt: null,
        dispatchLockId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const timeChanged =
        !existing || Math.abs(existing.remindAt.getTime() - remindMs) > 30_000;
      const metaChanged =
        !existing || existing.title !== cleanTitle || existing.preset !== preset;

      const updateData: Record<string, unknown> = {
        title: cleanTitle,
        priority: 'none',
        preset,
        seriesId: null,
        remindAt: Timestamp.fromDate(remindDate),
        status: timeChanged ? 'pending' : existing.status,
        sentAt: timeChanged
          ? null
          : existing?.sentAt
          ? Timestamp.fromDate(existing.sentAt)
          : null,
        dispatchLockId: timeChanged ? null : existing?.dispatchLockId ?? null,
        updatedAt: serverTimestamp(),
      };

      if (!existing) {
        opsById.set(reminderId, {
          type: 'upsert',
          mode: 'set',
          id: reminderId,
          createData,
          updateData,
        });
      } else if (timeChanged || metaChanged) {
        opsById.set(reminderId, {
          type: 'upsert',
          mode: 'update',
          id: reminderId,
          createData,
          updateData,
        });
      }
    }

    // Remove pending reminders for deleted, moved-past, or cancelled events
    for (const rem of existingCalReminders) {
      if (rem.status === 'pending' && !activeDesiredIds.has(rem.id)) {
        opsById.set(rem.id, { type: 'delete', id: rem.id });
      }
    }
  }

  const ops = Array.from(opsById.values());
  if (ops.length === 0) return;

  try {
    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const chunk = ops.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, 'reminders', op.id);
        if (op.type === 'delete') {
          batch.delete(ref);
        } else if (op.mode === 'set') {
          batch.set(ref, op.createData);
        } else {
          batch.update(ref, op.updateData);
        }
      }
      try {
        await batch.commit();
      } catch (batchErr) {
        if (!isFirestorePermissionOrNotFound(batchErr)) {
          throw batchErr;
        }
        const serverMap = await fetchServerRemindersMap(uid);
        for (const op of chunk) {
          const ref = doc(db, 'reminders', op.id);
          const existsOnServer = serverMap ? serverMap.has(op.id) : existingById.has(op.id);
          if (op.type === 'delete') {
            if (existsOnServer) await deleteDoc(ref);
          } else if (existsOnServer) {
            await updateDoc(ref, op.updateData);
          } else {
            await setDoc(ref, op.createData);
          }
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'reminders');
  }
}

function computeCoachingSessionReminderDate(session: Session): Date | null {
  if (session.status !== 'scheduled' || session.reminderPreset === 'none') {
    return null;
  }
  const [y, m, d] = session.date.split('-').map(Number);
  if (!y || !m || !d) return null;

  if (session.reminderPreset === 'evening_before') {
    const prevYmd = addDays(session.date, -1);
    const [py, pm, pd] = prevYmd.split('-').map(Number);
    return new Date(py, pm - 1, pd, 19, 0, 0, 0);
  }

  // '1h_before'
  const [hh, mm] =
    session.startTime && /^\d{2}:\d{2}$/.test(session.startTime)
      ? session.startTime.split(':').map(Number)
      : [9, 0];
  const sessionStart = new Date(y, m - 1, d, hh, mm, 0, 0);
  return new Date(sessionStart.getTime() - 60 * 60 * 1000);
}

/**
 * Creates, updates, or deletes the reminder document for a scheduled coaching session.
 * Respects privacy rules: first name only by default, or no name when `hideNames` is enabled.
 */
export async function syncReminderForCoachingSession(
  uid: string,
  session: Session,
  client: Client | null | undefined,
  prefs: NotificationPreferences,
  hideNames: boolean,
  existingReminders: ReminderRecord[]
): Promise<void> {
  const reminderId = makeSafeDocId(`${uid}_sess_${session.id}`);
  const existing = existingReminders.find((r) => r.id === reminderId);
  const rawDate = computeCoachingSessionReminderDate(session);

  try {
    if (!rawDate) {
      if (existing) {
        await deleteDoc(doc(db, 'reminders', reminderId));
      }
      return;
    }

    const { effectiveDate } = applyQuietHours(rawDate, prefs, 'none');
    const title = formatSessionNotificationTitle(
      client?.name,
      hideNames,
      session.startTime
    ).slice(0, 500);
    const preset: ReminderOffsetPreset =
      session.reminderPreset === 'evening_before' ? '1d_before' : '1h_before';

    const ref = doc(db, 'reminders', reminderId);
    const lookup = await findServerReminderDoc(uid, reminderId);
    const existsOnServer = lookup ? lookup.found : Boolean(existing);

    if (!existsOnServer) {
      await setDoc(ref, {
        id: reminderId,
        ownerId: uid,
        sourceType: 'session',
        taskId: null,
        calendarEventId: null,
        sessionId: session.id,
        seriesId: null,
        ruleId: `session_${session.reminderPreset}`,
        preset,
        title,
        priority: 'none',
        remindAt: Timestamp.fromDate(effectiveDate),
        status: 'pending',
        sentAt: null,
        dispatchLockId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = lookup?.data;
      const existingRemindDate =
        toDateOrNull(existingData?.remindAt) ?? existing?.remindAt ?? null;
      const timeChanged =
        !existingRemindDate ||
        Math.abs(existingRemindDate.getTime() - effectiveDate.getTime()) > 30_000;
      const shouldRearm =
        timeChanged && effectiveDate.getTime() > Date.now() - 60_000;

      if (timeChanged || existingData?.title !== title || existingData?.preset !== preset) {
        await updateDoc(ref, {
          title,
          priority: 'none',
          preset,
          seriesId: null,
          remindAt: Timestamp.fromDate(effectiveDate),
          status: shouldRearm ? 'pending' : existingData?.status || 'pending',
          sentAt: shouldRearm ? null : existingData?.sentAt ?? null,
          dispatchLockId: shouldRearm ? null : existingData?.dispatchLockId ?? null,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `reminders/${reminderId}`);
  }
}

export async function refreshCoachingSessionReminderTitles(
  uid: string,
  sessions: Session[],
  clients: Client[],
  prefs: NotificationPreferences,
  hideNames: boolean,
  existingReminders: ReminderRecord[]
): Promise<void> {
  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const pendingSessions = sessions.filter(
    (s) => s.status === 'scheduled' && s.reminderPreset !== 'none'
  );
  for (const s of pendingSessions) {
    await syncReminderForCoachingSession(
      uid,
      s,
      clientMap.get(s.clientId),
      prefs,
      hideNames,
      existingReminders
    );
  }
}

export async function deleteRemindersForSessionIds(
  sessionIds: string[],
  existingReminders: ReminderRecord[]
): Promise<void> {
  if (sessionIds.length === 0) return;
  const idSet = new Set(sessionIds);
  const targets = existingReminders.filter(
    (r) =>
      r.sourceType === 'session' &&
      r.sessionId !== null &&
      idSet.has(r.sessionId)
  );
  if (targets.length === 0) return;

  try {
    const batch = writeBatch(db);
    for (const rem of targets) {
      batch.delete(doc(db, 'reminders', rem.id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'reminders');
  }
}

export interface FamilyDateReminderScheduleItem {
  key: string; // deterministic ID key e.g. person_<id>_bday or fdate_<id>
  familyDateId: string | null;
  title: string;
  occurrenceDate: string; // YYYY-MM-DD
  remindWeekBefore: boolean;
  remindOnDay: boolean;
}

/**
 * Syncs pending push/in-app reminders for upcoming Family dates (1 week before & on the day)
 * into the existing `/reminders` collection.
 */
export async function syncFamilyDateReminders(
  uid: string,
  items: FamilyDateReminderScheduleItem[],
  existingReminders: ReminderRecord[],
  prefs: NotificationPreferences
): Promise<void> {
  const existingMap = new Map<string, ReminderRecord>();
  for (const r of existingReminders) {
    if (r.sourceType === 'family_date') {
      existingMap.set(r.id, r);
    }
  }

  const desiredIds = new Set<string>();
  const [defH, defM] = (prefs.defaultReminderTime || '08:00')
    .split(':')
    .map(Number);
  const hour = Number.isFinite(defH) ? Math.min(23, Math.max(0, defH)) : 8;
  const minute = Number.isFinite(defM) ? Math.min(59, Math.max(0, defM)) : 0;
  const nowMs = Date.now();

  const batch = writeBatch(db);
  let opCount = 0;

  for (const item of items) {
    const slots: Array<{
      ruleId: string;
      preset: ReminderOffsetPreset;
      dateYmd: string;
      title: string;
    }> = [];

    if (item.remindWeekBefore) {
      slots.push({
        ruleId: 'fdate_7d',
        preset: 'custom',
        dateYmd: addDays(item.occurrenceDate, -7),
        title: `In 1 week: ${item.title}`,
      });
    }
    if (item.remindOnDay) {
      slots.push({
        ruleId: 'fdate_day',
        preset: 'at_time',
        dateYmd: item.occurrenceDate,
        title: `Today: ${item.title}`,
      });
    }

    for (const slot of slots) {
      const [y, m, d] = slot.dateYmd.split('-').map(Number);
      if (!y || !m || !d) continue;
      const rawDate = new Date(y, m - 1, d, hour, minute, 0, 0);
      const { effectiveDate } = applyQuietHours(rawDate, prefs, 'none');
      if (effectiveDate.getTime() < nowMs - 24 * 60 * 60 * 1000) continue;

      const reminderId = makeSafeDocId(`${uid}_fdate_${item.key}_${slot.ruleId}`);
      desiredIds.add(reminderId);
      const cleanTitle = slot.title.trim().slice(0, 500);
      const existing = existingMap.get(reminderId);

      if (!existing) {
        batch.set(doc(db, 'reminders', reminderId), {
          id: reminderId,
          ownerId: uid,
          sourceType: 'family_date',
          taskId: null,
          calendarEventId: null,
          sessionId: null,
          familyDateId: item.familyDateId ?? null,
          seriesId: null,
          ruleId: slot.ruleId,
          preset: slot.preset,
          title: cleanTitle,
          priority: 'none',
          remindAt: Timestamp.fromDate(effectiveDate),
          status: 'pending',
          sentAt: null,
          dispatchLockId: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        opCount++;
      } else {
        const timeChanged =
          Math.abs(existing.remindAt.getTime() - effectiveDate.getTime()) > 30_000;
        const shouldRearm =
          timeChanged && effectiveDate.getTime() > nowMs - 60_000;
        if (timeChanged || existing.title !== cleanTitle) {
          batch.update(doc(db, 'reminders', reminderId), {
            title: cleanTitle,
            priority: 'none',
            preset: slot.preset,
            seriesId: null,
            remindAt: Timestamp.fromDate(effectiveDate),
            status: shouldRearm ? 'pending' : existing.status,
            sentAt: shouldRearm
              ? null
              : existing.sentAt
              ? Timestamp.fromDate(existing.sentAt)
              : null,
            dispatchLockId: shouldRearm ? null : existing.dispatchLockId,
            updatedAt: serverTimestamp(),
          });
          opCount++;
        }
      }
    }
  }

  for (const rem of existingMap.values()) {
    if (rem.status === 'pending' && !desiredIds.has(rem.id)) {
      batch.delete(doc(db, 'reminders', rem.id));
      opCount++;
    }
  }

  if (opCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'reminders');
    }
  }
}

export interface ChurchServingReminderItem {
  roleId: string;
  roleTitle: string;
  ministry: string;
  date: string; // YYYY-MM-DD
  startTime: string | null; // HH:MM
}

/**
 * Syncs day-before (6:00 PM) and morning-of (7:30 AM or 1 hour before startTime)
 * reminders for scheduled Church serving dates over the next 21 days.
 */
export async function syncChurchServingReminders(
  uid: string,
  upcomingItems: ChurchServingReminderItem[],
  existingReminders: ReminderRecord[],
  prefs: NotificationPreferences
): Promise<void> {
  const existingMap = new Map<string, ReminderRecord>();
  for (const r of existingReminders) {
    if (r.sourceType === 'church_serving') {
      existingMap.set(r.id, r);
    }
  }

  const desiredIds = new Set<string>();
  const nowMs = Date.now();
  const horizonMs = nowMs + 21 * 24 * 60 * 60 * 1000;

  const batch = writeBatch(db);
  let opCount = 0;

  for (const item of upcomingItems) {
    const [y, m, d] = item.date.split('-').map(Number);
    if (!y || !m || !d) continue;

    // 1) Day before at 18:00
    const eveYmd = addDays(item.date, -1);
    const [ey, em, ed] = eveYmd.split('-').map(Number);
    const eveRaw = new Date(ey, em - 1, ed, 18, 0, 0, 0);

    // 2) Morning of at 07:30 (or 1 hour earlier if startTime is earlier than 08:30)
    let morningHour = 7;
    let morningMin = 30;
    if (item.startTime) {
      const [sh, sm] = item.startTime.split(':').map(Number);
      if (Number.isFinite(sh) && Number.isFinite(sm)) {
        const startMins = sh * 60 + sm;
        const morningTarget = Math.min(7 * 60 + 30, Math.max(5 * 60, startMins - 60));
        morningHour = Math.floor(morningTarget / 60);
        morningMin = morningTarget % 60;
      }
    }
    const morningRaw = new Date(y, m - 1, d, morningHour, morningMin, 0, 0);

    const roleLabel = item.ministry
      ? `${item.roleTitle} (${item.ministry})`
      : item.roleTitle;

    const slots: Array<{
      ruleId: string;
      preset: ReminderOffsetPreset;
      rawDate: Date;
      title: string;
    }> = [
      {
        ruleId: 'serving_eve',
        preset: '1d_before',
        rawDate: eveRaw,
        title: `Serving tomorrow: ${roleLabel}`,
      },
      {
        ruleId: 'serving_day',
        preset: 'at_time',
        rawDate: morningRaw,
        title: `Serving today: ${roleLabel}`,
      },
    ];

    for (const slot of slots) {
      const { effectiveDate } = applyQuietHours(slot.rawDate, prefs, 'none');
      const ms = effectiveDate.getTime();
      const reminderId = makeSafeDocId(
        `${uid}_serving_${item.roleId}_${item.date}_${slot.ruleId}`
      );
      const existing = existingMap.get(reminderId);
      if (ms > horizonMs) continue;
      if (ms < nowMs - 60_000) {
        if (existing && ms >= nowMs - 24 * 60 * 60 * 1000) {
          desiredIds.add(reminderId);
        }
        continue;
      }

      desiredIds.add(reminderId);
      const cleanTitle = slot.title.trim().slice(0, 500);

      if (!existing) {
        batch.set(doc(db, 'reminders', reminderId), {
          id: reminderId,
          ownerId: uid,
          sourceType: 'church_serving',
          taskId: null,
          calendarEventId: null,
          sessionId: null,
          familyDateId: null,
          serviceRoleId: item.roleId,
          seriesId: null,
          ruleId: slot.ruleId,
          preset: slot.preset,
          title: cleanTitle,
          priority: 'none',
          remindAt: Timestamp.fromDate(effectiveDate),
          status: 'pending',
          sentAt: null,
          dispatchLockId: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        opCount++;
      } else {
        const timeChanged =
          Math.abs(existing.remindAt.getTime() - ms) > 30_000;
        const shouldRearm = timeChanged && ms > nowMs - 60_000;
        if (timeChanged || existing.title !== cleanTitle) {
          batch.update(doc(db, 'reminders', reminderId), {
            title: cleanTitle,
            priority: 'none',
            preset: slot.preset,
            seriesId: null,
            remindAt: Timestamp.fromDate(effectiveDate),
            status: shouldRearm ? 'pending' : existing.status,
            sentAt: shouldRearm
              ? null
              : existing.sentAt
              ? Timestamp.fromDate(existing.sentAt)
              : null,
            dispatchLockId: shouldRearm ? null : existing.dispatchLockId,
            updatedAt: serverTimestamp(),
          });
          opCount++;
        }
      }
    }
  }

  for (const rem of existingMap.values()) {
    if (rem.status === 'pending' && !desiredIds.has(rem.id)) {
      batch.delete(doc(db, 'reminders', rem.id));
      opCount++;
    }
  }

  if (opCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'reminders');
    }
  }
}


