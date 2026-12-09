import React, { useState } from 'react';
import {
  Inbox,
  CalendarCheck,
  Clock,
  AlertCircle,
  Plus,
  CheckCircle2,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { AreaIcon } from './AreaIcon';
import { TaskRowItem } from './TaskRowItem';

interface TodayInboxViewProps {
  tasks: Task[];
  areas: Area[];
  todayStr: string;
  onAddTaskToInbox: (title: string) => Promise<void>;
  onToggleStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onQuickAssign: (taskId: string, areaId: string | null, dueDate: string | null) => void;
  onNavigateArea: (areaId: string) => void;
}

export const TodayInboxView: React.FC<TodayInboxViewProps> = ({
  tasks,
  areas,
  todayStr,
  onAddTaskToInbox,
  onToggleStatus,
  onSelectTask,
  onQuickAssign,
  onNavigateArea,
}) => {
  const [inboxDraft, setInboxDraft] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activeAreas = areas.filter((a) => !a.archived);
  const areasMap = new Map<string, Area>(areas.map((a) => [a.id, a]));

  // Open tasks (including subtasks that have their own dueDate)
  const openTasks = tasks.filter((t) => t.status === 'open');

  // 1. Inbox: top-level open tasks with areaId === null
  const inboxTasks = openTasks.filter((t) => t.areaId === null && t.parentId === null);

  // 2. Overdue: open tasks (top-level or subtask) with dueDate < todayStr
  const overdueTasks = openTasks
    .filter((t) => Boolean(t.dueDate && t.dueDate < todayStr))
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '') || a.position - b.position);

  // 3. Today: open tasks (top-level or subtask) with dueDate === todayStr, grouped by area
  const dueTodayTasks = openTasks.filter((t) => t.dueDate === todayStr);

  // Build area groups for tasks due today (including Inbox tasks due today)
  const todayGroups: {
    key: string;
    area: Area | null;
    items: Task[];
  }[] = [];

  const inboxDueToday = dueTodayTasks.filter((t) => !t.areaId);
  if (inboxDueToday.length > 0) {
    todayGroups.push({
      key: 'inbox',
      area: null,
      items: inboxDueToday,
    });
  }

  for (const area of activeAreas) {
    const areaItems = dueTodayTasks.filter((t) => t.areaId === area.id);
    if (areaItems.length > 0) {
      todayGroups.push({
        key: area.id,
        area,
        items: areaItems,
      });
    }
  }

  // Also include archived areas if any due-today task still references them
  for (const area of areas.filter((a) => a.archived)) {
    const areaItems = dueTodayTasks.filter((t) => t.areaId === area.id);
    if (areaItems.length > 0) {
      todayGroups.push({
        key: area.id,
        area,
        items: areaItems,
      });
    }
  }

  // 4. Upcoming: open tasks (top-level or subtask) with dueDate > todayStr
  const upcomingTasks = openTasks
    .filter((t) => Boolean(t.dueDate && t.dueDate > todayStr))
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '') || a.position - b.position);

  const handleInboxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inboxDraft.trim();
    if (!trimmed || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onAddTaskToInbox(trimmed);
      setInboxDraft('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 pb-24 lg:pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Today & Inbox
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
            {' · '}
            {dueTodayTasks.length} due today
            {overdueTasks.length > 0 ? ` · ${overdueTasks.length} overdue` : ''}
          </p>
        </div>
      </div>

      {/* Desktop 2-column balanced layout, Mobile stacked */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left/Primary Column: Today (Overdue first, then Due Today grouped by area) & Upcoming */}
        <div className="lg:col-span-7 space-y-8">
          {/* TODAY SECTION (Shows Overdue tasks first, then Tasks due today grouped by area) */}
          <section aria-labelledby="section-today">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <CalendarCheck className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                <h2
                  id="section-today"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Today
                </h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {overdueTasks.length + dueTodayTasks.length} open
              </span>
            </div>

            {overdueTasks.length === 0 && todayGroups.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2.5 stroke-[1.75]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Nothing due today
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  You are all caught up for today. Capture new tasks in your Inbox or schedule items from any area.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Overdue subsection inside Today */}
                {overdueTasks.length > 0 && (
                  <div className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 overflow-hidden">
                    <div className="px-4 py-2.5 bg-rose-50/70 dark:bg-rose-950/30 border-b border-rose-100 dark:border-rose-900/40 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                        <AlertCircle className="w-4 h-4" />
                        <span>Overdue</span>
                      </div>
                      <span className="text-xs text-rose-600 dark:text-rose-400 tabular-nums">
                        {overdueTasks.length}
                      </span>
                    </div>
                    <div>
                      {overdueTasks.map((task) => (
                        <TaskRowItem
                          key={task.id}
                          task={task}
                          allTasks={tasks}
                          areasMap={areasMap}
                          todayStr={todayStr}
                          showAreaLabel={true}
                          onToggleStatus={onToggleStatus}
                          onSelectTask={onSelectTask}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Due Today grouped by Area */}
                {todayGroups.map((group) => (
                  <div
                    key={group.key}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      {group.area ? (
                        <button
                          type="button"
                          onClick={() => onNavigateArea(group.area!.id)}
                          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:underline"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: group.area.color }}
                          />
                          <AreaIcon name={group.area.icon} className="w-3.5 h-3.5" />
                          <span>{group.area.name}</span>
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                          <Inbox className="w-3.5 h-3.5 text-slate-400" />
                          <span>Inbox</span>
                        </div>
                      )}
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {group.items.length}
                      </span>
                    </div>

                    <div>
                      {group.items.map((task) => (
                        <TaskRowItem
                          key={task.id}
                          task={task}
                          allTasks={tasks}
                          areasMap={areasMap}
                          todayStr={todayStr}
                          accentColor={group.area?.color}
                          onToggleStatus={onToggleStatus}
                          onSelectTask={onSelectTask}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* OVERDUE STANDALONE SUMMARY (When no overdue items exist, shows clear empty state so Overdue section is always visible) */}
          <section aria-labelledby="section-overdue">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                <h2
                  id="section-overdue"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Overdue
                </h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {overdueTasks.length}
              </span>
            </div>

            {overdueTasks.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No overdue tasks. Everything scheduled before today is complete.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                {overdueTasks.map((task) => (
                  <TaskRowItem
                    key={task.id}
                    task={task}
                    allTasks={tasks}
                    areasMap={areasMap}
                    todayStr={todayStr}
                    showAreaLabel={true}
                    onToggleStatus={onToggleStatus}
                    onSelectTask={onSelectTask}
                  />
                ))}
              </div>
            )}
          </section>

          {/* UPCOMING SECTION */}
          <section aria-labelledby="section-upcoming">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <h2
                  id="section-upcoming"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Upcoming
                </h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {upcomingTasks.length} scheduled
              </span>
            </div>

            {upcomingTasks.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No upcoming tasks scheduled after today.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                {upcomingTasks.map((task) => (
                  <TaskRowItem
                    key={task.id}
                    task={task}
                    allTasks={tasks}
                    areasMap={areasMap}
                    todayStr={todayStr}
                    showAreaLabel={true}
                    onToggleStatus={onToggleStatus}
                    onSelectTask={onSelectTask}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right/Secondary Column: INBOX with 1-tap quick assignment */}
        <div className="lg:col-span-5 space-y-4">
          <section aria-labelledby="section-inbox">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Inbox className="w-5 h-5 text-slate-700 dark:text-slate-300" />
                <h2
                  id="section-inbox"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Inbox
                </h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {inboxTasks.length} unsorted
              </span>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
              {/* Quick Add to Inbox Field */}
              <form
                onSubmit={handleInboxSubmit}
                className="p-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={inboxDraft}
                  onChange={(e) => setInboxDraft(e.target.value)}
                  placeholder="Capture a task to Inbox..."
                  maxLength={300}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="submit"
                  disabled={!inboxDraft.trim() || isSubmitting}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Add
                </button>
              </form>

              {inboxTasks.length === 0 ? (
                <div className="p-8 text-center">
                  <Inbox className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-2 stroke-[1.75]" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Inbox Zero
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                    Unassigned tasks land here. Tap any area or date button below a task to file it in one tap.
                  </p>
                </div>
              ) : (
                <div>
                  {inboxTasks.map((task) => (
                    <TaskRowItem
                      key={task.id}
                      task={task}
                      allTasks={tasks}
                      areasMap={areasMap}
                      activeAreas={activeAreas}
                      todayStr={todayStr}
                      showQuickTriage={true}
                      onToggleStatus={onToggleStatus}
                      onSelectTask={onSelectTask}
                      onQuickAssign={onQuickAssign}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
