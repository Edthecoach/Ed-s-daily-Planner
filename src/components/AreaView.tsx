import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Plus,
  CheckCircle2,
  Calendar,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { Area, AREA_MODULE_DESCRIPTORS, Task } from '../types/planner';
import { CalendarEvent, CalendarMapping } from '../types/calendar';
import { formatReadableDate } from '../utils/plannerUtils';
import {
  findOverlappingEventIds,
  getEventLocalStartDate,
  isEventUpcomingFromDate,
} from '../utils/calendarUtils';
import { AreaIcon } from './AreaIcon';
import { TaskRowItem } from './TaskRowItem';
import { CalendarEventRow } from './CalendarEventRow';

interface AreaViewProps {
  area: Area;
  tasks: Task[];
  events: CalendarEvent[];
  areasMap: Map<string, Area>;
  calendarsMap: Map<string, CalendarMapping>;
  calendarConnected: boolean;
  todayStr: string;
  canStarMore: boolean;
  onAddTaskToArea: (title: string, areaId: string, dueDate: string | null) => Promise<void>;
  onToggleStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onQuickAssign: (taskId: string, areaId: string | null, dueDate: string | null) => void;
  onToggleStar: (task: Task) => void;
  onMakeTaskFromEvent: (event: CalendarEvent) => Promise<void>;
}

