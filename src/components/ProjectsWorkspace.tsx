import React, { useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Edit3,
  FolderPlus,
  PenTool,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Area } from '../types/planner';
import {
  CreateProjectInput,
  PROJECT_STAGES,
  ProjectKind,
  ProjectMilestone,
  ProjectStage,
  UpdateProjectInput,
  WorkspaceProject,
  getProjectStageLabel,
} from '../types/modules';
import { formatReadableDate } from '../utils/plannerUtils';

interface ProjectsWorkspaceProps {
  area: Area;
  todayStr: string;
  projects: WorkspaceProject[];
  onCreateProject: (input: CreateProjectInput) => Promise<void>;
  onUpdateProject: (
    projectId: string,
    input: UpdateProjectInput
  ) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onAddTaskToArea: (
    title: string,
    areaId: string,
    dueDate: string | null
  ) => Promise<void>;
}

type ProjectFilter = 'active' | 'completed' | 'archived' | 'all';

function inferDefaultKind(areaName: string): ProjectKind {
  const lower = areaName.toLowerCase();
  if (lower.includes('writ')) return 'writing';
  if (lower.includes('learn') || lower.includes('study')) return 'learning';
  return 'general';
}

function defaultMetricForKind(kind: ProjectKind): {
  label: string;
  target: number;
  step: number;
} {
  if (kind === 'writing') return { label: 'Words', target: 5000, step: 250 };
  if (kind === 'learning') return { label: 'Lessons', target: 12, step: 1 };
  return { label: 'Steps', target: 10, step: 1 };
}

