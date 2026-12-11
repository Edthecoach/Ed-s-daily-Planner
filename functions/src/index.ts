import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { getMessaging, MulticastMessage } from 'firebase-admin/messaging';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';

const FIRESTORE_DATABASE_ID =
  process.env.CADENCE_FIRESTORE_DATABASE_ID ||
  'ai-studio-cadencepersonalp-ed4c97ae-807f-48ae-a200-81a66de2d761';

const APP_BASE_URL = (process.env.CADENCE_APP_URL || '').replace(/\/$/, '');

const adminApp = initializeApp();
const db = getFirestore(adminApp, FIRESTORE_DATABASE_ID);
const messaging = getMessaging(adminApp);

interface DeviceTokenEntry {
  id: string;
  token: string;
  label: string;
  platform: string;
  lastSeenAt: string;
}

interface UserSettingsDoc {
  uid: string;
  timezone?: string;
  morningDigestEnabled?: boolean;
  morningDigestTime?: string;
  lastMorningDigestDate?: string | null;
  overdueNudgeEnabled?: boolean;
  overdueNudgeTime?: string;
  lastOverdueNudgeDate?: string | null;
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  quietHoursAllowHighPriority?: boolean;
  deviceTokens?: DeviceTokenEntry[];
}

interface ReminderDoc {
  id: string;
  ownerId: string;
  sourceType: 'task' | 'calendar_event';
  taskId: string | null;
  calendarEventId: string | null;
  seriesId: string | null;
  preset: string;
  title: string;
  priority: 'none' | 'low' | 'medium' | 'high';
  remindAt: Timestamp;
  status: 'pending' | 'sent' | 'dismissed';
  dispatchLockId: string | null;
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/mismatched-credential',
]);

function parseHHMM(raw: string | undefined, fallback: string): {
  hours: number;
  minutes: number;
} {
  const src =
    raw && /^[0-9]{2}:[0-9]{2}$/.test(raw.trim()) ? raw.trim() : fallback;
  const [h, m] = src.split(':').map(Number);
  return {
    hours: Math.min(23, Math.max(0, h || 0)),
    minutes: Math.min(59, Math.max(0, m || 0)),
  };
}

/**
 * Extracts local calendar date (YYYY-MM-DD) and wall-clock hour/minute in the user's IANA timezone,
 * handling Daylight Saving Time automatically via Intl.DateTimeFormat.
 */
function getZonedParts(date: Date, timeZone: string): {
  ymd: string;
  hours: number;
  minutes: number;
} {
  let tz = timeZone || 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(date);
  } catch {
    tz = 'UTC';
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hours = Number(get('hour')) % 24;
  const minutes = Number(get('minute'));

  return {
    ymd: `${year}-${month}-${day}`,
    hours,
    minutes,
  };
}

function isInsideQuietHours(
  now: Date,
  settings: UserSettingsDoc
): { inQuiet: boolean; resumeAt: Date } {
  if (!settings.quietHoursEnabled) {
    return { inQuiet: false, resumeAt: now };
  }

  const tz = settings.timezone || 'UTC';
  const local = getZonedParts(now, tz);
  const start = parseHHMM(settings.quietHoursStart, '22:00');
  const end = parseHHMM(settings.quietHoursEnd, '06:30');

  const startMin = start.hours * 60 + start.minutes;
  const endMin = end.hours * 60 + end.minutes;
  const currentMin = local.hours * 60 + local.minutes;

  if (startMin === endMin) {
    return { inQuiet: false, resumeAt: now };
  }

  const inQuiet =
    startMin > endMin
      ? currentMin >= startMin || currentMin < endMin
      : currentMin >= startMin && currentMin < endMin;

  if (!inQuiet) {
    return { inQuiet: false, resumeAt: now };
  }

  // Calculate minutes remaining until quietHoursEnd
  const minutesUntilEnd =
    endMin > currentMin
      ? endMin - currentMin
      : 24 * 60 - currentMin + endMin;

  const resumeAt = new Date(now.getTime() + minutesUntilEnd * 60 * 1000);
  return { inQuiet: true, resumeAt };
}

