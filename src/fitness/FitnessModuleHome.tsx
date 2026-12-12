import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookmarkPlus,
  CalendarClock,
  CheckSquare,
  Edit3,
  Flame,
  Info,
  Play,
  Plus,
  Scale,
  Search,
  Trash2,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { Area, Task, UserSettings } from '../types/planner';
import { TaskRowItem } from '../components/TaskRowItem';
import { AreaIcon } from '../components/AreaIcon';
import {
  calculateFitnessWeekStreak,
  checkConsecutiveHardWorkouts,
  computePaceMinutesPerUnit,
  computeStrengthPersonalRecords,
  computeWeeklyWorkoutSummaries,
  convertDistance,
  formatDistance,
  formatPace,
  formatShortDateLabel,
} from './fitnessStats';
import { ExerciseDetailView } from './ExerciseDetailView';
import { FitnessPlanTab } from './FitnessPlanTab';
import { FitnessProgressTab } from './FitnessProgressTab';
import { MeasurementModal } from './MeasurementModal';
import {
  BodyMeasurement,
  CreateMeasurementInput,
  CreateWorkoutTemplateInput,
  FitnessDayPlan,
  FitnessSettingsPatch,
  FitnessTab,
  FitnessWeeklyPlan,
  Workout,
  WorkoutPrefillDraft,
  WorkoutTemplate,
  WorkoutType,
  WORKOUT_FEELING_LABELS,
  WORKOUT_TYPE_META,
  WORKOUT_TYPE_ORDER,
} from './types';

interface FitnessModuleHomeProps {
  area: Area;
  areasMap: Map<string, Area>;
  activeAreas: Area[];
  tasks: Task[];
  allTasks: Task[];
  todayStr: string;
  userSettings: UserSettings;
  workouts: Workout[];
  templates: WorkoutTemplate[];
  measurements: BodyMeasurement[];
  weeklyPlan: FitnessWeeklyPlan | null;
  initialTab?: FitnessTab;
  onTabConsumed?: () => void;
  onOpenQuickLog: () => void;
  onOpenWorkoutForm: (opts?: {
    editingWorkout?: Workout | null;
    prefill?: WorkoutPrefillDraft | null;
  }) => void;
  onDeleteWorkout: (workoutId: string) => Promise<void>;
  onCreateTemplate: (input: CreateWorkoutTemplateInput) => Promise<void>;
  onDeleteTemplate: (templateId: string) => Promise<void>;
  onSeedStarterTemplates: () => Promise<void>;
  onCreateMeasurement: (input: CreateMeasurementInput) => Promise<void>;
  onDeleteMeasurement: (measurementId: string) => Promise<void>;
  onSaveWeeklyPlan: (days: FitnessDayPlan[]) => Promise<void>;
  onSyncPlanToTasks: (days: FitnessDayPlan[]) => Promise<void>;
  onUpdateFitnessSettings: (patch: FitnessSettingsPatch) => Promise<void>;
  onCreateTask: (title: string, areaId: string, dueDate: string | null) => Promise<void>;
  onToggleTaskStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onQuickAssignTask: (
    taskId: string,
    areaId: string | null,
    dueDate: string | null
  ) => void;
  onToggleStarTask: (task: Task) => void;
  canStarMore: boolean;
}