export const ProjectsWorkspace: React.FC<ProjectsWorkspaceProps> = ({
  area,
  todayStr,
  projects,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onAddTaskToArea,
}) => {
  const defaultKind = useMemo(() => inferDefaultKind(area.name), [area.name]);

  const areaProjects = useMemo(
    () => projects.filter((p) => p.areaId === area.id),
    [projects, area.id]
  );

  const [filter, setFilter] = useState<ProjectFilter>('active');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingProject, setEditingProject] = useState<WorkspaceProject | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [milestoneDrafts, setMilestoneDrafts] = useState<Record<string, string>>(
    {}
  );
  const [metricInputDrafts, setMetricInputDrafts] = useState<
    Record<string, string>
  >({});
  const [sentNoticeKey, setSentNoticeKey] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ProjectKind>(defaultKind);
  const [stage, setStage] = useState<ProjectStage>('outline');
  const [summary, setSummary] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [metricLabel, setMetricLabel] = useState(
    defaultMetricForKind(defaultKind).label
  );
  const [metricCurrent, setMetricCurrent] = useState('0');
  const [metricTarget, setMetricTarget] = useState(
    String(defaultMetricForKind(defaultKind).target)
  );
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const openCreateForm = () => {
    const defaults = defaultMetricForKind(defaultKind);
    setEditingProject(null);
    setTitle('');
    setKind(defaultKind);
    setStage('outline');
    setSummary('');
    setTargetDate('');
    setMetricLabel(defaults.label);
    setMetricCurrent('0');
    setMetricTarget(String(defaults.target));
    setNotes('');
    setShowForm(true);
  };

  const openEditForm = (project: WorkspaceProject) => {
    setEditingProject(project);
    setTitle(project.title);
    setKind(project.kind);
    setStage(project.stage);
    setSummary(project.summary);
    setTargetDate(project.targetDate || '');
    setMetricLabel(project.metricLabel);
    setMetricCurrent(String(project.metricCurrent));
    setMetricTarget(String(project.metricTarget));
    setNotes(project.notes);
    setShowForm(true);
  };

  const handleKindChangeInForm = (nextKind: ProjectKind) => {
    setKind(nextKind);
    if (!editingProject) {
      const defaults = defaultMetricForKind(nextKind);
      setMetricLabel(defaults.label);
      setMetricTarget(String(defaults.target));
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    setIsSubmitting(true);
    try {
      const parsedCurrent = Math.max(0, Number(metricCurrent) || 0);
      const parsedTarget = Math.max(0, Number(metricTarget) || 0);

      if (editingProject) {
        await onUpdateProject(editingProject.id, {
          title: cleanTitle,
          kind,
          stage,
          summary,
          targetDate: targetDate || null,
          metricLabel: metricLabel.trim() || defaultMetricForKind(kind).label,
          metricCurrent: parsedCurrent,
          metricTarget: parsedTarget,
          notes,
        });
      } else {
        await onCreateProject({
          areaId: area.id,
          title: cleanTitle,
          kind,
          stage,
          summary,
          targetDate: targetDate || null,
          metricLabel: metricLabel.trim() || defaultMetricForKind(kind).label,
          metricCurrent: parsedCurrent,
          metricTarget: parsedTarget,
          notes,
        });
      }
      setShowForm(false);
      setEditingProject(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return areaProjects.filter((p) => {
      if (filter === 'active' && (p.archived || p.stage === 'completed')) {
        return false;
      }
      if (filter === 'completed' && (p.archived || p.stage !== 'completed')) {
        return false;
      }
      if (filter === 'archived' && !p.archived) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q)
      );
    });
  }, [areaProjects, filter, search]);

  const stats = useMemo(() => {
    const active = areaProjects.filter(
      (p) => !p.archived && p.stage !== 'completed'
    );
    const completed = areaProjects.filter(
      (p) => !p.archived && p.stage === 'completed'
    );
    let milestonesDone = 0;
    let milestonesTotal = 0;
    for (const p of active) {
      milestonesTotal += p.milestones.length;
      milestonesDone += p.milestones.filter((m) => m.done).length;
    }
    return {
      activeCount: active.length,
      completedCount: completed.length,
      milestonesDone,
      milestonesTotal,
    };
  }, [areaProjects]);

  const handleAddMilestone = async (project: WorkspaceProject) => {
    const text = (milestoneDrafts[project.id] || '').trim();
    if (!text) return;
    const next: ProjectMilestone[] = [
      ...project.milestones,
      {
        id: `ms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: text,
        done: false,
      },
    ];
    setMilestoneDrafts((prev) => ({ ...prev, [project.id]: '' }));
    await onUpdateProject(project.id, { milestones: next });
  };

  const handleToggleMilestone = async (
    project: WorkspaceProject,
    milestoneId: string
  ) => {
    const next = project.milestones.map((m) =>
      m.id === milestoneId ? { ...m, done: !m.done } : m
    );
    await onUpdateProject(project.id, { milestones: next });
  };

  const handleRemoveMilestone = async (
    project: WorkspaceProject,
    milestoneId: string
  ) => {
    const next = project.milestones.filter((m) => m.id !== milestoneId);
    await onUpdateProject(project.id, { milestones: next });
  };

  const handleQuickBumpMetric = async (
    project: WorkspaceProject,
    delta: number
  ) => {
    const nextVal = Math.max(0, project.metricCurrent + delta);
    await onUpdateProject(project.id, { metricCurrent: nextVal });
  };

  const handleSetExactMetric = async (project: WorkspaceProject) => {
    const raw = metricInputDrafts[project.id];
    if (raw === undefined || raw === '') return;
    const parsed = Math.max(0, Number(raw) || 0);
    setMetricInputDrafts((prev) => {
      const next = { ...prev };
      delete next[project.id];
      return next;
    });
    await onUpdateProject(project.id, { metricCurrent: parsed });
  };

  const handleSendToTasks = async (
    project: WorkspaceProject,
    stepTitle?: string,
    noticeKey?: string
  ) => {
    const taskTitle = stepTitle
      ? `${project.title}: ${stepTitle}`
      : `Work on ${project.title}`;
    await onAddTaskToArea(taskTitle, area.id, todayStr);
    const key = noticeKey || project.id;
    setSentNoticeKey(key);
    window.setTimeout(() => {
      setSentNoticeKey((curr) => (curr === key ? null : curr));
    }, 2200);
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip & Primary Action */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center flex-wrap gap-x-6 gap-y-2">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Active
            </div>
            <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {stats.activeCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Completed
            </div>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {stats.completedCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Milestones
            </div>
            <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {stats.milestonesDone}
              <span className="text-sm font-normal text-slate-400">
                /{stats.milestonesTotal}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 whitespace-nowrap shrink-0"
        >
          <FolderPlus className="w-4 h-4" />
          New Project
        </button>
      </div>

      {/* Create / Edit Project Form */}
      {showForm && (
        <form
          onSubmit={handleSubmitForm}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingProject ? 'Edit Project' : 'New Project'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingProject(null);
              }}
              aria-label="Close project form"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Project Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  kind === 'writing'
                    ? 'e.g., Chapter 4 Essay or Newsletter Series'
                    : kind === 'learning'
                    ? 'e.g., TypeScript Architecture Course'
                    : 'Project name'
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Track Type
              </label>
              <select
                value={kind}
                onChange={(e) =>
                  handleKindChangeInForm(e.target.value as ProjectKind)
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="writing">Writing</option>
                <option value="learning">Learning</option>
                <option value="general">General Project</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Stage
              </label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as ProjectStage)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                {PROJECT_STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {getProjectStageLabel(s.id, kind)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Target Date (optional)
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Metric
                </label>
                <input
                  type="text"
                  value={metricLabel}
                  onChange={(e) => setMetricLabel(e.target.value)}
                  placeholder="Words"
                  className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Current
                </label>
                <input
                  type="number"
                  min={0}
                  value={metricCurrent}
                  onChange={(e) => setMetricCurrent(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Target
                </label>
                <input
                  type="number"
                  min={0}
                  value={metricTarget}
                  onChange={(e) => setMetricTarget(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Goal / Summary
              </label>
              <input
                type="text"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="What does finished look like?"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Workspace Notes & References
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Outline ideas, book links, research notes, or key takeaways..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingProject(null);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !title.trim()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
            >
              {editingProject ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-1">
          {(['active', 'completed', 'archived', 'all'] as ProjectFilter[]).map(
            (tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  filter === tab
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab}
              </button>
            )
          )}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter projects..."
          className="min-h-[40px] w-full sm:w-60 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
        />
      </div>

      {/* Projects List */}
      {filteredProjects.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-8 text-center">
          {defaultKind === 'writing' ? (
            <PenTool className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          ) : (
            <BookOpen className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          )}
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {areaProjects.length === 0
              ? `No ${area.name.toLowerCase()} yet`
              : 'No projects match this filter'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Track drafts, courses, word or lesson targets, and milestones, then send any step straight to Today&apos;s tasks.
          </p>
          {areaProjects.length === 0 && (
            <button
              type="button"
              onClick={openCreateForm}
              className="mt-4 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
            >
              Create First Project
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredProjects.map((project) => {
            const isExpanded = expandedId === project.id;
            const doneMilestones = project.milestones.filter(
              (m) => m.done
            ).length;
            const totalMilestones = project.milestones.length;
            const pct =
              project.metricTarget > 0
                ? Math.min(
                    100,
                    Math.round(
                      (project.metricCurrent / project.metricTarget) * 100
                    )
                  )
                : 0;
            const quickStep =
              project.metricLabel.toLowerCase().includes('word') ? 250 : 1;

            return (
              <article
                key={project.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden"
              >
                <div className="p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : project.id)
                      }
                      className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                    >
                      <span className="mt-1 text-slate-400 shrink-0">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                          {project.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {getProjectStageLabel(project.stage, project.kind)}
                          {project.targetDate &&
                            ` · Target ${formatReadableDate(
                              project.targetDate,
                              todayStr
                            )}`}
                          {totalMilestones > 0 &&
                            ` · ${doneMilestones} of ${totalMilestones} milestones`}
                          {project.archived && ' · Archived'}
                        </p>
                        {project.summary && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-2">
                            {project.summary}
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <select
                        aria-label={`Stage for ${project.title}`}
                        value={project.stage}
                        onChange={(e) =>
                          void onUpdateProject(project.id, {
                            stage: e.target.value as ProjectStage,
                          })
                        }
                        className="min-h-[36px] px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200"
                      >
                        {PROJECT_STAGES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {getProjectStageLabel(s.id, project.kind)}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => openEditForm(project)}
                        aria-label={`Edit ${project.title}`}
                        className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Metric Progress Bar & Quick Increment */}
                  {project.metricTarget > 0 && (
                    <div className="space-y-1.5 pl-6">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600 dark:text-slate-300 tabular-nums font-medium">
                          {project.metricCurrent.toLocaleString()} /{' '}
                          {project.metricTarget.toLocaleString()}{' '}
                          {project.metricLabel}{' '}
                          <span className="text-slate-400">({pct}%)</span>
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void handleQuickBumpMetric(project, quickStep)
                            }
                            className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 tabular-nums"
                          >
                            +{quickStep}
                          </button>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              placeholder="Set"
                              value={metricInputDrafts[project.id] ?? ''}
                              onChange={(e) =>
                                setMetricInputDrafts((prev) => ({
                                  ...prev,
                                  [project.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSetExactMetric(project);
                                }
                              }}
                              className="w-16 px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-800 dark:text-slate-100 tabular-nums"
                            />
                            {metricInputDrafts[project.id] && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSetExactMetric(project)
                                }
                                className="px-2 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-semibold"
                              >
                                Update
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: area.color,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Expanded Milestones, Notes & Actions */}
                {isExpanded && (
                  <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 space-y-4">
                    {/* Milestones Checklist */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Milestones ({doneMilestones}/{totalMilestones})
                        </h4>
                        <button
                          type="button"
                          onClick={() => void handleSendToTasks(project)}
                          className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          {sentNoticeKey === project.id
                            ? 'Added to Today Tasks'
                            : 'Add work session to Tasks'}
                        </button>
                      </div>

                      {project.milestones.length > 0 && (
                        <ul className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          {project.milestones.map((m) => {
                            const noticeKey = `${project.id}_${m.id}`;
                            return (
                              <li
                                key={m.id}
                                className="px-3 py-2 flex items-center justify-between gap-2"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleMilestone(project, m.id)
                                  }
                                  className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                                >
                                  <span
                                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                      m.done
                                        ? 'bg-emerald-500 border-emerald-500 text-white'
                                        : 'border-slate-300 dark:border-slate-600'
                                    }`}
                                  >
                                    {m.done && <Check className="w-3 h-3" />}
                                  </span>
                                  <span
                                    className={`text-xs truncate ${
                                      m.done
                                        ? 'line-through text-slate-400'
                                        : 'text-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    {m.title}
                                  </span>
                                </button>

                                <div className="flex items-center gap-1 shrink-0">
                                  {!m.done && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleSendToTasks(
                                          project,
                                          m.title,
                                          noticeKey
                                        )
                                      }
                                      className="px-2 py-1 rounded-md text-[11px] font-medium text-slate-500 hover:text-sky-600 dark:hover:text-sky-400"
                                      title="Send this milestone to Today's tasks"
                                    >
                                      {sentNoticeKey === noticeKey
                                        ? 'Sent'
                                        : 'To Tasks'}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleRemoveMilestone(project, m.id)
                                    }
                                    aria-label={`Remove milestone ${m.title}`}
                                    className="p-1 text-slate-400 hover:text-rose-500"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={milestoneDrafts[project.id] || ''}
                          onChange={(e) =>
                            setMilestoneDrafts((prev) => ({
                              ...prev,
                              [project.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleAddMilestone(project);
                            }
                          }}
                          placeholder="Add a milestone (e.g., Finish draft of Chapter 2)..."
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddMilestone(project)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add
                        </button>
                      </div>
                    </div>

                    {/* Notes */}
                    {project.notes && (
                      <div>
                        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Notes
                        </h4>
                        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {project.notes}
                        </p>
                      </div>
                    )}

                    {/* Footer Controls */}
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateProject(project.id, {
                            archived: !project.archived,
                          })
                        }
                        className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1.5"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        {project.archived ? 'Restore Project' : 'Archive'}
                      </button>

                      {confirmDeleteId === project.id ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-rose-600 dark:text-rose-400">
                            Delete permanently?
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteProject(project.id);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(project.id)}
                          className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
