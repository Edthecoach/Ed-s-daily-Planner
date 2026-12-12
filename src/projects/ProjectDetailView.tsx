import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Pin,
  Pencil,
  Archive,
  Trash2,
  Plus,
  CheckCircle2,
  Circle,
  Clock,
  AlertTriangle,
  ExternalLink,
  BookOpen,
  PenTool,
  Lightbulb,
  Sparkles,
  Link2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Area, CreateTaskInput, Task } from '../types/planner';
import { TaskRowItem } from '../components/TaskRowItem';
import { generateSafeId } from '../services/plannerRepository';
import {
  CHAPTER_STATUS_LABELS,
  ChapterStatus,
  LEARNING_TYPE_LABELS,
  LearningResourceType,
  MILESTONE_STATUS_LABELS,
  MilestoneStatus,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_ORDER,
  PROJECT_TEMPLATES,
  Project,
  ProjectChapter,
  ProjectMilestone,
  ProjectResource,
  ProjectStatus,
  ProjectTemplateSpec,
  StudyLog,
  UpdateProjectInput,
  WRITING_TYPE_LABELS,
  WordLog,
  WritingIdea,
  WritingIdeaKind,
} from './types';
import {
  buildLast30DaysWordSeries,
  computeProjectProgress,
  estimateWritingFinishDate,
  formatMinutesCompact,
  getMilestoneTaskProgress,
  isProjectStalled,
} from './projectStats';
import { Writing30DayChart } from './ProjectCharts';

interface ProjectDetailViewProps {
  project: Project;
  area: Area;
  allTasks: Task[];
  areasMap: Map<string, Area>;
  wordLogs: WordLog[];
  studyLogs: StudyLog[];
  writingIdeas: WritingIdea[];
  todayStr: string;
  stallDays: number;
  writingRestDays: string[];
  defaultDailyWordGoal: number;
  learningReviewPromptsEnabled: boolean;
  onBack: () => void;
  onOpenEdit: (project: Project) => void;
  onUpdateProject: (projectId: string, updates: UpdateProjectInput) => Promise<void>;
  onDeleteProject: (project: Project) => Promise<void>;
  onApplyTemplate: (project: Project, template: ProjectTemplateSpec) => Promise<void>;
  onOpenQuickLog: (projectId: string) => void;
  onDeleteWordLog: (logId: string) => Promise<void>;
  onDeleteStudyLog: (logId: string) => Promise<void>;
  onCreateTask: (input: CreateTaskInput) => Promise<string | void>;
  onToggleTaskStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onQuickAssignTask: (
    taskId: string,
    areaId: string | null,
    dueDate: string | null
  ) => void;
  onCompleteLearningMilestone?: (
    project: Project,
    milestone: ProjectMilestone
  ) => Promise<void>;
  onCreateIdea: (input: {
    areaId: string;
    projectId: string | null;
    title: string;
    content: string;
    kind: WritingIdeaKind;
  }) => Promise<void>;
  onDeleteIdea: (ideaId: string) => Promise<void>;
  onTurnIdeaIntoTask: (idea: WritingIdea) => Promise<void>;
}

