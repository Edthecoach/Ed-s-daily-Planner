import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { UserSettings } from '../types/planner';
import { computeWeeklyWorkoutSummaries } from './fitnessStats';
import { FitnessProgressRing } from './FitnessCharts';
import {
  createDefaultWeeklyPlanDays,
  CreateWorkoutTemplateInput,
  FitnessDayPlan,
  FitnessSettingsPatch,
  FitnessWeeklyPlan,
  STARTER_WORKOUT_TEMPLATES,
  WEEKDAY_ORDER_MON_FIRST,
  Workout,
  WorkoutIntensity,
  WorkoutTemplate,
  WorkoutType,
  WORKOUT_TYPE_META,
  WORKOUT_TYPE_ORDER,
} from './types';

interface FitnessPlanTabProps {
  areaId: string;
  todayYMD: string;
  workouts: Workout[];
  templates: WorkoutTemplate[];
  weeklyPlan: FitnessWeeklyPlan | null;
  userSettings: UserSettings;
  onSaveWeeklyPlan: (days: FitnessDayPlan[]) => Promise<void>;
  onSyncPlanToTasks: (days: FitnessDayPlan[]) => Promise<void>;
  onUpdateFitnessSettings: (patch: FitnessSettingsPatch) => Promise<void>;
  onCreateTemplate: (input: CreateWorkoutTemplateInput) => Promise<void>;
  onDeleteTemplate: (templateId: string) => Promise<void>;
  onSeedStarterTemplates: () => Promise<void>;
  onStartFromTemplate: (template: WorkoutTemplate) => void;
}