async function sendMulticastAndPruneTokens(
  uid: string,
  tokens: DeviceTokenEntry[],
  payload: {
    title: string;
    body: string;
    tag: string;
    data: Record<string, string>;
  }
): Promise<number> {
  const uniqueTokens = Array.from(
    new Set(tokens.map((t) => t.token).filter(Boolean))
  );
  if (uniqueTokens.length === 0) return 0;

  const queryParams = new URLSearchParams();
  if (payload.data.taskId) queryParams.set('taskId', payload.data.taskId);
  if (payload.data.reminderId) {
    queryParams.set('reminderId', payload.data.reminderId);
  }
  const relativeLink = queryParams.toString() ? `/?${queryParams.toString()}` : '/';
  const fullLink = APP_BASE_URL ? `${APP_BASE_URL}${relativeLink}` : relativeLink;

  const message: MulticastMessage = {
    tokens: uniqueTokens,
    notification: {
      title: payload.title,
      body: payload.body,
    },
    data: {
      ...payload.data,
      title: payload.title,
      body: payload.body,
      tag: payload.tag,
      url: relativeLink,
    },
    webpush: {
      headers: {
        Urgency: payload.data.priority === 'high' ? 'high' : 'normal',
      },
      notification: {
        title: payload.title,
        body: payload.body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: payload.tag,
      },
      fcmOptions: {
        link: fullLink,
      },
    },
  };

  const response = await messaging.sendEachForMulticast(message);

  // Clean up expired or invalid device tokens from userSettings/{uid}
  const deadTokens = new Set<string>();
  response.responses.forEach((res, idx) => {
    if (!res.success && res.error?.code && INVALID_TOKEN_CODES.has(res.error.code)) {
      deadTokens.add(uniqueTokens[idx]);
    }
  });

  if (deadTokens.size > 0) {
    const userRef = db.collection('userSettings').doc(uid);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists) return;
      const current = (snap.data()?.deviceTokens || []) as DeviceTokenEntry[];
      const pruned = current.filter((entry) => !deadTokens.has(entry.token));
      if (pruned.length !== current.length) {
        tx.update(userRef, {
          deviceTokens: pruned,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });
    logger.info(`Removed ${deadTokens.size} expired FCM token(s) for user ${uid}`);
  }

  return response.successCount;
}

/**
 * Runs every minute to:
 * 1. Deliver due task and calendar event reminders safely without duplicates.
 * 2. Hold reminders inside Quiet Hours (except high-priority tasks when allowed).
 * 3. Send optional Morning Digest and Overdue Nudge notifications in each user's timezone.
 */
