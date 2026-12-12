import {
  BodyMeasurement,
  COMMON_STRENGTH_EXERCISES,
  FitnessDistanceUnit,
  FitnessWaistUnit,
  FitnessWeightUnit,
  Workout,
  WorkoutIntensity,
  WorkoutSet,
} from './types';

// ============================================================================
// DST-Safe Calendar Date Helpers (Local YYYY-MM-DD)
// ============================================================================

export function parseYMD(ymd: string): { year: number; month: number; day: number } {
  const [y, m, d] = ymd.split('-').map(Number);
  return { year: y || 2026, month: m || 1, day: d || 1 };
}

export function formatYMD(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysYMD(ymd: string, deltaDays: number): string {
  const { year, month, day } = parseYMD(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatYMD(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function getWeekdayYMD(ymd: string): number {
  const { year, month, day } = parseYMD(ymd);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0=Sun..6=Sat
}

/**
 * Returns the Monday YYYY-MM-DD of the Monday-to-Sunday week containing `ymd`.
 */
export function getWeekStartMonday(ymd: string): string {
  const wd = getWeekdayYMD(ymd);
  const offset = wd === 0 ? -6 : 1 - wd;
  return addDaysYMD(ymd, offset);
}

/**
 * Returns the Sunday YYYY-MM-DD of the Monday-to-Sunday week containing `ymd`.
 */
export function getWeekEndSunday(ymd: string): string {
  return addDaysYMD(getWeekStartMonday(ymd), 6);
}

export function formatShortDateLabel(ymd: string): string {
  const { year, month, day } = parseYMD(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

// ============================================================================
// Unit Conversions & Formatting
// ============================================================================

const KM_PER_MILE = 1.609344;
const LB_PER_KG = 2.2046226218;
const CM_PER_INCH = 2.54;

export function milesToKm(miles: number): number {
  return Math.round(miles * KM_PER_MILE * 100) / 100;
}

export function kmToMiles(km: number): number {
  return Math.round((km / KM_PER_MILE) * 100) / 100;
}

export function convertDistance(
  value: number,
  from: FitnessDistanceUnit,
  to: FitnessDistanceUnit
): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (from === to) return Math.round(value * 100) / 100;
  return from === 'mi' ? milesToKm(value) : kmToMiles(value);
}

export function formatDistance(
  value: number | null | undefined,
  unit: FitnessDistanceUnit
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 100) / 100;
  const formatted = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, '');
  return `${formatted} ${unit}`;
}

export function lbsToKg(lbs: number): number {
  return Math.round((lbs / LB_PER_KG) * 10) / 10;
}

export function kgToLbs(kg: number): number {
  return Math.round(kg * LB_PER_KG * 10) / 10;
}

export function convertWeight(
  value: number,
  from: FitnessWeightUnit,
  to: FitnessWeightUnit
): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (from === to) return Math.round(value * 10) / 10;
  return from === 'lb' ? lbsToKg(value) : kgToLbs(value);
}

export function convertWaist(
  value: number,
  from: FitnessWaistUnit,
  to: FitnessWaistUnit
): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (from === to) return Math.round(value * 10) / 10;
  return from === 'in'
    ? Math.round(value * CM_PER_INCH * 10) / 10
    : Math.round((value / CM_PER_INCH) * 10) / 10;
}

export function computePaceMinutesPerUnit(
  durationMinutes: number,
  distance: number | null | undefined,
  sourceUnit: FitnessDistanceUnit,
  targetUnit: FitnessDistanceUnit
): number | null {
  if (!distance || distance <= 0 || durationMinutes <= 0) return null;
  const converted = convertDistance(distance, sourceUnit, targetUnit);
  if (converted <= 0) return null;
  return Math.round((durationMinutes / converted) * 100) / 100;
}

export function formatPace(
  paceMinutesPerUnit: number | null | undefined,
  unit: FitnessDistanceUnit
): string {
  if (
    paceMinutesPerUnit === null ||
    paceMinutesPerUnit === undefined ||
    !Number.isFinite(paceMinutesPerUnit) ||
    paceMinutesPerUnit <= 0
  ) {
    return '—';
  }
  const totalSeconds = Math.round(paceMinutesPerUnit * 60);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')} /${unit}`;
}

// ============================================================================
// Strength Analytics: 1RM, Library, Last-Time Hint, PRs & History
// ============================================================================

export function normalizeExerciseName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Epley formula for estimated 1-Rep Max.
 * For 1 rep, returns weight directly; for >1 reps, returns weight * (1 + reps / 30).
 */
export function estimateOneRepMax(weight: number, reps: number): number {
  if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight <= 0 || reps <= 0) {
    return 0;
  }
  if (reps === 1) return Math.round(weight * 10) / 10;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

/**
 * Builds an autocomplete library from the user's logged exercises (most frequent/recent first)
 * plus curated common strength exercises.
 */
export function buildExerciseLibrary(workouts: Workout[]): string[] {
  const freq = new Map<string, { display: string; count: number; latestDate: string }>();

  for (const w of workouts) {
    for (const ex of w.exercises || []) {
      const clean = ex.name.trim();
      if (!clean) continue;
      const key = normalizeExerciseName(clean);
      const existing = freq.get(key);
      if (!existing) {
        freq.set(key, { display: clean, count: 1, latestDate: w.date });
      } else {
        existing.count += 1;
        if (w.date >= existing.latestDate) {
          existing.latestDate = w.date;
          existing.display = clean;
        }
      }
    }
  }

  const logged = Array.from(freq.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.latestDate.localeCompare(a.latestDate);
    })
    .map((entry) => entry.display);

  const seen = new Set(logged.map(normalizeExerciseName));
  const defaults = COMMON_STRENGTH_EXERCISES.filter(
    (name) => !seen.has(normalizeExerciseName(name))
  );

  return [...logged, ...defaults];
}

