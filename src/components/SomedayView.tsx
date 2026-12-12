import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Calendar,
  Trash2,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { addCalendarDays } from '../utils/weeklyReviewStats';

interface SomedayViewProps {
  tasks: Task[];
  areas: Area[];
  todayStr: string;
  onActivateTask: (task: Task, dueDate: string | null) => Promise<void>;
  onSelectTask: (task: Task) => void;
  onDeleteTask: (taskId: string) => Promise<void>;
}

export const SomedayView: React.FC<SomedayViewProps> = ({
  tasks,
  areas,
  todayStr,
  onActivateTask,
  onSelectTask,
  onDeleteTask,
}) => {
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [customDate, setCustomDate] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const tomorrowStr = useMemo(() => addCalendarDays(todayStr, 1), [todayStr]);
  const nextWeekStr = useMemo(() => addCalendarDays(todayStr, 7), [todayStr]);

  const somedayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.parentId === null && t.status === 'someday')
        .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0)),
    [tasks]
  );

  const groupedByArea = useMemo(() => {
    const areaMap = new Map<string, Area>();
    for (const area of areas) {
      areaMap.set(area.id, area);
    }

    const groups = new Map<
      string,
      { areaId: string | null; areaName: string; color: string; sortOrder: number; items: Task[] }
    >();

    for (const task of somedayTasks) {
      const area = task.areaId ? areaMap.get(task.areaId) : undefined;
      const key = area ? area.id : '__unassigned__';
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(task);
      } else {
        groups.set(key, {
          areaId: area ? area.id : null,
          areaName: area ? area.name : 'Inbox / Unassigned',
          color: area ? area.color : '#64748b',
          sortOrder: area ? area.sortOrder : 999,
          items: [task],
        });
      }
    }

    return Array.from(groups.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  }, [somedayTasks, areas]);

  const handleActivate = async (task: Task, dueDate: string | null) => {
    setBusyTaskId(task.id);
    try {
      await onActivateTask(task, dueDate);
      setActivatingId(null);
      setCustomDate('');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleDelete = async (taskId: string) => {
    setBusyTaskId(taskId);
    try {
      await onDeleteTask(taskId);
      setConfirmDeleteId(null);
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Someday
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Deferred ideas and tasks kept out of Today, Overdue, and reminders until you activate them.
          </p>
        </div>
        <div className="text-sm font-medium text-slate-600 dark:text-slate-300 tabular-nums">
          {somedayTasks.length} {somedayTasks.length === 1 ? 'item' : 'items'} parked
        </div>
      </header>

      {somedayTasks.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-8 text-center">
          <Archive className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
            Your Someday list is empty
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Move tasks here during your Weekly Review or from any task&apos;s detail panel when you want to keep an idea without committing to a date.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByArea.map((group) => (
            <section
              key={group.areaId ?? 'unassigned'}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: group.color }}
                  />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {group.areaName}
                  </h2>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {group.items.length}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {group.items.map((task) => {
                  const isActivating = activatingId === task.id;
                  const isConfirmingDelete = confirmDeleteId === task.id;
                  const isBusy = busyTaskId === task.id;

                  return (
                    <div key={task.id} className="px-4 py-3.5 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onSelectTask(task)}
                          className="text-left min-w-0 flex-1 group"
                        >
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                            {task.title}
                          </p>
                          {task.notes && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                              {task.notes}
                            </p>
                          )}
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setConfirmDeleteId(null);
                              if (isActivating) {
                                setActivatingId(null);
                              } else {
                                setActivatingId(task.id);
                                setCustomDate(tomorrowStr);
                              }
                            }}
                            className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                            <span>Move to active</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setActivatingId(null);
                              setConfirmDeleteId(isConfirmingDelete ? null : task.id);
                            }}
                            aria-label={`Delete ${task.title}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isActivating && (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                          <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 mr-1">
                            <Calendar className="w-3.5 h-3.5" />
                            Schedule for:
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleActivate(task, todayStr)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 disabled:opacity-50"
                          >
                            Today
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleActivate(task, tomorrowStr)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            Tomorrow
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleActivate(task, nextWeekStr)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            Next Week
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleActivate(task, null)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            Active (no date)
                          </button>
                          <div className="flex items-center gap-1.5 ml-auto">
                            <input
                              type="date"
                              value={customDate}
                              onChange={(e) => setCustomDate(e.target.value)}
                              className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              disabled={isBusy || !customDate}
                              onClick={() => handleActivate(task, customDate)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-sky-600 text-white text-xs font-medium hover:bg-sky-700 disabled:opacity-50"
                            >
                              Set Date
                            </button>
                          </div>
                        </div>
                      )}

                      {isConfirmingDelete && (
                        <div className="pt-2 border-t border-rose-200/70 dark:border-rose-900/50 flex items-center justify-between gap-3">
                          <span className="text-xs text-rose-700 dark:text-rose-300">
                            Permanently delete this Someday task?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(task.id)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 disabled:opacity-50"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
