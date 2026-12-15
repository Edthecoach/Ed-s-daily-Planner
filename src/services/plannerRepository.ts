import {
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  Area,
  AreaType,
  CreateAreaInput,
  CreateTaskInput,
  RecurrenceRule,
  RecurringMutationScope,
  SafetyAndSearchSettingsPatch,
  Task,
  TaskPriority,
  TaskStatus,
  ThemeMode,
  UpdateAreaInput,
  UpdateTaskDetailsInput,
  UserSettings,
} from '../types/planner';
import {
  getNextOccurrence,
  shiftReminderWithOffset,
  toLocalDateString,
} from '../utils/recurrence';
import {
  CalendarReminderLeadMinutes,
  DEFAULT_NOTIFICATION_PREFERENCES,
  DeviceTokenEntry,
  NotificationPreferences,
} from '../types/reminders';
import {
  getBrowserTimezone,
  sanitizeTaskReminderRules,
  shiftTaskReminderRulesForNextOccurrence,
} from '../utils/reminderUtils';
import {
  CoachingSettingsPatch,
  DEFAULT_COACHING_ATTENTION_DAYS,
  DEFAULT_COACHING_NOTE_TEMPLATE,
} from '../coaching/types';
import {
  DEFAULT_LEARNING_WEEKLY_STUDY_GOAL_MINUTES,
  DEFAULT_PROJECT_STALL_DAYS,
  DEFAULT_WRITING_DAILY_WORD_GOAL,
  DEFAULT_WRITING_REMINDER_TIME,
  ProjectSettingsPatch,
} from '../projects/types';
import {
  DEFAULT_FITNESS_DISTANCE_UNIT,
  DEFAULT_FITNESS_MEASUREMENT_FIELDS,
  DEFAULT_FITNESS_MEASUREMENT_TARGETS,
  DEFAULT_FITNESS_WEEKLY_DISTANCE_GOAL,
  DEFAULT_FITNESS_WEEKLY_MINUTES_GOAL,
  DEFAULT_FITNESS_WEEKLY_WORKOUTS_GOAL,
  DEFAULT_FITNESS_WEIGH_IN_REMINDER_DAY,
  DEFAULT_FITNESS_WEIGH_IN_REMINDER_TIME,
  DEFAULT_FITNESS_WEIGHT_UNIT,
  DEFAULT_FITNESS_WORKOUT_REMINDER_TIME,
  FitnessDistanceUnit,
  FitnessSettingsPatch,
  FitnessWeightUnit,
} from '../fitness/types';
import {
  BibleAppChoice,
  ChurchSettingsPatch,
  DEFAULT_CHURCH_BIBLE_APP,
  DEFAULT_CHURCH_DEVOTION_GRACE_DAYS,
  DEFAULT_CHURCH_DEVOTION_REMINDER_TIME,
  DEFAULT_CHURCH_PRAYER_CATEGORY_BY_DAY,
  DEFAULT_CHURCH_PRAYER_REMINDER_TIME,
  PRAYER_CATEGORY_LIST,
  PrayerCategory,
  PrayerCategoryByDay,
} from '../church/types';

// Validation Constants Synchronized with firebase-blueprint.json & firestore.rules
export const VALIDATION_LIMITS = {
  ID_MAX_LEN: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  AREA_NAME_MAX_LEN: 80,
  HEX_COLOR_PATTERN: /^#[0-9a-fA-F]{6}$/,
  ICON_MAX_LEN: 40,
  TASK_TITLE_MAX_LEN: 300,
  TASK_NOTES_MAX_LEN: 5000,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  TIME_PATTERN: /^[0-9]{2}:[0-9]{2}$/,
  REMINDER_MAX_LEN: 64,
} as const;

interface StarterAreaSeed {
  slug: string;
  name: string;
  color: string;
  icon: string;
  sortOrder: number;
  type: AreaType;
}

export const STARTER_AREAS: StarterAreaSeed[] = [
  { slug: 'home', name: 'Home', color: '#0d9488', icon: 'Home', sortOrder: 0, type: 'home' },
  { slug: 'work', name: 'Work', color: '#2563eb', icon: 'Briefcase', sortOrder: 1, type: 'list' },
  { slug: 'family', name: 'Family', color: '#e11d48', icon: 'Users', sortOrder: 2, type: 'family' },
  { slug: 'church', name: 'Church', color: '#d97706', icon: 'HeartHandshake', sortOrder: 3, type: 'church' },
  { slug: 'writing', name: 'Writing Projects', color: '#7c3aed', icon: 'PenTool', sortOrder: 4, type: 'projects' },
  { slug: 'learning', name: 'Learning Projects', color: '#0284c7', icon: 'BookOpen', sortOrder: 5, type: 'projects' },
  { slug: 'coaching', name: 'Coaching', color: '#059669', icon: 'Compass', sortOrder: 6, type: 'coaching' },
  { slug: 'fitness', name: 'Fitness', color: '#ea580c', icon: 'Activity', sortOrder: 7, type: 'fitness' },
];

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).substring(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, VALIDATION_LIMITS.ID_MAX_LEN);
}

function sanitizeColor(color: string): string {
  return VALIDATION_LIMITS.HEX_COLOR_PATTERN.test(color) ? color : '#2563eb';
}

function sanitizeDate(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  return VALIDATION_LIMITS.DATE_PATTERN.test(trimmed) ? trimmed : null;
}

function sanitizeTime(timeStr: string | null | undefined): string | null {
  if (!timeStr) return null;
  const trimmed = timeStr.trim();
  return VALIDATION_LIMITS.TIME_PATTERN.test(trimmed) ? trimmed : null;
}

export function sanitizeRecurrenceRule(
  rule: RecurrenceRule | null | undefined
): RecurrenceRule | null {
  if (!rule) return null;

  const frequency = ['daily', 'weekly', 'monthly', 'yearly'].includes(rule.frequency)
    ? rule.frequency
    : 'weekly';

  const interval = Math.min(365, Math.max(1, Math.floor(Number(rule.interval) || 1)));

  let daysOfWeek: number[] | null = null;
  if (Array.isArray(rule.daysOfWeek)) {
    const filtered = Array.from(
      new Set(
        rule.daysOfWeek
          .map((d) => Math.floor(Number(d)))
          .filter((d) => d >= 0 && d <= 6)
      )
    ).sort((a, b) => a - b);
    daysOfWeek = filtered.slice(0, 7);
  }

  let dayOfMonth: number | null = null;
  if (rule.dayOfMonth !== null && rule.dayOfMonth !== undefined) {
    const dom = Math.floor(Number(rule.dayOfMonth));
    if (dom >= 1 && dom <= 31) {
      dayOfMonth = dom;
    }
  }

  let nthWeekday: { n: number; weekday: number } | null = null;
  if (rule.nthWeekday && typeof rule.nthWeekday === 'object') {
    const nVal = Math.floor(Number(rule.nthWeekday.n));
    const wVal = Math.floor(Number(rule.nthWeekday.weekday));
    if ([1, 2, 3, 4, -1].includes(nVal) && wVal >= 0 && wVal <= 6) {
      nthWeekday = { n: nVal, weekday: wVal };
    }
  }

  const endType = ['never', 'onDate', 'afterCount'].includes(rule.endType)
    ? rule.endType
    : 'never';

  const endDate = endType === 'onDate' ? sanitizeDate(rule.endDate) : null;

  let endCount: number | null = null;
  if (endType === 'afterCount' && rule.endCount !== null && rule.endCount !== undefined) {
    const cnt = Math.floor(Number(rule.endCount));
    if (cnt >= 1 && cnt <= 10000) {
      endCount = cnt;
    }
  }

  const basis = rule.basis === 'afterCompletion' ? 'afterCompletion' : 'fixed';

  return {
    frequency,
    interval,
    daysOfWeek,
    dayOfMonth,
    nthWeekday,
    endType,
    endDate,
    endCount,
    basis,
  };
}

// ============================================================================
// Authentication Data Access
// ============================================================================

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

// ============================================================================
// User Settings & First-Sign-In Area Bootstrap
// ============================================================================

const initializedUids = new Set<string>();