export interface LastExercisePerformance {
  date: string;
  workoutTitle: string;
  sets: WorkoutSet[];
}

export function getLastExercisePerformance(
  workouts: Workout[],
  exerciseName: string,
  excludeWorkoutId?: string
): LastExercisePerformance | null {
  const targetKey = normalizeExerciseName(exerciseName);
  if (!targetKey) return null;

  const sorted = [...workouts].sort((a, b) => {
    const dateDiff = b.date.localeCompare(a.date);
    if (dateDiff !== 0) return dateDiff;
    const aTime = a.createdAt ? a.createdAt.getTime() : 0;
    const bTime = b.createdAt ? b.createdAt.getTime() : 0;
    return bTime - aTime;
  });

  for (const w of sorted) {
    if (excludeWorkoutId && w.id === excludeWorkoutId) continue;
    const match = (w.exercises || []).find(
      (ex) => normalizeExerciseName(ex.name) === targetKey && ex.sets.length > 0
    );
    if (match) {
      return {
        date: w.date,
        workoutTitle: w.title,
        sets: match.sets,
      };
    }
  }

  return null;
}

export interface ExercisePersonalRecord {
  key: string;
  name: string;
  heaviestWeight: number;
  heaviestWeightReps: number;
  heaviestWeightDate: string;
  heaviestWeightWorkoutId: string;
  mostReps: number;
  mostRepsWeight: number;
  mostRepsDate: string;
  mostRepsWorkoutId: string;
  bestEstimated1RM: number;
  best1RMDate: string;
  best1RMWorkoutId: string;
  sessionCount: number;
  lastPerformedDate: string;
  isRecentPR: boolean;
}

export interface NewPRHit {
  exerciseKey: string;
  exerciseName: string;
  workoutId: string;
  date: string;
  metric: 'weight' | 'reps' | 'e1rm';
  value: number;
  previousBest: number;
}

/**
 * Computes personal records (heaviest weight, most reps, best estimated 1RM) per strength exercise
 * AND tracks which workouts chronologically broke a previous record (for "New PR" badges & Weekly Review).
 */
