import React, { useMemo } from 'react';
import { ArrowLeft, Trophy } from 'lucide-react';
import {
  buildExerciseHistory,
  computeStrengthPersonalRecords,
  formatShortDateLabel,
  normalizeExerciseName,
} from './fitnessStats';
import { ExerciseHistoryChart } from './FitnessCharts';
import { FitnessWeightUnit, Workout } from './types';

interface ExerciseDetailViewProps {
  exerciseName: string;
  workouts: Workout[];
  weightUnit: FitnessWeightUnit;
  onBack: () => void;
}

export const ExerciseDetailView: React.FC<ExerciseDetailViewProps> = ({
  exerciseName,
  workouts,
  weightUnit,
  onBack,
}) => {
  const history = useMemo(
    () => buildExerciseHistory(workouts, exerciseName),
    [workouts, exerciseName]
  );

  const pr = useMemo(() => {
    const key = normalizeExerciseName(exerciseName);
    const { records } = computeStrengthPersonalRecords(workouts);
    return records.find((r) => r.key === key) || null;
  }, [workouts, exerciseName]);

  const newestFirst = useMemo(() => [...history].reverse(), [history]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
              {pr?.name || exerciseName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {history.length} logged session{history.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>
      </div>

      {pr && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Trophy className="w-3.5 h-3.5 text-amber-500" />
              Heaviest Weight
            </div>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {pr.heaviestWeight} {weightUnit}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {pr.heaviestWeightReps} reps · {formatShortDateLabel(pr.heaviestWeightDate)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Most Reps (Single Set)
            </p>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {pr.mostReps} reps
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              at {pr.mostRepsWeight} {weightUnit} · {formatShortDateLabel(pr.mostRepsDate)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Best Estimated 1RM
            </p>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {pr.bestEstimated1RM} {weightUnit}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Epley estimate · {formatShortDateLabel(pr.best1RMDate)}
            </p>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <ExerciseHistoryChart points={history} weightUnit={weightUnit} />
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Session Log
          </h3>
        </div>
        {newestFirst.length === 0 ? (
          <p className="px-5 py-8 text-sm text-slate-500 dark:text-slate-400 text-center">
            No logged sets for this exercise yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {newestFirst.map((entry) => (
              <div key={entry.workoutId} className="px-5 py-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {entry.workoutTitle}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 ml-2 tabular-nums">
                      {formatShortDateLabel(entry.date)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Top: {entry.maxWeight} {weightUnit} · Est. 1RM:{' '}
                    {entry.best1RM} {weightUnit} · Volume:{' '}
                    {entry.totalVolume.toLocaleString()} {weightUnit}
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  {entry.sets.map((s, idx) => (
                    <span key={s.id || idx}>
                      Set {idx + 1}: {s.reps} × {s.weight} {weightUnit}
                      {s.note ? ` (${s.note})` : ''}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