export const FitnessModuleHome: React.FC<FitnessModuleHomeProps> = ({
  area,
  areasMap,
  activeAreas,
  tasks,
  allTasks,
  todayStr,
  userSettings,
  workouts,
  templates,
  measurements,
  weeklyPlan,
  initialTab,
  onTabConsumed,
  onOpenQuickLog,
  onOpenWorkoutForm,
  onDeleteWorkout,
  onCreateTemplate,
  onDeleteTemplate,
  onSeedStarterTemplates,
  onCreateMeasurement,
  onDeleteMeasurement,
  onSaveWeeklyPlan,
  onSyncPlanToTasks,
  onUpdateFitnessSettings,
  onCreateTask,
  onToggleTaskStatus,
  onSelectTask,
  onQuickAssignTask,
  onToggleStarTask,
  canStarMore,
}) => {
  const [activeTab, setActiveTab] = useState<FitnessTab>(initialTab || 'log');
  const [selectedExerciseName, setSelectedExerciseName] = useState<
    string | null
  >(null);
  const [measurementModalOpen, setMeasurementModalOpen] = useState(false);

  // Log tab filters
  const [typeFilter, setTypeFilter] = useState<WorkoutType | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [savedTemplateNotice, setSavedTemplateNotice] = useState<string | null>(
    null
  );

  // Tasks tab state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDate, setNewTaskDate] = useState('');
  const [showCompletedTasks, setShowCompletedTasks] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      setSelectedExerciseName(null);
      onTabConsumed?.();
    }
  }, [initialTab, onTabConsumed]);

  const distanceUnit = userSettings.fitnessDistanceUnit;
  const weightUnit = userSettings.fitnessWeightUnit;

  const areaWorkouts = useMemo(
    () => workouts.filter((w) => w.areaId === area.id),
    [workouts, area.id]
  );

  const areaTemplates = useMemo(
    () => templates.filter((t) => t.areaId === area.id),
    [templates, area.id]
  );

  const areaMeasurements = useMemo(
    () => measurements.filter((m) => m.areaId === area.id),
    [measurements, area.id]
  );

  const currentWeek = useMemo(() => {
    const list = computeWeeklyWorkoutSummaries(
      areaWorkouts,
      todayStr,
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
  }, [
    areaWorkouts,
    todayStr,
    distanceUnit,
    userSettings.fitnessWeeklyWorkoutsGoal,
  ]);

  const weekStreak = useMemo(
    () =>
      calculateFitnessWeekStreak(
        areaWorkouts,
        todayStr,
        userSettings.fitnessWeeklyWorkoutsGoal
      ),
    [areaWorkouts, todayStr, userSettings.fitnessWeeklyWorkoutsGoal]
  );

  const hardStreakNote = useMemo(
    () => checkConsecutiveHardWorkouts(areaWorkouts, todayStr, 3),
    [areaWorkouts, todayStr]
  );

  const prData = useMemo(
    () => computeStrengthPersonalRecords(areaWorkouts, todayStr),
    [areaWorkouts, todayStr]
  );

  const filteredWorkouts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return areaWorkouts.filter((w) => {
      if (typeFilter !== 'all' && w.type !== typeFilter) return false;
      if (!q) return true;
      return (
        w.title.toLowerCase().includes(q) ||
        w.notes.toLowerCase().includes(q) ||
        w.exercises.some((ex) => ex.name.toLowerCase().includes(q))
      );
    });
  }, [areaWorkouts, typeFilter, searchQuery]);

  // Tasks tab filtered items
  const areaTopTasks = useMemo(
    () => tasks.filter((t) => t.areaId === area.id && t.parentId === null),
    [tasks, area.id]
  );
  const openTasks = useMemo(
    () => areaTopTasks.filter((t) => t.status === 'open'),
    [areaTopTasks]
  );
  const completedTasks = useMemo(
    () => areaTopTasks.filter((t) => t.status === 'done'),
    [areaTopTasks]
  );

  const handleStartFromTemplate = (tpl: WorkoutTemplate) => {
    onOpenWorkoutForm({
      prefill: {
        date: todayStr,
        type: tpl.type,
        title: tpl.title,
        duration: tpl.duration,
        intensity: tpl.intensity,
        distance: tpl.distance,
        distanceUnit: tpl.distanceUnit,
        exercises: tpl.exercises,
        notes: tpl.notes,
        templateId: tpl.id,
      },
    });
  };

  const handleSaveWorkoutAsTemplate = async (w: Workout) => {
    await onCreateTemplate({
      areaId: area.id,
      title: w.title,
      type: w.type,
      duration: w.duration,
      intensity: w.intensity,
      distance: w.distance,
      distanceUnit: w.distanceUnit,
      exercises: w.exercises,
      notes: w.notes,
    });
    setSavedTemplateNotice(`Saved "${w.title}" as a workout template.`);
    setTimeout(() => setSavedTemplateNotice(null), 3500);
  };

  const handleAddTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await onCreateTask(newTaskTitle.trim(), area.id, newTaskDate || null);
    setNewTaskTitle('');
    setNewTaskDate('');
  };

  if (selectedExerciseName) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <ExerciseDetailView
          exerciseName={selectedExerciseName}
          workouts={areaWorkouts}
          weightUnit={weightUnit}
          onBack={() => setSelectedExerciseName(null)}
        />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white"
            style={{ backgroundColor: area.color }}
          >
            <AreaIcon name={area.icon} className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {area.name}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              This week: {currentWeek.workoutCount}/
              {userSettings.fitnessWeeklyWorkoutsGoal} workouts ·{' '}
              {currentWeek.activeMinutes} min
              {weekStreak.currentStreak > 0 && (
                <span className="inline-flex items-center gap-1 ml-2 text-orange-600 dark:text-orange-400 font-medium">
                  · <Flame className="w-3 h-3" />
                  {weekStreak.currentStreak} wk streak
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenQuickLog}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5 text-orange-500" />
            Quick Log
          </button>
          <button
            type="button"
            onClick={() => setMeasurementModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Scale className="w-3.5 h-3.5 text-slate-500" />
            Measurement
          </button>
          <button
            type="button"
            onClick={() => onOpenWorkoutForm({})}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Workout
          </button>
        </div>
      </div>

      {/* Plain, Non-Medical Rest-Day Suggestion */}
      {hardStreakNote.shouldSuggestRest && hardStreakNote.message && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p>{hardStreakNote.message}</p>
        </div>
      )}

      {savedTemplateNotice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          {savedTemplateNotice}
        </div>
      )}

      {/* 4-Tab Bar: Log, Plan, Progress, Tasks */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'log', label: 'Log', icon: Activity, count: areaWorkouts.length },
            { id: 'plan', label: 'Plan', icon: CalendarClock },
            { id: 'progress', label: 'Progress', icon: TrendingUp },
            { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: openTasks.length },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-orange-600 text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
              {'count' in tab && typeof tab.count === 'number' && (
                <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums ml-0.5">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: LOG */}
      {activeTab === 'log' && (
        <div className="space-y-5">
          {/* Quick-Start Templates Strip */}
          {areaTemplates.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Start from Template
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('plan')}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Manage templates
                </button>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {areaTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleStartFromTemplate(tpl)}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-orange-400 dark:hover:border-orange-600 text-left shrink-0 transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {tpl.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {WORKOUT_TYPE_META[tpl.type].shortLabel} · {tpl.duration}m
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workouts, notes, or exercises…"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as WorkoutType | 'all')
              }
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
              aria-label="Filter workouts by type"
            >
              <option value="all">All types</option>
              {WORKOUT_TYPE_ORDER.map((t) => (
                <option key={t} value={t}>
                  {WORKOUT_TYPE_META[t].label}
                </option>
              ))}
            </select>
          </div>

          {/* Workouts List */}
          {filteredWorkouts.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
              <Activity className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {areaWorkouts.length === 0
                    ? 'No workouts logged yet'
                    : 'No workouts match your filter'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {areaWorkouts.length === 0
                    ? 'Record a full strength session or log a quick walk in under 10 seconds.'
                    : 'Try clearing your search or switching workout types.'}
                </p>
              </div>
              {areaWorkouts.length === 0 && (
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onOpenQuickLog}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Zap className="w-3.5 h-3.5 text-orange-500" />
                    Quick Log
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenWorkoutForm({})}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Log First Workout
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
              {filteredWorkouts.map((w) => {
                const prHits = prData.prHitsByWorkoutId[w.id] || [];
                const displayDistance =
                  typeof w.distance === 'number' && w.distance > 0
                    ? convertDistance(
                        w.distance,
                        w.distanceUnit || 'mi',
                        distanceUnit
                      )
                    : null;
                const pace =
                  (w.type === 'run' || w.type === 'walk') &&
                  typeof w.distance === 'number' &&
                  w.distance > 0
                    ? computePaceMinutesPerUnit(
                        w.duration,
                        w.distance,
                        w.distanceUnit || 'mi',
                        distanceUnit
                      )
                    : null;

                const metaItems: string[] = [
                  formatShortDateLabel(w.date),
                  WORKOUT_TYPE_META[w.type].shortLabel,
                  `${w.duration} min`,
                  w.intensity,
                  `Felt ${w.feeling}/5 (${WORKOUT_FEELING_LABELS[w.feeling]})`,
                ];
                if (displayDistance !== null) {
                  metaItems.push(formatDistance(displayDistance, distanceUnit));
                }
                if (pace !== null) {
                  metaItems.push(formatPace(pace, distanceUnit));
                }
                if (w.calories !== null) {
                  metaItems.push(`${w.calories} cal`);
                }
                if (w.avgHeartRate !== null) {
                  metaItems.push(`${w.avgHeartRate} bpm`);
                }

                return (
                  <div key={w.id} className="p-4 sm:px-5 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {w.title}
                          </h3>
                          {prHits.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                              <Trophy className="w-3 h-3" />
                              New PR
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 capitalize">
                          {metaItems.join(' · ')}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSaveWorkoutAsTemplate(w)}
                          title="Save as workout template"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label={`Save ${w.title} as template`}
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenWorkoutForm({ editingWorkout: w })
                          }
                          title="Edit workout"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label={`Edit ${w.title}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteWorkout(w.id)}
                          title="Delete workout"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label={`Delete ${w.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Strength Exercises summary */}
                    {w.exercises.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {w.exercises.map((ex) => (
                          <div
                            key={ex.id}
                            className="text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-baseline gap-x-2"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedExerciseName(ex.name)}
                              className="font-semibold text-slate-900 dark:text-slate-100 hover:text-orange-600 dark:hover:text-orange-400 hover:underline"
                            >
                              {ex.name}
                            </button>
                            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                              {ex.sets
                                .map(
                                  (s) =>
                                    `${s.reps}×${s.weight}${weightUnit}${
                                      s.note ? ` (${s.note})` : ''
                                    }`
                                )
                                .join(', ')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {w.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 whitespace-pre-line">
                        {w.notes}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PLAN */}
      {activeTab === 'plan' && (
        <FitnessPlanTab
          areaId={area.id}
          todayYMD={todayStr}
          workouts={areaWorkouts}
          templates={areaTemplates}
          weeklyPlan={weeklyPlan}
          userSettings={userSettings}
          onSaveWeeklyPlan={onSaveWeeklyPlan}
          onSyncPlanToTasks={onSyncPlanToTasks}
          onUpdateFitnessSettings={onUpdateFitnessSettings}
          onCreateTemplate={onCreateTemplate}
          onDeleteTemplate={onDeleteTemplate}
          onSeedStarterTemplates={onSeedStarterTemplates}
          onStartFromTemplate={handleStartFromTemplate}
        />
      )}

      {/* TAB 3: PROGRESS */}
      {activeTab === 'progress' && (
        <FitnessProgressTab
          todayYMD={todayStr}
          workouts={areaWorkouts}
          measurements={areaMeasurements}
          userSettings={userSettings}
          onOpenExerciseDetail={(name) => setSelectedExerciseName(name)}
          onOpenMeasurementModal={() => setMeasurementModalOpen(true)}
          onDeleteMeasurement={onDeleteMeasurement}
        />
      )}

      {/* TAB 4: TASKS (normal Fitness area task list) */}
      {activeTab === 'tasks' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddTaskSubmit}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder={`Add a task to ${area.name}…`}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm text-slate-900 dark:text-slate-100"
            />
            <input
              type="date"
              value={newTaskDate}
              onChange={(e) => setNewTaskDate(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 tabular-nums"
              aria-label="Due date"
            />
            <button
              type="submit"
              disabled={!newTaskTitle.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-white disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Task
            </button>
          </form>

          {openTasks.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No open tasks in {area.name}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Sync your weekly schedule in the Plan tab or add one-off fitness tasks above.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
              {openTasks.map((task) => (
                <TaskRowItem
                  key={task.id}
                  task={task}
                  allTasks={allTasks}
                  areasMap={areasMap}
                  activeAreas={activeAreas}
                  todayStr={todayStr}
                  showAreaLabel={false}
                  accentColor={area.color}
                  canStarMore={canStarMore}
                  onToggleStatus={onToggleTaskStatus}
                  onSelectTask={onSelectTask}
                  onQuickAssign={onQuickAssignTask}
                  onToggleStar={onToggleStarTask}
                />
              ))}
            </div>
          )}

          {completedTasks.length > 0 && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowCompletedTasks((v) => !v)}
                className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              >
                {showCompletedTasks ? 'Hide' : 'Show'} completed tasks (
                {completedTasks.length})
              </button>
              {showCompletedTasks && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 opacity-75">
                  {completedTasks.slice(0, 30).map((task) => (
                    <TaskRowItem
                      key={task.id}
                      task={task}
                      allTasks={allTasks}
                      areasMap={areasMap}
                      activeAreas={activeAreas}
                      todayStr={todayStr}
                      showAreaLabel={false}
                      accentColor={area.color}
                      canStarMore={canStarMore}
                      onToggleStatus={onToggleTaskStatus}
                      onSelectTask={onSelectTask}
                      onQuickAssign={onQuickAssignTask}
                      onToggleStar={onToggleStarTask}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {measurementModalOpen && (
        <MeasurementModal
          areaId={area.id}
          weightUnit={weightUnit}
          enabledFields={userSettings.fitnessMeasurementFields}
          onClose={() => setMeasurementModalOpen(false)}
          onSave={onCreateMeasurement}
        />
      )}
    </div>
  );
};
