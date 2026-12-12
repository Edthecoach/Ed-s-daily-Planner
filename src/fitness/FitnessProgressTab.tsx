import React, { useMemo } from 'react';
import {
  ChevronRight,
  Download,
  Flame,
  Lock,
  Plus,
  Trash2,
  Trophy,
} from 'lucide-react';
import { UserSettings } from '../types/planner';
import {
  build3MonthHeatMap,
  buildFitnessCsv,
  buildMeasurementTrends,
  buildRunWalkTrends,
  calculateFitnessWeekStreak,
  computeStrengthPersonalRecords,
  computeWeeklyWorkoutSummaries,
  downloadCsvFile,
  formatShortDateLabel,
} from './fitnessStats';
import {
  MeasurementTrendChart,
  RunWalkTrendCharts,
  WeeklyVolumeBarChart,
  WorkoutHeatMap,
} from './FitnessCharts';
import { BodyMeasurement, FitnessWaistUnit, Workout } from './types';

interface FitnessProgressTabProps {
  todayYMD: string;
  workouts: Workout[];
  measurements: BodyMeasurement[];
  userSettings: UserSettings;
  onOpenExerciseDetail: (exerciseName: string) => void;
  onOpenMeasurementModal: () => void;
  onDeleteMeasurement: (measurementId: string) => Promise<void>;
}