export function computeStrengthPersonalRecords(
  workouts: Workout[],
  referenceTodayYMD?: string
): {
  records: ExercisePersonalRecord[];
  prHitsByWorkoutId: Record<string, NewPRHit[]>;
  allPRHits: NewPRHit[];
} {
  const chronological = [...workouts].sort((a, b) => {
    const dateDiff = a.date.localeCompare(b.date);
    if (dateDiff !== 0) return dateDiff;
    const aTime = a.createdAt ? a.createdAt.getTime() : 0;
    const bTime = b.createdAt ? b.createdAt.getTime() : 0;
    return aTime - bTime;
  });

  const map = new Map<string, ExercisePersonalRecord>();
  const prHitsByWorkoutId: Record<string, NewPRHit[]> = {};
  const allPRHits: NewPRHit[] = [];

  for (const w of chronological) {
    if (!w.exercises || w.exercises.length === 0) continue;

    for (const ex of w.exercises) {
      const cleanName = ex.name.trim();
      if (!cleanName || !ex.sets || ex.sets.length === 0) continue;
      const key = normalizeExerciseName(cleanName);

      // Compute session bests for this exercise
      let sessionMaxWeight = 0;
      let sessionMaxWeightReps = 0;
      let sessionMaxReps = 0;
      let sessionMaxRepsWeight = 0;
      let sessionBest1RM = 0;

      for (const s of ex.sets) {
        const weight = Math.max(0, Number(s.weight) || 0);
        const reps = Math.max(0, Math.floor(Number(s.reps) || 0));
        if (reps <= 0) continue;

        if (
          weight > sessionMaxWeight ||
          (weight === sessionMaxWeight && reps > sessionMaxWeightReps)
        ) {
          sessionMaxWeight = weight;
          sessionMaxWeightReps = reps;
        }
        if (
          reps > sessionMaxReps ||
          (reps === sessionMaxReps && weight > sessionMaxRepsWeight)
        ) {
          sessionMaxReps = reps;
          sessionMaxRepsWeight = weight;
        }
        const e1rm = estimateOneRepMax(weight, reps);
        if (e1rm > sessionBest1RM) {
          sessionBest1RM = e1rm;
        }
      }

      if (sessionMaxReps <= 0) continue;

      const prev = map.get(key);
      if (!prev) {
        map.set(key, {
          key,
          name: cleanName,
          heaviestWeight: sessionMaxWeight,
          heaviestWeightReps: sessionMaxWeightReps,
          heaviestWeightDate: w.date,
          heaviestWeightWorkoutId: w.id,
          mostReps: sessionMaxReps,
          mostRepsWeight: sessionMaxRepsWeight,
          mostRepsDate: w.date,
          mostRepsWorkoutId: w.id,
          bestEstimated1RM: sessionBest1RM,
          best1RMDate: w.date,
          best1RMWorkoutId: w.id,
          sessionCount: 1,
          lastPerformedDate: w.date,
          isRecentPR: false,
        });
      } else {
        prev.name = cleanName;
        prev.sessionCount += 1;
        prev.lastPerformedDate = w.date;

        const hits: NewPRHit[] = [];

        if (sessionMaxWeight > prev.heaviestWeight) {
          hits.push({
            exerciseKey: key,
            exerciseName: cleanName,
            workoutId: w.id,
            date: w.date,
            metric: 'weight',
            value: sessionMaxWeight,
            previousBest: prev.heaviestWeight,
          });
          prev.heaviestWeight = sessionMaxWeight;
          prev.heaviestWeightReps = sessionMaxWeightReps;
          prev.heaviestWeightDate = w.date;
          prev.heaviestWeightWorkoutId = w.id;
        }

        if (sessionMaxReps > prev.mostReps) {
          hits.push({
            exerciseKey: key,
            exerciseName: cleanName,
            workoutId: w.id,
            date: w.date,
            metric: 'reps',
            value: sessionMaxReps,
            previousBest: prev.mostReps,
          });
          prev.mostReps = sessionMaxReps;
          prev.mostRepsWeight = sessionMaxRepsWeight;
          prev.mostRepsDate = w.date;
          prev.mostRepsWorkoutId = w.id;
        }

        if (sessionBest1RM > prev.bestEstimated1RM) {
          hits.push({
            exerciseKey: key,
            exerciseName: cleanName,
            workoutId: w.id,
            date: w.date,
            metric: 'e1rm',
            value: sessionBest1RM,
            previousBest: prev.bestEstimated1RM,
          });
          prev.bestEstimated1RM = sessionBest1RM;
          prev.best1RMDate = w.date;
          prev.best1RMWorkoutId = w.id;
        }

        if (hits.length > 0) {
          if (!prHitsByWorkoutId[w.id]) prHitsByWorkoutId[w.id] = [];
          prHitsByWorkoutId[w.id].push(...hits);
          allPRHits.push(...hits);
        }
      }
    }
  }

  const recentCutoff = referenceTodayYMD
    ? addDaysYMD(referenceTodayYMD, -13)
    : null;

  const records = Array.from(map.values())
    .map((rec) => {
      const hasHitAfterFirst = allPRHits.some((h) => {
        if (h.exerciseKey !== rec.key) return false;
        if (!recentCutoff) return h.date === rec.lastPerformedDate;
        return h.date >= recentCutoff;
      });
      return {
        ...rec,
        isRecentPR: hasHitAfterFirst,
      };
    })
    .sort((a, b) => {
      if (a.isRecentPR !== b.isRecentPR) return a.isRecentPR ? -1 : 1;
      if (b.sessionCount !== a.sessionCount) return b.sessionCount - a.sessionCount;
      return a.name.localeCompare(b.name);
    });

  return { records, prHitsByWorkoutId, allPRHits };
}