export async function ensureUserInitialized(uid: string): Promise<void> {
  if (initializedUids.has(uid)) return;
  initializedUids.add(uid);

  const settingsPath = `userSettings/${uid}`;
  const settingsRef = doc(db, 'userSettings', uid);

  try {
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists() && settingsSnap.data()?.seededAreas === true) {
      // Idempotent upgrade: promote existing plain-list Home & Family starter areas to their new module types
      try {
        const userAreasSnap = await getDocs(
          query(collection(db, 'areas'), where('ownerId', '==', uid), limit(50))
        );
        const upgradeBatch = writeBatch(db);
        let upgradeCount = 0;
        for (const areaDoc of userAreasSnap.docs) {
          const data = areaDoc.data();
          if (data.type !== 'list') continue;
          const lowerName = typeof data.name === 'string' ? data.name.trim().toLowerCase() : '';
          if (areaDoc.id.endsWith('_home') || lowerName === 'home') {
            upgradeBatch.update(areaDoc.ref, {
              type: 'home',
              updatedAt: serverTimestamp(),
            });
            upgradeCount++;
          } else if (areaDoc.id.endsWith('_family') || lowerName === 'family') {
            upgradeBatch.update(areaDoc.ref, {
              type: 'family',
              updatedAt: serverTimestamp(),
            });
            upgradeCount++;
          } else if (areaDoc.id.endsWith('_church') || lowerName === 'church') {
            upgradeBatch.update(areaDoc.ref, {
              type: 'church',
              updatedAt: serverTimestamp(),
            });
            upgradeCount++;
          }
        }
        if (upgradeCount > 0) {
          await upgradeBatch.commit();
        }
      } catch {
        // Non-fatal if upgrade check fails transiently
      }
      return;
    }

    const existingAreasQuery = query(
      collection(db, 'areas'),
      where('ownerId', '==', uid),
      limit(1)
    );
    const existingAreasSnap = await getDocs(existingAreasQuery);
    const hasAreas = !existingAreasSnap.empty;

    const batch = writeBatch(db);

    if (!hasAreas) {
      const safeUidPrefix = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
      for (const seed of STARTER_AREAS) {
        const areaId = `area_${safeUidPrefix}_${seed.slug}`;
        const areaRef = doc(db, 'areas', areaId);
        batch.set(areaRef, {
          id: areaId,
          ownerId: uid,
          name: seed.name.slice(0, VALIDATION_LIMITS.AREA_NAME_MAX_LEN),
          color: sanitizeColor(seed.color),
          icon: seed.icon.slice(0, VALIDATION_LIMITS.ICON_MAX_LEN),
          sortOrder: seed.sortOrder,
          type: seed.type,
          archived: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (!settingsSnap.exists()) {
      batch.set(settingsRef, {
        uid,
        autoCompleteParent: false,
        seededAreas: true,
        themeMode: 'system',
        defaultReminderTime: DEFAULT_NOTIFICATION_PREFERENCES.defaultReminderTime,
        timezone: getBrowserTimezone(),
        morningDigestEnabled: DEFAULT_NOTIFICATION_PREFERENCES.morningDigestEnabled,
        morningDigestTime: DEFAULT_NOTIFICATION_PREFERENCES.morningDigestTime,
        lastMorningDigestDate: null,
        overdueNudgeEnabled: DEFAULT_NOTIFICATION_PREFERENCES.overdueNudgeEnabled,
        overdueNudgeTime: DEFAULT_NOTIFICATION_PREFERENCES.overdueNudgeTime,
        lastOverdueNudgeDate: null,
        calendarReminderMinutes: DEFAULT_NOTIFICATION_PREFERENCES.calendarReminderMinutes,
        quietHoursEnabled: DEFAULT_NOTIFICATION_PREFERENCES.quietHoursEnabled,
        quietHoursStart: DEFAULT_NOTIFICATION_PREFERENCES.quietHoursStart,
        quietHoursEnd: DEFAULT_NOTIFICATION_PREFERENCES.quietHoursEnd,
        quietHoursAllowHighPriority:
          DEFAULT_NOTIFICATION_PREFERENCES.quietHoursAllowHighPriority,
        deviceTokens: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(settingsRef, {
        seededAreas: true,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    initializedUids.delete(uid);
    handleFirestoreError(error, OperationType.WRITE, settingsPath);
  }
}

function sanitizeDeviceTokens(raw: unknown): DeviceTokenEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 20)
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `dev_${idx}`,
      token: typeof item.token === 'string' ? item.token : '',
      label: typeof item.label === 'string' && item.label ? item.label : 'Device',
      platform: typeof item.platform === 'string' ? item.platform : 'web',
      lastSeenAt:
        typeof item.lastSeenAt === 'string'
          ? item.lastSeenAt
          : new Date().toISOString(),
    }))
    .filter((entry) => entry.token.length > 0);
}

function sanitizeCalendarReminderMinutes(val: unknown): CalendarReminderLeadMinutes {
  const num = Number(val);
  if (num === 10 || num === 30 || num === 60) return num;
  return 0;
}

function sanitizePrayerCategoryByDay(raw: unknown): PrayerCategoryByDay {
  const result: PrayerCategoryByDay = {};
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  for (let d = 0; d <= 6; d++) {
    const key = String(d);
    const val = src ? src[key] : undefined;
    if (Array.isArray(val)) {
      const cleaned = Array.from(
        new Set(
          val.filter(
            (c): c is PrayerCategory =>
              typeof c === 'string' &&
              (PRAYER_CATEGORY_LIST as string[]).includes(c)
          )
        )
      ).slice(0, 5);
      result[key] = cleaned;
    } else {
      result[key] = [...DEFAULT_CHURCH_PRAYER_CATEGORY_BY_DAY[key]];
    }
  }
  return result;
}

function sanitizeBibleApp(raw: unknown): BibleAppChoice {
  if (
    raw === 'biblegateway' ||
    raw === 'youversion' ||
    raw === 'esv' ||
    raw === 'blueletterbible' ||
    raw === 'custom'
  ) {
    return raw;
  }
  return DEFAULT_CHURCH_BIBLE_APP;
}

export function getDefaultUserSettings(uid: string): UserSettings {
  return {
    uid,
    autoCompleteParent: false,
    seededAreas: false,
    themeMode: 'system',
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    timezone: getBrowserTimezone(),
    coachingAttentionDays: DEFAULT_COACHING_ATTENTION_DAYS,
    coachingNoteTemplate: DEFAULT_COACHING_NOTE_TEMPLATE,
    coachingPinEnabled: false,
    coachingPinHash: null,
    coachingHideNamesInNotifications: false,
    projectStallDays: DEFAULT_PROJECT_STALL_DAYS,
    writingDailyWordGoal: DEFAULT_WRITING_DAILY_WORD_GOAL,
    writingReminderEnabled: false,
    writingReminderTime: DEFAULT_WRITING_REMINDER_TIME,
    lastWritingReminderDate: null,
    writingRestDays: [],
    learningWeeklyStudyGoalMinutes: DEFAULT_LEARNING_WEEKLY_STUDY_GOAL_MINUTES,
    learningReviewPromptsEnabled: true,
    fitnessDistanceUnit: DEFAULT_FITNESS_DISTANCE_UNIT,
    fitnessWeightUnit: DEFAULT_FITNESS_WEIGHT_UNIT,
    fitnessWeeklyWorkoutsGoal: DEFAULT_FITNESS_WEEKLY_WORKOUTS_GOAL,
    fitnessWeeklyMinutesGoal: DEFAULT_FITNESS_WEEKLY_MINUTES_GOAL,
    fitnessWeeklyDistanceGoal: DEFAULT_FITNESS_WEEKLY_DISTANCE_GOAL,
    fitnessMeasurementFields: { ...DEFAULT_FITNESS_MEASUREMENT_FIELDS },
    fitnessMeasurementTargets: { ...DEFAULT_FITNESS_MEASUREMENT_TARGETS },
    fitnessWorkoutReminderEnabled: false,
    fitnessWorkoutReminderTime: DEFAULT_FITNESS_WORKOUT_REMINDER_TIME,
    lastFitnessWorkoutReminderDate: null,
    fitnessWeighInReminderEnabled: false,
    fitnessWeighInReminderDay: DEFAULT_FITNESS_WEIGH_IN_REMINDER_DAY,
    fitnessWeighInReminderTime: DEFAULT_FITNESS_WEIGH_IN_REMINDER_TIME,
    lastFitnessWeighInReminderDate: null,
    churchPrayerCategoryByDay: sanitizePrayerCategoryByDay(
      DEFAULT_CHURCH_PRAYER_CATEGORY_BY_DAY
    ),
    churchPrayerReminderEnabled: false,
    churchPrayerReminderTime: DEFAULT_CHURCH_PRAYER_REMINDER_TIME,
    lastChurchPrayerReminderDate: null,
    churchPrayerPinRequired: false,
    churchDevotionGraceDays: DEFAULT_CHURCH_DEVOTION_GRACE_DAYS,
    churchDevotionReminderEnabled: false,
    churchDevotionReminderTime: DEFAULT_CHURCH_DEVOTION_REMINDER_TIME,
    lastChurchDevotionReminderDate: null,
    churchBibleApp: DEFAULT_CHURCH_BIBLE_APP,
    churchBibleCustomUrlTemplate: '',
    searchExcludePrayer: false,
    searchExcludeCoaching: false,
    backupReminderEnabled: false,
    lastBackupDate: null,
    lastBackupReminderDate: null,
    onboardingCompleted: false,
    createdAt: null,
    updatedAt: null,
  };
}

export function subscribeToUserSettings(
  uid: string,
  onData: (settings: UserSettings) => void
): () => void {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);

  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(getDefaultUserSettings(uid));
        return;
      }
      const data = snap.data();
      onData({
        uid: data.uid,
        autoCompleteParent: Boolean(data.autoCompleteParent),
        seededAreas: Boolean(data.seededAreas),
        themeMode: (data.themeMode as ThemeMode) || 'system',
        defaultReminderTime:
          sanitizeTime(data.defaultReminderTime) ||
          DEFAULT_NOTIFICATION_PREFERENCES.defaultReminderTime,
        timezone:
          typeof data.timezone === 'string' && data.timezone.trim()
            ? data.timezone.trim()
            : getBrowserTimezone(),
        morningDigestEnabled: Boolean(data.morningDigestEnabled),
        morningDigestTime:
          sanitizeTime(data.morningDigestTime) ||
          DEFAULT_NOTIFICATION_PREFERENCES.morningDigestTime,
        lastMorningDigestDate: sanitizeDate(data.lastMorningDigestDate),
        overdueNudgeEnabled: Boolean(data.overdueNudgeEnabled),
        overdueNudgeTime:
          sanitizeTime(data.overdueNudgeTime) ||
          DEFAULT_NOTIFICATION_PREFERENCES.overdueNudgeTime,
        lastOverdueNudgeDate: sanitizeDate(data.lastOverdueNudgeDate),
        calendarReminderMinutes: sanitizeCalendarReminderMinutes(
          data.calendarReminderMinutes
        ),
        quietHoursEnabled:
          typeof data.quietHoursEnabled === 'boolean'
            ? data.quietHoursEnabled
            : DEFAULT_NOTIFICATION_PREFERENCES.quietHoursEnabled,
        quietHoursStart:
          sanitizeTime(data.quietHoursStart) ||
          DEFAULT_NOTIFICATION_PREFERENCES.quietHoursStart,
        quietHoursEnd:
          sanitizeTime(data.quietHoursEnd) ||
          DEFAULT_NOTIFICATION_PREFERENCES.quietHoursEnd,
        quietHoursAllowHighPriority:
          typeof data.quietHoursAllowHighPriority === 'boolean'
            ? data.quietHoursAllowHighPriority
            : DEFAULT_NOTIFICATION_PREFERENCES.quietHoursAllowHighPriority,
        weeklyReviewEnabled:
          typeof data.weeklyReviewEnabled === 'boolean'
            ? data.weeklyReviewEnabled
            : DEFAULT_NOTIFICATION_PREFERENCES.weeklyReviewEnabled,
        weeklyReviewDay:
          typeof data.weeklyReviewDay === 'number' &&
          Number.isInteger(data.weeklyReviewDay) &&
          data.weeklyReviewDay >= 0 &&
          data.weeklyReviewDay <= 6
            ? data.weeklyReviewDay
            : DEFAULT_NOTIFICATION_PREFERENCES.weeklyReviewDay,
        weeklyReviewTime:
          sanitizeTime(data.weeklyReviewTime) ||
          DEFAULT_NOTIFICATION_PREFERENCES.weeklyReviewTime,
        lastWeeklyReviewReminderDate: sanitizeDate(
          data.lastWeeklyReviewReminderDate
        ),
        coachingAttentionDays:
          typeof data.coachingAttentionDays === 'number' &&
          Number.isInteger(data.coachingAttentionDays) &&
          data.coachingAttentionDays >= 1 &&
          data.coachingAttentionDays <= 365
            ? data.coachingAttentionDays
            : DEFAULT_COACHING_ATTENTION_DAYS,
        coachingNoteTemplate:
          typeof data.coachingNoteTemplate === 'string' &&
          data.coachingNoteTemplate.trim().length > 0
            ? data.coachingNoteTemplate
            : DEFAULT_COACHING_NOTE_TEMPLATE,
        coachingPinEnabled: Boolean(data.coachingPinEnabled),
        coachingPinHash:
          typeof data.coachingPinHash === 'string' && data.coachingPinHash.length > 0
            ? data.coachingPinHash
            : null,
        coachingHideNamesInNotifications: Boolean(
          data.coachingHideNamesInNotifications
        ),
        projectStallDays:
          typeof data.projectStallDays === 'number' &&
          Number.isInteger(data.projectStallDays) &&
          data.projectStallDays >= 1 &&
          data.projectStallDays <= 365
            ? data.projectStallDays
            : DEFAULT_PROJECT_STALL_DAYS,
        writingDailyWordGoal:
          typeof data.writingDailyWordGoal === 'number' &&
          Number.isInteger(data.writingDailyWordGoal) &&
          data.writingDailyWordGoal >= 10 &&
          data.writingDailyWordGoal <= 50000
            ? data.writingDailyWordGoal
            : DEFAULT_WRITING_DAILY_WORD_GOAL,
        writingReminderEnabled: Boolean(data.writingReminderEnabled),
        writingReminderTime:
          sanitizeTime(data.writingReminderTime) || DEFAULT_WRITING_REMINDER_TIME,
        lastWritingReminderDate: sanitizeDate(data.lastWritingReminderDate),
        writingRestDays: Array.isArray(data.writingRestDays)
          ? Array.from(
              new Set(
                data.writingRestDays.filter(
                  (d: unknown): d is string =>
                    typeof d === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(d)
                )
              )
            ).slice(-120)
          : [],
        learningWeeklyStudyGoalMinutes:
          typeof data.learningWeeklyStudyGoalMinutes === 'number' &&
          Number.isInteger(data.learningWeeklyStudyGoalMinutes) &&
          data.learningWeeklyStudyGoalMinutes >= 15 &&
          data.learningWeeklyStudyGoalMinutes <= 10000
            ? data.learningWeeklyStudyGoalMinutes
            : DEFAULT_LEARNING_WEEKLY_STUDY_GOAL_MINUTES,
        learningReviewPromptsEnabled:
          typeof data.learningReviewPromptsEnabled === 'boolean'
            ? data.learningReviewPromptsEnabled
            : true,
        fitnessDistanceUnit:
          data.fitnessDistanceUnit === 'km'
            ? ('km' as FitnessDistanceUnit)
            : DEFAULT_FITNESS_DISTANCE_UNIT,
        fitnessWeightUnit:
          data.fitnessWeightUnit === 'kg'
            ? ('kg' as FitnessWeightUnit)
            : DEFAULT_FITNESS_WEIGHT_UNIT,
        fitnessWeeklyWorkoutsGoal:
          typeof data.fitnessWeeklyWorkoutsGoal === 'number' &&
          Number.isInteger(data.fitnessWeeklyWorkoutsGoal) &&
          data.fitnessWeeklyWorkoutsGoal >= 1 &&
          data.fitnessWeeklyWorkoutsGoal <= 14
            ? data.fitnessWeeklyWorkoutsGoal
            : DEFAULT_FITNESS_WEEKLY_WORKOUTS_GOAL,
        fitnessWeeklyMinutesGoal:
          typeof data.fitnessWeeklyMinutesGoal === 'number' &&
          Number.isInteger(data.fitnessWeeklyMinutesGoal) &&
          data.fitnessWeeklyMinutesGoal >= 10 &&
          data.fitnessWeeklyMinutesGoal <= 3000
            ? data.fitnessWeeklyMinutesGoal
            : DEFAULT_FITNESS_WEEKLY_MINUTES_GOAL,
        fitnessWeeklyDistanceGoal:
          typeof data.fitnessWeeklyDistanceGoal === 'number' &&
          Number.isFinite(data.fitnessWeeklyDistanceGoal) &&
          data.fitnessWeeklyDistanceGoal >= 0 &&
          data.fitnessWeeklyDistanceGoal <= 500
            ? data.fitnessWeeklyDistanceGoal
            : DEFAULT_FITNESS_WEEKLY_DISTANCE_GOAL,
        fitnessMeasurementFields:
          data.fitnessMeasurementFields &&
          typeof data.fitnessMeasurementFields === 'object'
            ? {
                weight:
                  typeof data.fitnessMeasurementFields.weight === 'boolean'
                    ? data.fitnessMeasurementFields.weight
                    : DEFAULT_FITNESS_MEASUREMENT_FIELDS.weight,
                waist: Boolean(data.fitnessMeasurementFields.waist),
                bloodPressure: Boolean(data.fitnessMeasurementFields.bloodPressure),
                restingHeartRate: Boolean(
                  data.fitnessMeasurementFields.restingHeartRate
                ),
              }
            : { ...DEFAULT_FITNESS_MEASUREMENT_FIELDS },
        fitnessMeasurementTargets:
          data.fitnessMeasurementTargets &&
          typeof data.fitnessMeasurementTargets === 'object'
            ? {
                weight:
                  typeof data.fitnessMeasurementTargets.weight === 'number' &&
                  data.fitnessMeasurementTargets.weight > 0
                    ? data.fitnessMeasurementTargets.weight
                    : null,
                waist:
                  typeof data.fitnessMeasurementTargets.waist === 'number' &&
                  data.fitnessMeasurementTargets.waist > 0
                    ? data.fitnessMeasurementTargets.waist
                    : null,
                restingHeartRate:
                  typeof data.fitnessMeasurementTargets.restingHeartRate ===
                    'number' &&
                  data.fitnessMeasurementTargets.restingHeartRate > 0
                    ? data.fitnessMeasurementTargets.restingHeartRate
                    : null,
              }
            : { ...DEFAULT_FITNESS_MEASUREMENT_TARGETS },
        fitnessWorkoutReminderEnabled: Boolean(
          data.fitnessWorkoutReminderEnabled
        ),
        fitnessWorkoutReminderTime:
          sanitizeTime(data.fitnessWorkoutReminderTime) ||
          DEFAULT_FITNESS_WORKOUT_REMINDER_TIME,
        lastFitnessWorkoutReminderDate: sanitizeDate(
          data.lastFitnessWorkoutReminderDate
        ),
        fitnessWeighInReminderEnabled: Boolean(
          data.fitnessWeighInReminderEnabled
        ),
        fitnessWeighInReminderDay:
          typeof data.fitnessWeighInReminderDay === 'number' &&
          Number.isInteger(data.fitnessWeighInReminderDay) &&
          data.fitnessWeighInReminderDay >= 0 &&
          data.fitnessWeighInReminderDay <= 6
            ? data.fitnessWeighInReminderDay
            : DEFAULT_FITNESS_WEIGH_IN_REMINDER_DAY,
        fitnessWeighInReminderTime:
          sanitizeTime(data.fitnessWeighInReminderTime) ||
          DEFAULT_FITNESS_WEIGH_IN_REMINDER_TIME,
        lastFitnessWeighInReminderDate: sanitizeDate(
          data.lastFitnessWeighInReminderDate
        ),
        churchPrayerCategoryByDay: sanitizePrayerCategoryByDay(
          data.churchPrayerCategoryByDay
        ),
        churchPrayerReminderEnabled: Boolean(data.churchPrayerReminderEnabled),
        churchPrayerReminderTime:
          sanitizeTime(data.churchPrayerReminderTime) ||
          DEFAULT_CHURCH_PRAYER_REMINDER_TIME,
        lastChurchPrayerReminderDate: sanitizeDate(
          data.lastChurchPrayerReminderDate
        ),
        churchPrayerPinRequired: Boolean(data.churchPrayerPinRequired),
        churchDevotionGraceDays:
          typeof data.churchDevotionGraceDays === 'number' &&
          Number.isInteger(data.churchDevotionGraceDays) &&
          data.churchDevotionGraceDays >= 0 &&
          data.churchDevotionGraceDays <= 3
            ? data.churchDevotionGraceDays
            : DEFAULT_CHURCH_DEVOTION_GRACE_DAYS,
        churchDevotionReminderEnabled: Boolean(
          data.churchDevotionReminderEnabled
        ),
        churchDevotionReminderTime:
          sanitizeTime(data.churchDevotionReminderTime) ||
          DEFAULT_CHURCH_DEVOTION_REMINDER_TIME,
        lastChurchDevotionReminderDate: sanitizeDate(
          data.lastChurchDevotionReminderDate
        ),
        churchBibleApp: sanitizeBibleApp(data.churchBibleApp),
        churchBibleCustomUrlTemplate:
          typeof data.churchBibleCustomUrlTemplate === 'string'
            ? data.churchBibleCustomUrlTemplate.slice(0, 500)
            : '',
        searchExcludePrayer: Boolean(data.searchExcludePrayer),
        searchExcludeCoaching: Boolean(data.searchExcludeCoaching),
        backupReminderEnabled: Boolean(data.backupReminderEnabled),
        lastBackupDate: sanitizeDate(data.lastBackupDate),
        lastBackupReminderDate: sanitizeDate(data.lastBackupReminderDate),
        onboardingCompleted:
          typeof data.onboardingCompleted === 'boolean'
            ? data.onboardingCompleted
            : Boolean(data.seededAreas),
        deviceTokens: sanitizeDeviceTokens(data.deviceTokens),
        createdAt: toDateOrNull(data.createdAt),
        updatedAt: toDateOrNull(data.updatedAt),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function updateUserSettings(
  uid: string,
  updates: Partial<Pick<UserSettings, 'autoCompleteParent' | 'themeMode' | 'seededAreas'>>
): Promise<void> {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);
  try {
    await updateDoc(ref, {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSafetyAndSearchSettings(
  uid: string,
  patch: SafetyAndSearchSettingsPatch
): Promise<void> {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);
  const clean: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.searchExcludePrayer === 'boolean') {
    clean.searchExcludePrayer = patch.searchExcludePrayer;
  }
  if (typeof patch.searchExcludeCoaching === 'boolean') {
    clean.searchExcludeCoaching = patch.searchExcludeCoaching;
  }
  if (typeof patch.backupReminderEnabled === 'boolean') {
    clean.backupReminderEnabled = patch.backupReminderEnabled;
  }
  if (patch.lastBackupDate !== undefined) {
    clean.lastBackupDate = sanitizeDate(patch.lastBackupDate);
  }
  if (patch.lastBackupReminderDate !== undefined) {
    clean.lastBackupReminderDate = sanitizeDate(patch.lastBackupReminderDate);
  }
  if (typeof patch.onboardingCompleted === 'boolean') {
    clean.onboardingCompleted = patch.onboardingCompleted;
  }
  try {
    await updateDoc(ref, clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserNotificationSettings(
  uid: string,
  updates: Partial<
    Pick<
      NotificationPreferences,
      | 'defaultReminderTime'
      | 'timezone'
      | 'morningDigestEnabled'
      | 'morningDigestTime'
      | 'overdueNudgeEnabled'
      | 'overdueNudgeTime'
      | 'calendarReminderMinutes'
      | 'quietHoursEnabled'
      | 'quietHoursStart'
      | 'quietHoursEnd'
      | 'quietHoursAllowHighPriority'
      | 'weeklyReviewEnabled'
      | 'weeklyReviewDay'
      | 'weeklyReviewTime'
    >
  >
): Promise<void> {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.defaultReminderTime !== undefined) {
    payload.defaultReminderTime =
      sanitizeTime(updates.defaultReminderTime) || '08:00';
  }
  if (updates.timezone !== undefined) {
    payload.timezone = updates.timezone.trim().slice(0, 80) || 'UTC';
  }
  if (updates.morningDigestEnabled !== undefined) {
    payload.morningDigestEnabled = Boolean(updates.morningDigestEnabled);
  }
  if (updates.morningDigestTime !== undefined) {
    payload.morningDigestTime =
      sanitizeTime(updates.morningDigestTime) || '07:30';
  }
  if (updates.overdueNudgeEnabled !== undefined) {
    payload.overdueNudgeEnabled = Boolean(updates.overdueNudgeEnabled);
  }
  if (updates.overdueNudgeTime !== undefined) {
    payload.overdueNudgeTime = sanitizeTime(updates.overdueNudgeTime) || '17:00';
  }
  if (updates.calendarReminderMinutes !== undefined) {
    payload.calendarReminderMinutes = sanitizeCalendarReminderMinutes(
      updates.calendarReminderMinutes
    );
  }
  if (updates.quietHoursEnabled !== undefined) {
    payload.quietHoursEnabled = Boolean(updates.quietHoursEnabled);
  }
  if (updates.quietHoursStart !== undefined) {
    payload.quietHoursStart = sanitizeTime(updates.quietHoursStart) || '22:00';
  }
  if (updates.quietHoursEnd !== undefined) {
    payload.quietHoursEnd = sanitizeTime(updates.quietHoursEnd) || '06:30';
  }
  if (updates.quietHoursAllowHighPriority !== undefined) {
    payload.quietHoursAllowHighPriority = Boolean(
      updates.quietHoursAllowHighPriority
    );
  }
  if (updates.weeklyReviewEnabled !== undefined) {
    payload.weeklyReviewEnabled = Boolean(updates.weeklyReviewEnabled);
  }
  if (updates.weeklyReviewDay !== undefined) {
    const dayInt = Math.floor(Number(updates.weeklyReviewDay));
    payload.weeklyReviewDay = dayInt >= 0 && dayInt <= 6 ? dayInt : 5;
  }
  if (updates.weeklyReviewTime !== undefined) {
    payload.weeklyReviewTime =
      sanitizeTime(updates.weeklyReviewTime) || '16:00';
  }

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserDeviceTokens(
  uid: string,
  deviceTokens: DeviceTokenEntry[],
  timezone?: string
): Promise<void> {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);
  try {
    await updateDoc(ref, {
      deviceTokens: sanitizeDeviceTokens(deviceTokens),
      timezone: (timezone || getBrowserTimezone()).slice(0, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCoachingSettings(
  uid: string,
  updates: CoachingSettingsPatch
): Promise<void> {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.coachingAttentionDays !== undefined) {
    const days = Math.floor(Number(updates.coachingAttentionDays));
    payload.coachingAttentionDays = Math.min(365, Math.max(1, days || 21));
  }
  if (updates.coachingNoteTemplate !== undefined) {
    payload.coachingNoteTemplate = updates.coachingNoteTemplate.slice(0, 4000);
  }
  if (updates.coachingPinEnabled !== undefined) {
    payload.coachingPinEnabled = Boolean(updates.coachingPinEnabled);
  }
  if (updates.coachingPinHash !== undefined) {
    payload.coachingPinHash = updates.coachingPinHash
      ? updates.coachingPinHash.slice(0, 128)
      : null;
  }
  if (updates.coachingHideNamesInNotifications !== undefined) {
    payload.coachingHideNamesInNotifications = Boolean(
      updates.coachingHideNamesInNotifications
    );
  }

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProjectSettings(
  uid: string,
  updates: ProjectSettingsPatch
): Promise<void> {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.projectStallDays !== undefined) {
    const days = Math.floor(Number(updates.projectStallDays));
    payload.projectStallDays = Math.min(365, Math.max(1, days || DEFAULT_PROJECT_STALL_DAYS));
  }
  if (updates.writingDailyWordGoal !== undefined) {
    const goal = Math.floor(Number(updates.writingDailyWordGoal));
    payload.writingDailyWordGoal = Math.min(
      50000,
      Math.max(10, goal || DEFAULT_WRITING_DAILY_WORD_GOAL)
    );
  }
  if (updates.writingReminderEnabled !== undefined) {
    payload.writingReminderEnabled = Boolean(updates.writingReminderEnabled);
  }
  if (updates.writingReminderTime !== undefined) {
    payload.writingReminderTime =
      sanitizeTime(updates.writingReminderTime) || DEFAULT_WRITING_REMINDER_TIME;
  }
  if (updates.writingRestDays !== undefined) {
    payload.writingRestDays = Array.from(
      new Set(
        updates.writingRestDays.filter((d) => VALIDATION_LIMITS.DATE_PATTERN.test(d))
      )
    )
      .sort()
      .slice(-120);
  }
  if (updates.learningWeeklyStudyGoalMinutes !== undefined) {
    const mins = Math.floor(Number(updates.learningWeeklyStudyGoalMinutes));
    payload.learningWeeklyStudyGoalMinutes = Math.min(
      10000,
      Math.max(15, mins || DEFAULT_LEARNING_WEEKLY_STUDY_GOAL_MINUTES)
    );
  }
  if (updates.learningReviewPromptsEnabled !== undefined) {
    payload.learningReviewPromptsEnabled = Boolean(
      updates.learningReviewPromptsEnabled
    );
  }

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFitnessSettings(
  uid: string,
  updates: FitnessSettingsPatch
): Promise<void> {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.fitnessDistanceUnit !== undefined) {
    payload.fitnessDistanceUnit =
      updates.fitnessDistanceUnit === 'km' ? 'km' : 'mi';
  }
  if (updates.fitnessWeightUnit !== undefined) {
    payload.fitnessWeightUnit =
      updates.fitnessWeightUnit === 'kg' ? 'kg' : 'lb';
  }
  if (updates.fitnessWeeklyWorkoutsGoal !== undefined) {
    const val = Math.floor(Number(updates.fitnessWeeklyWorkoutsGoal));
    payload.fitnessWeeklyWorkoutsGoal = Math.min(
      14,
      Math.max(1, val || DEFAULT_FITNESS_WEEKLY_WORKOUTS_GOAL)
    );
  }
  if (updates.fitnessWeeklyMinutesGoal !== undefined) {
    const val = Math.floor(Number(updates.fitnessWeeklyMinutesGoal));
    payload.fitnessWeeklyMinutesGoal = Math.min(
      3000,
      Math.max(10, val || DEFAULT_FITNESS_WEEKLY_MINUTES_GOAL)
    );
  }
  if (updates.fitnessWeeklyDistanceGoal !== undefined) {
    const val = Number(updates.fitnessWeeklyDistanceGoal);
    const clean = Number.isFinite(val)
      ? Math.round(Math.min(500, Math.max(0, val)) * 10) / 10
      : DEFAULT_FITNESS_WEEKLY_DISTANCE_GOAL;
    payload.fitnessWeeklyDistanceGoal = clean;
  }
  if (updates.fitnessMeasurementFields !== undefined) {
    payload.fitnessMeasurementFields = {
      weight: Boolean(updates.fitnessMeasurementFields.weight),
      waist: Boolean(updates.fitnessMeasurementFields.waist),
      bloodPressure: Boolean(updates.fitnessMeasurementFields.bloodPressure),
      restingHeartRate: Boolean(
        updates.fitnessMeasurementFields.restingHeartRate
      ),
    };
  }
  if (updates.fitnessMeasurementTargets !== undefined) {
    const sanitizeOptPositive = (v: number | null | undefined, max: number) => {
      if (v === null || v === undefined) return null;
      const num = Number(v);
      if (!Number.isFinite(num) || num <= 0 || num > max) return null;
      return Math.round(num * 10) / 10;
    };
    payload.fitnessMeasurementTargets = {
      weight: sanitizeOptPositive(updates.fitnessMeasurementTargets.weight, 1000),
      waist: sanitizeOptPositive(updates.fitnessMeasurementTargets.waist, 300),
      restingHeartRate: sanitizeOptPositive(
        updates.fitnessMeasurementTargets.restingHeartRate,
        240
      ),
    };
  }
  if (updates.fitnessWorkoutReminderEnabled !== undefined) {
    payload.fitnessWorkoutReminderEnabled = Boolean(
      updates.fitnessWorkoutReminderEnabled
    );
  }
  if (updates.fitnessWorkoutReminderTime !== undefined) {
    payload.fitnessWorkoutReminderTime =
      sanitizeTime(updates.fitnessWorkoutReminderTime) ||
      DEFAULT_FITNESS_WORKOUT_REMINDER_TIME;
  }
  if (updates.fitnessWeighInReminderEnabled !== undefined) {
    payload.fitnessWeighInReminderEnabled = Boolean(
      updates.fitnessWeighInReminderEnabled
    );
  }
  if (updates.fitnessWeighInReminderDay !== undefined) {
    const dayInt = Math.floor(Number(updates.fitnessWeighInReminderDay));
    payload.fitnessWeighInReminderDay =
      dayInt >= 0 && dayInt <= 6
        ? dayInt
        : DEFAULT_FITNESS_WEIGH_IN_REMINDER_DAY;
  }
  if (updates.fitnessWeighInReminderTime !== undefined) {
    payload.fitnessWeighInReminderTime =
      sanitizeTime(updates.fitnessWeighInReminderTime) ||
      DEFAULT_FITNESS_WEIGH_IN_REMINDER_TIME;
  }

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateChurchSettings(
  uid: string,
  updates: ChurchSettingsPatch
): Promise<void> {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.churchPrayerCategoryByDay !== undefined) {
    payload.churchPrayerCategoryByDay = sanitizePrayerCategoryByDay(
      updates.churchPrayerCategoryByDay
    );
  }
  if (updates.churchPrayerReminderEnabled !== undefined) {
    payload.churchPrayerReminderEnabled = Boolean(
      updates.churchPrayerReminderEnabled
    );
  }
  if (updates.churchPrayerReminderTime !== undefined) {
    payload.churchPrayerReminderTime =
      sanitizeTime(updates.churchPrayerReminderTime) ||
      DEFAULT_CHURCH_PRAYER_REMINDER_TIME;
  }
  if (updates.churchPrayerPinRequired !== undefined) {
    payload.churchPrayerPinRequired = Boolean(updates.churchPrayerPinRequired);
  }
  if (updates.churchDevotionGraceDays !== undefined) {
    const val = Math.floor(Number(updates.churchDevotionGraceDays));
    payload.churchDevotionGraceDays = Math.min(3, Math.max(0, Number.isFinite(val) ? val : DEFAULT_CHURCH_DEVOTION_GRACE_DAYS));
  }
  if (updates.churchDevotionReminderEnabled !== undefined) {
    payload.churchDevotionReminderEnabled = Boolean(
      updates.churchDevotionReminderEnabled
    );
  }
  if (updates.churchDevotionReminderTime !== undefined) {
    payload.churchDevotionReminderTime =
      sanitizeTime(updates.churchDevotionReminderTime) ||
      DEFAULT_CHURCH_DEVOTION_REMINDER_TIME;
  }
  if (updates.churchBibleApp !== undefined) {
    payload.churchBibleApp = sanitizeBibleApp(updates.churchBibleApp);
  }
  if (updates.churchBibleCustomUrlTemplate !== undefined) {
    payload.churchBibleCustomUrlTemplate = updates.churchBibleCustomUrlTemplate
      .trim()
      .slice(0, 500);
  }

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Areas Data Access
// ============================================================================

export function subscribeToAreas(
  uid: string,
  onData: (areas: Area[]) => void
): () => void {
  const path = 'areas';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Area[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          name: d.name,
          color: d.color,
          icon: d.icon,
          sortOrder: Number(d.sortOrder ?? 0),
          type: (d.type as AreaType) || 'list',
          archived: Boolean(d.archived),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createArea(uid: string, input: CreateAreaInput): Promise<string> {
  const areaId = generateSafeId('area');
  const path = `areas/${areaId}`;
  const cleanName = input.name.trim().slice(0, VALIDATION_LIMITS.AREA_NAME_MAX_LEN) || 'Untitled Area';

  try {
    await setDoc(doc(db, 'areas', areaId), {
      id: areaId,
      ownerId: uid,
      name: cleanName,
      color: sanitizeColor(input.color),
      icon: (input.icon || 'Home').slice(0, VALIDATION_LIMITS.ICON_MAX_LEN),
      sortOrder: Number(input.sortOrder),
      type: input.type,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return areaId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateArea(areaId: string, input: UpdateAreaInput): Promise<void> {
  const path = `areas/${areaId}`;
  const cleanName = input.name.trim().slice(0, VALIDATION_LIMITS.AREA_NAME_MAX_LEN) || 'Untitled Area';

  try {
    await updateDoc(doc(db, 'areas', areaId), {
      name: cleanName,
      color: sanitizeColor(input.color),
      icon: (input.icon || 'Home').slice(0, VALIDATION_LIMITS.ICON_MAX_LEN),
      type: input.type,
      sortOrder: Number(input.sortOrder),
      archived: Boolean(input.archived),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setAreaArchived(areaId: string, archived: boolean): Promise<void> {
  const path = `areas/${areaId}`;
  try {
    await updateDoc(doc(db, 'areas', areaId), {
      archived: Boolean(archived),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reorderAreas(orderedAreas: Area[]): Promise<void> {
  const path = 'areas';
  try {
    const batch = writeBatch(db);
    orderedAreas.forEach((area, index) => {
      if (area.sortOrder !== index) {
        batch.update(doc(db, 'areas', area.id), {
          sortOrder: index,
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Tasks, Subtasks & Recurrence Data Access
// ============================================================================

export function subscribeToTasks(
  uid: string,
  onData: (tasks: Task[]) => void
): () => void {
  const path = 'tasks';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Task[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          title: d.title,
          notes: d.notes ?? '',
          areaId: d.areaId ?? null,
          parentId: d.parentId ?? null,
          status: (d.status === 'done' || d.status === 'someday'
            ? d.status
            : 'open') as TaskStatus,
          dueDate: d.dueDate ?? null,
          dueTime: d.dueTime ?? null,
          priority: (d.priority as TaskPriority) || 'none',
          reminderAt: d.reminderAt ?? null,
          reminderRules: sanitizeTaskReminderRules(d.reminderRules),
          position: Number(d.position ?? 0),
          recurrence: sanitizeRecurrenceRule(d.recurrence),
          seriesId: d.seriesId ?? null,
          completedOccurrences: Number(d.completedOccurrences ?? 0),
          skippedDates: Array.isArray(d.skippedDates)
            ? d.skippedDates.filter(
                (v: unknown): v is string =>
                  typeof v === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(v)
              )
            : [],
          starredDate: d.starredDate ?? null,
          clientId: d.clientId ?? null,
          sessionId: d.sessionId ?? null,
          waitingOnClient: Boolean(d.waitingOnClient),
          projectId: d.projectId ?? null,
          milestoneId: d.milestoneId ?? null,
          workoutTemplateId: d.workoutTemplateId ?? null,
          fitnessWorkoutType: d.fitnessWorkoutType ?? null,
          fitnessDurationMinutes:
            typeof d.fitnessDurationMinutes === 'number'
              ? d.fitnessDurationMinutes
              : null,
          fitnessPlanDay:
            typeof d.fitnessPlanDay === 'number' ? d.fitnessPlanDay : null,
          maintenanceItemId: d.maintenanceItemId ?? null,
          personId: d.personId ?? null,
          familyDateId: d.familyDateId ?? null,
          familyPlanId: d.familyPlanId ?? null,
          preparationId: d.preparationId ?? null,
          churchMeetingId: d.churchMeetingId ?? null,
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
          completedAt: toDateOrNull(d.completedAt),
        };
      });
      list.sort((a, b) => a.position - b.position);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createTask(uid: string, input: CreateTaskInput): Promise<string> {
  const taskId = generateSafeId('task');
  const path = `tasks/${taskId}`;
  const cleanTitle = input.title.trim().slice(0, VALIDATION_LIMITS.TASK_TITLE_MAX_LEN);
  if (!cleanTitle) {
    throw new Error('Task title cannot be empty.');
  }

  const cleanRecurrence = sanitizeRecurrenceRule(input.recurrence);
  const seriesId = cleanRecurrence
    ? input.seriesId || generateSafeId('series')
    : input.seriesId ?? null;
  const cleanReminderRules = sanitizeTaskReminderRules(input.reminderRules);

  try {
    await setDoc(doc(db, 'tasks', taskId), {
      id: taskId,
      ownerId: uid,
      title: cleanTitle,
      notes: (input.notes ?? '').slice(0, VALIDATION_LIMITS.TASK_NOTES_MAX_LEN),
      areaId: input.areaId ?? null,
      parentId: input.parentId ?? null,
      status: 'open',
      dueDate: sanitizeDate(input.dueDate),
      dueTime: sanitizeTime(input.dueTime),
      priority: input.priority ?? 'none',
      reminderAt: input.reminderAt
        ? input.reminderAt.slice(0, VALIDATION_LIMITS.REMINDER_MAX_LEN)
        : null,
      reminderRules: cleanReminderRules,
      position: typeof input.position === 'number' ? input.position : Date.now(),
      recurrence: cleanRecurrence,
      seriesId,
      completedOccurrences: Math.max(0, Math.floor(Number(input.completedOccurrences ?? 0))),
      starredDate: sanitizeDate(input.starredDate),
      clientId: input.clientId ?? null,
      sessionId: input.sessionId ?? null,
      waitingOnClient: Boolean(input.waitingOnClient),
      projectId: input.projectId ?? null,
      milestoneId: input.milestoneId ?? null,
      workoutTemplateId: input.workoutTemplateId ?? null,
      fitnessWorkoutType: input.fitnessWorkoutType ?? null,
      fitnessDurationMinutes:
        typeof input.fitnessDurationMinutes === 'number'
          ? Math.max(1, Math.min(1440, Math.round(input.fitnessDurationMinutes)))
          : null,
      fitnessPlanDay:
        typeof input.fitnessPlanDay === 'number' &&
        input.fitnessPlanDay >= 0 &&
        input.fitnessPlanDay <= 6
          ? Math.floor(input.fitnessPlanDay)
          : null,
      maintenanceItemId: input.maintenanceItemId ?? null,
      personId: input.personId ?? null,
      familyDateId: input.familyDateId ?? null,
      familyPlanId: input.familyPlanId ?? null,
      preparationId: input.preparationId ?? null,
      churchMeetingId: input.churchMeetingId ?? null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      completedAt: null,
    });
    return taskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Helper that appends the next recurring occurrence and its reset subtasks into an active WriteBatch,
 * returning the newly constructed Task object so callers can immediately schedule matching reminders.
 */
function appendNextRecurringOccurrenceToBatch(
  batch: ReturnType<typeof writeBatch>,
  completedOrSkippedTask: Task,
  allTasks: Task[],
  nextDueDate: string,
  nextCompletedOccurrences: number
): Task {
  const nextTaskId = generateSafeId('task');
  const seriesId = completedOrSkippedTask.seriesId || generateSafeId('series');
  const shiftedReminder = shiftReminderWithOffset(
    completedOrSkippedTask.reminderAt,
    completedOrSkippedTask.dueDate,
    nextDueDate
  );
  const nextReminderRules = shiftTaskReminderRulesForNextOccurrence(
    completedOrSkippedTask.reminderRules,
    completedOrSkippedTask.dueDate,
    nextDueDate
  );
  const cleanDueDate = sanitizeDate(nextDueDate);
  const cleanDueTime = sanitizeTime(completedOrSkippedTask.dueTime);
  const cleanRecurrence = sanitizeRecurrenceRule(completedOrSkippedTask.recurrence);

  batch.set(doc(db, 'tasks', nextTaskId), {
    id: nextTaskId,
    ownerId: completedOrSkippedTask.ownerId,
    title: completedOrSkippedTask.title.slice(0, VALIDATION_LIMITS.TASK_TITLE_MAX_LEN),
    notes: (completedOrSkippedTask.notes ?? '').slice(0, VALIDATION_LIMITS.TASK_NOTES_MAX_LEN),
    areaId: completedOrSkippedTask.areaId ?? null,
    parentId: null,
    status: 'open',
    dueDate: cleanDueDate,
    dueTime: cleanDueTime,
    priority: completedOrSkippedTask.priority ?? 'none',
    reminderAt: shiftedReminder
      ? shiftedReminder.slice(0, VALIDATION_LIMITS.REMINDER_MAX_LEN)
      : null,
    reminderRules: nextReminderRules,
    position: completedOrSkippedTask.position,
    recurrence: cleanRecurrence,
    seriesId,
    completedOccurrences: nextCompletedOccurrences,
    starredDate: null,
    clientId: completedOrSkippedTask.clientId ?? null,
    sessionId: completedOrSkippedTask.sessionId ?? null,
    waitingOnClient: Boolean(completedOrSkippedTask.waitingOnClient),
    projectId: completedOrSkippedTask.projectId ?? null,
    milestoneId: completedOrSkippedTask.milestoneId ?? null,
    workoutTemplateId: completedOrSkippedTask.workoutTemplateId ?? null,
    fitnessWorkoutType: completedOrSkippedTask.fitnessWorkoutType ?? null,
    fitnessDurationMinutes: completedOrSkippedTask.fitnessDurationMinutes ?? null,
    fitnessPlanDay: completedOrSkippedTask.fitnessPlanDay ?? null,
    maintenanceItemId: completedOrSkippedTask.maintenanceItemId ?? null,
    personId: completedOrSkippedTask.personId ?? null,
    familyDateId: completedOrSkippedTask.familyDateId ?? null,
    familyPlanId: completedOrSkippedTask.familyPlanId ?? null,
    preparationId: completedOrSkippedTask.preparationId ?? null,
    churchMeetingId: completedOrSkippedTask.churchMeetingId ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: null,
  });

  // Copy all subtasks of the completed task, reset to open
  const subtasks = allTasks
    .filter((t) => t.parentId === completedOrSkippedTask.id)
    .sort((a, b) => a.position - b.position);

  for (const sub of subtasks) {
    const newSubId = generateSafeId('task');
    const shiftedSubDueDate =
      sub.dueDate && completedOrSkippedTask.dueDate
        ? shiftReminderWithOffset(
            sub.dueDate,
            completedOrSkippedTask.dueDate,
            nextDueDate
          )
        : sub.dueDate;

    batch.set(doc(db, 'tasks', newSubId), {
      id: newSubId,
      ownerId: completedOrSkippedTask.ownerId,
      title: sub.title.slice(0, VALIDATION_LIMITS.TASK_TITLE_MAX_LEN),
      notes: (sub.notes ?? '').slice(0, VALIDATION_LIMITS.TASK_NOTES_MAX_LEN),
      areaId: sub.areaId ?? completedOrSkippedTask.areaId ?? null,
      parentId: nextTaskId,
      status: 'open',
      dueDate: sanitizeDate(shiftedSubDueDate),
      dueTime: sanitizeTime(sub.dueTime),
      priority: sub.priority ?? 'none',
      reminderAt: null,
      reminderRules: [],
      position: sub.position,
      recurrence: null,
      seriesId: null,
      completedOccurrences: 0,
      starredDate: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      completedAt: null,
    });
  }

  return {
    id: nextTaskId,
    ownerId: completedOrSkippedTask.ownerId,
    title: completedOrSkippedTask.title.slice(0, VALIDATION_LIMITS.TASK_TITLE_MAX_LEN),
    notes: (completedOrSkippedTask.notes ?? '').slice(0, VALIDATION_LIMITS.TASK_NOTES_MAX_LEN),
    areaId: completedOrSkippedTask.areaId ?? null,
    parentId: null,
    status: 'open',
    dueDate: cleanDueDate,
    dueTime: cleanDueTime,
    priority: completedOrSkippedTask.priority ?? 'none',
    reminderAt: shiftedReminder
      ? shiftedReminder.slice(0, VALIDATION_LIMITS.REMINDER_MAX_LEN)
      : null,
    reminderRules: nextReminderRules,
    position: completedOrSkippedTask.position,
    recurrence: cleanRecurrence,
    seriesId,
    completedOccurrences: nextCompletedOccurrences,
    starredDate: null,
    clientId: completedOrSkippedTask.clientId ?? null,
    sessionId: completedOrSkippedTask.sessionId ?? null,
    waitingOnClient: Boolean(completedOrSkippedTask.waitingOnClient),
    projectId: completedOrSkippedTask.projectId ?? null,
    milestoneId: completedOrSkippedTask.milestoneId ?? null,
    workoutTemplateId: completedOrSkippedTask.workoutTemplateId ?? null,
    fitnessWorkoutType: completedOrSkippedTask.fitnessWorkoutType ?? null,
    fitnessDurationMinutes: completedOrSkippedTask.fitnessDurationMinutes ?? null,
    fitnessPlanDay: completedOrSkippedTask.fitnessPlanDay ?? null,
    maintenanceItemId: completedOrSkippedTask.maintenanceItemId ?? null,
    personId: completedOrSkippedTask.personId ?? null,
    familyDateId: completedOrSkippedTask.familyDateId ?? null,
    familyPlanId: completedOrSkippedTask.familyPlanId ?? null,
    preparationId: completedOrSkippedTask.preparationId ?? null,
    churchMeetingId: completedOrSkippedTask.churchMeetingId ?? null,
    createdAt: new Date(),
    updatedAt: new Date(),
    completedAt: null,
  };
}

export interface ToggleTaskStatusResult {
  completedTaskIds: string[];
  reopenedTasks: Task[];
  createdRecurringTasks: Task[];
}

const inFlightTaskToggleIds = new Set<string>();

function hasExistingOpenOccurrence(
  allTasks: Task[],
  sourceTask: Task,
  nextDueDate: string
): boolean {
  const targetSeriesId = sourceTask.seriesId ?? sourceTask.id;
  return allTasks.some(
    (t) =>
      t.id !== sourceTask.id &&
      t.parentId === null &&
      t.status === 'open' &&
      (t.seriesId === targetSeriesId || t.id === targetSeriesId) &&
      t.dueDate === nextDueDate
  );
}

export async function toggleTaskStatus(
  task: Task,
  allTasks: Task[],
  autoCompleteParent: boolean
): Promise<ToggleTaskStatusResult> {
  const emptyResult: ToggleTaskStatusResult = {
    completedTaskIds: [],
    reopenedTasks: [],
    createdRecurringTasks: [],
  };
  if (inFlightTaskToggleIds.has(task.id)) {
    return emptyResult;
  }
  inFlightTaskToggleIds.add(task.id);

  const nextStatus: TaskStatus = task.status === 'open' ? 'done' : 'open';
  const path = `tasks/${task.id}`;
  const todayStr = toLocalDateString(new Date());
  const result: ToggleTaskStatusResult = {
    completedTaskIds: [],
    reopenedTasks: [],
    createdRecurringTasks: [],
  };

  try {
    const batch = writeBatch(db);
    const taskRef = doc(db, 'tasks', task.id);

    const isRecurringTopLevel =
      task.parentId === null && Boolean(task.recurrence);

    const nextCompletedOccurrences =
      nextStatus === 'done'
        ? (task.completedOccurrences ?? 0) + 1
        : Math.max(0, (task.completedOccurrences ?? 1) - 1);

    if (nextStatus === 'done') {
      result.completedTaskIds.push(task.id);
    } else {
      result.reopenedTasks.push({ ...task, status: 'open' });
    }

    if (isRecurringTopLevel) {
      batch.update(taskRef, {
        status: nextStatus,
        completedAt: nextStatus === 'done' ? serverTimestamp() : null,
        completedOccurrences: nextCompletedOccurrences,
        updatedAt: serverTimestamp(),
      });

      // When a recurring task is completed, create the next open occurrence unless one already exists
      if (nextStatus === 'done' && task.recurrence) {
        const nextDueDate = getNextOccurrence(task, todayStr);
        if (nextDueDate && !hasExistingOpenOccurrence(allTasks, task, nextDueDate)) {
          const spawned = appendNextRecurringOccurrenceToBatch(
            batch,
            task,
            allTasks,
            nextDueDate,
            nextCompletedOccurrences
          );
          result.createdRecurringTasks.push(spawned);
        }
      }
    } else {
      batch.update(taskRef, {
        status: nextStatus,
        completedAt: nextStatus === 'done' ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
    }

    // If checking a subtask and autoCompleteParent setting is enabled,
    // check whether this was the last open subtask of its parent.
    if (nextStatus === 'done' && task.parentId && autoCompleteParent) {
      const parentTask = allTasks.find((t) => t.id === task.parentId);
      if (parentTask && parentTask.status === 'open') {
        const siblings = allTasks.filter((t) => t.parentId === task.parentId);
        const allSiblingsDone =
          siblings.length > 0 &&
          siblings.every((s) => (s.id === task.id ? true : s.status === 'done'));

        if (allSiblingsDone) {
          result.completedTaskIds.push(parentTask.id);
          const parentIsRecurring = Boolean(parentTask.recurrence);
          const parentNextCount = (parentTask.completedOccurrences ?? 0) + 1;

          if (parentIsRecurring) {
            batch.update(doc(db, 'tasks', parentTask.id), {
              status: 'done',
              completedAt: serverTimestamp(),
              completedOccurrences: parentNextCount,
              updatedAt: serverTimestamp(),
            });
            const nextParentDue = getNextOccurrence(parentTask, todayStr);
            if (
              nextParentDue &&
              !hasExistingOpenOccurrence(allTasks, parentTask, nextParentDue)
            ) {
              const spawnedParent = appendNextRecurringOccurrenceToBatch(
                batch,
                parentTask,
                allTasks,
                nextParentDue,
                parentNextCount
              );
              result.createdRecurringTasks.push(spawnedParent);
            }
          } else {
            batch.update(doc(db, 'tasks', parentTask.id), {
              status: 'done',
              completedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
    }

    await batch.commit();
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  } finally {
    inFlightTaskToggleIds.delete(task.id);
  }
}

/**
 * Skips the current occurrence of a recurring task without marking it completed,
 * advancing the open occurrence to the next scheduled future date and resetting its subtasks.
 */
export async function skipRecurringOccurrence(
  task: Task,
  allTasks: Task[]
): Promise<{ updatedTask: Task | null; deletedTaskIds: string[] }> {
  if (!task.recurrence) return { updatedTask: null, deletedTaskIds: [] };
  const path = `tasks/${task.id}`;
  const todayStr = toLocalDateString(new Date());

  try {
    const nextDueDate = getNextOccurrence(task, todayStr);
    const batch = writeBatch(db);

    if (!nextDueDate) {
      // No future occurrences remain after skipping this one
      const subtasks = allTasks.filter((t) => t.parentId === task.id);
      const deletedIds = [task.id, ...subtasks.map((s) => s.id)];
      for (const sub of subtasks) {
        batch.delete(doc(db, 'tasks', sub.id));
      }
      batch.delete(doc(db, 'tasks', task.id));
      await batch.commit();
      return { updatedTask: null, deletedTaskIds: deletedIds };
    } else {
      const shiftedReminder = shiftReminderWithOffset(
        task.reminderAt,
        task.dueDate,
        nextDueDate
      );
      const nextRules = shiftTaskReminderRulesForNextOccurrence(
        task.reminderRules,
        task.dueDate,
        nextDueDate
      );
      const cleanDueDate = sanitizeDate(nextDueDate);
      const cleanDueTime = sanitizeTime(task.dueTime);
      const cleanRecurrence = sanitizeRecurrenceRule(task.recurrence);
      const effectiveSeriesId = task.seriesId || generateSafeId('series');
      const existingSkipped = Array.isArray(task.skippedDates)
        ? task.skippedDates
        : [];
      const nextSkippedDates = Array.from(
        new Set([
          ...existingSkipped,
          ...(task.dueDate ? [task.dueDate] : []),
        ])
      ).slice(-50);

      batch.update(doc(db, 'tasks', task.id), {
        title: task.title,
        notes: task.notes,
        areaId: task.areaId,
        status: 'open',
        dueDate: cleanDueDate,
        dueTime: cleanDueTime,
        priority: task.priority,
        reminderAt: shiftedReminder
          ? shiftedReminder.slice(0, VALIDATION_LIMITS.REMINDER_MAX_LEN)
          : null,
        reminderRules: nextRules,
        position: task.position,
        recurrence: cleanRecurrence,
        seriesId: effectiveSeriesId,
        completedOccurrences: task.completedOccurrences ?? 0,
        skippedDates: nextSkippedDates,
        starredDate: null,
        completedAt: null,
        updatedAt: serverTimestamp(),
      });

      // Reset all subtasks of this recurring occurrence back to open
      const subtasks = allTasks.filter((t) => t.parentId === task.id);
      for (const sub of subtasks) {
        if (sub.status !== 'open') {
          batch.update(doc(db, 'tasks', sub.id), {
            status: 'open',
            completedAt: null,
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
      return {
        updatedTask: {
          ...task,
          status: 'open',
          dueDate: cleanDueDate,
          dueTime: cleanDueTime,
          reminderAt: shiftedReminder
            ? shiftedReminder.slice(0, VALIDATION_LIMITS.REMINDER_MAX_LEN)
            : null,
          reminderRules: nextRules,
          recurrence: cleanRecurrence,
          seriesId: effectiveSeriesId,
          skippedDates: nextSkippedDates,
          starredDate: null,
          completedAt: null,
        },
        deletedTaskIds: [],
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function quickAssignTask(
  taskId: string,
  areaId: string | null,
  dueDate: string | null
): Promise<void> {
  const path = `tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'tasks', taskId), {
      areaId: areaId ?? null,
      dueDate: sanitizeDate(dueDate),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setTaskSomedayStatus(
  taskId: string,
  toSomeday: boolean,
  dueDateIfActivating?: string | null
): Promise<void> {
  const path = `tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'tasks', taskId), {
      status: toSomeday ? 'someday' : 'open',
      dueDate: toSomeday ? null : sanitizeDate(dueDateIfActivating),
      starredDate: null,
      completedAt: null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rescheduleTasksToDate(
  taskIds: string[],
  dueDate: string
): Promise<void> {
  const cleanDate = sanitizeDate(dueDate);
  if (!cleanDate || taskIds.length === 0) return;
  const path = 'tasks';
  try {
    const batch = writeBatch(db);
    for (const id of taskIds) {
      batch.update(doc(db, 'tasks', id), {
        dueDate: cleanDate,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface BatchTaskUpdatePatch {
  dueDate?: string | null;
  areaId?: string | null;
  priority?: TaskPriority;
  starredDate?: string | null;
  moveToSomeday?: boolean;
}

export interface TaskUndoSnapshot {
  id: string;
  areaId: string | null;
  dueDate: string | null;
  status: Task['status'];
  priority: TaskPriority;
  starredDate: string | null;
}

export async function batchUpdateTasks(
  taskIds: string[],
  patch: BatchTaskUpdatePatch
): Promise<void> {
  const uniqueIds = Array.from(new Set(taskIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.moveToSomeday) {
    updatePayload.status = 'someday';
    updatePayload.dueDate = null;
    updatePayload.starredDate = null;
    updatePayload.completedAt = null;
  } else {
    if (patch.dueDate !== undefined) {
      updatePayload.dueDate = sanitizeDate(patch.dueDate);
    }
    if (patch.areaId !== undefined) {
      updatePayload.areaId = patch.areaId ?? null;
    }
    if (patch.priority !== undefined) {
      updatePayload.priority = patch.priority;
    }
    if (patch.starredDate !== undefined) {
      updatePayload.starredDate = sanitizeDate(patch.starredDate);
    }
  }

  // Only updatedAt means no real change was requested
  if (Object.keys(updatePayload).length <= 1) return;

  const path = 'tasks';
  try {
    const CHUNK = 400;
    for (let i = 0; i < uniqueIds.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const id of uniqueIds.slice(i, i + CHUNK)) {
        batch.update(doc(db, 'tasks', id), updatePayload);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function restoreTasksBatch(
  snapshots: TaskUndoSnapshot[]
): Promise<void> {
  if (snapshots.length === 0) return;
  const path = 'tasks';
  try {
    const CHUNK = 400;
    for (let i = 0; i < snapshots.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const snap of snapshots.slice(i, i + CHUNK)) {
        batch.update(doc(db, 'tasks', snap.id), {
          areaId: snap.areaId ?? null,
          dueDate: sanitizeDate(snap.dueDate),
          status: snap.status,
          priority: snap.priority,
          starredDate: sanitizeDate(snap.starredDate),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleTaskStarForToday(
  task: Task,
  todayStr: string,
  allTasks: Task[]
): Promise<{ success: boolean; reason?: string }> {
  const isStarredToday = task.starredDate === todayStr;
  if (!isStarredToday) {
    const currentlyStarredCount = allTasks.filter(
      (t) => t.status === 'open' && t.starredDate === todayStr
    ).length;
    if (currentlyStarredCount >= 3) {
      return {
        success: false,
        reason: 'You can star up to 3 tasks for Top 3 Today.',
      };
    }
  }

  const path = `tasks/${task.id}`;
  try {
    await updateDoc(doc(db, 'tasks', task.id), {
      starredDate: isStarredToday ? null : sanitizeDate(todayStr),
      updatedAt: serverTimestamp(),
    });
    return { success: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTaskDetails(
  task: Task,
  input: UpdateTaskDetailsInput,
  allTasks: Task[] = [],
  scope: RecurringMutationScope = 'this_and_future'
): Promise<Task[]> {
  const path = `tasks/${task.id}`;
  const cleanTitle =
    input.title.trim().slice(0, VALIDATION_LIMITS.TASK_TITLE_MAX_LEN) ||
    'Untitled task';
  const statusChanged = task.status !== input.status;
  const cleanRecurrence = sanitizeRecurrenceRule(input.recurrence);
  const cleanReminderRules = sanitizeTaskReminderRules(
    input.reminderRules !== undefined ? input.reminderRules : task.reminderRules
  );

  // If scope is 'this_only' on an existing series, detach this task from the series or apply only to this occurrence
  const effectiveSeriesId =
    scope === 'this_only'
      ? cleanRecurrence
        ? generateSafeId('series')
        : null
      : cleanRecurrence
      ? input.seriesId || task.seriesId || generateSafeId('series')
      : null;

  const cleanDueDate = sanitizeDate(input.dueDate);
  const cleanDueTime = sanitizeTime(input.dueTime);
  const cleanNotes = (input.notes ?? '').slice(0, VALIDATION_LIMITS.TASK_NOTES_MAX_LEN);
  const cleanReminderAt = input.reminderAt
    ? input.reminderAt.slice(0, VALIDATION_LIMITS.REMINDER_MAX_LEN)
    : null;

  const updatedTasks: Task[] = [];

  try {
    const batch = writeBatch(db);
    const nextClientId =
      input.clientId !== undefined ? input.clientId : (task.clientId ?? null);
    const nextSessionId =
      input.sessionId !== undefined ? input.sessionId : (task.sessionId ?? null);
    const nextWaitingOnClient =
      input.waitingOnClient !== undefined
        ? Boolean(input.waitingOnClient)
        : Boolean(task.waitingOnClient);
    const nextProjectId =
      input.projectId !== undefined ? input.projectId : (task.projectId ?? null);
    const nextMilestoneId =
      input.milestoneId !== undefined
        ? input.milestoneId
        : (task.milestoneId ?? null);
    const nextWorkoutTemplateId =
      input.workoutTemplateId !== undefined
        ? input.workoutTemplateId
        : (task.workoutTemplateId ?? null);
    const nextFitnessWorkoutType =
      input.fitnessWorkoutType !== undefined
        ? input.fitnessWorkoutType
        : (task.fitnessWorkoutType ?? null);
    const nextFitnessDurationMinutes =
      input.fitnessDurationMinutes !== undefined
        ? input.fitnessDurationMinutes
        : (task.fitnessDurationMinutes ?? null);
    const nextFitnessPlanDay =
      input.fitnessPlanDay !== undefined
        ? input.fitnessPlanDay
        : (task.fitnessPlanDay ?? null);
    const nextMaintenanceItemId =
      input.maintenanceItemId !== undefined
        ? input.maintenanceItemId
        : (task.maintenanceItemId ?? null);
    const nextPersonId =
      input.personId !== undefined
        ? input.personId
        : (task.personId ?? null);
    const nextFamilyDateId =
      input.familyDateId !== undefined
        ? input.familyDateId
        : (task.familyDateId ?? null);
    const nextFamilyPlanId =
      input.familyPlanId !== undefined
        ? input.familyPlanId
        : (task.familyPlanId ?? null);
    const nextPreparationId =
      input.preparationId !== undefined
        ? input.preparationId
        : (task.preparationId ?? null);
    const nextChurchMeetingId =
      input.churchMeetingId !== undefined
        ? input.churchMeetingId
        : (task.churchMeetingId ?? null);

    const payload: Record<string, unknown> = {
      title: cleanTitle,
      notes: cleanNotes,
      areaId: input.areaId ?? null,
      status: input.status,
      dueDate: cleanDueDate,
      dueTime: cleanDueTime,
      priority: input.priority,
      reminderAt: cleanReminderAt,
      reminderRules: cleanReminderRules,
      position: Number(input.position),
      recurrence: cleanRecurrence,
      seriesId: effectiveSeriesId,
      completedOccurrences: task.completedOccurrences ?? 0,
      starredDate: input.status === 'someday' ? null : (task.starredDate ?? null),
      clientId: nextClientId,
      sessionId: nextSessionId,
      waitingOnClient: nextWaitingOnClient,
      projectId: nextProjectId,
      milestoneId: nextMilestoneId,
      workoutTemplateId: nextWorkoutTemplateId,
      fitnessWorkoutType: nextFitnessWorkoutType,
      fitnessDurationMinutes: nextFitnessDurationMinutes,
      fitnessPlanDay: nextFitnessPlanDay,
      maintenanceItemId: nextMaintenanceItemId,
      personId: nextPersonId,
      familyDateId: nextFamilyDateId,
      familyPlanId: nextFamilyPlanId,
      preparationId: nextPreparationId,
      churchMeetingId: nextChurchMeetingId,
      updatedAt: serverTimestamp(),
    };

    if (statusChanged) {
      payload.completedAt = input.status === 'done' ? serverTimestamp() : null;
    } else {
      payload.completedAt = task.completedAt;
    }

    batch.update(doc(db, 'tasks', task.id), payload);
    updatedTasks.push({
      ...task,
      title: cleanTitle,
      notes: cleanNotes,
      areaId: input.areaId ?? null,
      status: input.status,
      dueDate: cleanDueDate,
      dueTime: cleanDueTime,
      priority: input.priority,
      reminderAt: cleanReminderAt,
      reminderRules: cleanReminderRules,
      position: Number(input.position),
      recurrence: cleanRecurrence,
      seriesId: effectiveSeriesId,
      clientId: nextClientId,
      sessionId: nextSessionId,
      waitingOnClient: nextWaitingOnClient,
      projectId: nextProjectId,
      milestoneId: nextMilestoneId,
      workoutTemplateId: nextWorkoutTemplateId,
      fitnessWorkoutType: nextFitnessWorkoutType,
      fitnessDurationMinutes: nextFitnessDurationMinutes,
      fitnessPlanDay: nextFitnessPlanDay,
      maintenanceItemId: nextMaintenanceItemId,
      personId: nextPersonId,
      familyDateId: nextFamilyDateId,
      familyPlanId: nextFamilyPlanId,
      preparationId: nextPreparationId,
      churchMeetingId: nextChurchMeetingId,
    });

    // If editing "this_and_future", also propagate template fields to any other open tasks in the same series
    if (scope === 'this_and_future' && task.seriesId) {
      const siblingOpenSeriesTasks = allTasks.filter(
        (t) =>
          t.id !== task.id &&
          t.seriesId === task.seriesId &&
          t.status === 'open'
      );
      for (const sib of siblingOpenSeriesTasks) {
        batch.update(doc(db, 'tasks', sib.id), {
          title: cleanTitle,
          notes: cleanNotes,
          areaId: input.areaId ?? null,
          dueTime: cleanDueTime,
          priority: input.priority,
          reminderRules: cleanReminderRules,
          recurrence: cleanRecurrence,
          seriesId: effectiveSeriesId,
          updatedAt: serverTimestamp(),
        });
        updatedTasks.push({
          ...sib,
          title: cleanTitle,
          notes: cleanNotes,
          areaId: input.areaId ?? null,
          dueTime: cleanDueTime,
          priority: input.priority,
          reminderRules: cleanReminderRules,
          recurrence: cleanRecurrence,
          seriesId: effectiveSeriesId,
        });
      }
    }

    await batch.commit();
    return updatedTasks;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reorderTasks(orderedTasks: Task[]): Promise<void> {
  const path = 'tasks';
  try {
    const batch = writeBatch(db);
    orderedTasks.forEach((task, idx) => {
      const nextPos = (idx + 1) * 1000;
      if (task.position !== nextPos) {
        batch.update(doc(db, 'tasks', task.id), {
          position: nextPos,
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTaskWithSubtasks(
  taskId: string,
  allTasks: Task[],
  scope: RecurringMutationScope = 'this_and_future'
): Promise<{ deletedTaskIds: string[]; createdRecurringTasks: Task[] }> {
  const path = `tasks/${taskId}`;
  const targetTask = allTasks.find((t) => t.id === taskId);
  if (!targetTask) return { deletedTaskIds: [], createdRecurringTasks: [] };

  const deletedTaskIds: string[] = [];
  const createdRecurringTasks: Task[] = [];

  try {
    const batch = writeBatch(db);
    const todayStr = toLocalDateString(new Date());

    // Delete target task and its subtasks
    const subtasks = allTasks.filter((t) => t.parentId === taskId);
    for (const sub of subtasks) {
      batch.delete(doc(db, 'tasks', sub.id));
      deletedTaskIds.push(sub.id);
    }
    batch.delete(doc(db, 'tasks', taskId));
    deletedTaskIds.push(taskId);

    if (targetTask.recurrence && targetTask.parentId === null) {
      if (scope === 'this_only' && targetTask.status === 'open') {
        // When deleting "This task only" on an open recurring task, spawn the next future occurrence
        const otherOpenInSeries = targetTask.seriesId
          ? allTasks.some(
              (t) =>
                t.id !== targetTask.id &&
                t.seriesId === targetTask.seriesId &&
                t.status === 'open'
            )
          : false;

        if (!otherOpenInSeries) {
          const nextDueDate = getNextOccurrence(targetTask, todayStr);
          if (nextDueDate) {
            const spawned = appendNextRecurringOccurrenceToBatch(
              batch,
              targetTask,
              allTasks,
              nextDueDate,
              targetTask.completedOccurrences ?? 0
            );
            createdRecurringTasks.push(spawned);
          }
        }
      } else if (scope === 'this_and_future' && targetTask.seriesId) {
        // Delete any other open future tasks in the series and their subtasks
        const futureOpenInSeries = allTasks.filter(
          (t) =>
            t.id !== targetTask.id &&
            t.seriesId === targetTask.seriesId &&
            t.status === 'open'
        );
        for (const fut of futureOpenInSeries) {
          const futSubs = allTasks.filter((s) => s.parentId === fut.id);
          for (const fs of futSubs) {
            batch.delete(doc(db, 'tasks', fs.id));
            deletedTaskIds.push(fs.id);
          }
          batch.delete(doc(db, 'tasks', fut.id));
          deletedTaskIds.push(fut.id);
        }
      }
    }

    await batch.commit();
    return { deletedTaskIds, createdRecurringTasks };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
