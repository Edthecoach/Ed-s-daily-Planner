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
  weeklyReviewEnabled?: boolean;
  weeklyReviewDay?: number;
  weeklyReviewTime?: string;
  lastWeeklyReviewReminderDate?: string | null;
  writingDailyWordGoal?: number;
  writingReminderEnabled?: boolean;
  writingReminderTime?: string;
  lastWritingReminderDate?: string | null;
  writingRestDays?: string[];
  fitnessWorkoutReminderEnabled?: boolean;
  fitnessWorkoutReminderTime?: string;
  lastFitnessWorkoutReminderDate?: string | null;
  fitnessWeighInReminderEnabled?: boolean;
  fitnessWeighInReminderDay?: number;
  fitnessWeighInReminderTime?: string;
  lastFitnessWeighInReminderDate?: string | null;
  coachingHideNamesInNotifications?: boolean;
  churchPrayerReminderEnabled?: boolean;
  churchPrayerReminderTime?: string;
  lastChurchPrayerReminderDate?: string | null;
  churchDevotionReminderEnabled?: boolean;
  churchDevotionReminderTime?: string;
  lastChurchDevotionReminderDate?: string | null;
  backupReminderEnabled?: boolean;
  lastBackupDate?: string | null;
  lastBackupReminderDate?: string | null;
  deviceTokens?: DeviceTokenEntry[];
}

interface ReminderDoc {
  id: string;
  ownerId: string;
  sourceType: 'task' | 'calendar_event' | 'session' | 'family_date' | 'church_serving';
  taskId: string | null;
  calendarEventId: string | null;
  sessionId?: string | null;
  familyDateId?: string | null;
  serviceRoleId?: string | null;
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
  weekday: number;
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
  const weekday = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day))
  ).getUTCDay();

  return {
    ymd: `${year}-${month}-${day}`,
    hours,
    minutes,
    weekday,
  };
}