export function getNewPRsInDateRange(
  workouts: Workout[],
  startYMD: string,
  endYMD: string
): NewPRHit[] {
  const { allPRHits } = computeStrengthPersonalRecords(workouts);
  return allPRHits.filter((hit) => hit.date >= startYMD && hit.date <= endYMD);
}

export interface ExerciseHistoryPoint {
  date: string;
  workoutId: string;
  workoutTitle: string;
  maxWeight: number;
  maxReps: number;
  best1RM: number;
  totalVolume: number;
  sets: WorkoutSet[];
}

export function buildExerciseHistory(
  workouts: Workout[],
  exerciseName: string
): ExerciseHistoryPoint[] {
  const targetKey = normalizeExerciseName(exerciseName);
  if (!targetKey) return [];

  const points: ExerciseHistoryPoint[] = [];

  const chronological = [...workouts].sort((a, b) => a.date.localeCompare(b.date));
  for (const w of chronological) {
    const matchingExercises = (w.exercises || []).filter(
      (ex) => normalizeExerciseName(ex.name) === targetKey && ex.sets.length > 0
    );
    if (matchingExercises.length === 0) continue;

    const sets = matchingExercises.flatMap((ex) => ex.sets);
    let maxWeight = 0;
    let maxReps = 0;
    let best1RM = 0;
    let totalVolume = 0;

    for (const s of sets) {
      const weight = Math.max(0, Number(s.weight) || 0);
      const reps = Math.max(0, Math.floor(Number(s.reps) || 0));
      if (weight > maxWeight) maxWeight = weight;
      if (reps > maxReps) maxReps = reps;
      const e1rm = estimateOneRepMax(weight, reps);
      if (e1rm > best1RM) best1RM = e1rm;
      totalVolume += weight * reps;
    }

    points.push({
      date: w.date,
      workoutId: w.id,
      workoutTitle: w.title,
      maxWeight,
      maxReps,
      best1RM,
      totalVolume: Math.round(totalVolume),
      sets,
    });
  }

  return points;
}

// ============================================================================
// Weekly Totals, Streaks & 3-Month Heat Map
// ============================================================================

export interface WeeklyWorkoutSummary {
  weekStart: string;
  weekEnd: string;
  label: string;
  workoutCount: number;
  activeMinutes: number;
  totalDistance: number;
  goalMet: boolean;
}

