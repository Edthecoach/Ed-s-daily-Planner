import React, { useMemo, useState } from 'react';
import {
  Plus,
  PenTool,
  BookOpen,
  Lightbulb,
  Repeat,
  Pin,
  AlertTriangle,
  ArrowRight,
  Flame,
  Archive,
  CheckCircle2,
} from 'lucide-react';
import { Area, CreateTaskInput, Task, UserSettings } from '../types/planner';
import { TaskRowItem } from '../components/TaskRowItem';
import {
  CreateProjectInput,
  LEARNING_TYPE_LABELS,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_ORDER,
  Project,
  ProjectMilestone,
  ProjectTemplateSpec,
  StudyLog,
  UpdateProjectInput,
  WRITING_TYPE_LABELS,
  WordLog,
  WritingIdea,
  WritingIdeaKind,
} from './types';
import {
  calculateStreak,
  computeProjectProgress,
  detectAreaProjectMode,
  formatMinutesCompact,
  getEffectiveNextAction,
  getMondayOfWeekYmd,
  getSundayOfWeekYmd,
  getWeeklyStudyGoalStatus,
  isProjectStalled,
} from './projectStats';
import { StudyProgressRing } from './ProjectCharts';
import { ProjectFormModal } from './ProjectFormModal';
import { QuickLogModal } from './QuickLogModal';
import { WritingIdeasModal } from './WritingIdeasModal';
import { ProjectDetailView } from './ProjectDetailView';
import { ProjectsProgressTab } from './ProjectsProgressTab';

type ProjectsHomeTab = 'projects' | 'tasks' | 'progress';

interface ProjectsModuleHomeProps {
  area: Area;
  projects: Project[];
  allTasks: Task[];
  areasMap: Map<string, Area>;
  wordLogs: WordLog[];
  studyLogs: StudyLog[];
  writingIdeas: WritingIdea[];
  userSettings: UserSettings;
  todayStr: string;
  initialProjectId?: string | null;
  onClearInitialProject?: () => void;
  onCreateProject: (
    input: CreateProjectInput,
    template?: ProjectTemplateSpec | null
  ) => Promise<void>;
  onUpdateProject: (projectId: string, updates: UpdateProjectInput) => Promise<void>;
  onDeleteProject: (project: Project) => Promise<void>;
  onApplyTemplate: (project: Project, template: ProjectTemplateSpec) => Promise<void>;
  onLogWords: (input: {
    areaId: string;
    projectId: string | null;
    date: string;
    words: number;
    minutes: number | null;
    notes: string;
  }) => Promise<void>;
  onDeleteWordLog: (logId: string) => Promise<void>;
  onLogStudy: (input: {
    areaId: string;
    projectId: string | null;
    date: string;
    minutes: number;
    notes: string;
  }) => Promise<void>;
  onDeleteStudyLog: (logId: string) => Promise<void>;
  onCreateIdea: (input: {
    areaId: string;
    projectId: string | null;
    title: string;
    content: string;
    kind: WritingIdeaKind;
  }) => Promise<void>;
  onDeleteIdea: (ideaId: string) => Promise<void>;
  onTurnIdeaIntoTask: (idea: WritingIdea) => Promise<void>;
  onToggleRestDay: (dateYmd: string) => Promise<void>;
  onCreateTask: (input: CreateTaskInput) => Promise<string | void>;
  onToggleTaskStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onQuickAssignTask: (
    taskId: string,
    areaId: string | null,
    dueDate: string | null
  ) => void;
  onToggleStarTask?: (task: Task) => void;
  canStarMore?: boolean;
  onCompleteLearningMilestone?: (
    project: Project,
    milestone: ProjectMilestone
  ) => Promise<void>;
}

