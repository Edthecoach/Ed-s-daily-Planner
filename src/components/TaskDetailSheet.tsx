import React, { useEffect, useState } from 'react';
import {
  X,
  Check,
  Trash2,
  Plus,
  GripVertical,
  ArrowUp,
  ArrowDown,
  CornerLeftUp,
  AlertTriangle,
} from 'lucide-react';
import {
  Area,
  CreateTaskInput,
  Task,
  TaskPriority,
  TaskStatus,
  UpdateTaskDetailsInput,
} from '../types/planner';
import { getSubtaskProgress } from '../utils/plannerUtils';

interface TaskDetailSheetProps {
  task: Task | null;
  allTasks: Task[];
  areas: Area[];
  onClose: () => void;
  onSelectTask: (task: Task) => void;
  onSaveTaskDetails: (
    taskId: string,
    currentStatus: TaskStatus,
    input: UpdateTaskDetailsInput
  ) => Promise<void>;
  onToggleStatus: (task: Task) => Promise<void>;
  onCreateSubtask: (input: CreateTaskInput) => Promise<void>;
  onReorderSubtasks: (orderedSubtasks: Task[]) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
}

export const TaskDetailSheet: React.FC<TaskDetailSheetProps> = ({
  task,
  allTasks,
  areas,
  onClose,
  onSelectTask,
  onSaveTaskDetails,
  onToggleStatus,
  onCreateSubtask,
  onReorderSubtasks,
  onDeleteTask,
}) => {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [areaId, setAreaId] = useState<string>('');
  const [status, setStatus] = useState<TaskStatus>('open');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('none');
  const [reminderAt, setReminderAt] = useState('');
  const [position, setPosition] = useState<number>(0);

  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [subtaskDueDate, setSubtaskDueDate] = useState('');
  const [subtaskPriority, setSubtaskPriority] = useState<TaskPriority>('none');

  const [draggedSubtaskId, setDraggedSubtaskId] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setNotes(task.notes);
    setAreaId(task.areaId ?? '');
    setStatus(task.status);
    setDueDate(task.dueDate ?? '');
    setDueTime(task.dueTime ?? '');
    setPriority(task.priority);
    setReminderAt(task.reminderAt ?? '');
    setPosition(task.position);
    setConfirmDeleteOpen(false);
  }, [task]);

  if (!task) return null;

  const isSubtask = task.parentId !== null;
  const parentTask = isSubtask
    ? allTasks.find((t) => t.id === task.parentId) || null
    : null;

  const subtasks = !isSubtask
    ? allTasks
        .filter((t) => t.parentId === task.id)
        .sort((a, b) => a.position - b.position)
    : [];

  const progress = !isSubtask ? getSubtaskProgress(task.id, allTasks) : null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || isSaving) return;
    setIsSaving(true);
    try {
      await onSaveTaskDetails(task.id, task.status, {
        title: title.trim(),
        notes,
        areaId: areaId || null,
        status,
        dueDate: dueDate || null,
        dueTime: dueTime || null,
        priority,
        reminderAt: reminderAt || null,
        position: Number(position) || 0,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubTitle = subtaskTitle.trim();
    if (!cleanSubTitle || isSubtask) return;
    const nextPosition = (subtasks.length + 1) * 1000;
    await onCreateSubtask({
      title: cleanSubTitle,
      notes: '',
      // A subtask inherits its parent's area by default
      areaId: areaId || task.areaId || null,
      parentId: task.id,
      dueDate: subtaskDueDate || null,
      priority: subtaskPriority,
      position: nextPosition,
    });
    setSubtaskTitle('');
    setSubtaskDueDate('');
    setSubtaskPriority('none');
  };

  const handleSubtaskDrop = async (targetSubtaskId: string) => {
    if (!draggedSubtaskId || draggedSubtaskId === targetSubtaskId) {
      setDraggedSubtaskId(null);
      return;
    }
    const fromIndex = subtasks.findIndex((s) => s.id === draggedSubtaskId);
    const toIndex = subtasks.findIndex((s) => s.id === targetSubtaskId);
    if (fromIndex === -1 || toIndex === -1) {
      setDraggedSubtaskId(null);
      return;
    }
    const reordered = [...subtasks];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    setDraggedSubtaskId(null);
    await onReorderSubtasks(reordered);
  };

  const handleMoveSubtask = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= subtasks.length) return;
    const reordered = [...subtasks];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    await onReorderSubtasks(reordered);
  };

  const handleDeleteClick = async () => {
    // Deleting a parent asks for confirmation and deletes its subtasks as well
    if (!isSubtask && !confirmDeleteOpen) {
      setConfirmDeleteOpen(true);
      return;
    }
    await onDeleteTask(task.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-end bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg sm:h-full max-h-[92vh] sm:max-h-full bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-none sm:rounded-l-3xl border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        {/* Sheet Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            {parentTask ? (
              <button
                type="button"
                onClick={() => onSelectTask(parentTask)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline truncate max-w-full"
              >
                <CornerLeftUp className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Subtask of: {parentTask.title}</span>
              </button>
            ) : (
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Task Details
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close task details"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <form id="task-detail-form" onSubmit={handleSave} className="space-y-4">
            {/* Title & Status */}
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                maxLength={300}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-base font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Notes
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                maxLength={5000}
                placeholder="Add notes, links, or context..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Grid of Task Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Area selector */}
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Area
                </label>
                <select
                  value={areaId}
                  onChange={(e) => setAreaId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">Inbox (Unassigned)</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {a.archived ? '(Archived)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Status selector */}
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TaskStatus)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="open">Open</option>
                  <option value="done">Done</option>
                </select>
              </div>

              {/* Due Date */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Due Date
                  </label>
                  {dueDate && (
                    <button
                      type="button"
                      onClick={() => setDueDate('')}
                      className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {/* Due Time */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Due Time
                  </label>
                  {dueTime && (
                    <button
                      type="button"
                      onClick={() => setDueTime('')}
                      className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="time"
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {/* Priority */}
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="none">None</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>

              {/* Reminder At (stored for future reminders module) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Reminder (Stored)
                  </label>
                  {reminderAt && (
                    <button
                      type="button"
                      onClick={() => setReminderAt('')}
                      className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="datetime-local"
                  value={reminderAt}
                  onChange={(e) => setReminderAt(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>
          </form>

          {/* Subtasks Section (Top-level tasks only — enforces 1 level of nesting) */}
          {!isSubtask && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Subtasks
                </h3>
                {progress && progress.total > 0 && (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    {progress.label}
                  </span>
                )}
              </div>

              {/* Progress bar when subtasks exist */}
              {progress && progress.total > 0 && (
                <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-600 dark:bg-sky-400 transition-all duration-200"
                    style={{
                      width: `${Math.round((progress.done / progress.total) * 100)}%`,
                    }}
                  />
                </div>
              )}

              {/* Subtask List with Drag-to-Reorder */}
              {subtasks.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No subtasks yet. Break this task down into smaller steps below.
                </p>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {subtasks.map((sub, idx) => {
                    const subDone = sub.status === 'done';
                    return (
                      <div
                        key={sub.id}
                        draggable
                        onDragStart={() => setDraggedSubtaskId(sub.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleSubtaskDrop(sub.id)}
                        className={`flex items-center gap-2 px-3 py-2 bg-white dark:bg-slate-900 transition-colors ${
                          draggedSubtaskId === sub.id ? 'opacity-50' : ''
                        }`}
                      >
                        <span
                          className="cursor-grab text-slate-300 dark:text-slate-600 hover:text-slate-500 shrink-0"
                          title="Drag to reorder"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>

                        <button
                          type="button"
                          onClick={() => onToggleStatus(sub)}
                          aria-label={
                            subDone
                              ? `Mark subtask "${sub.title}" as open`
                              : `Mark subtask "${sub.title}" as done`
                          }
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
                        >
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border ${
                              subDone
                                ? 'bg-slate-900 border-slate-900 text-white dark:bg-sky-500 dark:border-sky-500 dark:text-slate-950'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {subDone && <Check className="w-3 h-3 stroke-[2.5]" />}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onSelectTask(sub)}
                          className="flex-1 min-w-0 text-left py-1"
                        >
                          <div
                            className={`text-sm font-medium truncate ${
                              subDone
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {sub.title}
                          </div>
                          {(sub.dueDate || sub.priority !== 'none') && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {sub.dueDate ? `Due ${sub.dueDate}` : ''}
                              {sub.dueDate && sub.priority !== 'none' ? ' · ' : ''}
                              {sub.priority !== 'none' ? `${sub.priority} priority` : ''}
                            </div>
                          )}
                        </button>

                        {/* Touch-accessible reorder buttons */}
                        <div className="flex items-center shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveSubtask(idx, -1)}
                            aria-label="Move subtask up"
                            className="min-h-[36px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === subtasks.length - 1}
                            onClick={() => handleMoveSubtask(idx, 1)}
                            aria-label="Move subtask down"
                            className="min-h-[36px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add Subtask Form */}
              <form
                onSubmit={handleAddSubtask}
                className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5"
              >
                <input
                  type="text"
                  value={subtaskTitle}
                  onChange={(e) => setSubtaskTitle(e.target.value)}
                  placeholder="Add a subtask..."
                  maxLength={300}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={subtaskDueDate}
                      onChange={(e) => setSubtaskDueDate(e.target.value)}
                      aria-label="Subtask due date"
                      className="min-h-[38px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300"
                    />
                    <select
                      value={subtaskPriority}
                      onChange={(e) => setSubtaskPriority(e.target.value as TaskPriority)}
                      aria-label="Subtask priority"
                      className="min-h-[38px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <option value="none">No priority</option>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={!subtaskTitle.trim()}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Subtask
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Confirmation Banner when deleting a parent task */}
          {confirmDeleteOpen && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                    Delete task{subtasks.length > 0 ? ` and ${subtasks.length} subtask${subtasks.length === 1 ? '' : 's'}` : ''}?
                  </h4>
                  <p className="mt-0.5 text-xs text-rose-700 dark:text-rose-300">
                    {subtasks.length > 0
                      ? `Deleting "${task.title}" will also permanently delete all ${subtasks.length} of its subtasks.`
                      : `Are you sure you want to permanently delete "${task.title}"?`}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteClick}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sheet Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleDeleteClick}
            className="min-h-[44px] px-3.5 py-2 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="task-detail-form"
              disabled={!title.trim() || isSaving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