export function computeWeeklyWorkoutSummaries(
  workouts: Workout[],
  todayYMD: string,
  weeksCount: number,
  distanceUnit: FitnessDistanceUnit,
  weeklyWorkoutsGoal: number
): WeeklyWorkoutSummary[] {
  const currentWeekStart = getWeekStartMonday(todayYMD);
  const goal = Math.max(1, Math.floor(weeklyWorkoutsGoal) || 1);
  const bucketMap = new Map<
    string,
    { workoutCount: number; activeMinutes: number; totalDistance: number }
  >();

  for (const w of workouts) {
    const ws = getWeekStartMonday(w.date);
    const entry = bucketMap.get(ws) || {
      workoutCount: 0,
      activeMinutes: 0,
      totalDistance: 0,
    };
    entry.workoutCount += 1;
    entry.activeMinutes += Math.max(0, Number(w.duration) || 0);
    if (typeof w.distance === 'number' && w.distance > 0) {
      entry.totalDistance += convertDistance(
        w.distance,
        w.distanceUnit || 'mi',
        distanceUnit
      );
    }
    bucketMap.set(ws, entry);
  }

  const summaries: WeeklyWorkoutSummary[] = [];
  for (let i = weeksCount - 1; i >= 0; i--) {
    const weekStart = addDaysYMD(currentWeekStart, -7 * i);
    const weekEnd = addDaysYMD(weekStart, 6);
    const data = bucketMap.get(weekStart) || {
      workoutCount: 0,
      activeMinutes: 0,
      totalDistance: 0,
    };
    summaries.push({
      weekStart,
      weekEnd,
      label: formatShortDateLabel(weekStart),
      workoutCount: data.workoutCount,
      activeMinutes: Math.round(data.activeMinutes),
      totalDistance: Math.round(data.totalDistance * 100) / 100,
      goalMet: data.workoutCount >= goal,
    });
  }

  return summaries;
}

export interface FitnessWeekStreakResult {
  currentStreak: number;
  longestStreak: number;
  currentWeekWorkouts: number;
  currentWeekGoalMet: boolean;
}

/**
 * Counts consecutive Monday-to-Sunday weeks meeting the user's weekly workouts goal.
 * Rest days and planned rest never break the streak; the current in-progress week
 * adds to the streak once met and does not break a prior week's streak while still in progress.
 */
export function calculateFitnessWeekStreak(
  workouts: Workout[],
  todayYMD: string,
  weeklyWorkoutsGoal: number
): FitnessWeekStreakResult {
  const goal = Math.max(1, Math.floor(weeklyWorkoutsGoal) || 1);
  const currentWeekStart = getWeekStartMonday(todayYMD);

  const countsByWeek = new Map<string, number>();
  for (const w of workouts) {
    if (w.date > getWeekEndSunday(todayYMD)) continue;
    const ws = getWeekStartMonday(w.date);
    countsByWeek.set(ws, (countsByWeek.get(ws) || 0) + 1);
  }

  const currentWeekWorkouts = countsByWeek.get(currentWeekStart) || 0;
  const currentWeekGoalMet = currentWeekWorkouts >= goal;

  // Walk backward from current week if met, otherwise from last week
  let currentStreak = 0;
  let cursor = currentWeekGoalMet
    ? currentWeekStart
    : addDaysYMD(currentWeekStart, -7);

  while ((countsByWeek.get(cursor) || 0) >= goal) {
    currentStreak += 1;
    cursor = addDaysYMD(cursor, -7);
    if (currentStreak > 520) break;
  }

  // Compute longest streak across all logged weeks
  const metWeeks = Array.from(countsByWeek.entries())
    .filter(([, count]) => count >= goal)
    .map(([ws]) => ws)
    .sort();

  let longestStreak = 0;
  let running = 0;
  let prevWeek: string | null = null;
  for (const ws of metWeeks) {
    if (prevWeek && addDaysYMD(prevWeek, 7) === ws) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevWeek = ws;
  }

  return {
    currentStreak,
    longestStreak,
    currentWeekWorkouts,
    currentWeekGoalMet,
  };
}

