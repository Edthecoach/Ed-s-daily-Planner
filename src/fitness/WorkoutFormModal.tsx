import React, { useMemo, useState } from 'react';
import { Copy, Plus, Trash2, X } from 'lucide-react';
import { generateSafeId } from '../services/plannerRepository';
import { toLocalDateString } from '../utils/recurrence';
import {
  buildExerciseLibrary,
  formatShortDateLabel,
  getLastExercisePerformance,
} from './fitnessStats';
import {
  CreateWorkoutInput,
  CreateWorkoutTemplateInput,
  FitnessDistanceUnit,
  FitnessWeightUnit,
  UpdateWorkoutInput,
  Workout,
  WorkoutExercise,
  WorkoutFeeling,
  WorkoutIntensity,
  WorkoutPrefillDraft,
  WorkoutType,
  WORKOUT_FEELING_LABELS,
  WORKOUT_TYPE_META,
  WORKOUT_TYPE_ORDER,
} from './types';

interface WorkoutFormModalProps {
  areaId: string;
  workouts: Workout[];
  distanceUnit: FitnessDistanceUnit;
  weightUnit: FitnessWeightUnit;
  editingWorkout?: Workout | null;
  prefill?: WorkoutPrefillDraft | null;
  onClose: () => void;
  onCreate: (input: CreateWorkoutInput) => Promise<void>;
  onUpdate?: (workoutId: string, input: UpdateWorkoutInput) => Promise<void>;
  onSaveAsTemplate?: (input: CreateWorkoutTemplateInput) => Promise<void>;
}