export const FitnessPlanTab: React.FC<FitnessPlanTabProps> = ({
  areaId,
  todayYMD,
  workouts,
  templates,
  weeklyPlan,
  userSettings,
  onSaveWeeklyPlan,
  onSyncPlanToTasks,
  onUpdateFitnessSettings,
  onCreateTemplate,
  onDeleteTemplate,
  onSeedStarterTemplates,
  onStartFromTemplate,
}) => {
  const distanceUnit = userSettings.fitnessDistanceUnit;

  const [days, setDays] = useState<FitnessDayPlan[]>(() =>
    weeklyPlan?.days?.length
      ? weeklyPlan.days
      : createDefaultWeeklyPlanDays(distanceUnit)
  );
  const [planDirty, setPlanDirty] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [syncingTasks, setSyncingTasks] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Weekly goals inline editor
  const [workoutsGoal, setWorkoutsGoal] = useState(
    userSettings.fitnessWeeklyWorkoutsGoal
  );
  const [minutesGoal, setMinutesGoal] = useState(
    userSettings.fitnessWeeklyMinutesGoal
  );
  const [distanceGoal, setDistanceGoal] = useState(
    userSettings.fitnessWeeklyDistanceGoal
  );
  const [savingGoals, setSavingGoals] = useState(false);

  // Quick add template form
  const [showAddTemplate, setShowAddTemplate] = useState(false);
  const [tplTitle, setTplTitle] = useState('');
  const [tplType, setTplType] = useState<WorkoutType>('strength');
  const [tplDuration, setTplDuration] = useState(40);
  const [tplIntensity, setTplIntensity] = useState<WorkoutIntensity>('moderate');
  const [tplDistance, setTplDistance] = useState('');

  useEffect(() => {
    if (weeklyPlan?.days?.length && !planDirty) {
      setDays(weeklyPlan.days);
    }
  }, [weeklyPlan, planDirty]);

  useEffect(() => {
    setWorkoutsGoal(userSettings.fitnessWeeklyWorkoutsGoal);
    setMinutesGoal(userSettings.fitnessWeeklyMinutesGoal);
    setDistanceGoal(userSettings.fitnessWeeklyDistanceGoal);
  }, [
    userSettings.fitnessWeeklyWorkoutsGoal,
    userSettings.fitnessWeeklyMinutesGoal,
    userSettings.fitnessWeeklyDistanceGoal,
  ]);

  const currentWeek = useMemo(() => {
    const list = computeWeeklyWorkoutSummaries(
      workouts,
      todayYMD,
      1,
      distanceUnit,
      userSettings.fitnessWeeklyWorkoutsGoal
    );
    return (
      list[0] || {
        workoutCount: 0,
        activeMinutes: 0,
        totalDistance: 0,
        goalMet: false,
      }
    );
  }, [workouts, todayYMD, distanceUnit, userSettings.fitnessWeeklyWorkoutsGoal]);

  const updateDay = (dayOfWeek: number, patch: Partial<FitnessDayPlan>) => {
    setDays((prev) =>
      prev.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, ...patch } : d))
    );
    setPlanDirty(true);
  };

  const handleSelectTemplateForDay = (dayOfWeek: number, templateId: string) => {
    if (!templateId) {
      updateDay(dayOfWeek, { templateId: null });
      return;
    }
    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) return;
    updateDay(dayOfWeek, {
      mode: 'workout',
      templateId: tpl.id,
      workoutType: tpl.type,
      title: tpl.title,
      duration: tpl.duration,
      intensity: tpl.intensity,
      distance: tpl.distance,
      distanceUnit: tpl.distanceUnit,
    });
  };

  const handleSaveAndSync = async (syncTasks: boolean) => {
    setSavingPlan(true);
    if (syncTasks) setSyncingTasks(true);
    setStatusMessage(null);
    try {
      await onSaveWeeklyPlan(days);
      setPlanDirty(false);
      if (syncTasks) {
        await onSyncPlanToTasks(days);
        setStatusMessage(
          'Weekly plan saved and synced to recurring Fitness tasks (shown in Today).'
        );
      } else {
        setStatusMessage('Weekly schedule saved.');
      }
    } finally {
      setSavingPlan(false);
      setSyncingTasks(false);
    }
  };

  const handleSaveGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGoals(true);
    try {
      await onUpdateFitnessSettings({
        fitnessWeeklyWorkoutsGoal: workoutsGoal,
        fitnessWeeklyMinutesGoal: minutesGoal,
        fitnessWeeklyDistanceGoal: distanceGoal,
      });
      setStatusMessage('Weekly goals updated.');
    } finally {
      setSavingGoals(false);
    }
  };

  const handleAddTemplateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplTitle.trim()) return;
    await onCreateTemplate({
      areaId,
      title: tplTitle.trim(),
      type: tplType,
      duration: tplDuration,
      intensity: tplIntensity,
      distance: tplDistance.trim() ? Number(tplDistance) : null,
      distanceUnit,
      exercises: [],
      notes: '',
    });
    setTplTitle('');
    setTplDistance('');
    setShowAddTemplate(false);
  };

  const plannedWorkoutDays = days.filter((d) => d.mode === 'workout').length;

  return (
    <div className="space-y-6">
      {statusMessage && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-emerald-700 dark:text-emerald-400 hover:underline ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Weekly Goals & Progress Rings */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              This Week&apos;s Goals
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Monday through Sunday progress rings
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <FitnessProgressRing
            value={currentWeek.workoutCount}
            target={userSettings.fitnessWeeklyWorkoutsGoal}
            label="Workouts"
            valueLabel={`${currentWeek.workoutCount} / ${userSettings.fitnessWeeklyWorkoutsGoal}`}
            targetLabel={`${userSettings.fitnessWeeklyWorkoutsGoal} per week`}
            color="#ea580c"
          />
          <FitnessProgressRing
            value={currentWeek.activeMinutes}
            target={userSettings.fitnessWeeklyMinutesGoal}
            label="Active Minutes"
            valueLabel={`${currentWeek.activeMinutes} min`}
            targetLabel={`${userSettings.fitnessWeeklyMinutesGoal} min`}
            color="#0284c7"
          />
          <FitnessProgressRing
            value={currentWeek.totalDistance}
            target={Math.max(0.1, userSettings.fitnessWeeklyDistanceGoal)}
            label="Distance"
            valueLabel={`${currentWeek.totalDistance} ${distanceUnit}`}
            targetLabel={
              userSettings.fitnessWeeklyDistanceGoal > 0
                ? `${userSettings.fitnessWeeklyDistanceGoal} ${distanceUnit}`
                : 'No target'
            }
            color="#059669"
          />
        </div>

        <form
          onSubmit={handleSaveGoals}
          className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-end gap-3"
        >
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Workouts / week
            </label>
            <input
              type="number"
              min={1}
              max={14}
              value={workoutsGoal}
              onChange={(e) => setWorkoutsGoal(Number(e.target.value))}
              className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Active min / week
            </label>
            <input
              type="number"
              min={10}
              max={3000}
              step={10}
              value={minutesGoal}
              onChange={(e) => setMinutesGoal(Number(e.target.value))}
              className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Target distance ({distanceUnit})
            </label>
            <input
              type="number"
              min={0}
              max={500}
              step={0.5}
              value={distanceGoal}
              onChange={(e) => setDistanceGoal(Number(e.target.value))}
              className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>
          <button
            type="submit"
            disabled={savingGoals}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50"
          >
            {savingGoals ? 'Saving…' : 'Update Goals'}
          </button>
        </form>
      </div>

      {/* Weekly Schedule Builder */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              Weekly Workout Schedule
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {plannedWorkoutDays} workout day{plannedWorkoutDays === 1 ? '' : 's'} ·{' '}
              {7 - plannedWorkoutDays} rest day{7 - plannedWorkoutDays === 1 ? '' : 's'}. Syncing creates recurring Fitness tasks that appear in Today.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSaveAndSync(false)}
              disabled={savingPlan || !planDirty}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <Check className="w-3.5 h-3.5" />
              Save Plan
            </button>
            <button
              type="button"
              onClick={() => handleSaveAndSync(true)}
              disabled={savingPlan || syncingTasks}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingTasks ? 'animate-spin' : ''}`}
              />
              {syncingTasks ? 'Syncing…' : 'Save & Sync Recurring Tasks'}
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {WEEKDAY_ORDER_MON_FIRST.map(({ dayOfWeek, label }) => {
            const day =
              days.find((d) => d.dayOfWeek === dayOfWeek) ||
              createDefaultWeeklyPlanDays(distanceUnit)[0];

            return (
              <div
                key={dayOfWeek}
                className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center gap-3"
              >
                <div className="w-28 shrink-0 flex items-center justify-between lg:block">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {label}
                  </span>
                </div>

                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60 shrink-0 self-start lg:self-auto">
                  <button
                    type="button"
                    onClick={() => updateDay(dayOfWeek, { mode: 'rest' })}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      day.mode === 'rest'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Rest
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateDay(dayOfWeek, {
                        mode: 'workout',
                        title:
                          day.title || WORKOUT_TYPE_META[day.workoutType].label,
                      })
                    }
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      day.mode === 'workout'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Workout
                  </button>
                </div>

                {day.mode === 'rest' ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    Scheduled rest &amp; recovery day
                  </p>
                ) : (
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <select
                      value={day.templateId || ''}
                      onChange={(e) =>
                        handleSelectTemplateForDay(dayOfWeek, e.target.value)
                      }
                      className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
                      aria-label={`${label} template`}
                    >
                      <option value="">Custom workout…</option>
                      {templates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.title}
                        </option>
                      ))}
                    </select>

                    <select
                      value={day.workoutType}
                      onChange={(e) => {
                        const nextType = e.target.value as WorkoutType;
                        updateDay(dayOfWeek, {
                          templateId: null,
                          workoutType: nextType,
                          title:
                            !day.title ||
                            day.title ===
                              WORKOUT_TYPE_META[day.workoutType].label
                              ? WORKOUT_TYPE_META[nextType].label
                              : day.title,
                        });
                      }}
                      className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
                      aria-label={`${label} workout type`}
                    >
                      {WORKOUT_TYPE_ORDER.map((t) => (
                        <option key={t} value={t}>
                          {WORKOUT_TYPE_META[t].label}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={day.title}
                      onChange={(e) =>
                        updateDay(dayOfWeek, { title: e.target.value })
                      }
                      placeholder="Session title"
                      className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                    />

                    <div className="sm:col-span-2 flex items-center gap-1">
                      <input
                        type="number"
                        min={5}
                        max={600}
                        value={day.duration}
                        onChange={(e) =>
                          updateDay(dayOfWeek, {
                            duration: Number(e.target.value) || 30,
                          })
                        }
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums text-right"
                      />
                      <span className="text-[11px] text-slate-400">min</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Workout Templates Manager */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Workout Templates
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Save routines like Upper body or Morning 3-mile walk to start quickly or assign to your weekly plan.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {templates.length === 0 && (
              <button
                type="button"
                onClick={onSeedStarterTemplates}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                Add Starter Templates ({STARTER_WORKOUT_TEMPLATES.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddTemplate((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-white"
            >
              <Plus className="w-3.5 h-3.5" />
              New Template
            </button>
          </div>
        </div>

        {showAddTemplate && (
          <form
            onSubmit={handleAddTemplateSubmit}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Template Name
              </label>
              <input
                type="text"
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
                placeholder="e.g., Morning 3-mile walk"
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Type
              </label>
              <select
                value={tplType}
                onChange={(e) => setTplType(e.target.value as WorkoutType)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              >
                {WORKOUT_TYPE_ORDER.map((t) => (
                  <option key={t} value={t}>
                    {WORKOUT_TYPE_META[t].shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Minutes
              </label>
              <input
                type="number"
                min={5}
                max={600}
                value={tplDuration}
                onChange={(e) => setTplDuration(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Distance ({distanceUnit})
              </label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={tplDistance}
                onChange={(e) => setTplDistance(e.target.value)}
                placeholder="Optional"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div className="sm:col-span-2 flex gap-1.5">
              <button
                type="submit"
                className="flex-1 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setShowAddTemplate(false)}
                className="px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {templates.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            No templates yet. Add starter templates or save any logged workout as a template.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {tpl.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {WORKOUT_TYPE_META[tpl.type].shortLabel} · {tpl.duration} min ·{' '}
                    <span className="capitalize">{tpl.intensity}</span>
                    {tpl.distance ? ` · ${tpl.distance} ${tpl.distanceUnit}` : ''}
                    {tpl.exercises.length > 0
                      ? ` · ${tpl.exercises.length} exercises`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartFromTemplate(tpl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Play className="w-3 h-3" />
                    Start
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteTemplate(tpl.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label={`Delete template ${tpl.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
