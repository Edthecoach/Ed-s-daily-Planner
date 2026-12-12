import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Dumbbell,
  Edit3,
  Flame,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { Area } from '../types/planner';
import {
  CreateFitnessGoalInput,
  CreateFitnessLogInput,
  FITNESS_CATEGORIES,
  FITNESS_INTENSITIES,
  FitnessCategory,
  FitnessExercise,
  FitnessGoal,
  FitnessGoalUnit,
  FitnessIntensity,
  FitnessLog,
  UpdateFitnessGoalInput,
  UpdateFitnessLogInput,
  addDaysYMD,
  getMondayOfWeek,
} from '../types/modules';
import { formatReadableDate } from '../utils/plannerUtils';

interface FitnessModuleProps {
  area: Area;
  todayStr: string;
  logs: FitnessLog[];
  goals: FitnessGoal[];
  onCreateLog: (input: CreateFitnessLogInput) => Promise<void>;
  onUpdateLog: (logId: string, input: UpdateFitnessLogInput) => Promise<void>;
  onDeleteLog: (logId: string) => Promise<void>;
  onCreateGoal: (input: CreateFitnessGoalInput) => Promise<void>;
  onUpdateGoal: (
    goalId: string,
    input: UpdateFitnessGoalInput
  ) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
}

const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function computeStreakDays(logs: FitnessLog[], todayStr: string): number {
  const uniqueDates = new Set(logs.map((l) => l.logDate));
  if (uniqueDates.size === 0) return 0;

  let cursor = todayStr;
  if (!uniqueDates.has(cursor)) {
    const yesterday = addDaysYMD(todayStr, -1);
    if (!uniqueDates.has(yesterday)) return 0;
    cursor = yesterday;
  }

  let streak = 0;
  while (uniqueDates.has(cursor) && streak < 365) {
    streak += 1;
    cursor = addDaysYMD(cursor, -1);
  }
  return streak;
}

