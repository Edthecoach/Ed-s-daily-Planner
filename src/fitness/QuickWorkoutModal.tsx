import React, { useState } from 'react';
import { X, Zap } from 'lucide-react';
import { toLocalDateString } from '../utils/recurrence';
import {
  CreateWorkoutInput,
  FitnessDistanceUnit,
  WorkoutIntensity,
  WorkoutType,
  WORKOUT_TYPE_META,
  WORKOUT_TYPE_ORDER,
} from './types';

interface QuickWorkoutModalProps {
  areaId: string;
  distanceUnit: FitnessDistanceUnit;
  onClose: () => void;
  onSave: (input: CreateWorkoutInput) => Promise<void>;
}

const DURATION_PRESETS = [15, 20, 30, 45, 60];

export const QuickWorkoutModal: React.FC<QuickWorkoutModalProps> = ({
  areaId,
  distanceUnit,
  onClose,
  onSave,
}) => {
  const [type, setType] = useState<WorkoutType>('walk');
  const [duration, setDuration] = useState<number>(30);
  const [intensity, setIntensity] = useState<WorkoutIntensity>('moderate');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSelectType = (nextType: WorkoutType) => {
    setType(nextType);
    setDuration(WORKOUT_TYPE_META[nextType].defaultDuration);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        areaId,
        date: toLocalDateString(new Date()),
        type,
        title: title.trim() || WORKOUT_TYPE_META[type].label,
        duration: Math.max(1, Math.min(1440, Math.round(duration) || 30)),
        intensity,
        feeling: 3,
        distance: null,
        distanceUnit,
        calories: null,
        avgHeartRate: null,
        exercises: [],
        notes: '',
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Quick Log Workout
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close quick workout modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Workout type */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
              Workout Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {WORKOUT_TYPE_ORDER.map((t) => {
                const active = type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleSelectType(t)}
                    className={`min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl text-sm sm:text-xs font-medium border transition-colors ${
                      active
                        ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {WORKOUT_TYPE_META[t].shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Duration */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
              Duration (minutes)
            </label>
            <div className="flex items-center gap-2">
              <div className="flex gap-1.5 flex-wrap flex-1">
                {DURATION_PRESETS.map((min) => (
                  <button
                    key={min}
                    type="button"
                    onClick={() => setDuration(min)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold tabular-nums border transition-colors ${
                      duration === min
                        ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {min}m
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={1440}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums text-right"
                aria-label="Custom duration in minutes"
              />
            </div>
          </div>

          {/* Intensity */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
              Intensity
            </label>
            <div className="grid grid-cols-3 gap-2">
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

          {/* Optional label */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
              Title (optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={WORKOUT_TYPE_META[type].label}
              maxLength={200}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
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
              {saving ? 'Logging…' : 'Log Workout'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