export const WorkoutFormModal: React.FC<WorkoutFormModalProps> = ({
  areaId,
  workouts,
  distanceUnit,
  weightUnit,
  editingWorkout = null,
  prefill = null,
  onClose,
  onCreate,
  onUpdate,
  onSaveAsTemplate,
}) => {
  const initialType: WorkoutType =
    editingWorkout?.type || prefill?.type || 'strength';

  const [date, setDate] = useState(
    editingWorkout?.date || prefill?.date || toLocalDateString(new Date())
  );
  const [type, setType] = useState<WorkoutType>(initialType);
  const [title, setTitle] = useState(
    editingWorkout?.title || prefill?.title || ''
  );
  const [duration, setDuration] = useState<number>(
    editingWorkout?.duration ??
      prefill?.duration ??
      WORKOUT_TYPE_META[initialType].defaultDuration
  );
  const [intensity, setIntensity] = useState<WorkoutIntensity>(
    editingWorkout?.intensity || prefill?.intensity || 'moderate'
  );
  const [feeling, setFeeling] = useState<WorkoutFeeling>(
    editingWorkout?.feeling || 4
  );
  const [distance, setDistance] = useState<string>(
    editingWorkout?.distance !== null && editingWorkout?.distance !== undefined
      ? String(editingWorkout.distance)
      : prefill?.distance !== null && prefill?.distance !== undefined
      ? String(prefill.distance)
      : ''
  );
  const [calories, setCalories] = useState<string>(
    editingWorkout?.calories !== null && editingWorkout?.calories !== undefined
      ? String(editingWorkout.calories)
      : ''
  );
  const [avgHeartRate, setAvgHeartRate] = useState<string>(
    editingWorkout?.avgHeartRate !== null &&
      editingWorkout?.avgHeartRate !== undefined
      ? String(editingWorkout.avgHeartRate)
      : ''
  );
  const [notes, setNotes] = useState(
    editingWorkout?.notes || prefill?.notes || ''
  );
  const [exercises, setExercises] = useState<WorkoutExercise[]>(() => {
    const source = editingWorkout?.exercises || prefill?.exercises || [];
    if (source.length > 0) {
      return source.map((ex) => ({
        id: ex.id || generateSafeId('ex'),
        name: ex.name,
        sets: ex.sets.map((s) => ({
          id: s.id || generateSafeId('set'),
          reps: s.reps,
          weight: s.weight,
          note: s.note || '',
        })),
      }));
    }
    return initialType === 'strength'
      ? [
          {
            id: generateSafeId('ex'),
            name: '',
            sets: [{ id: generateSafeId('set'), reps: 10, weight: 0, note: '' }],
          },
        ]
      : [];
  });
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [activeAutocompleteExId, setActiveAutocompleteExId] = useState<
    string | null
  >(null);
  const [saving, setSaving] = useState(false);

  const exerciseLibrary = useMemo(
    () => buildExerciseLibrary(workouts),
    [workouts]
  );

  const typeMeta = WORKOUT_TYPE_META[type];

  const handleTypeChange = (nextType: WorkoutType) => {
    setType(nextType);
    if (!editingWorkout && !title.trim()) {
      setDuration(WORKOUT_TYPE_META[nextType].defaultDuration);
    }
    if (nextType === 'strength' && exercises.length === 0) {
      setExercises([
        {
          id: generateSafeId('ex'),
          name: '',
          sets: [{ id: generateSafeId('set'), reps: 10, weight: 0, note: '' }],
        },
      ]);
    }
  };

  const addExercise = () => {
    setExercises((prev) => [
      ...prev,
      {
        id: generateSafeId('ex'),
        name: '',
        sets: [{ id: generateSafeId('set'), reps: 10, weight: 0, note: '' }],
      },
    ]);
  };

  const removeExercise = (exId: string) => {
    setExercises((prev) => prev.filter((ex) => ex.id !== exId));
  };

  const updateExerciseName = (exId: string, name: string) => {
    setExercises((prev) =>
      prev.map((ex) => (ex.id === exId ? { ...ex, name } : ex))
    );
  };

  const addSet = (exId: string) => {
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        return {
          ...ex,
          sets: [
            ...ex.sets,
            { id: generateSafeId('set'), reps: 10, weight: 0, note: '' },
          ],
        };
      })
    );
  };

  const copyPreviousSet = (exId: string) => {
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        const last = ex.sets[ex.sets.length - 1];
        const nextSet = last
          ? {
              id: generateSafeId('set'),
              reps: last.reps,
              weight: last.weight,
              note: last.note,
            }
          : { id: generateSafeId('set'), reps: 10, weight: 0, note: '' };
        return {
          ...ex,
          sets: [...ex.sets, nextSet],
        };
      })
    );
  };

  const updateSetField = (
    exId: string,
    setId: string,
    field: 'reps' | 'weight' | 'note',
    value: string | number
  ) => {
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === setId ? { ...s, [field]: value } : s
          ),
        };
      })
    );
  };

  const removeSet = (exId: string, setId: string) => {
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        return {
          ...ex,
          sets: ex.sets.filter((s) => s.id !== setId),
        };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanTitle = title.trim() || WORKOUT_TYPE_META[type].label;
      const cleanDuration = Math.max(
        1,
        Math.min(1440, Math.round(Number(duration) || 30))
      );
      const cleanDistance = distance.trim() ? Number(distance) : null;
      const cleanCalories = calories.trim() ? Number(calories) : null;
      const cleanAvgHr = avgHeartRate.trim() ? Number(avgHeartRate) : null;
      const cleanExercises =
        type === 'strength'
          ? exercises
              .map((ex) => ({
                ...ex,
                name: ex.name.trim(),
                sets: ex.sets.filter((s) => Number(s.reps) > 0),
              }))
              .filter((ex) => ex.name.length > 0)
          : [];

      if (editingWorkout && onUpdate) {
        await onUpdate(editingWorkout.id, {
          date,
          type,
          title: cleanTitle,
          duration: cleanDuration,
          intensity,
          feeling,
          distance: cleanDistance,
          distanceUnit,
          calories: cleanCalories,
          avgHeartRate: cleanAvgHr,
          exercises: cleanExercises,
          notes: notes.trim(),
        });
      } else {
        await onCreate({
          areaId,
          date,
          type,
          title: cleanTitle,
          duration: cleanDuration,
          intensity,
          feeling,
          distance: cleanDistance,
          distanceUnit,
          calories: cleanCalories,
          avgHeartRate: cleanAvgHr,
          exercises: cleanExercises,
          notes: notes.trim(),
          templateId: prefill?.templateId ?? null,
          plannedTaskId: prefill?.plannedTaskId ?? null,
        });
      }

      if (saveAsTemplate && onSaveAsTemplate) {
        await onSaveAsTemplate({
          areaId,
          title: cleanTitle,
          type,
          duration: cleanDuration,
          intensity,
          distance: cleanDistance,
          distanceUnit,
          exercises: cleanExercises,
          notes: notes.trim(),
        });
      }

      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[92vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {editingWorkout
                ? 'Edit Workout'
                : prefill?.plannedTaskId
                ? 'Complete Planned Workout'
                : 'Log Workout'}
            </h2>
            {prefill?.plannedTaskId && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Saving will also mark today&apos;s planned workout task complete.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close workout modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-5"
        >
          {/* Type selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
              Workout Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {WORKOUT_TYPE_ORDER.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTypeChange(t)}
                  className={`min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl text-sm sm:text-xs font-medium border transition-colors ${
                    type === t
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {WORKOUT_TYPE_META[t].shortLabel}
                </button>
              ))}
            </div>
          </div>

          {/* Core details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={typeMeta.label}
                maxLength={200}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Duration (minutes)
              </label>
              <input
                type="number"
                min={1}
                max={1440}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                required
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Intensity
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['easy', 'moderate', 'hard'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setIntensity(lvl)}
                    className={`py-2 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                      intensity === lvl
                        ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* How I felt (1-5) */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
              How I felt ({feeling}/5 — {WORKOUT_FEELING_LABELS[feeling]})
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {([1, 2, 3, 4, 5] as const).map((score) => (
                <button
                  key={score}
                  type="button"
                  onClick={() => setFeeling(score)}
                  className={`py-2 px-1 rounded-lg border text-center transition-colors ${
                    feeling === score
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="text-sm font-bold tabular-nums">{score}</div>
                  <div className="text-[10px] truncate">
                    {WORKOUT_FEELING_LABELS[score]}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Optional plain metrics: distance, calories, avg heart rate */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Distance ({distanceUnit}, optional)
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                max={1000}
                value={distance}
                onChange={(e) => setDistance(e.target.value)}
                placeholder={typeMeta.supportsDistance ? '3.0' : '—'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Calories (optional)
              </label>
              <input
                type="number"
                min={0}
                max={20000}
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                placeholder="—"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Avg Heart Rate (optional)
              </label>
              <input
                type="number"
                min={25}
                max={250}
                value={avgHeartRate}
                onChange={(e) => setAvgHeartRate(e.target.value)}
                placeholder="bpm"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </div>

          {/* Strength Exercise Builder */}
          {type === 'strength' && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Exercises &amp; Sets
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Autocomplete grows automatically as you log exercises.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addExercise}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Exercise
                </button>
              </div>

              <div className="space-y-3">
                {exercises.map((ex, exIdx) => {
                  const lastPerf = ex.name.trim()
                    ? getLastExercisePerformance(
                        workouts,
                        ex.name,
                        editingWorkout?.id
                      )
                    : null;

                  const suggestions =
                    activeAutocompleteExId === ex.id
                      ? exerciseLibrary
                          .filter((item) =>
                            item
                              .toLowerCase()
                              .includes(ex.name.trim().toLowerCase())
                          )
                          .slice(0, 6)
                      : [];

                  return (
                    <div
                      key={ex.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-3"
                    >
                      <div className="flex items-start gap-2">
                        <div className="relative flex-1">
                          <input
                            type="text"
                            value={ex.name}
                            onFocus={() => setActiveAutocompleteExId(ex.id)}
                            onBlur={() =>
                              setTimeout(
                                () =>
                                  setActiveAutocompleteExId((curr) =>
                                    curr === ex.id ? null : curr
                                  ),
                                150
                              )
                            }
                            onChange={(e) =>
                              updateExerciseName(ex.id, e.target.value)
                            }
                            placeholder={`Exercise ${exIdx + 1} (e.g., Bench Press)`}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-slate-100"
                          />
                          {suggestions.length > 0 && (
                            <div className="absolute left-0 right-0 top-full mt-1 z-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 max-h-40 overflow-y-auto">
                              {suggestions.map((sug) => (
                                <button
                                  key={sug}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    updateExerciseName(ex.id, sug);
                                    setActiveAutocompleteExId(null);
                                  }}
                                  className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  {sug}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeExercise(ex.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-white dark:hover:bg-slate-900"
                          aria-label="Remove exercise"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Last-time performance hint */}
                      {lastPerf && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Last time ({formatShortDateLabel(lastPerf.date)}):{' '}
                          {lastPerf.sets
                            .map((s) => `${s.reps}×${s.weight}${weightUnit}`)
                            .join(', ')}
                        </p>
                      )}

                      {/* Sets rows */}
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-12 gap-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400 px-1">
                          <span className="col-span-1">#</span>
                          <span className="col-span-3">Reps</span>
                          <span className="col-span-3">
                            Weight ({weightUnit})
                          </span>
                          <span className="col-span-4">Note</span>
                          <span className="col-span-1" />
                        </div>

                        {ex.sets.map((s, sIdx) => (
                          <div
                            key={s.id}
                            className="grid grid-cols-12 gap-2 items-center"
                          >
                            <span className="col-span-1 text-xs font-semibold text-slate-500 tabular-nums pl-1">
                              {sIdx + 1}
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={1000}
                              value={s.reps}
                              onChange={(e) =>
                                updateSetField(
                                  ex.id,
                                  s.id,
                                  'reps',
                                  Number(e.target.value)
                                )
                              }
                              className="col-span-3 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                            />
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={5000}
                              value={s.weight}
                              onChange={(e) =>
                                updateSetField(
                                  ex.id,
                                  s.id,
                                  'weight',
                                  Number(e.target.value)
                                )
                              }
                              className="col-span-3 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                            />
                            <input
                              type="text"
                              value={s.note}
                              onChange={(e) =>
                                updateSetField(ex.id, s.id, 'note', e.target.value)
                              }
                              placeholder="Optional"
                              maxLength={120}
                              className="col-span-4 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => removeSet(ex.id, s.id)}
                              disabled={ex.sets.length <= 1}
                              className="col-span-1 p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 flex justify-center"
                              aria-label="Remove set"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => copyPreviousSet(ex.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Copy className="w-3 h-3" />
                          Copy previous set
                        </button>
                        <button
                          type="button"
                          onClick={() => addSet(ex.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                        >
                          <Plus className="w-3 h-3" />
                          Blank set
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={5000}
              placeholder="How did the session feel, route notes, form cues…"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 resize-y"
            />
          </div>

          {!editingWorkout && onSaveAsTemplate && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={saveAsTemplate}
                onChange={(e) => setSaveAsTemplate(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-orange-600 focus:ring-orange-500"
              />
              Also save this workout as a reusable template
            </label>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-60"
            >
              {saving
                ? 'Saving…'
                : editingWorkout
                ? 'Save Changes'
                : 'Save Workout'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
