import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  DollarSign,
  FolderKanban,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import {
  MilestoneStatus,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_ORDER,
  Project,
  ProjectExpense,
  ProjectStatus,
} from '../projects/types';
import {
  createProjectV2,
  deleteProjectV2,
  updateProjectV2,
} from '../projects/projectsRepository';
import { createTask, generateSafeId } from '../services/plannerRepository';
import { TaskRowItem } from '../components/TaskRowItem';
import { formatReadableDate } from '../utils/plannerUtils';

interface HomeProjectsTabProps {
  uid: string;
  area: Area;
  todayStr: string;
  projects: Project[];
  allTasks: Task[];
  areasMap: Map<string, Area>;
  activeAreas: Area[];
  onToggleTask: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onToggleStarTask: (task: Task) => void;
  onStatusMessage: (msg: string) => void;
}

const CURRENCY_FMT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});

export const HomeProjectsTab: React.FC<HomeProjectsTabProps> = ({
  uid,
  area,
  todayStr,
  projects,
  allTasks,
  areasMap,
  activeAreas,
  onToggleTask,
  onSelectTask,
  onToggleStarTask,
  onStatusMessage,
}) => {
  const areaProjects = useMemo(
    () => projects.filter((p) => p.areaId === area.id && !p.archived),
    [projects, area.id]
  );

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newTargetDate, setNewTargetDate] = useState('');
  const [newBudget, setNewBudget] = useState('');
  const [creating, setCreating] = useState(false);

  // Detail screen inline state
  const [budgetDraft, setBudgetDraft] = useState('');
  const [editingBudget, setEditingBudget] = useState(false);
  const [expDesc, setExpDesc] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(todayStr);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);

  const selectedProject = useMemo(
    () => areaProjects.find((p) => p.id === selectedProjectId) || null,
    [areaProjects, selectedProjectId]
  );

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const parsedBudget = newBudget.trim() ? Number(newBudget) : null;
      const id = await createProjectV2(uid, {
        areaId: area.id,
        kind: 'home',
        title: newTitle.trim(),
        description: newDescription.trim(),
        status: 'active',
        targetDate: newTargetDate || null,
        color: area.color || '#0d9488',
        budget: parsedBudget !== null && Number.isFinite(parsedBudget) ? parsedBudget : null,
        spent: 0,
        expenses: [],
      });
      setSelectedProjectId(id);
      setNewTitle('');
      setNewDescription('');
      setNewTargetDate('');
      setNewBudget('');
      setCreateOpen(false);
      onStatusMessage('House project created.');
    } finally {
      setCreating(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !expDesc.trim() || !expAmount.trim()) return;
    const amt = Number(expAmount);
    if (!Number.isFinite(amt) || amt < 0) return;

    const entry: ProjectExpense = {
      id: generateSafeId('exp'),
      date: expDate || todayStr,
      description: expDesc.trim(),
      vendor: expVendor.trim(),
      amount: Math.round(amt * 100) / 100,
    };
    await updateProjectV2(selectedProject.id, {
      expenses: [entry, ...selectedProject.expenses],
    });
    setExpDesc('');
    setExpVendor('');
    setExpAmount('');
    onStatusMessage('Expense recorded.');
  };

  const handleDeleteExpense = async (expId: string) => {
    if (!selectedProject) return;
    await updateProjectV2(selectedProject.id, {
      expenses: selectedProject.expenses.filter((e) => e.id !== expId),
    });
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !newMilestoneTitle.trim()) return;
    const next = [
      ...selectedProject.milestones,
      {
        id: generateSafeId('ms'),
        title: newMilestoneTitle.trim(),
        targetDate: null,
        status: 'not_started' as MilestoneStatus,
        learnedNotes: '',
        order: selectedProject.milestones.length,
      },
    ];
    await updateProjectV2(selectedProject.id, { milestones: next });
    setNewMilestoneTitle('');
  };

  const handleCycleMilestone = async (msId: string) => {
    if (!selectedProject) return;
    const next = selectedProject.milestones.map((m) => {
      if (m.id !== msId) return m;
      const nextStatus: MilestoneStatus =
        m.status === 'not_started'
          ? 'in_progress'
          : m.status === 'in_progress'
          ? 'done'
          : 'not_started';
      return { ...m, status: nextStatus };
    });
    await updateProjectV2(selectedProject.id, { milestones: next });
  };

  const handleAddLinkedTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !newTaskTitle.trim()) return;
    await createTask(uid, {
      title: newTaskTitle.trim(),
      areaId: area.id,
      projectId: selectedProject.id,
    });
    setNewTaskTitle('');
    onStatusMessage('Task added to project.');
  };

  // Detail View
  if (selectedProject) {
    const projectTasks = allTasks.filter(
      (t) => t.projectId === selectedProject.id && t.parentId === null
    );
    const openProjectTasks = projectTasks.filter((t) => t.status === 'open');
    const doneProjectTasks = projectTasks.filter((t) => t.status === 'done');
    const budget = selectedProject.budget;
    const spent = selectedProject.spent;
    const pct = budget && budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
    const overBudget = budget !== null && spent > budget;

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedProjectId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All house projects
          </button>

          <div className="flex items-center gap-2">
            <select
              value={selectedProject.status}
              onChange={(e) =>
                updateProjectV2(selectedProject.id, {
                  status: e.target.value as ProjectStatus,
                })
              }
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200"
            >
              {PROJECT_STATUS_ORDER.map((st) => (
                <option key={st} value={st}>
                  {PROJECT_STATUS_LABELS[st]}
                </option>
              ))}
            </select>

            {confirmDeleteProjectId === selectedProject.id ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={async () => {
                    await deleteProjectV2(selectedProject.id);
                    setConfirmDeleteProjectId(null);
                    setSelectedProjectId(null);
                    onStatusMessage('House project deleted.');
                  }}
                  className="px-2.5 py-1 rounded text-xs font-medium bg-rose-600 text-white"
                >
                  Confirm delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteProjectId(null)}
                  className="p-1 text-slate-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteProjectId(selectedProject.id)}
                className="p-1.5 rounded-md text-slate-400 hover:text-rose-600"
                title="Delete project"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Project Header */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {selectedProject.title}
          </h2>
          {selectedProject.description && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {selectedProject.description}
            </p>
          )}
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-x-2">
            <span>{PROJECT_STATUS_LABELS[selectedProject.status]}</span>
            {selectedProject.targetDate && (
              <>
                <span>·</span>
                <span>Target {formatReadableDate(selectedProject.targetDate, todayStr)}</span>
              </>
            )}
            <span>·</span>
            <span>
              {doneProjectTasks.length}/{projectTasks.length} tasks done
            </span>
          </div>
        </div>

        {/* Budget & Expenses */}
        <section className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <DollarSign className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              Budget & Expenses
            </div>
            {editingBudget ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  placeholder="Budget $"
                  value={budgetDraft}
                  onChange={(e) => setBudgetDraft(e.target.value)}
                  className="w-28 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const val = budgetDraft.trim() ? Number(budgetDraft) : null;
                    await updateProjectV2(selectedProject.id, {
                      budget: val !== null && Number.isFinite(val) ? val : null,
                    });
                    setEditingBudget(false);
                  }}
                  className="px-2 py-1 rounded text-xs font-medium bg-teal-600 text-white"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingBudget(false)}
                  className="p-1 text-slate-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setBudgetDraft(budget !== null ? String(budget) : '');
                  setEditingBudget(true);
                }}
                className="text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline"
              >
                {budget !== null ? 'Edit budget' : 'Set budget'}
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between text-xs tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {CURRENCY_FMT.format(spent)} spent
              </span>
              {budget !== null && (
                <span
                  className={
                    overBudget
                      ? 'text-rose-600 dark:text-rose-400 font-medium'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {overBudget
                    ? `${CURRENCY_FMT.format(spent - budget)} over ${CURRENCY_FMT.format(budget)} budget`
                    : `${CURRENCY_FMT.format(budget - spent)} remaining of ${CURRENCY_FMT.format(budget)}`}
                </span>
              )}
            </div>
            {budget !== null && budget > 0 && (
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    overBudget ? 'bg-rose-500' : 'bg-teal-600'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}
          </div>

          {/* Add Expense Row */}
          <form
            onSubmit={handleAddExpense}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800"
          >
            <input
              type="text"
              placeholder="Expense description (e.g. Lumber, Paint)"
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              className="sm:col-span-4 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <input
              type="text"
              placeholder="Vendor (optional)"
              value={expVendor}
              onChange={(e) => setExpVendor(e.target.value)}
              className="sm:col-span-3 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <input
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              className="sm:col-span-2 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <input
              type="number"
              step="0.01"
              min={0}
              placeholder="$0.00"
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              className="sm:col-span-2 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
            />
            <button
              type="submit"
              disabled={!expDesc.trim() || !expAmount.trim()}
              className="sm:col-span-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
            >
              Add
            </button>
          </form>

          {selectedProject.expenses.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-md">
              {selectedProject.expenses.map((exp) => (
                <div
                  key={exp.id}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {exp.description}
                    </span>
                    <span className="ml-2 text-slate-400 tabular-nums">
                      {formatReadableDate(exp.date, todayStr)}
                      {exp.vendor ? ` · ${exp.vendor}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                      {CURRENCY_FMT.format(exp.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteExpense(exp.id)}
                      className="text-slate-300 hover:text-rose-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Milestones */}
        <section className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-3">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Milestones
          </div>
          <form onSubmit={handleAddMilestone} className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Add milestone (e.g. Get 3 contractor quotes, Demolition, Paint)..."
              value={newMilestoneTitle}
              onChange={(e) => setNewMilestoneTitle(e.target.value)}
              className="flex-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <button
              type="submit"
              disabled={!newMilestoneTitle.trim()}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
            >
              Add
            </button>
          </form>
          {selectedProject.milestones.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {selectedProject.milestones.map((ms) => (
                <div
                  key={ms.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => handleCycleMilestone(ms.id)}
                    className="flex items-center gap-2.5 text-left"
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center ${
                        ms.status === 'done'
                          ? 'bg-teal-600 border-teal-600 text-white'
                          : ms.status === 'in_progress'
                          ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {ms.status === 'done' && <Check className="w-3 h-3" />}
                    </span>
                    <span
                      className={
                        ms.status === 'done'
                          ? 'line-through text-slate-400'
                          : 'text-slate-800 dark:text-slate-200 font-medium'
                      }
                    >
                      {ms.title}
                    </span>
                    {ms.status === 'in_progress' && (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400">
                        In progress
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateProjectV2(selectedProject.id, {
                        milestones: selectedProject.milestones.filter((m) => m.id !== ms.id),
                      })
                    }
                    className="text-slate-300 hover:text-rose-500"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Linked Tasks */}
        <section className="space-y-2.5">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Project Tasks ({openProjectTasks.length} open)
          </div>
          <form onSubmit={handleAddLinkedTask} className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Add a task for this house project..."
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              className="flex-1 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!newTaskTitle.trim()}
              className="px-3 py-2 rounded-md text-xs font-medium bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-40"
            >
              Add task
            </button>
          </form>

          {projectTasks.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
              {[...openProjectTasks, ...doneProjectTasks].map((task) => (
                <TaskRowItem
                  key={task.id}
                  task={task}
                  allTasks={allTasks}
                  areasMap={areasMap}
                  activeAreas={activeAreas}
                  todayStr={todayStr}
                  showAreaLabel={false}
                  accentColor={area.color}
                  onToggleStatus={onToggleTask}
                  onSelectTask={onSelectTask}
                  onToggleStar={onToggleStarTask}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Projects List View
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Track repairs, renovations, milestones, tasks, and budgets in one place.
        </p>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          New project
        </button>
      </div>

      {createOpen && (
        <form
          onSubmit={handleCreateProject}
          className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              New House Project
            </h3>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Project name (e.g. Back deck stain, Basement shelving)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="sm:col-span-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <input
              type="number"
              step="0.01"
              min={0}
              placeholder="Budget $ (optional)"
              value={newBudget}
              onChange={(e) => setNewBudget(e.target.value)}
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
            />
            <input
              type="date"
              value={newTargetDate}
              onChange={(e) => setNewTargetDate(e.target.value)}
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <textarea
              rows={2}
              placeholder="Scope or notes (optional)"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              className="sm:col-span-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-3 py-1.5 rounded-md text-xs text-slate-600 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating || !newTitle.trim()}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-40"
            >
              {creating ? 'Creating...' : 'Create project'}
            </button>
          </div>
        </form>
      )}

      {areaProjects.length === 0 ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 bg-white dark:bg-slate-900 text-center space-y-2">
          <FolderKanban className="w-7 h-7 mx-auto text-teal-600 dark:text-teal-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No house projects yet
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Plan repairs, upgrades, or seasonal renovations with tasks, milestones, and budget tracking.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {areaProjects.map((proj) => {
            const pTasks = allTasks.filter(
              (t) => t.projectId === proj.id && t.parentId === null
            );
            const openTasks = pTasks.filter((t) => t.status === 'open');
            const doneTasks = pTasks.filter((t) => t.status === 'done');
            const progressPct =
              pTasks.length > 0
                ? Math.round((doneTasks.length / pTasks.length) * 100)
                : proj.milestones.length > 0
                ? Math.round(
                    (proj.milestones.filter((m) => m.status === 'done').length /
                      proj.milestones.length) *
                      100
                  )
                : 0;
            const overBudget = proj.budget !== null && proj.spent > proj.budget;

            return (
              <button
                key={proj.id}
                type="button"
                onClick={() => setSelectedProjectId(proj.id)}
                className="text-left border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 hover:border-teal-500 dark:hover:border-teal-500 transition-colors space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                    {proj.title}
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                    {PROJECT_STATUS_LABELS[proj.status]}
                  </span>
                </div>

                {proj.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {proj.description}
                  </p>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{progressPct}% complete</span>
                    <span>{openTasks.length} open task{openTasks.length === 1 ? '' : 's'}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal-600"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {proj.budget !== null ? (
                    <span className={overBudget ? 'text-rose-600 dark:text-rose-400 font-medium' : ''}>
                      {CURRENCY_FMT.format(proj.spent)} / {CURRENCY_FMT.format(proj.budget)}
                    </span>
                  ) : proj.spent > 0 ? (
                    <span>{CURRENCY_FMT.format(proj.spent)} spent</span>
                  ) : null}
                  {proj.targetDate && (
                    <>
                      {(proj.budget !== null || proj.spent > 0) && <span>·</span>}
                      <span>Target {formatReadableDate(proj.targetDate, todayStr)}</span>
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
