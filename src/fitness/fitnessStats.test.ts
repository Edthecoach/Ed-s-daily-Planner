import assert from 'node:assert/strict';
import {
  addDaysYMD,
  build3MonthHeatMap,
  buildExerciseHistory,
  buildExerciseLibrary,
  buildFitnessCsv,
  buildMeasurementTrends,
  buildRunWalkTrends,
  calculateFitnessWeekStreak,
  checkConsecutiveHardWorkouts,
  computeMovingAverage,
  computePaceMinutesPerUnit,
  computeStrengthPersonalRecords,
  computeWeeklyWorkoutSummaries,
  convertDistance,
  convertWeight,
  escapeCsvCell,
  estimateOneRepMax,
  formatPace,
  getLastExercisePerformance,
  getNewPRsInDateRange,
  getWeekEndSunday,
  getWeekStartMonday,
  kmToMiles,
  milesToKm,
} from './fitnessStats';
import { BodyMeasurement, Workout } from './types';

function makeWorkout(overrides: Partial<Workout> & { id: string; date: string }): Workout {
  return {
    ownerId: 'u1',
    areaId: 'area_fit',
    type: 'strength',
    title: 'Workout',
    duration: 45,
    intensity: 'moderate',
    feeling: 4,
    distance: null,
    distanceUnit: 'mi',
    calories: null,
    avgHeartRate: null,
    exercises: [],
    notes: '',
    templateId: null,
    plannedTaskId: null,
    createdAt: new Date(`${overrides.date}T12:00:00Z`),
    updatedAt: new Date(`${overrides.date}T12:00:00Z`),
    ...overrides,
  };
}

function makeMeasurement(
  overrides: Partial<BodyMeasurement> & { id: string; date: string }
): BodyMeasurement {
  return {
    ownerId: 'u1',
    areaId: 'area_fit',
    weight: null,
    weightUnit: 'lb',
    waist: null,
    waistUnit: 'in',
    bpSystolic: null,
    bpDiastolic: null,
    restingHeartRate: null,
    notes: '',
    createdAt: new Date(`${overrides.date}T08:00:00Z`),
    updatedAt: new Date(`${overrides.date}T08:00:00Z`),
    ...overrides,
  };
}

// 1. Mon–Sun week boundary & leap year / DST checks
assert.equal(getWeekStartMonday('2026-04-12'), '2026-04-06'); // Sunday -> Monday of same week
assert.equal(getWeekEndSunday('2026-04-06'), '2026-04-12');
assert.equal(getWeekStartMonday('2024-03-01'), '2024-02-26'); // Leap year Feb 29 boundary
assert.equal(addDaysYMD('2026-03-08', 1), '2026-03-09'); // US spring-forward DST date
assert.equal(getWeekStartMonday('2026-01-01'), '2025-12-29'); // Year boundary

// 2. Unit conversions & pace
assert.equal(milesToKm(3), 4.83);
assert.equal(kmToMiles(5), 3.11);
assert.equal(convertDistance(10, 'km', 'mi'), 6.21);
assert.equal(convertDistance(5, 'mi', 'mi'), 5);
assert.equal(convertWeight(100, 'kg', 'lb'), 220.5);
assert.equal(convertWeight(220.5, 'lb', 'kg'), 100);
const runPace = computePaceMinutesPerUnit(27, 3, 'mi', 'mi');
assert.equal(runPace, 9);
assert.equal(formatPace(9.25, 'mi'), '9:15 /mi');

// 3. Epley estimated 1RM & Strength PRs + New PR detection + Exercise History
assert.equal(estimateOneRepMax(200, 1), 200);
assert.equal(estimateOneRepMax(180, 10), 240); // 180 * (1 + 10/30) = 240

const strengthWorkouts: Workout[] = [
  makeWorkout({
    id: 'w1',
    date: '2026-03-25',
    title: 'Upper A',
    exercises: [
      {
        id: 'e1',
        name: 'Bench Press',
        sets: [
          { id: 's1', reps: 8, weight: 135, note: '' },
          { id: 's2', reps: 8, weight: 145, note: '' },
        ],
      },
    ],
  }),
  makeWorkout({
    id: 'w2',
    date: '2026-04-08',
    title: 'Upper B',
    exercises: [
      {
        id: 'e2',
        name: 'bench press',
        sets: [
          { id: 's3', reps: 10, weight: 135, note: '' },
          { id: 's4', reps: 5, weight: 165, note: 'PR!' },
        ],
      },
    ],
  }),
];

const prResult = computeStrengthPersonalRecords(strengthWorkouts, '2026-04-10');
assert.equal(prResult.records.length, 1);
const benchPR = prResult.records[0];
assert.equal(benchPR.heaviestWeight, 165);
assert.equal(benchPR.mostReps, 10);
assert.equal(benchPR.bestEstimated1RM, estimateOneRepMax(165, 5));
assert.equal(benchPR.isRecentPR, true);
assert.ok(prResult.prHitsByWorkoutId['w2'].length >= 2);
assert.equal(getNewPRsInDateRange(strengthWorkouts, '2026-04-06', '2026-04-12').length, 3);