export const dispatchCadenceNotifications = onSchedule(
  {
    schedule: 'every 1 minutes',
    timeZone: 'Etc/UTC',
    retryCount: 0,
    memory: '256MiB',
  },
  async () => {
    const now = new Date();
    const nowTs = Timestamp.fromDate(now);
    const runId = `run_${now.getTime().toString(36)}`;

    // Cache userSettings documents fetched during this run
    const userSettingsCache = new Map<string, UserSettingsDoc | null>();
    const getUserSettings = async (uid: string): Promise<UserSettingsDoc | null> => {
      if (userSettingsCache.has(uid)) {
        return userSettingsCache.get(uid) || null;
      }
      const snap = await db.collection('userSettings').doc(uid).get();
      const docData = snap.exists ? (snap.data() as UserSettingsDoc) : null;
      userSettingsCache.set(uid, docData);
      return docData;
    };

    // ------------------------------------------------------------------------
    // PART 1: Due Task & Calendar Event Reminders
    // ------------------------------------------------------------------------
    const dueQuery = await db
      .collection('reminders')
      .where('status', '==', 'pending')
      .where('remindAt', '<=', nowTs)
      .orderBy('remindAt', 'asc')
      .limit(100)
      .get();

    for (const remDoc of dueQuery.docs) {
      const rem = remDoc.data() as ReminderDoc;
      const settings = await getUserSettings(rem.ownerId);

      if (!settings) continue;

      // Quiet hours check (allow high-priority breakthrough if enabled)
      const allowHighPriority = settings.quietHoursAllowHighPriority !== false;
      const bypassQuiet = rem.priority === 'high' && allowHighPriority;
      if (!bypassQuiet) {
        const quietCheck = isInsideQuietHours(now, settings);
        if (quietCheck.inQuiet) {
          await remDoc.ref.update({
            remindAt: Timestamp.fromDate(quietCheck.resumeAt),
            updatedAt: FieldValue.serverTimestamp(),
          });
          continue;
        }
      }

      // Transactionally claim and mark reminder as 'sent' so parallel runs never double-send
      const claimed = await db.runTransaction(async (tx) => {
        const freshSnap = await tx.get(remDoc.ref);
        if (!freshSnap.exists) return false;
        const fresh = freshSnap.data() as ReminderDoc;
        if (fresh.status !== 'pending' || fresh.dispatchLockId) {
          return false;
        }
        tx.update(remDoc.ref, {
          status: 'sent',
          sentAt: FieldValue.serverTimestamp(),
          dispatchLockId: runId,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return true;
      });

      if (!claimed) continue;

      const tokens = settings.deviceTokens || [];
      if (tokens.length === 0) continue;

      const isCalendar = rem.sourceType === 'calendar_event';
      const title = isCalendar ? `Upcoming event: ${rem.title}` : rem.title;
      const body = isCalendar
        ? 'Starting soon on your calendar'
        : rem.priority === 'high'
        ? 'High-priority task reminder'
        : 'Task reminder from Cadence';

      try {
        await sendMulticastAndPruneTokens(rem.ownerId, tokens, {
          title,
          body,
          tag: `cadence-rem-${rem.id}`,
          data: {
            reminderId: rem.id,
            taskId: rem.taskId || '',
            calendarEventId: rem.calendarEventId || '',
            sourceType: rem.sourceType,
            priority: rem.priority || 'none',
          },
        });
      } catch (err) {
        logger.error(`Failed to send reminder ${rem.id}`, err);
      }
    }

    // ------------------------------------------------------------------------
    // PART 2: Morning Digest & Overdue Nudge
    // ------------------------------------------------------------------------
    const usersSnap = await db.collection('userSettings').limit(200).get();

    for (const userDoc of usersSnap.docs) {
      const settings = userDoc.data() as UserSettingsDoc;
      const tokens = settings.deviceTokens || [];
      if (tokens.length === 0) continue;

      const tz = settings.timezone || 'UTC';
      const local = getZonedParts(now, tz);
      const currentMin = local.hours * 60 + local.minutes;

      // 2a. Morning Digest
      if (
        settings.morningDigestEnabled &&
        settings.lastMorningDigestDate !== local.ymd
      ) {
        const target = parseHHMM(settings.morningDigestTime, '07:30');
        const targetMin = target.hours * 60 + target.minutes;
        if (currentMin >= targetMin && currentMin <= targetMin + 15) {
          const claimedDigest = await db.runTransaction(async (tx) => {
            const fresh = await tx.get(userDoc.ref);
            if (fresh.data()?.lastMorningDigestDate === local.ymd) return false;
            tx.update(userDoc.ref, {
              lastMorningDigestDate: local.ymd,
              updatedAt: FieldValue.serverTimestamp(),
            });
            return true;
          });

          if (claimedDigest) {
            const [openTasksSnap, eventsSnap] = await Promise.all([
              db
                .collection('tasks')
                .where('ownerId', '==', settings.uid)
                .where('status', '==', 'open')
                .get(),
              db
                .collection('events')
                .where('ownerId', '==', settings.uid)
                .get(),
            ]);

            const todayTasks = openTasksSnap.docs
              .map((d) => d.data())
              .filter((t) => t.dueDate && t.dueDate <= local.ymd);

            const todayEvents = eventsSnap.docs
              .map((d) => d.data())
              .filter((e) => {
                if (e.status === 'cancelled') return false;
                if (e.allDay) {
                  return e.start <= local.ymd && e.end > local.ymd;
                }
                const startDate = new Date(e.start);
                if (Number.isNaN(startDate.getTime())) return false;
                return getZonedParts(startDate, tz).ymd === local.ymd;
              })
              .sort((a, b) => String(a.start).localeCompare(String(b.start)));

            const firstTimedEvent = todayEvents.find((e) => !e.allDay);
            const firstTimedTask = todayTasks
              .filter((t) => t.dueTime)
              .sort((a, b) => String(a.dueTime).localeCompare(String(b.dueTime)))[0];
            const firstItemTitle =
              firstTimedEvent?.title ||
              firstTimedTask?.title ||
              todayTasks[0]?.title ||
              todayEvents[0]?.title ||
              null;

            const taskWord = todayTasks.length === 1 ? 'task' : 'tasks';
            const eventWord = todayEvents.length === 1 ? 'event' : 'events';
            const body = firstItemTitle
              ? `Today: ${todayTasks.length} ${taskWord}, ${todayEvents.length} ${eventWord}. First up: ${firstItemTitle}`
              : `Today: ${todayTasks.length} ${taskWord}, ${todayEvents.length} ${eventWord}. Enjoy your clear schedule.`;

            await sendMulticastAndPruneTokens(settings.uid, tokens, {
              title: 'Good morning — Cadence',
              body,
              tag: `cadence-morning-${local.ymd}`,
              data: {
                sourceType: 'digest',
                priority: 'none',
              },
            });
          }
        }
      }

      // 2b. Overdue Nudge
      if (
        settings.overdueNudgeEnabled &&
        settings.lastOverdueNudgeDate !== local.ymd
      ) {
        const target = parseHHMM(settings.overdueNudgeTime, '17:00');
        const targetMin = target.hours * 60 + target.minutes;
        if (currentMin >= targetMin && currentMin <= targetMin + 15) {
          const claimedNudge = await db.runTransaction(async (tx) => {
            const fresh = await tx.get(userDoc.ref);
            if (fresh.data()?.lastOverdueNudgeDate === local.ymd) return false;
            tx.update(userDoc.ref, {
              lastOverdueNudgeDate: local.ymd,
              updatedAt: FieldValue.serverTimestamp(),
            });
            return true;
          });

          if (claimedNudge) {
            const openTasksSnap = await db
              .collection('tasks')
              .where('ownerId', '==', settings.uid)
              .where('status', '==', 'open')
              .get();

            const overdueTasks = openTasksSnap.docs
              .map((d) => d.data())
              .filter((t) => t.dueDate && t.dueDate < local.ymd);

            if (overdueTasks.length > 0) {
              const countWord = overdueTasks.length === 1 ? 'task' : 'tasks';
              await sendMulticastAndPruneTokens(settings.uid, tokens, {
                title: 'Overdue tasks check-in',
                body: `You have ${overdueTasks.length} overdue ${countWord} ready to complete or reschedule.`,
                tag: `cadence-overdue-${local.ymd}`,
                data: {
                  sourceType: 'digest',
                  priority: 'none',
                },
              });
            }
          }
        }
      }
    }
  }
);