export const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  project,
  area,
  allTasks,
  areasMap,
  wordLogs,
  studyLogs,
  writingIdeas,
  todayStr,
  stallDays,
  writingRestDays,
  defaultDailyWordGoal,
  learningReviewPromptsEnabled,
  onBack,
  onOpenEdit,
  onUpdateProject,
  onDeleteProject,
  onApplyTemplate,
  onOpenQuickLog,
  onDeleteWordLog,
  onDeleteStudyLog,
  onCreateTask,
  onToggleTaskStatus,
  onSelectTask,
  onQuickAssignTask,
  onCompleteLearningMilestone,
  onCreateIdea,
  onDeleteIdea,
  onTurnIdeaIntoTask,
}) => {
  const isWriting = project.kind === 'writing';
  const isBookWriting = isWriting && project.writingType === 'book';

  const [nextActionDraft, setNextActionDraft] = useState(project.nextAction);
  const [notesDraft, setNotesDraft] = useState(project.notes);
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  // Add milestone state
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newMilestoneTargetDate, setNewMilestoneTargetDate] = useState('');
  const [expandedMilestoneId, setExpandedMilestoneId] = useState<string | null>(
    null
  );

  // Add task state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskMilestoneId, setNewTaskMilestoneId] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');

  // Add chapter state (book writing)
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [newChapterWords, setNewChapterWords] = useState('0');

  // Add resource state (learning)
  const [newResourceTitle, setNewResourceTitle] = useState('');
  const [newResourceType, setNewResourceType] =
    useState<LearningResourceType>('link');
  const [newResourceUrl, setNewResourceUrl] = useState('');

  // Add idea state (writing)
  const [newIdeaTitle, setNewIdeaTitle] = useState('');
  const [newIdeaKind, setNewIdeaKind] = useState<WritingIdeaKind>('idea');

  // Confirm delete state
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [applyingTpl, setApplyingTpl] = useState(false);

  const projectTasks = useMemo(
    () =>
      allTasks
        .filter((t) => t.projectId === project.id && t.parentId === null)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
          return a.position - b.position;
        }),
    [allTasks, project.id]
  );

  const openProjectTasks = useMemo(
    () => projectTasks.filter((t) => t.status === 'open'),
    [projectTasks]
  );
  const doneProjectTasks = useMemo(
    () => projectTasks.filter((t) => t.status === 'done'),
    [projectTasks]
  );

  const progress = useMemo(
    () => computeProjectProgress(project, allTasks),
    [project, allTasks]
  );

  const stalled = useMemo(
    () => isProjectStalled(project, allTasks, todayStr, stallDays),
    [project, allTasks, todayStr, stallDays]
  );

  const projectWordLogs = useMemo(
    () => wordLogs.filter((l) => l.projectId === project.id),
    [wordLogs, project.id]
  );

  const projectStudyLogs = useMemo(
    () => studyLogs.filter((l) => l.projectId === project.id),
    [studyLogs, project.id]
  );

  const totalStudyMinutes = useMemo(
    () => projectStudyLogs.reduce((sum, l) => sum + l.minutes, 0),
    [projectStudyLogs]
  );

  const projectIdeas = useMemo(
    () =>
      writingIdeas.filter((i) => !i.archived && i.projectId === project.id),
    [writingIdeas, project.id]
  );

  const writing30DayPoints = useMemo(
    () =>
      isWriting
        ? buildLast30DaysWordSeries(wordLogs, todayStr, writingRestDays, {
            projectId: project.id,
            baselineWordCount: progress.currentWords,
          })
        : [],
    [isWriting, wordLogs, todayStr, writingRestDays, project.id, progress.currentWords]
  );

  const finishEstimate = useMemo(
    () =>
      isWriting
        ? estimateWritingFinishDate(project, wordLogs, todayStr)
        : null,
    [isWriting, project, wordLogs, todayStr]
  );

  const availableTemplates = PROJECT_TEMPLATES.filter(
    (t) => t.kind === project.kind
  );

  // Handlers
  const handleSaveNextAction = async (createLinkedTaskToo: boolean) => {
    const clean = nextActionDraft.trim();
    await onUpdateProject(project.id, { nextAction: clean });
    if (createLinkedTaskToo && clean) {
      await onCreateTask({
        title: clean,
        areaId: area.id,
        projectId: project.id,
        dueDate: todayStr,
      });
    }
  };

  const handleSaveNotes = async () => {
    if (notesDraft === project.notes) return;
    await onUpdateProject(project.id, { notes: notesDraft });
    setNotesSavedToast(true);
    setTimeout(() => setNotesSavedToast(false), 1800);
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMilestoneTitle.trim()) return;
    const ms: ProjectMilestone = {
      id: generateSafeId('ms'),
      title: newMilestoneTitle.trim(),
      targetDate: newMilestoneTargetDate || null,
      status: 'not_started',
      learnedNotes: '',
      order: project.milestones.length,
    };
    await onUpdateProject(project.id, {
      milestones: [...project.milestones, ms],
    });
    setNewMilestoneTitle('');
    setNewMilestoneTargetDate('');
  };

  const handleCycleMilestoneStatus = async (ms: ProjectMilestone) => {
    const nextStatus: MilestoneStatus =
      ms.status === 'not_started'
        ? 'in_progress'
        : ms.status === 'in_progress'
        ? 'done'
        : 'not_started';
    const updated = project.milestones.map((m) =>
      m.id === ms.id ? { ...m, status: nextStatus } : m
    );
    await onUpdateProject(project.id, { milestones: updated });

    if (
      !isWriting &&
      nextStatus === 'done' &&
      ms.status !== 'done' &&
      learningReviewPromptsEnabled &&
      onCompleteLearningMilestone
    ) {
      await onCompleteLearningMilestone(project, { ...ms, status: 'done' });
    }
  };

  const handleUpdateMilestoneNotes = async (
    msId: string,
    learnedNotes: string
  ) => {
    const updated = project.milestones.map((m) =>
      m.id === msId ? { ...m, learnedNotes } : m
    );
    await onUpdateProject(project.id, { milestones: updated });
  };

  const handleDeleteMilestone = async (msId: string) => {
    const updated = project.milestones.filter((m) => m.id !== msId);
    await onUpdateProject(project.id, { milestones: updated });
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await onCreateTask({
      title: newTaskTitle.trim(),
      areaId: area.id,
      projectId: project.id,
      milestoneId: newTaskMilestoneId || null,
      dueDate: newTaskDueDate || null,
    });
    setNewTaskTitle('');
    setNewTaskDueDate('');
  };

  const handleAddChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapterTitle.trim()) return;
    const ch: ProjectChapter = {
      id: generateSafeId('ch'),
      title: newChapterTitle.trim(),
      status: 'not_started',
      wordCount: Math.max(0, Math.floor(Number(newChapterWords) || 0)),
      order: project.chapters.length,
    };
    await onUpdateProject(project.id, {
      chapters: [...project.chapters, ch],
    });
    setNewChapterTitle('');
    setNewChapterWords('0');
  };

  const handleUpdateChapter = async (
    chapterId: string,
    patch: Partial<ProjectChapter>
  ) => {
    const updated = project.chapters.map((ch) =>
      ch.id === chapterId ? { ...ch, ...patch } : ch
    );
    await onUpdateProject(project.id, { chapters: updated });
  };

  const handleDeleteChapter = async (chapterId: string) => {
    const updated = project.chapters.filter((ch) => ch.id !== chapterId);
    await onUpdateProject(project.id, { chapters: updated });
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newResourceTitle.trim()) return;
    const res: ProjectResource = {
      id: generateSafeId('res'),
      title: newResourceTitle.trim(),
      type: newResourceType,
      url: newResourceUrl.trim(),
      done: false,
    };
    await onUpdateProject(project.id, {
      resources: [...project.resources, res],
    });
    setNewResourceTitle('');
    setNewResourceUrl('');
  };

  const handleToggleResource = async (resId: string) => {
    const updated = project.resources.map((r) =>
      r.id === resId ? { ...r, done: !r.done } : r
    );
    await onUpdateProject(project.id, { resources: updated });
  };

  const handleDeleteResource = async (resId: string) => {
    const updated = project.resources.filter((r) => r.id !== resId);
    await onUpdateProject(project.id, { resources: updated });
  };

  const handleAddIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIdeaTitle.trim()) return;
    await onCreateIdea({
      areaId: area.id,
      projectId: project.id,
      title: newIdeaTitle.trim(),
      content: '',
      kind: newIdeaKind,
    });
    setNewIdeaTitle('');
  };

  const safeHref = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
    return null;
  };

  const sourceHref = safeHref(project.sourceUrl);

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            All {area.name}
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenQuickLog(project.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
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

            <button
              type="button"
              onClick={() =>
                onUpdateProject(project.id, { pinned: !project.pinned })
              }
              className={`p-2 rounded-xl border transition-colors ${
                project.pinned
                  ? 'bg-amber-50 border-amber-200 text-amber-600 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-400'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title={project.pinned ? 'Unpin project' : 'Pin project'}
            >
              <Pin className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onOpenEdit(project)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              title="Edit project"
            >
              <Pencil className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateProject(project.id, { archived: !project.archived })
              }
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              title={project.archived ? 'Restore project' : 'Archive project'}
            >
              <Archive className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-200 dark:hover:border-rose-900"
              title="Delete project"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: project.color }}
              />
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 truncate">
                {project.title}
              </h1>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {isWriting
                  ? WRITING_TYPE_LABELS[project.writingType]
                  : LEARNING_TYPE_LABELS[project.learningType]}
              </span>
              {project.startDate && (
                <>
                  <span>·</span>
                  <span>Started {project.startDate}</span>
                </>
              )}
              {project.targetDate && (
                <>
                  <span>·</span>
                  <span>Target {project.targetDate}</span>
                </>
              )}
              {stalled && (
                <>
                  <span>·</span>
                  <span className="text-amber-600 dark:text-amber-400 font-medium inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Stalled ({stallDays}d+ without a completed task)
                  </span>
                </>
              )}
            </div>

            {project.description && (
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {project.description}
              </p>
            )}

            {!isWriting && project.sourceUrl && (
              <div className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                {sourceHref ? (
                  <a
                    href={sourceHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {project.sourceUrl}
                  </a>
                ) : (
                  <span>Source: {project.sourceUrl}</span>
                )}
              </div>
            )}
          </div>

          {/* Status selector */}
          <div className="shrink-0">
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Status
            </label>
            <select
              value={project.status}
              onChange={(e) =>
                onUpdateProject(project.id, {
                  status: e.target.value as ProjectStatus,
                })
              }
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-medium text-slate-800 dark:text-slate-100"
            >
              {PROJECT_STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {PROJECT_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Progress · {progress.label}
            </span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {progress.percent}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${progress.percent}%`,
                backgroundColor: project.color,
              }}
            />
          </div>

          {!isWriting && project.completionMode === 'manual' && (
            <div className="mt-3 flex items-center gap-3">
              <span className="text-xs text-slate-500">Manual %:</span>
              <input
                type="range"
                min={0}
                max={100}
                value={project.manualCompletionPercent}
                onChange={(e) =>
                  onUpdateProject(project.id, {
                    manualCompletionPercent: Number(e.target.value),
                  })
                }
                className="flex-1 max-w-xs accent-sky-600"
              />
              <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                {project.manualCompletionPercent}%
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Delete confirmation banner */}
      {confirmDeleteOpen && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">
              Delete "{project.title}"?
            </p>
            <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
              This removes the project and its word/study logs and project ideas. Linked tasks will remain in {area.name}.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                await onDeleteProject(project);
                onBack();
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-600 text-white hover:bg-rose-700"
            >
              Delete Project
            </button>
          </div>
        </div>
      )}

      {/* Next Action */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Next Action
          </h2>
          <span className="text-xs text-slate-400">
            Shown on project card & Today view
          </span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={nextActionDraft}
            onChange={(e) => setNextActionDraft(e.target.value)}
            placeholder="What is the single next physical step?"
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => handleSaveNextAction(false)}
            className="px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => handleSaveNextAction(true)}
            disabled={!nextActionDraft.trim()}
            className="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-900 text-white dark:bg-white dark:text-slate-900 disabled:opacity-50"
          >
            Save & Add to Today
          </button>
        </div>
      </div>

      {/* Progress & Logs Section */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isWriting ? 'Writing Progress (Last 30 Days)' : 'Study Progress & Log'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {isWriting
                ? `${progress.currentWords.toLocaleString()} words total · Daily goal ${(project.dailyWordGoal ?? defaultDailyWordGoal).toLocaleString()} words`
                : `${formatMinutesCompact(totalStudyMinutes)} studied across ${projectStudyLogs.length} session${projectStudyLogs.length === 1 ? '' : 's'}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenQuickLog(project.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            <Plus className="w-3.5 h-3.5" />
            {isWriting ? 'Add words' : 'Log study'}
          </button>
        </div>

        {isWriting && (
          <>
            <Writing30DayChart
              points={writing30DayPoints}
              targetWordCount={project.targetWordCount}
              dailyGoal={project.dailyWordGoal ?? defaultDailyWordGoal}
              accentColor={project.color}
            />

            {/* Finish-date estimate & unreachable warning */}
            {finishEstimate && project.targetWordCount > 0 && (
              <div
                className={`rounded-xl p-3.5 text-xs ${
                  finishEstimate.isUnreachable
                    ? 'bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                    : 'bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-medium tabular-nums">
                  <span>
                    Recent pace:{' '}
                    {finishEstimate.recentDailyAvg > 0
                      ? `${finishEstimate.recentDailyAvg.toLocaleString()} words/day`
                      : 'No recent logs'}
                  </span>
                  {finishEstimate.estimatedFinishDate && !finishEstimate.isTargetReached && (
                    <span>
                      Estimated finish: {finishEstimate.estimatedFinishDate} (~
                      {finishEstimate.estimatedDaysRemaining}d)
                    </span>
                  )}
                </div>
                {finishEstimate.note && (
                  <p className="mt-1 opacity-90">{finishEstimate.note}</p>
                )}
              </div>
            )}

            {/* Recent word logs */}
            {projectWordLogs.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-500 mb-2">
                  Recent word logs
                </p>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                  {projectWordLogs.slice(0, 12).map((log) => (
                    <div
                      key={log.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium tabular-nums text-slate-800 dark:text-slate-200">
                          {log.date}
                        </span>
                        <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-semibold tabular-nums text-violet-600 dark:text-violet-400">
                          +{log.words.toLocaleString()} words
                        </span>
                        {log.minutes ? (
                          <>
                            <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                            <span className="text-slate-500 tabular-nums">
                              {log.minutes}m
                            </span>
                          </>
                        ) : null}
                        {log.notes && (
                          <p className="text-slate-500 truncate mt-0.5">
                            {log.notes}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteWordLog(log.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                        title="Delete log"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {!isWriting && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {projectStudyLogs.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">
                No study sessions logged for this project yet.
              </p>
            ) : (
              projectStudyLogs.slice(0, 12).map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 tabular-nums">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {log.date}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-semibold text-sky-600 dark:text-sky-400">
                        {formatMinutesCompact(log.minutes)}
                      </span>
                    </div>
                    {log.notes && (
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5 whitespace-pre-wrap">
                        {log.notes}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteStudyLog(log.id)}
                    className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                    title="Delete study log"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Book Chapters / Sections (Writing book projects only) */}
      {isBookWriting && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Chapters / Sections
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Project word count automatically sums all sections ({progress.currentWords.toLocaleString()} words)
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {project.chapters.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Add chapters or sections below to track word counts section-by-section.
              </p>
            ) : (
              project.chapters.map((ch) => (
                <div
                  key={ch.id}
                  className="py-2.5 flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    defaultValue={ch.title}
                    onBlur={(e) => {
                      const val = e.target.value.trim();
                      if (val && val !== ch.title) {
                        handleUpdateChapter(ch.id, { title: val });
                      }
                    }}
                    className="flex-1 min-w-[160px] bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800 rounded-lg px-2 py-1"
                  />
                  <select
                    value={ch.status}
                    onChange={(e) =>
                      handleUpdateChapter(ch.id, {
                        status: e.target.value as ChapterStatus,
                      })
                    }
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
                  >
                    {(Object.keys(CHAPTER_STATUS_LABELS) as ChapterStatus[]).map(
                      (st) => (
                        <option key={st} value={st}>
                          {CHAPTER_STATUS_LABELS[st]}
                        </option>
                      )
                    )}
                  </select>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      defaultValue={ch.wordCount}
                      onBlur={(e) => {
                        const wc = Math.max(
                          0,
                          Math.floor(Number(e.target.value) || 0)
                        );
                        if (wc !== ch.wordCount) {
                          handleUpdateChapter(ch.id, { wordCount: wc });
                        }
                      }}
                      className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-right tabular-nums text-slate-900 dark:text-slate-100"
                    />
                    <span className="text-[11px] text-slate-400">words</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteChapter(ch.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-500"
                    title="Delete chapter"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddChapter} className="flex flex-wrap gap-2 pt-2">
            <input
              type="text"
              value={newChapterTitle}
              onChange={(e) => setNewChapterTitle(e.target.value)}
              placeholder="Add chapter or section..."
              className="flex-1 min-w-[160px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
            />
            <input
              type="number"
              min={0}
              value={newChapterWords}
              onChange={(e) => setNewChapterWords(e.target.value)}
              placeholder="Words"
              className="w-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm tabular-nums text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!newChapterTitle.trim()}
              className="px-3.5 py-1.5 rounded-xl text-xs font-medium bg-slate-900 text-white dark:bg-white dark:text-slate-900 disabled:opacity-40"
            >
              Add Section
            </button>
          </form>
        </div>
      )}

      {/* Milestones Section */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Milestones
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isWriting
                ? 'Stages like Outline, First draft, Revision, and Submit.'
                : 'Modules or chapters — completing tasks updates progress automatically.'}
            </p>
          </div>

          {project.milestones.length === 0 && availableTemplates.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-indigo-500" />
                Apply template:
              </span>
              {availableTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={applyingTpl}
                  onClick={async () => {
                    setApplyingTpl(true);
                    try {
                      await onApplyTemplate(project, tpl);
                    } finally {
                      setApplyingTpl(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          {project.milestones.map((ms) => {
            const msProg = getMilestoneTaskProgress(
              ms.id,
              ms.status,
              projectTasks
            );
            const isExpanded = expandedMilestoneId === ms.id;
            return (
              <div
                key={ms.id}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleCycleMilestoneStatus(ms)}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                    title="Click to cycle status (Not started → In progress → Done)"
                  >
                    {ms.status === 'done' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    ) : ms.status === 'in_progress' ? (
                      <Clock className="w-5 h-5 text-indigo-500 shrink-0" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-300 dark:text-slate-600 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          ms.status === 'done'
                            ? 'line-through text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {ms.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        <span>{MILESTONE_STATUS_LABELS[ms.status]}</span>
                        {ms.targetDate && (
                          <>
                            <span>·</span>
                            <span>Target {ms.targetDate}</span>
                          </>
                        )}
                        {msProg.totalTasks > 0 && (
                          <>
                            <span>·</span>
                            <span>
                              {msProg.doneTasks}/{msProg.totalTasks} tasks ({msProg.percent}%)
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {!isWriting && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMilestoneId(isExpanded ? null : ms.id)
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Notes
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteMilestone(ms.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-500"
                      title="Delete milestone"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {msProg.totalTasks > 0 && (
                  <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${msProg.percent}%`,
                        backgroundColor:
                          ms.status === 'done' ? '#10b981' : project.color,
                      }}
                    />
                  </div>
                )}

                {/* Learning "What I learned" notes per milestone */}
                {!isWriting && isExpanded && (
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      What I learned
                    </label>
                    <textarea
                      rows={3}
                      defaultValue={ms.learnedNotes}
                      onBlur={(e) =>
                        handleUpdateMilestoneNotes(ms.id, e.target.value)
                      }
                      placeholder="Key concepts, formulas, or takeaways from this module..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-800 dark:text-slate-200 resize-y"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <form onSubmit={handleAddMilestone} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={newMilestoneTitle}
            onChange={(e) => setNewMilestoneTitle(e.target.value)}
            placeholder={
              isWriting
                ? 'Add milestone (e.g., First draft, Revision)...'
                : 'Add milestone (e.g., Module 5, Chapter 4)...'
            }
            className="flex-1 min-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
          <input
            type="date"
            value={newMilestoneTargetDate}
            onChange={(e) => setNewMilestoneTargetDate(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200"
          />
          <button
            type="submit"
            disabled={!newMilestoneTitle.trim()}
            className="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-900 text-white dark:bg-white dark:text-slate-900 disabled:opacity-40"
          >
            Add Milestone
          </button>
        </form>
      </div>

      {/* Linked Tasks (reusing TaskRowItem) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
        <div className="p-5 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Project Tasks
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {openProjectTasks.length} open · {doneProjectTasks.length} done
            </span>
          </div>

          <form onSubmit={handleAddTask} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add a task linked to this project..."
              className="flex-1 min-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
            {project.milestones.length > 0 && (
              <select
                value={newTaskMilestoneId}
                onChange={(e) => setNewTaskMilestoneId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="">No milestone</option>
                {project.milestones.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            )}
            <input
              type="date"
              value={newTaskDueDate}
              onChange={(e) => setNewTaskDueDate(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200"
            />
            <button
              type="submit"
              disabled={!newTaskTitle.trim()}
              className="px-3.5 py-2 rounded-xl text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              Add Task
            </button>
          </form>
        </div>

        <div>
          {projectTasks.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No tasks linked to this project yet.
            </div>
          ) : (
            projectTasks.map((t) => (
              <TaskRowItem
                key={t.id}
                task={t}
                allTasks={allTasks}
                areasMap={areasMap}
                todayStr={todayStr}
                showAreaLabel={false}
                accentColor={project.color}
                onToggleStatus={onToggleTaskStatus}
                onSelectTask={onSelectTask}
                onQuickAssign={onQuickAssignTask}
              />
            ))
          )}
        </div>
      </div>

      {/* Writing Ideas (for Writing projects) OR Resources (for Learning projects) */}
      {isWriting ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Project Ideas & Quotes
            </h2>
          </div>

          <form onSubmit={handleAddIdea} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={newIdeaTitle}
              onChange={(e) => setNewIdeaTitle(e.target.value)}
              placeholder="Jot down an angle, quote, or scene note..."
              className="flex-1 min-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
            <select
              value={newIdeaKind}
              onChange={(e) => setNewIdeaKind(e.target.value as WritingIdeaKind)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="idea">Idea</option>
              <option value="quote">Quote</option>
              <option value="note">Note</option>
            </select>
            <button
              type="submit"
              disabled={!newIdeaTitle.trim()}
              className="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-900 text-white dark:bg-white dark:text-slate-900 disabled:opacity-40"
            >
              Add
            </button>
          </form>

          {projectIdeas.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {projectIdeas.map((idea) => (
                <div
                  key={idea.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="text-[11px] uppercase tracking-wide text-slate-400 mr-2">
                      {idea.kind}
                    </span>
                    <span className="text-sm text-slate-800 dark:text-slate-200">
                      {idea.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTurnIdeaIntoTask(idea)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      Task
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteIdea(idea.id)}
                      className="p-1 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-sky-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Resources
            </h2>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {project.resources.length === 0 ? (
              <p className="text-xs text-slate-400 py-1">
                Add links, books, or videos for this learning project.
              </p>
            ) : (
              project.resources.map((res) => {
                const href = safeHref(res.url);
                return (
                  <div
                    key={res.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={res.done}
                        onChange={() => handleToggleResource(res.id)}
                        className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      />
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium truncate ${
                            res.done
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {res.title}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-400">
                          <span className="capitalize">{res.type}</span>
                          {href && (
                            <>
                              <span>·</span>
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline truncate"
                              >
                                Open
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteResource(res.id)}
                      className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleAddResource} className="flex flex-wrap gap-2 pt-1">
            <input
              type="text"
              value={newResourceTitle}
              onChange={(e) => setNewResourceTitle(e.target.value)}
              placeholder="Resource title (book, video, docs)..."
              className="flex-1 min-w-[160px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
            />
            <select
              value={newResourceType}
              onChange={(e) =>
                setNewResourceType(e.target.value as LearningResourceType)
              }
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="link">Link</option>
              <option value="book">Book</option>
              <option value="video">Video</option>
              <option value="other">Other</option>
            </select>
            <input
              type="text"
              value={newResourceUrl}
              onChange={(e) => setNewResourceUrl(e.target.value)}
              placeholder="URL (optional)"
              className="w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!newResourceTitle.trim()}
              className="px-3.5 py-1.5 rounded-xl text-xs font-medium bg-slate-900 text-white dark:bg-white dark:text-slate-900 disabled:opacity-40"
            >
              Add Resource
            </button>
          </form>
        </div>
      )}

      {/* General Notes */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Project Notes
          </h2>
          {notesSavedToast && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              Saved
            </span>
          )}
        </div>
        <textarea
          rows={5}
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          onBlur={handleSaveNotes}
          placeholder="Outline ideas, key references, scratchpad..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-y"
        />
      </div>
    </div>
  );
};