const lastPerf = getLastExercisePerformance(strengthWorkouts, 'Bench Press');
assert.equal(lastPerf?.date, '2026-04-08');
assert.equal(lastPerf?.sets.length, 2);

const exHistory = buildExerciseHistory(strengthWorkouts, 'Bench Press');
assert.equal(exHistory.length, 2);
assert.equal(exHistory[0].maxWeight, 145);
assert.equal(exHistory[1].maxWeight, 165);

const lib = buildExerciseLibrary(strengthWorkouts);
assert.equal(lib[0].toLowerCase(), 'bench press');
assert.ok(lib.includes('Back Squat'));

// 4. 7-entry moving average on body measurements
const ma = computeMovingAverage([180, 182, 181, 179, 180, 178, 177, 176], 7);
assert.equal(ma[0], 180);
assert.equal(ma[6], 179.6); // avg(180,182,181,179,180,178,177) = 1257/7 = 179.57 -> 179.6
assert.equal(ma[7], 179); // avg(182,181,179,180,178,177,176) = 1253/7 = 179.0

const measurementTrends = buildMeasurementTrends(
  [
    makeMeasurement({ id: 'm1', date: '2026-04-01', weight: 180, weightUnit: 'lb' }),
    makeMeasurement({ id: 'm2', date: '2026-04-02', weight: 80, weightUnit: 'kg', restingHeartRate: 58 }),
  ],
  'lb',
  'in'
);
assert.equal(measurementTrends.weight.length, 2);
assert.equal(measurementTrends.weight[1].value, 176.4);
assert.equal(measurementTrends.restingHeartRate[0].value, 58);

// 5. Weekly totals & streaks (rest days / in-progress current week don't break streak)
const weeklyWorkouts: Workout[] = [
  // Week of 2026-03-23 (2 workouts - meets goal of 2)
  makeWorkout({ id: 'wk1a', date: '2026-03-23', duration: 30 }),
  makeWorkout({ id: 'wk1b', date: '2026-03-26', duration: 40 }),
  // Week of 2026-03-30 (2 workouts - meets goal of 2)
  makeWorkout({ id: 'wk2a', date: '2026-03-31', duration: 35, type: 'run', distance: 3, distanceUnit: 'mi' }),
  makeWorkout({ id: 'wk2b', date: '2026-04-03', duration: 45, type: 'walk', distance: 2, distanceUnit: 'mi' }),
  // Current week of 2026-04-06 (only 1 workout so far on Wed 2026-04-08)
  makeWorkout({ id: 'wk3a', date: '2026-04-07', duration: 50 }),
];

const streakMidWeek = calculateFitnessWeekStreak(weeklyWorkouts, '2026-04-08', 2);
assert.equal(streakMidWeek.currentStreak, 2); // Prior 2 weeks intact while current week is still open
assert.equal(streakMidWeek.currentWeekGoalMet, false);

const streakAfterMeeting = calculateFitnessWeekStreak(
  [...weeklyWorkouts, makeWorkout({ id: 'wk3b', date: '2026-04-08', duration: 30 })],
  '2026-04-08',
  2
);
assert.equal(streakAfterMeeting.currentStreak, 3);
assert.equal(streakAfterMeeting.currentWeekGoalMet, true);

const summaries = computeWeeklyWorkoutSummaries(weeklyWorkouts, '2026-04-08', 4, 'mi', 2);
assert.equal(summaries.length, 4);
assert.equal(summaries[2].totalDistance, 5);
assert.equal(summaries[2].activeMinutes, 80);

// 6. 3-month heat map (13 weeks x 7 days)
const heatMap = build3MonthHeatMap(weeklyWorkouts, '2026-04-08');
assert.equal(heatMap.length, 13);
assert.equal(heatMap[0].length, 7);

// 7. Run/Walk trends
const rw = buildRunWalkTrends(weeklyWorkouts, '2026-04-08', 'mi', 4);
assert.equal(rw.pacePoints.length, 2);
assert.equal(rw.weeklyDistance.length, 4);

// 8. Consecutive hard workout rest-day suggestion
const hardStreak = checkConsecutiveHardWorkouts(
  [
    makeWorkout({ id: 'h1', date: '2026-04-06', intensity: 'hard' }),
    makeWorkout({ id: 'h2', date: '2026-04-07', intensity: 'hard' }),
    makeWorkout({ id: 'h3', date: '2026-04-08', intensity: 'hard' }),
  ],
  '2026-04-08',
  3
);
assert.equal(hardStreak.shouldSuggestRest, true);
assert.equal(hardStreak.consecutiveHardDays, 3);

// 9. CSV escaping (formula injection prevention)
assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
assert.equal(escapeCsvCell('Hello, "world"'), '"Hello, ""world"""');
const csv = buildFitnessCsv(strengthWorkouts, [makeMeasurement({ id: 'm1', date: '2026-04-08', weight: 175 })], 'mi', 'lb');
assert.ok(csv.includes('WORKOUTS'));
assert.ok(csv.includes('BODY MEASUREMENTS'));
assert.ok(csv.includes('Bench Press'));

console.log('All fitnessStats unit tests passed!');