export interface HeatMapDayCell {
  date: string;
  count: number;
  minutes: number;
  maxIntensity: WorkoutIntensity | null;
  level: 0 | 1 | 2 | 3;
  isToday: boolean;
  isFuture: boolean;
}

/**
 * Returns 13 Mon-Sun weeks (91 days) ending on the Sunday of today's week.
 */
export function build3MonthHeatMap(
  workouts: Workout[],
  todayYMD: string
): HeatMapDayCell[][] {
  const currentWeekStart = getWeekStartMonday(todayYMD);
  const startMonday = addDaysYMD(currentWeekStart, -7 * 12);

  const byDate = new Map<
    string,
    { count: number; minutes: number; maxIntensity: WorkoutIntensity }
  >();
  const rank: Record<WorkoutIntensity, number> = {
    easy: 1,
    moderate: 2,
    hard: 3,
  };

  for (const w of workouts) {
    const existing = byDate.get(w.date);
    if (!existing) {
      byDate.set(w.date, {
        count: 1,
        minutes: Math.max(0, Number(w.duration) || 0),
        maxIntensity: w.intensity,
      });
    } else {
      existing.count += 1;
      existing.minutes += Math.max(0, Number(w.duration) || 0);
      if (rank[w.intensity] > rank[existing.maxIntensity]) {
        existing.maxIntensity = w.intensity;
      }
    }
  }

  const weeks: HeatMapDayCell[][] = [];
  for (let wIdx = 0; wIdx < 13; wIdx++) {
    const weekStart = addDaysYMD(startMonday, wIdx * 7);
    const col: HeatMapDayCell[] = [];
    for (let dIdx = 0; dIdx < 7; dIdx++) {
      const date = addDaysYMD(weekStart, dIdx);
      const info = byDate.get(date);
      let level: 0 | 1 | 2 | 3 = 0;
      if (info) {
        if (info.minutes >= 60 || info.count >= 2 || info.maxIntensity === 'hard') {
          level = 3;
        } else if (info.minutes >= 30 || info.maxIntensity === 'moderate') {
          level = 2;
        } else {
          level = 1;
        }
      }
      col.push({
        date,
        count: info?.count ?? 0,
        minutes: Math.round(info?.minutes ?? 0),
        maxIntensity: info?.maxIntensity ?? null,
        level,
        isToday: date === todayYMD,
        isFuture: date > todayYMD,
      });
    }
    weeks.push(col);
  }

  return weeks;
}

// ============================================================================
// Running & Walking Pace & Weekly Distance Trends
// ============================================================================

export interface RunWalkPacePoint {
  date: string;
  workoutId: string;
  title: string;
  type: 'run' | 'walk';
  distance: number;
  duration: number;
  paceMinPerUnit: number;
}

export interface RunWalkWeeklyDistance {
  weekStart: string;
  label: string;
  runDistance: number;
  walkDistance: number;
  totalDistance: number;
}

