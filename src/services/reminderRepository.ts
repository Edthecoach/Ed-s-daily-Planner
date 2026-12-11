import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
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
      await updateDoc(doc(db, 'reminders', options.reminderId), {
        status: 'pending',
        sentAt: null,
        dispatchLockId: null,
        remindAt: Timestamp.fromDate(snoozedAt),
        updatedAt: serverTimestamp(),
      });
      return snoozedAt;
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
  const existingCalReminders = existingReminders.filter(
    (r) => r.sourceType === 'calendar_event'
  );

  const leadMinutes = prefs.calendarReminderMinutes;
  const nowMs = Date.now();
  const horizonMs = nowMs + 30 * 24 * 60 * 60 * 1000;

  const ops: Array<{
    type: 'set' | 'update' | 'delete';
    id: string;
    data?: Record<string, unknown>;
  }> = [];

  if (!leadMinutes || leadMinutes <= 0) {
    for (const rem of existingCalReminders) {
      if (rem.status === 'pending') {
        ops.push({ type: 'delete', id: rem.id });
      }
    }
  } else {
    const preset: ReminderOffsetPreset =
      leadMinutes === 10
        ? '10m_before'
        : leadMinutes === 30
        ? '30m_before'
        : '1h_before';

    const existingById = new Map(existingCalReminders.map((r) => [r.id, r]));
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
      // Only maintain reminders for upcoming events within the next 30 days
      if (remindMs < nowMs - 60_000 || remindMs > horizonMs) continue;

      const reminderId = makeSafeDocId(`${uid}_cal_${ev.id}`);
      activeDesiredIds.add(reminderId);

      const cleanTitle = (ev.title || 'Calendar event').trim().slice(0, 500);
      const existing = existingById.get(reminderId);

      if (!existing) {
        ops.push({
          type: 'set',
          id: reminderId,
          data: {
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
          },
        });
      } else {
        const timeChanged =
          Math.abs(existing.remindAt.getTime() - remindMs) > 30_000;
        const metaChanged =
          existing.title !== cleanTitle || existing.preset !== preset;
        if (timeChanged || metaChanged) {
          ops.push({
            type: 'update',
            id: reminderId,
            data: {
              title: cleanTitle,
              priority: 'none',
              preset,
              seriesId: null,
              remindAt: Timestamp.fromDate(remindDate),
              status: timeChanged ? 'pending' : existing.status,
              sentAt: timeChanged
                ? null
                : existing.sentAt
                ? Timestamp.fromDate(existing.sentAt)
                : null,
              dispatchLockId: timeChanged ? null : existing.dispatchLockId,
              updatedAt: serverTimestamp(),
            },
          });
        }
      }
    }

    // Remove pending reminders for deleted, moved-past, or cancelled events
    for (const rem of existingCalReminders) {
      if (rem.status === 'pending' && !activeDesiredIds.has(rem.id)) {
        ops.push({ type: 'delete', id: rem.id });
      }
    }
  }

  if (ops.length === 0) return;

  try {
    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        const ref = doc(db, 'reminders', op.id);
        if (op.type === 'set' && op.data) {
          batch.set(ref, op.data);
        } else if (op.type === 'update' && op.data) {
          batch.update(ref, op.data);
        } else if (op.type === 'delete') {
          batch.delete(ref);
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'reminders');
  }
}