export const AreaView: React.FC<AreaViewProps> = ({
  area,
  tasks,
  events,
  areasMap,
  calendarsMap,
  calendarConnected,
  todayStr,
  canStarMore,
  onAddTaskToArea,
  onToggleStatus,
  onSelectTask,
  onQuickAssign,
  onToggleStar,
  onMakeTaskFromEvent,
}) => {
  const [titleDraft, setTitleDraft] = useState('');
  const [dueDateDraft, setDueDateDraft] = useState<string>('');
  const [showCompleted, setShowCompleted] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [eventsExpanded, setEventsExpanded] = useState(false);

  // Upcoming calendar events mapped to this area (collapsed by default)
  const areaUpcomingEvents = events
    .filter(
      (ev) => ev.areaId === area.id && isEventUpcomingFromDate(ev, todayStr)
    )
    .sort((a, b) => {
      const aDate = getEventLocalStartDate(a);
      const bDate = getEventLocalStartDate(b);
      if (aDate !== bDate) return aDate.localeCompare(bDate);
      if (a.allDay && !b.allDay) return -1;
      if (!a.allDay && b.allDay) return 1;
      const aMs = new Date(a.start).getTime();
      const bMs = new Date(b.start).getTime();
      if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && aMs !== bMs) {
        return aMs - bMs;
      }
      return a.title.localeCompare(b.title);
    });
  const areaOverlappingEventIds = findOverlappingEventIds(areaUpcomingEvents);

  const areaTopTasks = tasks.filter(
    (t) => t.areaId === area.id && t.parentId === null
  );

  const visibleTasks = showCompleted
    ? areaTopTasks
    : areaTopTasks.filter((t) => t.status === 'open');

  const completedCount = areaTopTasks.filter((t) => t.status === 'done').length;
  const openCount = areaTopTasks.filter((t) => t.status === 'open').length;

  const overdueGroup: Task[] = [];
  const datedGroupsMap = new Map<string, Task[]>();
  const undatedGroup: Task[] = [];

  for (const task of visibleTasks) {
    if (!task.dueDate) {
      undatedGroup.push(task);
    } else if (task.dueDate < todayStr && task.status === 'open') {
      overdueGroup.push(task);
    } else {
      const existing = datedGroupsMap.get(task.dueDate) || [];
      existing.push(task);
      datedGroupsMap.set(task.dueDate, existing);
    }
  }

  const sortedDateKeys = Array.from(datedGroupsMap.keys()).sort((a, b) =>
    a.localeCompare(b)
  );

  const dateSections: {
    key: string;
    title: string;
    isOverdue?: boolean;
    items: Task[];
  }[] = [];

  if (overdueGroup.length > 0) {
    dateSections.push({
      key: 'overdue',
      title: 'Overdue',
      isOverdue: true,
      items: overdueGroup,
    });
  }

  for (const dateKey of sortedDateKeys) {
    dateSections.push({
      key: dateKey,
      title: formatReadableDate(dateKey, todayStr),
      items: datedGroupsMap.get(dateKey) || [],
    });
  }

  if (undatedGroup.length > 0) {
    dateSections.push({
      key: 'no-date',
      title: 'No Due Date',
      items: undatedGroup,
    });
  }

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = titleDraft.trim();
    if (!trimmed || isAdding) return;
    setIsAdding(true);
    try {
      await onAddTaskToArea(trimmed, area.id, dueDateDraft || null);
      setTitleDraft('');
    } finally {
      setIsAdding(false);
    }
  };

  const descriptor = AREA_MODULE_DESCRIPTORS[area.type];

  return (
    <div className="space-y-6 pb-24 lg:pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3.5">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-sm shrink-0"
            style={{ backgroundColor: area.color }}
          >
            <AreaIcon name={area.icon} className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {area.name}
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {descriptor.label} · {openCount} open · {completedCount} completed
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCompleted((prev) => !prev)}
          className="min-h-[44px] self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          {showCompleted ? (
            <>
              <EyeOff className="w-4 h-4 text-slate-400" />
              Hide completed ({completedCount})
            </>
          ) : (
            <>
              <Eye className="w-4 h-4 text-slate-400" />
              Show completed ({completedCount})
            </>
          )}
        </button>
      </div>

      {/* Collapsed-by-default Upcoming Calendar Events section above tasks */}
      {(calendarConnected || areaUpcomingEvents.length > 0) && (
        <section
          aria-label={`Upcoming events in ${area.name}`}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
        >
          <button
            type="button"
            onClick={() => setEventsExpanded((prev) => !prev)}
            aria-expanded={eventsExpanded}
            className="w-full px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/70 transition-colors"
          >
            <div className="flex items-center gap-2">
              {eventsExpanded ? (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <Calendar
                className="w-4 h-4 shrink-0"
                style={{ color: area.color }}
              />
              <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Upcoming events
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                ({areaUpcomingEvents.length})
              </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {eventsExpanded ? 'Hide' : 'Show'}
            </span>
          </button>

          {eventsExpanded && (
            <div className="border-t border-slate-100 dark:border-slate-800">
              {areaUpcomingEvents.length === 0 ? (
                <div className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
                  No upcoming events mapped to {area.name}. Map a calendar or add a keyword rule in Settings to route events here.
                </div>
              ) : (
                areaUpcomingEvents.map((ev) => (
                  <CalendarEventRow
                    key={ev.id}
                    event={ev}
                    areasMap={areasMap}
                    calendarsMap={calendarsMap}
                    todayStr={todayStr}
                    showDate={true}
                    isOverlapping={areaOverlappingEventIds.has(ev.id)}
                    onMakeTaskFromEvent={onMakeTaskFromEvent}
                  />
                ))
              )}
            </div>
          )}
        </section>
      )}

      <form
        onSubmit={handleAddSubmit}
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shadow-2xs"
      >
        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          placeholder={`Add a task in ${area.name}...`}
          maxLength={300}
          className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <div className="flex items-center gap-2">
          <div className="relative flex items-center">
            <Calendar className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="date"
              value={dueDateDraft}
              onChange={(e) => setDueDateDraft(e.target.value)}
              aria-label="Optional due date"
              className="min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <button
            type="submit"
            disabled={!titleDraft.trim() || isAdding}
            style={{ backgroundColor: area.color }}
            className="min-h-[44px] px-4 py-2 rounded-xl text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Task
          </button>
        </div>
      </form>

      {dateSections.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
          <CheckCircle2
            className="w-9 h-9 mx-auto mb-3 stroke-[1.75]"
            style={{ color: area.color }}
          />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            All clear in {area.name}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            {completedCount > 0 && !showCompleted
              ? `You have ${completedCount} completed ${
                  completedCount === 1 ? 'task' : 'tasks'
                } hidden. Use "Show completed" above to review them.`
              : `Use the field above to add your first task to ${area.name}.`}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {dateSections.map((section) => (
            <section
              key={section.key}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
            >
              <div
                className={`px-4 py-2.5 border-b flex items-center justify-between ${
                  section.isOverdue
                    ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-100 dark:border-rose-900/40 text-rose-700 dark:text-rose-300'
                    : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <h2 className="text-xs font-semibold">{section.title}</h2>
                <span className="text-xs opacity-75 tabular-nums">
                  {section.items.length}
                </span>
              </div>

              <div>
                {section.items.map((task) => (
                  <TaskRowItem
                    key={task.id}
                    task={task}
                    allTasks={tasks}
                    areasMap={areasMap}
                    todayStr={todayStr}
                    showAreaLabel={true}
                    accentColor={area.color}
                    canStarMore={canStarMore}
                    onToggleStatus={onToggleStatus}
                    onSelectTask={onSelectTask}
                    onQuickAssign={onQuickAssign}
                    onToggleStar={onToggleStar}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