function getMondayYmdFromYmd(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const day = utc.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const mon = new Date(Date.UTC(y, m - 1, d + diffToMonday));
  const yyyy = mon.getUTCFullYear();
  const mm = String(mon.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(mon.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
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
  if (payload.data.openView) {
    queryParams.set('openView', payload.data.openView);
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
      const isSession = rem.sourceType === 'session';
      const isFamilyDate = rem.sourceType === 'family_date';
      const isChurchServing = rem.sourceType === 'church_serving';
      const title = isCalendar ? `Upcoming event: ${rem.title}` : rem.title;
      const body = isCalendar
        ? 'Starting soon on your calendar'
        : isSession
        ? 'Upcoming coaching session reminder'
        : isFamilyDate
        ? 'Upcoming family date reminder'
        : isChurchServing
        ? 'Church serving reminder'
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
            sessionId: rem.sessionId || '',
            serviceRoleId: rem.serviceRoleId || '',
            sourceType: rem.sourceType,
            openView: isSession ? 'coaching' : isChurchServing ? 'church' : '',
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
            const sanitizeTaskTitleForNotification = (taskData: Record<string, unknown> | undefined): string | null => {
              if (!taskData || typeof taskData.title !== 'string' || !taskData.title.trim()) {
                return null;
              }
              if (settings.coachingHideNamesInNotifications && taskData.clientId) {
                return 'Coaching follow-up';
              }
              return taskData.title;
            };

            const firstItemTitle =
              firstTimedEvent?.title ||
              sanitizeTaskTitleForNotification(firstTimedTask) ||
              sanitizeTaskTitleForNotification(todayTasks[0]) ||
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

      // 2c. Weekly Review Reminder
      const reviewEnabled = settings.weeklyReviewEnabled !== false;
      const reviewDay =
        typeof settings.weeklyReviewDay === 'number' &&
        settings.weeklyReviewDay >= 0 &&
        settings.weeklyReviewDay <= 6
          ? settings.weeklyReviewDay
          : 5; // default Friday
      if (
        reviewEnabled &&
        local.weekday === reviewDay &&
        settings.lastWeeklyReviewReminderDate !== local.ymd
      ) {
        const target = parseHHMM(settings.weeklyReviewTime, '16:00');
        const targetMin = target.hours * 60 + target.minutes;
        if (currentMin >= targetMin && currentMin <= targetMin + 15) {
          const weekStart = getMondayYmdFromYmd(local.ymd);
          const reviewId = `rev_${settings.uid.slice(0, 12)}_${weekStart}`;
          const reviewSnap = await db.collection('weeklyReviews').doc(reviewId).get();
          const alreadyDone =
            reviewSnap.exists &&
            (reviewSnap.data()?.status === 'complete' ||
              reviewSnap.data()?.status === 'completed');

          if (!alreadyDone) {
            const claimedReview = await db.runTransaction(async (tx) => {
              const fresh = await tx.get(userDoc.ref);
              if (fresh.data()?.lastWeeklyReviewReminderDate === local.ymd) {
                return false;
              }
              tx.update(userDoc.ref, {
                lastWeeklyReviewReminderDate: local.ymd,
                updatedAt: FieldValue.serverTimestamp(),
              });
              return true;
            });

            if (claimedReview) {
              await sendMulticastAndPruneTokens(settings.uid, tokens, {
                title: 'Your weekly review is ready',
                body: 'Take a few minutes to look back, clear loose ends, and pick next week’s priorities.',
                tag: `cadence-weekly-review-${local.ymd}`,
                data: {
                  sourceType: 'weekly_review',
                  openView: 'review',
                  priority: 'none',
                },
              });
            }
          }
        }
      }

      // 2d. Daily Writing Reminder (automatically skipped if today's goal is met or today is a rest day)
      if (
        settings.writingReminderEnabled &&
        settings.lastWritingReminderDate !== local.ymd
      ) {
        const restDays = Array.isArray(settings.writingRestDays)
          ? settings.writingRestDays
          : [];
        const isRestDay = restDays.includes(local.ymd);
        if (!isRestDay) {
          const target = parseHHMM(settings.writingReminderTime, '08:00');
          const targetMin = target.hours * 60 + target.minutes;
          if (currentMin >= targetMin && currentMin <= targetMin + 15) {
            const dailyGoal = Math.max(
              10,
              Math.floor(Number(settings.writingDailyWordGoal) || 500)
            );
            const wordLogsSnap = await db
              .collection('wordLogs')
              .where('ownerId', '==', settings.uid)
              .where('date', '==', local.ymd)
              .get();

            const wordsToday = wordLogsSnap.docs.reduce(
              (sum, d) => sum + Math.max(0, Number(d.data()?.words) || 0),
              0
            );

            if (wordsToday < dailyGoal) {
              const claimedWriting = await db.runTransaction(async (tx) => {
                const fresh = await tx.get(userDoc.ref);
                if (fresh.data()?.lastWritingReminderDate === local.ymd) {
                  return false;
                }
                tx.update(userDoc.ref, {
                  lastWritingReminderDate: local.ymd,
                  updatedAt: FieldValue.serverTimestamp(),
                });
                return true;
              });

              if (claimedWriting) {
                const remaining = dailyGoal - wordsToday;
                const body =
                  wordsToday > 0
                    ? `You've written ${wordsToday.toLocaleString()} words today — ${remaining.toLocaleString()} left to reach your ${dailyGoal.toLocaleString()}-word goal.`
                    : `Daily goal: ${dailyGoal.toLocaleString()} words. Open your Writing Projects to log your session.`;
                await sendMulticastAndPruneTokens(settings.uid, tokens, {
                  title: 'Time to write — Cadence',
                  body,
                  tag: `cadence-writing-${local.ymd}`,
                  data: {
                    sourceType: 'writing_reminder',
                    openView: 'writing',
                    priority: 'none',
                  },
                });
              }
            }
          }
        }
      }

      // 2e. Daily Workout Reminder (automatically skipped if a workout has already been logged today)
      if (
        settings.fitnessWorkoutReminderEnabled &&
        settings.lastFitnessWorkoutReminderDate !== local.ymd
      ) {
        const target = parseHHMM(settings.fitnessWorkoutReminderTime, '07:00');
        const targetMin = target.hours * 60 + target.minutes;
        if (currentMin >= targetMin && currentMin <= targetMin + 15) {
          const workoutsTodaySnap = await db
            .collection('workouts')
            .where('ownerId', '==', settings.uid)
            .where('date', '==', local.ymd)
            .limit(1)
            .get();

          if (workoutsTodaySnap.empty) {
            const claimedWorkout = await db.runTransaction(async (tx) => {
              const fresh = await tx.get(userDoc.ref);
              if (fresh.data()?.lastFitnessWorkoutReminderDate === local.ymd) {
                return false;
              }
              tx.update(userDoc.ref, {
                lastFitnessWorkoutReminderDate: local.ymd,
                updatedAt: FieldValue.serverTimestamp(),
              });
              return true;
            });

            if (claimedWorkout) {
              await sendMulticastAndPruneTokens(settings.uid, tokens, {
                title: 'Workout reminder — Cadence',
                body: 'Open Fitness to check today’s planned session or log a quick workout.',
                tag: `cadence-workout-${local.ymd}`,
                data: {
                  sourceType: 'workout_reminder',
                  openView: 'fitness',
                  priority: 'none',
                },
              });
            }
          }
        }
      }

      // 2f. Optional Weekly Weigh-In Reminder
      if (
        settings.fitnessWeighInReminderEnabled &&
        settings.lastFitnessWeighInReminderDate !== local.ymd
      ) {
        const weighInDay =
          typeof settings.fitnessWeighInReminderDay === 'number' &&
          settings.fitnessWeighInReminderDay >= 0 &&
          settings.fitnessWeighInReminderDay <= 6
            ? settings.fitnessWeighInReminderDay
            : 1;
        const target = parseHHMM(settings.fitnessWeighInReminderTime, '07:30');
        const targetMin = target.hours * 60 + target.minutes;

        if (
          local.weekday === weighInDay &&
          currentMin >= targetMin &&
          currentMin <= targetMin + 15
        ) {
          const claimedWeighIn = await db.runTransaction(async (tx) => {
            const fresh = await tx.get(userDoc.ref);
            if (fresh.data()?.lastFitnessWeighInReminderDate === local.ymd) {
              return false;
            }
            tx.update(userDoc.ref, {
              lastFitnessWeighInReminderDate: local.ymd,
              updatedAt: FieldValue.serverTimestamp(),
            });
            return true;
          });

            if (claimedWeighIn) {
            await sendMulticastAndPruneTokens(settings.uid, tokens, {
              title: 'Weekly measurement check-in — Cadence',
              body: 'Log today’s weigh-in or body measurements in your Fitness area.',
              tag: `cadence-weighin-${local.ymd}`,
              data: {
                sourceType: 'weigh_in_reminder',
                openView: 'fitness',
                priority: 'none',
              },
            });
          }
        }
      }

      // 2g. Daily Prayer Reminder (strictly private: never include prayer request details)
      if (
        settings.churchPrayerReminderEnabled &&
        settings.lastChurchPrayerReminderDate !== local.ymd
      ) {
        const target = parseHHMM(settings.churchPrayerReminderTime, '07:00');
        const targetMin = target.hours * 60 + target.minutes;
        if (currentMin >= targetMin && currentMin <= targetMin + 15) {
          const claimedPrayer = await db.runTransaction(async (tx) => {
            const fresh = await tx.get(userDoc.ref);
            if (fresh.data()?.lastChurchPrayerReminderDate === local.ymd) {
              return false;
            }
            tx.update(userDoc.ref, {
              lastChurchPrayerReminderDate: local.ymd,
              updatedAt: FieldValue.serverTimestamp(),
            });
            return true;
          });

          if (claimedPrayer) {
            await sendMulticastAndPruneTokens(settings.uid, tokens, {
              title: 'Time to pray',
              body: 'Time to pray',
              tag: `cadence-prayer-${local.ymd}`,
              data: {
                sourceType: 'prayer_reminder',
                openView: 'church',
                priority: 'none',
              },
            });
          }
        }
      }

      // 2h. Daily Devotion Reminder (skipped if already completed today)
      if (
        settings.churchDevotionReminderEnabled &&
        settings.lastChurchDevotionReminderDate !== local.ymd
      ) {
        const target = parseHHMM(settings.churchDevotionReminderTime, '06:30');
        const targetMin = target.hours * 60 + target.minutes;
        if (currentMin >= targetMin && currentMin <= targetMin + 15) {
          const devTodaySnap = await db
            .collection('devotionLogs')
            .where('ownerId', '==', settings.uid)
            .where('date', '==', local.ymd)
            .where('completed', '==', true)
            .limit(1)
            .get();

          if (devTodaySnap.empty) {
            const claimedDevotion = await db.runTransaction(async (tx) => {
              const fresh = await tx.get(userDoc.ref);
              if (fresh.data()?.lastChurchDevotionReminderDate === local.ymd) {
                return false;
              }
              tx.update(userDoc.ref, {
                lastChurchDevotionReminderDate: local.ymd,
                updatedAt: FieldValue.serverTimestamp(),
              });
              return true;
            });

              if (claimedDevotion) {
              await sendMulticastAndPruneTokens(settings.uid, tokens, {
                title: 'Daily reading reminder',
                body: 'Open your Church Devotions tab for today’s passage.',
                tag: `cadence-devotion-${local.ymd}`,
                data: {
                  sourceType: 'devotion_reminder',
                  openView: 'church',
                  priority: 'none',
                },
              });
            }
          }
        }
      }

      // 2i. Monthly Backup Reminder (off by default; runs on the 1st of the month at 09:00 local)
      if (
        settings.backupReminderEnabled &&
        local.ymd.endsWith('-01') &&
        settings.lastBackupReminderDate !== local.ymd
      ) {
        const targetMin = 9 * 60;
        if (currentMin >= targetMin && currentMin <= targetMin + 15) {
          const needsBackup = (() => {
            if (!settings.lastBackupDate) return true;
            const lastMs = Date.parse(`${settings.lastBackupDate}T00:00:00Z`);
            const nowMs = Date.parse(`${local.ymd}T00:00:00Z`);
            if (Number.isNaN(lastMs) || Number.isNaN(nowMs)) return true;
            return nowMs - lastMs >= 25 * 24 * 60 * 60 * 1000;
          })();

          if (needsBackup) {
            const claimedBackup = await db.runTransaction(async (tx) => {
              const fresh = await tx.get(userDoc.ref);
              if (fresh.data()?.lastBackupReminderDate === local.ymd) {
                return false;
              }
              tx.update(userDoc.ref, {
                lastBackupReminderDate: local.ymd,
                updatedAt: FieldValue.serverTimestamp(),
              });
              return true;
            });

            if (claimedBackup) {
              await sendMulticastAndPruneTokens(settings.uid, tokens, {
                title: 'Monthly backup reminder',
                body: 'Download a fresh JSON backup of your Cadence planner in Settings.',
                tag: `cadence-backup-${local.ymd}`,
                data: {
                  sourceType: 'backup_reminder',
                  openView: 'settings',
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