export const FitnessModule: React.FC<FitnessModuleProps> = ({
  area,
  todayStr,
  logs,
  goals,
  onCreateLog,
  onUpdateLog,
  onDeleteLog,
  onCreateGoal,
  onUpdateGoal,
  onDeleteGoal,
}) => {
  const areaLogs = useMemo(
    () => logs.filter((l) => l.areaId === area.id),
    [logs, area.id]
  );

  const areaGoals = useMemo(
    () => goals.filter((g) => g.areaId === area.id),
    [goals, area.id]
  );

  const weekStart = useMemo(() => getMondayOfWeek(todayStr), [todayStr]);
  const weekEnd = useMemo(() => addDaysYMD(weekStart, 6), [weekStart]);

  const weekLogs = useMemo(
    () =>
      areaLogs.filter((l) => l.logDate >= weekStart && l.logDate <= weekEnd),
    [areaLogs, weekStart, weekEnd]
  );

  const weekMinutes = useMemo(
    () => weekLogs.reduce((sum, l) => sum + l.durationMinutes, 0),
    [weekLogs]
  );

  const streakDays = useMemo(
    () => computeStreakDays(areaLogs, todayStr),
    [areaLogs, todayStr]
  );

  const weekStrip = useMemo(() => {
    return Array.from({ length: 7 }, (_, idx) => {
      const dateStr = addDaysYMD(weekStart, idx);
      const dayLogs = weekLogs.filter((l) => l.logDate === dateStr);
      const minutes = dayLogs.reduce((sum, l) => sum + l.durationMinutes, 0);
      return {
        letter: WEEKDAY_LETTERS[idx],
        dateStr,
        isToday: dateStr === todayStr,
        count: dayLogs.length,
        minutes,
      };
    });
  }, [weekStart, weekLogs, todayStr]);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<FitnessCategory | 'all'>(
    'all'
  );
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(
    null
  );

  // Workout Log Form State
  const [showLogForm, setShowLogForm] = useState(false);
  const [editingLog, setEditingLog] = useState<FitnessLog | null>(null);
  const [logDate, setLogDate] = useState(todayStr);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<FitnessCategory>('strength');
  const [durationMinutes, setDurationMinutes] = useState('45');
  const [intensity, setIntensity] = useState<FitnessIntensity>('moderate');
  const [exercises, setExercises] = useState<FitnessExercise[]>([]);
  const [notes, setNotes] = useState('');
  const [savingLog, setSavingLog] = useState(false);

  // Goal Form State
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('4');
  const [goalUnit, setGoalUnit] = useState<FitnessGoalUnit>('workouts');
  const [savingGoal, setSavingGoal] = useState(false);

  const openCreateLog = () => {
    setEditingLog(null);
    setLogDate(todayStr);
    setTitle('');
    setCategory('strength');
    setDurationMinutes('45');
    setIntensity('moderate');
    setExercises([]);
    setNotes('');
    setShowLogForm(true);
  };

  const openEditLog = (log: FitnessLog) => {
    setEditingLog(log);
    setLogDate(log.logDate);
    setTitle(log.title);
    setCategory(log.category);
    setDurationMinutes(String(log.durationMinutes));
    setIntensity(log.intensity);
    setExercises(log.exercises);
    setNotes(log.notes);
    setShowLogForm(true);
  };

  const handleAddExerciseRow = () => {
    setExercises((prev) => [
      ...prev,
      {
        id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        sets: '3',
        reps: '10',
        weight: '',
      },
    ]);
  };

  const handleUpdateExerciseRow = (
    id: string,
    field: keyof FitnessExercise,
    value: string
  ) => {
    setExercises((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveExerciseRow = (id: string) => {
    setExercises((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const cleanExercises = exercises.filter((ex) => ex.name.trim().length > 0);
    const parsedDuration = Math.max(0, Number(durationMinutes) || 0);

    setSavingLog(true);
    try {
      if (editingLog) {
        await onUpdateLog(editingLog.id, {
          logDate,
          category,
          title: cleanTitle,
          durationMinutes: parsedDuration,
          intensity,
          exercises: cleanExercises,
          notes,
        });
      } else {
        await onCreateLog({
          areaId: area.id,
          logDate,
          category,
          title: cleanTitle,
          durationMinutes: parsedDuration,
          intensity,
          exercises: cleanExercises,
          notes,
        });
      }
      setShowLogForm(false);
      setEditingLog(null);
    } finally {
      setSavingLog(false);
    }
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = goalTitle.trim();
    if (!cleanTitle) return;

    setSavingGoal(true);
    try {
      await onCreateGoal({
        areaId: area.id,
        title: cleanTitle,
        targetPerWeek: Math.max(1, Number(goalTarget) || 1),
        unit: goalUnit,
      });
      setGoalTitle('');
      setGoalTarget('4');
      setGoalUnit('workouts');
      setShowGoalForm(false);
    } finally {
      setSavingGoal(false);
    }
  };

  const filteredLogs = useMemo(() => {
    if (categoryFilter === 'all') return areaLogs;
    return areaLogs.filter((l) => l.category === categoryFilter);
  }, [areaLogs, categoryFilter]);

  return (
    <div className="space-y-5">
      {/* Weekly Stats & Log CTA */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center flex-wrap gap-x-6 gap-y-2">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Workouts this week
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {weekLogs.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Active minutes
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {weekMinutes}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-amber-500" />
                Streak
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {streakDays}{' '}
                <span className="text-xs font-normal text-slate-400">
                  {streakDays === 1 ? 'day' : 'days'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={openCreateLog}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Dumbbell className="w-4 h-4" />
            Log Workout
          </button>
        </div>

        {/* 7-Day Consistency Strip (Mon–Sun) */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-7 gap-2">
            {weekStrip.map((day) => (
              <div
                key={day.dateStr}
                className={`rounded-xl py-2 px-1 text-center border transition-colors ${
                  day.count > 0
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30'
                    : day.isToday
                    ? 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50'
                    : 'border-slate-100 dark:border-slate-800/80'
                }`}
              >
                <div
                  className={`text-[11px] font-semibold ${
                    day.isToday
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {day.letter}
                </div>
                <div className="mt-1 flex items-center justify-center h-5">
                  {day.count > 0 ? (
                    <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                      <Check className="w-3 h-3" />
                    </span>
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700" />
                  )}
                </div>
                <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                  {day.minutes > 0 ? `${day.minutes}m` : '—'}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Log / Edit Workout Form */}
      {showLogForm && (
        <form
          onSubmit={handleSaveLog}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingLog ? 'Edit Workout' : 'Log Workout'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowLogForm(false);
                setEditingLog(null);
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Workout Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Full Body Strength, 3-Mile Run, Morning Mobility"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Date
              </label>
              <input
                type="date"
                required
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as FitnessCategory)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                {FITNESS_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Duration (minutes)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Intensity
              </label>
              <select
                value={intensity}
                onChange={(e) =>
                  setIntensity(e.target.value as FitnessIntensity)
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                {FITNESS_INTENSITIES.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Structured Exercises (Optional) */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Exercises (optional)
              </label>
              <button
                type="button"
                onClick={handleAddExerciseRow}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Exercise
              </button>
            </div>

            {exercises.length > 0 && (
              <div className="space-y-2">
                {exercises.map((ex) => (
                  <div
                    key={ex.id}
                    className="grid grid-cols-12 gap-2 items-center"
                  >
                    <input
                      type="text"
                      value={ex.name}
                      onChange={(e) =>
                        handleUpdateExerciseRow(ex.id, 'name', e.target.value)
                      }
                      placeholder="Exercise (e.g., Bench Press)"
                      className="col-span-5 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={ex.sets}
                      onChange={(e) =>
                        handleUpdateExerciseRow(ex.id, 'sets', e.target.value)
                      }
                      placeholder="Sets"
                      className="col-span-2 min-h-[38px] px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                    <input
                      type="text"
                      value={ex.reps}
                      onChange={(e) =>
                        handleUpdateExerciseRow(ex.id, 'reps', e.target.value)
                      }
                      placeholder="Reps"
                      className="col-span-2 min-h-[38px] px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                    <input
                      type="text"
                      value={ex.weight}
                      onChange={(e) =>
                        handleUpdateExerciseRow(ex.id, 'weight', e.target.value)
                      }
                      placeholder="Wt"
                      className="col-span-2 min-h-[38px] px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveExerciseRow(ex.id)}
                      aria-label="Remove exercise"
                      className="col-span-1 flex items-center justify-center text-slate-400 hover:text-rose-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="How did you feel? Pace, PRs, recovery notes..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowLogForm(false);
                setEditingLog(null);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingLog || !title.trim()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
            >
              {editingLog ? 'Save Changes' : 'Save Workout'}
            </button>
          </div>
        </form>
      )}

      {/* Weekly Fitness Goals */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-slate-400" />
            Weekly Fitness Targets
          </h2>
          <button
            type="button"
            onClick={() => setShowGoalForm((prev) => !prev)}
            className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Target
          </button>
        </div>

        {showGoalForm && (
          <form
            onSubmit={handleSaveGoal}
            className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5"
          >
            <div className="flex-1">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Target Name
              </label>
              <input
                type="text"
                required
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder="e.g., 4 workouts per week or 150 active minutes"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="w-24">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Weekly Goal
              </label>
              <input
                type="number"
                min={1}
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div className="w-32">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Unit
              </label>
              <select
                value={goalUnit}
                onChange={(e) => setGoalUnit(e.target.value as FitnessGoalUnit)}
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="workouts">Workouts</option>
                <option value="minutes">Minutes</option>
                <option value="sessions">Sessions</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={savingGoal || !goalTitle.trim()}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
            >
              Save
            </button>
          </form>
        )}

        {areaGoals.length === 0 ? (
          <div className="px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
            No weekly targets set yet. Add a target like &ldquo;4 workouts per week&rdquo; or &ldquo;150 active minutes&rdquo; to track automatically from your logs.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {areaGoals.map((goal) => {
              const current =
                goal.unit === 'minutes' ? weekMinutes : weekLogs.length;
              const pct = Math.min(
                100,
                Math.round((current / Math.max(1, goal.targetPerWeek)) * 100)
              );
              return (
                <div key={goal.id} className="px-5 py-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        className={`text-sm font-medium ${
                          goal.active
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'text-slate-400 line-through'
                        }`}
                      >
                        {goal.title}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 ml-2 tabular-nums">
                        {current} / {goal.targetPerWeek} {goal.unit} ({pct}%)
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateGoal(goal.id, { active: !goal.active })
                        }
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                      >
                        {goal.active ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteGoal(goal.id)}
                        aria-label={`Delete goal ${goal.title}`}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {goal.active && (
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: pct >= 100 ? '#16a34a' : area.color,
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Workout Log History */}
      <section className="space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              categoryFilter === 'all'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            All ({areaLogs.length})
          </button>
          {FITNESS_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {filteredLogs.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-8 text-center">
            <Activity className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {areaLogs.length === 0
                ? 'No workouts logged yet'
                : 'No workouts in this category'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Log strength sessions, runs, walks, or mobility work to build your weekly streak.
            </p>
            {areaLogs.length === 0 && (
              <button
                type="button"
                onClick={openCreateLog}
                className="mt-4 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
              >
                Log First Workout
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {filteredLogs.map((log) => {
              const isExpanded = expandedLogId === log.id;
              const hasDetails =
                log.exercises.length > 0 || log.notes.trim().length > 0;
              const catLabel =
                FITNESS_CATEGORIES.find((c) => c.id === log.category)?.label ||
                log.category;

              return (
                <article key={log.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        hasDetails &&
                        setExpandedLogId(isExpanded ? null : log.id)
                      }
                      className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                    >
                      <span className="mt-1 text-slate-400 shrink-0 w-4">
                        {hasDetails ? (
                          isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )
                        ) : (
                          <span className="inline-block w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600 ml-1" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {log.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {formatReadableDate(log.logDate, todayStr)} ·{' '}
                          {catLabel} · {log.durationMinutes} min ·{' '}
                          <span className="capitalize">{log.intensity}</span>
                          {log.exercises.length > 0 &&
                            ` · ${log.exercises.length} exercises`}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditLog(log)}
                        aria-label={`Edit ${log.title}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      {confirmDeleteLogId === log.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteLogId(null);
                              void onDeleteLog(log.id);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLogId(null)}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteLogId(log.id)}
                          aria-label={`Delete ${log.title}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && hasDetails && (
                    <div className="mt-3 pt-3 pl-6 border-t border-slate-100 dark:border-slate-800 space-y-3">
                      {log.exercises.length > 0 && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead>
                              <tr className="text-slate-400 border-b border-slate-100 dark:border-slate-800">
                                <th className="py-1.5 font-medium">Exercise</th>
                                <th className="py-1.5 font-medium text-right">
                                  Sets
                                </th>
                                <th className="py-1.5 font-medium text-right">
                                  Reps
                                </th>
                                <th className="py-1.5 font-medium text-right">
                                  Weight
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                              {log.exercises.map((ex) => (
                                <tr key={ex.id}>
                                  <td className="py-1.5 text-slate-800 dark:text-slate-200 font-medium">
                                    {ex.name}
                                  </td>
                                  <td className="py-1.5 text-right text-slate-600 dark:text-slate-300 tabular-nums">
                                    {ex.sets || '—'}
                                  </td>
                                  <td className="py-1.5 text-right text-slate-600 dark:text-slate-300 tabular-nums">
                                    {ex.reps || '—'}
                                  </td>
                                  <td className="py-1.5 text-right text-slate-600 dark:text-slate-300 tabular-nums">
                                    {ex.weight || '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {log.notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {log.notes}
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