export function buildRunWalkTrends(
  workouts: Workout[],
  todayYMD: string,
  distanceUnit: FitnessDistanceUnit,
  weeksCount = 12
): {
  pacePoints: RunWalkPacePoint[];
  weeklyDistance: RunWalkWeeklyDistance[];
} {
  const runWalk = workouts
    .filter((w) => w.type === 'run' || w.type === 'walk')
    .sort((a, b) => a.date.localeCompare(b.date));

  const pacePoints: RunWalkPacePoint[] = [];
  const weekBuckets = new Map<string, { run: number; walk: number }>();

  for (const w of runWalk) {
    if (!w.distance || w.distance <= 0) continue;
    const dist = convertDistance(w.distance, w.distanceUnit || 'mi', distanceUnit);
    const pace = computePaceMinutesPerUnit(
      w.duration,
      w.distance,
      w.distanceUnit || 'mi',
      distanceUnit
    );
    if (pace && pace > 0 && pace < 120) {
      pacePoints.push({
        date: w.date,
        workoutId: w.id,
        title: w.title,
        type: w.type as 'run' | 'walk',
        distance: dist,
        duration: w.duration,
        paceMinPerUnit: pace,
      });
    }

    const ws = getWeekStartMonday(w.date);
    const b = weekBuckets.get(ws) || { run: 0, walk: 0 };
    if (w.type === 'run') b.run += dist;
    else b.walk += dist;
    weekBuckets.set(ws, b);
  }

  const currentWeekStart = getWeekStartMonday(todayYMD);
  const weeklyDistance: RunWalkWeeklyDistance[] = [];
  for (let i = weeksCount - 1; i >= 0; i--) {
    const ws = addDaysYMD(currentWeekStart, -7 * i);
    const b = weekBuckets.get(ws) || { run: 0, walk: 0 };
    const runD = Math.round(b.run * 100) / 100;
    const walkD = Math.round(b.walk * 100) / 100;
    weeklyDistance.push({
      weekStart: ws,
      label: formatShortDateLabel(ws),
      runDistance: runD,
      walkDistance: walkD,
      totalDistance: Math.round((runD + walkD) * 100) / 100,
    });
  }

  return { pacePoints: pacePoints.slice(-30), weeklyDistance };
}

// ============================================================================
// Body Measurements & 7-Entry Moving Average
// ============================================================================

/**
 * Computes a trailing moving average (up to `windowSize` entries) rounded to 1 decimal place.
 */
export function computeMovingAverage(values: number[], windowSize = 7): number[] {
  const size = Math.max(1, Math.floor(windowSize));
  const result: number[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= size) {
      sum -= values[i - size];
    }
    const count = Math.min(i + 1, size);
    result.push(Math.round((sum / count) * 10) / 10);
  }
  return result;
}

export interface MeasurementTrendPoint {
  id: string;
  date: string;
  value: number;
  movingAverage?: number;
  secondaryValue?: number; // e.g., diastolic for blood pressure
}

export function buildMeasurementTrends(
  measurements: BodyMeasurement[],
  targetWeightUnit: FitnessWeightUnit,
  targetWaistUnit: FitnessWaistUnit
): {
  weight: MeasurementTrendPoint[];
  waist: MeasurementTrendPoint[];
  bloodPressure: MeasurementTrendPoint[];
  restingHeartRate: MeasurementTrendPoint[];
} {
  const chronological = [...measurements].sort((a, b) => a.date.localeCompare(b.date));

  const weightRaw: Array<{ id: string; date: string; value: number }> = [];
  const waist: MeasurementTrendPoint[] = [];
  const bloodPressure: MeasurementTrendPoint[] = [];
  const restingHeartRate: MeasurementTrendPoint[] = [];

  for (const m of chronological) {
    if (typeof m.weight === 'number' && m.weight > 0) {
      weightRaw.push({
        id: m.id,
        date: m.date,
        value: convertWeight(m.weight, m.weightUnit || 'lb', targetWeightUnit),
      });
    }
    if (typeof m.waist === 'number' && m.waist > 0) {
      waist.push({
        id: m.id,
        date: m.date,
        value: convertWaist(m.waist, m.waistUnit || 'in', targetWaistUnit),
      });
    }
    if (
      typeof m.bpSystolic === 'number' &&
      m.bpSystolic > 0 &&
      typeof m.bpDiastolic === 'number' &&
      m.bpDiastolic > 0
    ) {
      bloodPressure.push({
        id: m.id,
        date: m.date,
        value: Math.round(m.bpSystolic),
        secondaryValue: Math.round(m.bpDiastolic),
      });
    }
    if (typeof m.restingHeartRate === 'number' && m.restingHeartRate > 0) {
      restingHeartRate.push({
        id: m.id,
        date: m.date,
        value: Math.round(m.restingHeartRate),
      });
    }
  }

  const ma7 = computeMovingAverage(
    weightRaw.map((p) => p.value),
    7
  );
  const weight: MeasurementTrendPoint[] = weightRaw.map((p, idx) => ({
    ...p,
    movingAverage: ma7[idx],
  }));

  return { weight, waist, bloodPressure, restingHeartRate };
}