export const FitnessProgressTab: React.FC<FitnessProgressTabProps> = ({
  todayYMD,
  workouts,
  measurements,
  userSettings,
  onOpenExerciseDetail,
  onOpenMeasurementModal,
  onDeleteMeasurement,
}) => {
  const distanceUnit = userSettings.fitnessDistanceUnit;
  const weightUnit = userSettings.fitnessWeightUnit;
  const waistUnit: FitnessWaistUnit = weightUnit === 'kg' ? 'cm' : 'in';

  const weeklySummaries = useMemo(
    () =>
      computeWeeklyWorkoutSummaries(
        workouts,
        todayYMD,
        12,
        distanceUnit,
        userSettings.fitnessWeeklyWorkoutsGoal
      ),
    [workouts, todayYMD, distanceUnit, userSettings.fitnessWeeklyWorkoutsGoal]
  );

  const streak = useMemo(
    () =>
      calculateFitnessWeekStreak(
        workouts,
        todayYMD,
        userSettings.fitnessWeeklyWorkoutsGoal
      ),
    [workouts, todayYMD, userSettings.fitnessWeeklyWorkoutsGoal]
  );

  const heatMap = useMemo(
    () => build3MonthHeatMap(workouts, todayYMD),
    [workouts, todayYMD]
  );

  const prData = useMemo(
    () => computeStrengthPersonalRecords(workouts, todayYMD),
    [workouts, todayYMD]
  );

  const runWalk = useMemo(
    () => buildRunWalkTrends(workouts, todayYMD, distanceUnit, 12),
    [workouts, todayYMD, distanceUnit]
  );

  const measurementTrends = useMemo(
    () => buildMeasurementTrends(measurements, weightUnit, waistUnit),
    [measurements, weightUnit, waistUnit]
  );

  const totalWorkouts12w = weeklySummaries.reduce(
    (sum, w) => sum + w.workoutCount,
    0
  );
  const totalMinutes12w = weeklySummaries.reduce(
    (sum, w) => sum + w.activeMinutes,
    0
  );

  const handleExportCsv = () => {
    const csv = buildFitnessCsv(workouts, measurements, distanceUnit, weightUnit);
    downloadCsvFile(`cadence-fitness-${todayYMD}.csv`, csv);
  };

  const fields = userSettings.fitnessMeasurementFields;
  const targets = userSettings.fitnessMeasurementTargets;

  return (
    <div className="space-y-6">
      {/* Top Streak & Summary Strip + Export */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Flame className="w-3.5 h-3.5 text-orange-500" />
            Weekly Goal Streak
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {streak.currentStreak} week{streak.currentStreak === 1 ? '' : 's'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Best: {streak.longestStreak} wk{streak.longestStreak === 1 ? '' : 's'} ·
            Rest days don&apos;t break streak
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Last 12 Weeks
          </p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {totalWorkouts12w} workouts
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {totalMinutes12w.toLocaleString()} active minutes logged
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Data Export
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Download all workouts and measurements as CSV.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 self-start"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* 3-Month Heat Map + 12-Week Volume Bar Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              3-Month Activity Calendar
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Shaded by workout duration and intensity
            </p>
          </div>
          <WorkoutHeatMap weeks={heatMap} />
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <WeeklyVolumeBarChart
            summaries={weeklySummaries}
            weeklyWorkoutsGoal={userSettings.fitnessWeeklyWorkoutsGoal}
            weeklyMinutesGoal={userSettings.fitnessWeeklyMinutesGoal}
          />
        </div>
      </div>

      {/* Strength Personal Records (PRs) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" />
              Strength Personal Records
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any exercise to view its progression chart and set history.
            </p>
          </div>
        </div>

        {prData.records.length === 0 ? (
          <p className="px-5 py-8 text-xs text-slate-500 dark:text-slate-400 text-center">
            Log a strength workout with exercises and sets to track personal records automatically.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-2.5">Exercise</th>
                  <th className="px-3 py-2.5 text-right">Heaviest</th>
                  <th className="px-3 py-2.5 text-right">Most Reps</th>
                  <th className="px-3 py-2.5 text-right">Est. 1RM</th>
                  <th className="px-5 py-2.5 text-right">Sessions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {prData.records.map((rec) => (
                  <tr
                    key={rec.key}
                    onClick={() => onOpenExerciseDetail(rec.name)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                  >
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-2">
                        <span>{rec.name}</span>
                        {rec.isRecentPR && (
                          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            New PR
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-800 dark:text-slate-200 font-medium">
                      {rec.heaviestWeight} {weightUnit}
                      <span className="text-xs text-slate-400 ml-1">
                        ×{rec.heaviestWeightReps}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {rec.mostReps}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-800 dark:text-slate-200 font-semibold">
                      {rec.bestEstimated1RM} {weightUnit}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        {rec.sessionCount}
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Running & Walking Pace + Distance Trends */}
      <RunWalkTrendCharts
        pacePoints={runWalk.pacePoints}
        weeklyDistance={runWalk.weeklyDistance}
        distanceUnit={distanceUnit}
        weeklyDistanceGoal={userSettings.fitnessWeeklyDistanceGoal}
      />

      {/* Private Body Measurements Trends */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              Body Measurements
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Private log with trend charts. Toggle fields or set targets in Settings → Fitness.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenMeasurementModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Measurement
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {fields.weight && (
            <MeasurementTrendChart
              title="Weight"
              unitLabel={weightUnit}
              points={measurementTrends.weight}
              targetValue={targets.weight}
              showMovingAverage
              accentColor="#ea580c"
            />
          )}
          {fields.waist && (
            <MeasurementTrendChart
              title="Waist"
              unitLabel={waistUnit}
              points={measurementTrends.waist}
              targetValue={targets.waist}
              accentColor="#7c3aed"
            />
          )}
          {fields.bloodPressure && (
            <MeasurementTrendChart
              title="Blood Pressure"
              unitLabel="mmHg"
              points={measurementTrends.bloodPressure}
              isBloodPressure
              accentColor="#e11d48"
            />
          )}
          {fields.restingHeartRate && (
            <MeasurementTrendChart
              title="Resting Heart Rate"
              unitLabel="bpm"
              points={measurementTrends.restingHeartRate}
              targetValue={targets.restingHeartRate}
              accentColor="#059669"
            />
          )}
        </div>

        {/* Recent Measurement Entries */}
        {measurements.length > 0 && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Recent Measurement Entries
              </h4>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {measurements.slice(0, 10).map((m) => {
                const parts: string[] = [];
                if (m.weight !== null) parts.push(`${m.weight} ${m.weightUnit}`);
                if (m.waist !== null) parts.push(`Waist ${m.waist} ${m.waistUnit}`);
                if (m.bpSystolic !== null && m.bpDiastolic !== null) {
                  parts.push(`BP ${m.bpSystolic}/${m.bpDiastolic}`);
                }
                if (m.restingHeartRate !== null) {
                  parts.push(`RHR ${m.restingHeartRate} bpm`);
                }
                return (
                  <div
                    key={m.id}
                    className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                        {formatShortDateLabel(m.date)}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300 ml-3 tabular-nums">
                        {parts.join(' · ')}
                      </span>
                      {m.notes && (
                        <span className="text-slate-400 dark:text-slate-500 ml-2">
                          — {m.notes}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteMeasurement(m.id)}
                      className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      aria-label="Delete measurement entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