export const ProjectsModuleHome: React.FC<ProjectsModuleHomeProps> = ({
  area,
  projects,
  allTasks,
  areasMap,
  wordLogs,
  studyLogs,
  writingIdeas,
  userSettings,
  todayStr,
  initialProjectId = null,
  onClearInitialProject,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onApplyTemplate,
  onLogWords,
  onDeleteWordLog,
  onLogStudy,
  onDeleteStudyLog,
  onCreateIdea,
  onDeleteIdea,
  onTurnIdeaIntoTask,
  onToggleRestDay,
  onCreateTask,
  onToggleTaskStatus,
  onSelectTask,
  onQuickAssignTask,
  onToggleStarTask,
  canStarMore = true,
  onCompleteLearningMilestone,
}) => {
  const mode = useMemo(() => detectAreaProjectMode(area), [area]);
  const isWriting = mode === 'writing';

  const [activeTab, setActiveTab] = useState<ProjectsHomeTab>('projects');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    initialProjectId
  );
  const [showArchived, setShowArchived] = useState(false);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [ideaSeedTitle, setIdeaSeedTitle] = useState('');
  const [ideaSeedDescription, setIdeaSeedDescription] = useState('');
  const [quickLogProjectId, setQuickLogProjectId] = useState<string | null>(null);
  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [ideasModalOpen, setIdeasModalOpen] = useState(false);
  const [recurringSessionCreated, setRecurringSessionCreated] = useState(false);

  // Tasks tab local state
  const [taskFilterProjectId, setTaskFilterProjectId] = useState<string>('all');
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [quickTaskProjectId, setQuickTaskProjectId] = useState<string>('');
  const [showCompletedTasks, setShowCompletedTasks] = useState(false);

  const areaProjects = useMemo(
    () => projects.filter((p) => p.areaId === area.id),
    [projects, area.id]
  );

  const projectsMap = useMemo(
    () => new Map(areaProjects.map((p) => [p.id, p])),
    [areaProjects]
  );

  const selectedProject = useMemo(
    () =>
      selectedProjectId
        ? areaProjects.find((p) => p.id === selectedProjectId) ?? null
        : null,
    [areaProjects, selectedProjectId]
  );

  // Today writing progress & streak
  const wordsToday = useMemo(
    () =>
      wordLogs
        .filter((l) => l.areaId === area.id && l.date === todayStr)
        .reduce((sum, l) => sum + l.words, 0),
    [wordLogs, area.id, todayStr]
  );

  const writingStreak = useMemo(() => {
    if (!isWriting) return null;
    const dates = wordLogs
      .filter((l) => l.areaId === area.id && l.words > 0)
      .map((l) => l.date);
    return calculateStreak(dates, userSettings.writingRestDays, todayStr);
  }, [isWriting, wordLogs, area.id, userSettings.writingRestDays, todayStr]);

  // Weekly study progress
  const weekStart = getMondayOfWeekYmd(todayStr);
  const weekEnd = getSundayOfWeekYmd(weekStart);
  const weeklyStudy = useMemo(
    () =>
      getWeeklyStudyGoalStatus(
        studyLogs,
        userSettings.learningWeeklyStudyGoalMinutes,
        weekStart,
        weekEnd,
        area.id
      ),
    [
      studyLogs,
      userSettings.learningWeeklyStudyGoalMinutes,
      weekStart,
      weekEnd,
      area.id,
    ]
  );

  const areaIdeasCount = useMemo(
    () => writingIdeas.filter((i) => !i.archived && i.areaId === area.id).length,
    [writingIdeas, area.id]
  );

  // Visible projects grouped by status
  const visibleProjects = useMemo(
    () => areaProjects.filter((p) => (showArchived ? p.archived : !p.archived)),
    [areaProjects, showArchived]
  );

  const groupedProjects = useMemo(() => {
    return PROJECT_STATUS_ORDER.map((status) => ({
      status,
      label: PROJECT_STATUS_LABELS[status],
      items: visibleProjects.filter((p) => p.status === status),
    })).filter((g) => g.items.length > 0);
  }, [visibleProjects]);

  // Tasks tab items
  const areaTasks = useMemo(
    () =>
      allTasks.filter(
        (t) => t.areaId === area.id && t.parentId === null && t.status !== 'someday'
      ),
    [allTasks, area.id]
  );

  const filteredAreaTasks = useMemo(() => {
    return areaTasks.filter((t) => {
      if (taskFilterProjectId === 'unlinked') return !t.projectId;
      if (taskFilterProjectId !== 'all') return t.projectId === taskFilterProjectId;
      return true;
    });
  }, [areaTasks, taskFilterProjectId]);

  const openAreaTasks = useMemo(
    () => filteredAreaTasks.filter((t) => t.status === 'open'),
    [filteredAreaTasks]
  );
  const doneAreaTasks = useMemo(
    () => filteredAreaTasks.filter((t) => t.status === 'done'),
    [filteredAreaTasks]
  );

  const handleScheduleRecurringWritingSession = async () => {
    await onCreateTask({
      title: 'Writing session',
      areaId: area.id,
      dueDate: todayStr,
      dueTime: '06:00',
      recurrence: {
        frequency: 'weekly',
        interval: 1,
        daysOfWeek: [1, 2, 3, 4, 5], // Mon-Fri
        dayOfMonth: null,
        nthWeekday: null,
        endType: 'never',
        endDate: null,
        endCount: null,
        basis: 'fixed',
      },
      reminderRules: [{ id: 'rem_writing_sess', preset: 'at_time' }],
    });
    setRecurringSessionCreated(true);
    setTimeout(() => setRecurringSessionCreated(false), 3000);
  };

  const handleQuickAddAreaTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTaskTitle.trim()) return;
    await onCreateTask({
      title: quickTaskTitle.trim(),
      areaId: area.id,
      projectId: quickTaskProjectId || null,
    });
    setQuickTaskTitle('');
  };

  // Detail Screen
  if (selectedProject) {
    return (
      <>
        <ProjectDetailView
          project={selectedProject}
          area={area}
          allTasks={allTasks}
          areasMap={areasMap}
          wordLogs={wordLogs}
          studyLogs={studyLogs}
          writingIdeas={writingIdeas}
          todayStr={todayStr}
          stallDays={userSettings.projectStallDays}
          writingRestDays={userSettings.writingRestDays}
          defaultDailyWordGoal={userSettings.writingDailyWordGoal}
          learningReviewPromptsEnabled={userSettings.learningReviewPromptsEnabled}
          onBack={() => {
            setSelectedProjectId(null);
            onClearInitialProject?.();
          }}
          onOpenEdit={(proj) => {
            setEditingProject(proj);
            setFormOpen(true);
          }}
          onUpdateProject={onUpdateProject}
          onDeleteProject={onDeleteProject}
          onApplyTemplate={onApplyTemplate}
          onOpenQuickLog={(projId) => {
            setQuickLogProjectId(projId);
            setQuickLogOpen(true);
          }}
          onDeleteWordLog={onDeleteWordLog}
          onDeleteStudyLog={onDeleteStudyLog}
          onCreateTask={onCreateTask}
          onToggleTaskStatus={onToggleTaskStatus}
          onSelectTask={onSelectTask}
          onQuickAssignTask={onQuickAssignTask}
          onCompleteLearningMilestone={onCompleteLearningMilestone}
          onCreateIdea={onCreateIdea}
          onDeleteIdea={onDeleteIdea}
          onTurnIdeaIntoTask={onTurnIdeaIntoTask}
        />

        {formOpen && (
          <ProjectFormModal
            areaId={area.id}
            mode={mode}
            editingProject={editingProject}
            onClose={() => {
              setFormOpen(false);
              setEditingProject(null);
            }}
            onCreate={onCreateProject}
            onUpdate={onUpdateProject}
          />
        )}

        {quickLogOpen && (
          <QuickLogModal
            mode={mode}
            areaId={area.id}
            projects={projects}
            defaultProjectId={quickLogProjectId}
            onClose={() => setQuickLogOpen(false)}
            onLogWords={onLogWords}
            onLogStudy={onLogStudy}
          />
        )}
      </>
    );
  }

  const dailyGoalPct = Math.min(
    100,
    Math.round((wordsToday / Math.max(1, userSettings.writingDailyWordGoal)) * 100)
  );

  return (
    <div className="space-y-6 pb-16">
      {/* Area Header with Daily Writing / Weekly Study Summary */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: area.color }}
              />
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {area.name}
              </h1>
            </div>

            {isWriting ? (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Today: {wordsToday.toLocaleString()} /{' '}
                  {userSettings.writingDailyWordGoal.toLocaleString()} words ({dailyGoalPct}%)
                </span>
                {writingStreak && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                      <Flame className="w-3.5 h-3.5" />
                      {writingStreak.currentStreak}-day streak
                    </span>
                  </>
                )}
              </div>
            ) : (
              <div className="mt-2 flex items-center gap-3">
                <StudyProgressRing
                  loggedMinutes={weeklyStudy.logged}
                  goalMinutes={weeklyStudy.goal}
                  size={44}
                  strokeWidth={4.5}
                  accentColor={area.color}
                />
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    This week: {formatMinutesCompact(weeklyStudy.logged)} /{' '}
                    {formatMinutesCompact(weeklyStudy.goal)}
                  </p>
                  <p>{weeklyStudy.activeDays} active study days</p>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setQuickLogProjectId(null);
                setQuickLogOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90 transition-opacity"
            >
              {isWriting ? (
                <>
                  <PenTool className="w-3.5 h-3.5" />
                  Add words
                </>
              ) : (
                <>
                  <BookOpen className="w-3.5 h-3.5" />
                  Log study
                </>
              )}
            </button>

            {isWriting && (
              <button
                type="button"
                onClick={() => setIdeasModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                Ideas ({areaIdeasCount})
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingProject(null);
                setIdeaSeedTitle('');
                setIdeaSeedDescription('');
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New project
            </button>
          </div>
        </div>

        {/* Daily word goal progress bar for Writing */}
        {isWriting && (
          <div className="mt-4 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${dailyGoalPct}%`,
                backgroundColor: dailyGoalPct >= 100 ? '#059669' : area.color,
              }}
            />
          </div>
        )}

        {/* 3-Tab Navigation */}
        <div className="mt-5 flex items-center gap-1 border-b border-slate-100 dark:border-slate-800 -mx-5 px-5">
          {(
            [
              { id: 'projects', label: `Projects (${areaProjects.filter((p) => !p.archived).length})` },
              { id: 'tasks', label: `Tasks (${areaTasks.filter((t) => t.status === 'open').length})` },
              { id: 'progress', label: 'Progress' },
            ] as { id: ProjectsHomeTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
                activeTab === tab.id
                  ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: PROJECTS */}
      {activeTab === 'projects' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 font-medium"
              >
                <Archive className="w-3.5 h-3.5" />
                {showArchived
                  ? 'Viewing archived projects'
                  : `Show archived (${areaProjects.filter((p) => p.archived).length})`}
              </button>
            </div>

            {isWriting && (
              <button
                type="button"
                onClick={handleScheduleRecurringWritingSession}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {recurringSessionCreated ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    Added recurring weekday 6:00 AM writing session!
                  </>
                ) : (
                  <>
                    <Repeat className="w-3.5 h-3.5" />
                    Schedule recurring writing session
                  </>
                )}
              </button>
            )}
          </div>

          {groupedProjects.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {showArchived
                  ? 'No archived projects.'
                  : `No ${isWriting ? 'writing' : 'learning'} projects yet.`}
              </p>
              {!showArchived && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Create a project or start from a template (
                  {isWriting ? 'Book, Article, Talk' : 'Course, Book Study'}).
                </p>
              )}
              {!showArchived && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingProject(null);
                    setFormOpen(true);
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create your first project
                </button>
              )}
            </div>
          ) : (
            groupedProjects.map((group) => (
              <section key={group.status} className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {group.label} · {group.items.length}
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {group.items.map((proj) => {
                    const prog = computeProjectProgress(proj, allTasks);
                    const stalled = isProjectStalled(
                      proj,
                      allTasks,
                      todayStr,
                      userSettings.projectStallDays
                    );
                    const nextAct = getEffectiveNextAction(proj, allTasks);

                    return (
                      <div
                        key={proj.id}
                        onClick={() => setSelectedProjectId(proj.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedProjectId(proj.id);
                          }
                        }}
                        className="group cursor-pointer bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: proj.color }}
                                />
                                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {proj.title}
                                </h3>
                                {proj.pinned && (
                                  <Pin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                )}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                <span>
                                  {proj.kind === 'writing'
                                    ? WRITING_TYPE_LABELS[proj.writingType]
                                    : LEARNING_TYPE_LABELS[proj.learningType]}
                                </span>
                                {proj.targetDate && (
                                  <>
                                    <span>·</span>
                                    <span>Target {proj.targetDate}</span>
                                  </>
                                )}
                                {stalled && (
                                  <>
                                    <span>·</span>
                                    <span className="text-amber-600 dark:text-amber-400 font-medium inline-flex items-center gap-1">
                                      <AlertTriangle className="w-3 h-3" />
                                      Stalled
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setQuickLogProjectId(proj.id);
                                setQuickLogOpen(true);
                              }}
                              className="shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 hover:text-indigo-700 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300 transition-colors"
                            >
                              {isWriting ? '+ Words' : '+ Study'}
                            </button>
                          </div>

                          {/* Progress bar */}
                          <div className="mt-4">
                            <div className="flex items-center justify-between text-xs mb-1 tabular-nums">
                              <span className="text-slate-500 dark:text-slate-400">
                                {prog.label}
                              </span>
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {prog.percent}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${prog.percent}%`,
                                  backgroundColor: proj.color,
                                }}
                              />
                            </div>
                          </div>
                        </div>

                        {/* Next action / next open task */}
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 flex items-center gap-1.5">
                            <span className="text-slate-400 shrink-0">Next:</span>
                            <span className="text-slate-700 dark:text-slate-300 font-medium truncate">
                              {nextAct.text || 'Set a next action'}
                            </span>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* TAB 2: TASKS (normal task list for this area reusing TaskRowItem) */}
      {activeTab === 'tasks' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 space-y-3">
            <form onSubmit={handleQuickAddAreaTask} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={quickTaskTitle}
                onChange={(e) => setQuickTaskTitle(e.target.value)}
                placeholder={`Add a task to ${area.name}...`}
                className="flex-1 min-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <select
                value={quickTaskProjectId}
                onChange={(e) => setQuickTaskProjectId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="">No project</option>
                {areaProjects
                  .filter((p) => !p.archived)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
              </select>
              <button
                type="submit"
                disabled={!quickTaskTitle.trim()}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
              >
                Add Task
              </button>
            </form>

            {/* Filter by project */}
            <div className="flex items-center gap-2 overflow-x-auto text-xs pt-1">
              <button
                type="button"
                onClick={() => setTaskFilterProjectId('all')}
                className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap ${
                  taskFilterProjectId === 'all'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                All ({areaTasks.filter((t) => t.status === 'open').length})
              </button>
              <button
                type="button"
                onClick={() => setTaskFilterProjectId('unlinked')}
                className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap ${
                  taskFilterProjectId === 'unlinked'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                General
              </button>
              {areaProjects
                .filter((p) => !p.archived)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setTaskFilterProjectId(p.id)}
                    className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap ${
                      taskFilterProjectId === p.id
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {p.title}
                  </button>
                ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
            {openAreaTasks.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No open tasks in this view.
              </div>
            ) : (
              openAreaTasks.map((task) => (
                <TaskRowItem
                  key={task.id}
                  task={task}
                  allTasks={allTasks}
                  areasMap={areasMap}
                  projectsMap={projectsMap}
                  todayStr={todayStr}
                  showAreaLabel={false}
                  accentColor={area.color}
                  canStarMore={canStarMore}
                  onToggleStatus={onToggleTaskStatus}
                  onSelectTask={onSelectTask}
                  onQuickAssign={onQuickAssignTask}
                  onToggleStar={onToggleStarTask}
                />
              ))
            )}
          </div>

          {doneAreaTasks.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowCompletedTasks((v) => !v)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 mb-2"
              >
                {showCompletedTasks ? 'Hide' : 'Show'} completed ({doneAreaTasks.length})
              </button>
              {showCompletedTasks && (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden opacity-80">
                  {doneAreaTasks.map((task) => (
                    <TaskRowItem
                      key={task.id}
                      task={task}
                      allTasks={allTasks}
                      areasMap={areasMap}
                      projectsMap={projectsMap}
                      todayStr={todayStr}
                      showAreaLabel={false}
                      accentColor={area.color}
                      onToggleStatus={onToggleTaskStatus}
                      onSelectTask={onSelectTask}
                      onQuickAssign={onQuickAssignTask}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PROGRESS */}
      {activeTab === 'progress' && (
        <ProjectsProgressTab
          area={area}
          mode={mode}
          projects={projects}
          allTasks={allTasks}
          wordLogs={wordLogs}
          studyLogs={studyLogs}
          userSettings={userSettings}
          todayStr={todayStr}
          onSelectProject={(proj) => setSelectedProjectId(proj.id)}
          onToggleRestDay={onToggleRestDay}
        />
      )}

      {/* Modals */}
      {formOpen && (
        <ProjectFormModal
          areaId={area.id}
          mode={mode}
          editingProject={editingProject}
          initialTitle={ideaSeedTitle}
          initialDescription={ideaSeedDescription}
          onClose={() => {
            setFormOpen(false);
            setEditingProject(null);
            setIdeaSeedTitle('');
            setIdeaSeedDescription('');
          }}
          onCreate={onCreateProject}
          onUpdate={onUpdateProject}
        />
      )}

      {quickLogOpen && (
        <QuickLogModal
          mode={mode}
          areaId={area.id}
          projects={projects}
          defaultProjectId={quickLogProjectId}
          onClose={() => setQuickLogOpen(false)}
          onLogWords={onLogWords}
          onLogStudy={onLogStudy}
        />
      )}

      {ideasModalOpen && isWriting && (
        <WritingIdeasModal
          areaId={area.id}
          projects={projects}
          ideas={writingIdeas}
          onClose={() => setIdeasModalOpen(false)}
          onCreateIdea={onCreateIdea}
          onDeleteIdea={onDeleteIdea}
          onTurnIntoProject={(idea) => {
            setIdeasModalOpen(false);
            setEditingProject(null);
            setIdeaSeedTitle(idea.title);
            setIdeaSeedDescription(idea.content);
            setFormOpen(true);
          }}
          onTurnIntoTask={onTurnIdeaIntoTask}
        />
      )}
    </div>
  );
};