// ============================================================================
// Plain Rest-Day Suggestion (Non-Medical)
// ============================================================================

export interface HardWorkoutStreakNote {
  consecutiveHardDays: number;
  shouldSuggestRest: boolean;
  message: string | null;
}

export function checkConsecutiveHardWorkouts(
  workouts: Workout[],
  todayYMD: string,
  threshold = 3
): HardWorkoutStreakNote {
  const hardDates = new Set(
    workouts
      .filter((w) => w.intensity === 'hard' && w.date <= todayYMD)
      .map((w) => w.date)
  );

  let cursor = hardDates.has(todayYMD) ? todayYMD : addDaysYMD(todayYMD, -1);
  let consecutive = 0;

  while (hardDates.has(cursor)) {
    consecutive += 1;
    cursor = addDaysYMD(cursor, -1);
    if (consecutive > 365) break;
  }

  const shouldSuggestRest = consecutive >= threshold;
  return {
    consecutiveHardDays: consecutive,
    shouldSuggestRest,
    message: shouldSuggestRest
      ? `You've logged ${consecutive} hard workouts in a row. Consider scheduling an easy session or a rest day.`
      : null,
  };
}

// ============================================================================
// Safe CSV Export (Workouts & Measurements)
// ============================================================================

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV formula injection in spreadsheet apps
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildFitnessCsv(
  workouts: Workout[],
  measurements: BodyMeasurement[],
  distanceUnit: FitnessDistanceUnit,
  weightUnit: FitnessWeightUnit
): string {
  const lines: string[] = [];

  lines.push('WORKOUTS');
  lines.push(
    [
      'Date',
      'Type',
      'Title',
      'Duration (min)',
      'Intensity',
      'Feeling (1-5)',
      `Distance (${distanceUnit})`,
      'Calories',
      'Avg Heart Rate',
      'Exercises',
      'Notes',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const sortedWorkouts = [...workouts].sort((a, b) => b.date.localeCompare(a.date));
  for (const w of sortedWorkouts) {
    const dist =
      typeof w.distance === 'number' && w.distance > 0
        ? convertDistance(w.distance, w.distanceUnit || 'mi', distanceUnit)
        : '';
    const exercisesSummary = (w.exercises || [])
      .map((ex) => {
        const setStr = ex.sets
          .map((s) => `${s.reps}x${s.weight}${s.note ? ` (${s.note})` : ''}`)
          .join('; ');
        return `${ex.name}: ${setStr}`;
      })
      .join(' | ');

    lines.push(
      [
        w.date,
        w.type,
        w.title,
        w.duration,
        w.intensity,
        w.feeling,
        dist,
        w.calories ?? '',
        w.avgHeartRate ?? '',
        exercisesSummary,
        w.notes,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  lines.push('');
  lines.push('BODY MEASUREMENTS');
  const waistUnit: FitnessWaistUnit = weightUnit === 'kg' ? 'cm' : 'in';
  lines.push(
    [
      'Date',
      `Weight (${weightUnit})`,
      `Waist (${waistUnit})`,
      'BP Systolic',
      'BP Diastolic',
      'Resting Heart Rate',
      'Notes',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const sortedMeasurements = [...measurements].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  for (const m of sortedMeasurements) {
    const wt =
      typeof m.weight === 'number' && m.weight > 0
        ? convertWeight(m.weight, m.weightUnit || 'lb', weightUnit)
        : '';
    const waist =
      typeof m.waist === 'number' && m.waist > 0
        ? convertWaist(m.waist, m.waistUnit || 'in', waistUnit)
        : '';
    lines.push(
      [
        m.date,
        wt,
        waist,
        m.bpSystolic ?? '',
        m.bpDiastolic ?? '',
        m.restingHeartRate ?? '',
        m.notes,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\r\n');
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
