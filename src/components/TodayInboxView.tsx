import React, { useState } from 'react';
import {
  Inbox,
  CalendarCheck,
  Clock,
  AlertCircle,
  Plus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Star,
  Calendar,
  RefreshCw,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import {
  CalendarEvent,
  CalendarMapping,
  CalendarSettings,
} from '../types/calendar';
import { getOffsetDateString } from '../utils/plannerUtils';
import {
  doesEventOccurOnLocalDate,
  findOverlappingEventIds,
  getEventLocalStartTimeHHMM,
  sortEventsForDay,
} from '../utils/calendarUtils';
import { AreaIcon } from './AreaIcon';
import { TaskRowItem } from './TaskRowItem';
import { CalendarEventRow } from './CalendarEventRow';

interface TodayInboxViewProps {
  tasks: Task[];
  events: CalendarEvent[];
  areas: Area[];
  calendarSettings: CalendarSettings;
  todayStr: string;
  isSyncingCalendar: boolean;
  calendarTokenExpired: boolean;
  calendarSyncError: string | null;
  onSyncCalendarNow: () => void;
  onReconnectCalendar: () => void;
  onOpenSettings: () => void;
  onMakeTaskFromEvent: (event: CalendarEvent) => Promise<void>;
  onAddTaskToInbox: (title: string) => Promise<void>;
  onToggleStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onQuickAssign: (taskId: string, areaId: string | null, dueDate: string | null) => void;
  onToggleStar: (task: Task) => void;
  onNavigateArea: (areaId: string) => void;
}

type TodayGroupingMode = 'area' | 'timeOfDay' | 'timeline';
type TimeOfDayBucket = 'morning' | 'afternoon' | 'evening' | 'anytime';

function getTimeOfDayBucket(dueTime: string | null): TimeOfDayBucket {
  if (!dueTime) return 'anytime';
  const hour = Number(dueTime.split(':')[0]);
  if (Number.isNaN(hour)) return 'anytime';
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

function getMinutesFromHHMM(hhmm: string | null): number {
  if (!hhmm) return 24 * 60 + 1;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 24 * 60 + 1;
  return h * 60 + m;
}

function getGreetingForCurrentTime(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Deduplicates subtasks when their parent task is also present in the same section.
 * "A subtask due today appears on its own row with its parent's title as a small label.
 *  Don't show it twice if its parent is also due today."
 */
function deduplicateSubtasksWithParentInList(list: Task[]): Task[] {
  const parentIdsInList = new Set(
    list.filter((t) => t.parentId === null).map((t) => t.id)
  );
  return list.filter((t) => !t.parentId || !parentIdsInList.has(t.parentId));
}

export const TodayInboxView: React.FC<TodayInboxViewProps> = ({
  tasks,
  events,
  areas,
  calendarSettings,
  todayStr,
  isSyncingCalendar,
  calendarTokenExpired,
  calendarSyncError,
  onSyncCalendarNow,
  onReconnectCalendar,
  onOpenSettings,
  onMakeTaskFromEvent,
  onAddTaskToInbox,
  onToggleStatus,
  onSelectTask,
  onQuickAssign,
  onToggleStar,
  onNavigateArea,
}) => {
  const [inboxDraft, setInboxDraft] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [groupingMode, setGroupingMode] = useState<TodayGroupingMode>('area');
  const [overdueCollapsed, setOverdueCollapsed] = useState(false);

  const activeAreas = areas.filter((a) => !a.archived);
  const areasMap = new Map<string, Area>(areas.map((a) => [a.id, a]));
  const calendarsMap = new Map<string, CalendarMapping>(
    calendarSettings.calendars.map((c) => [c.calendarId, c])
  );
  const openTasks = tasks.filter((t) => t.status === 'open');

  // Today's Calendar Events (all-day first, then chronological) + overlap detection
  const todayEvents = sortEventsForDay(
    events.filter((ev) => doesEventOccurOnLocalDate(ev, todayStr))
  );
  const todayOverlappingEventIds = findOverlappingEventIds(todayEvents);
  const allDayTodayEvents = todayEvents.filter((ev) => ev.allDay);
  const timedTodayEvents = todayEvents.filter((ev) => !ev.allDay);

  // Top 3 Starred Tasks for Today (resets daily because starredDate must match todayStr)
  const topThreeTasks = openTasks
    .filter((t) => t.starredDate === todayStr)
    .slice(0, 3);
  const canStarMore = topThreeTasks.length < 3;

  // 1. Overdue: open tasks with dueDate < todayStr (deduplicated if parent is also overdue)
  const rawOverdue = openTasks
    .filter((t) => Boolean(t.dueDate && t.dueDate < todayStr))
    .sort(
      (a, b) =>
        (a.dueDate || '').localeCompare(b.dueDate || '') ||
        a.position - b.position
    );
  const overdueTasks = deduplicateSubtasksWithParentInList(rawOverdue);

  // 2. Today: open tasks with dueDate === todayStr (deduplicated if parent is also due today)
  const rawDueToday = openTasks
    .filter((t) => t.dueDate === todayStr)
    .sort(
      (a, b) =>
        (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99') ||
        a.position - b.position
    );
  const dueTodayTasks = deduplicateSubtasksWithParentInList(rawDueToday);

  // 3. Later This Week: open tasks due after today within the next 7 days
  const weekEndStr = getOffsetDateString(7);
  const rawLaterThisWeek = openTasks
    .filter((t) => Boolean(t.dueDate && t.dueDate > todayStr && t.dueDate <= weekEndStr))
    .sort(
      (a, b) =>
        (a.dueDate || '').localeCompare(b.dueDate || '') ||
        a.position - b.position
    );
  const laterThisWeekTasks = deduplicateSubtasksWithParentInList(rawLaterThisWeek);

  // 4. Inbox: open top-level tasks with areaId === null
  const inboxTasks = openTasks.filter(
    (t) => t.areaId === null && t.parentId === null
  );

  // Total tasks left for today (Today + Overdue)
  const tasksLeftTodayCount = overdueTasks.length + dueTodayTasks.length;

  // Build Area Groups for Today
  const todayAreaGroups: {
    key: string;
    area: Area | null;
    items: Task[];
  }[] = [];

  const inboxDueToday = dueTodayTasks.filter((t) => !t.areaId);
  if (inboxDueToday.length > 0) {
    todayAreaGroups.push({
      key: 'inbox',
      area: null,
      items: inboxDueToday,
    });
  }

  for (const area of activeAreas) {
    const areaItems = dueTodayTasks.filter((t) => t.areaId === area.id);
    if (areaItems.length > 0) {
      todayAreaGroups.push({
        key: area.id,
        area,
        items: areaItems,
      });
    }
  }

  for (const area of areas.filter((a) => a.archived)) {
    const areaItems = dueTodayTasks.filter((t) => t.areaId === area.id);
    if (areaItems.length > 0) {
      todayAreaGroups.push({
        key: area.id,
        area,
        items: areaItems,
      });
    }
  }

  // Build Time-of-Day Groups for Today
  const timeOfDayDefinitions: {
    key: TimeOfDayBucket;
    label: string;
  }[] = [
    { key: 'morning', label: 'Morning' },
    { key: 'afternoon', label: 'Afternoon' },
    { key: 'evening', label: 'Evening' },
    { key: 'anytime', label: 'Anytime' },
  ];

  const todayTimeGroups = timeOfDayDefinitions
    .map((bucket) => ({
      ...bucket,
      items: dueTodayTasks.filter(
        (t) => getTimeOfDayBucket(t.dueTime) === bucket.key
      ),
    }))
    .filter((g) => g.items.length > 0);

  // Build Combined Chronological Timeline (timed events + timed tasks merged, then untimed tasks)
  type TimelineEntry =
    | { kind: 'event'; sortMinutes: number; event: CalendarEvent }
    | { kind: 'task'; sortMinutes: number; task: Task };

  const timedTimelineEntries: TimelineEntry[] = [
    ...timedTodayEvents.map((ev) => ({
      kind: 'event' as const,
      sortMinutes: getMinutesFromHHMM(getEventLocalStartTimeHHMM(ev)),
      event: ev,
    })),
    ...dueTodayTasks
      .filter((t) => Boolean(t.dueTime))
      .map((t) => ({
        kind: 'task' as const,
        sortMinutes: getMinutesFromHHMM(t.dueTime),
        task: t,
      })),
  ].sort((a, b) => {
    if (a.sortMinutes !== b.sortMinutes) return a.sortMinutes - b.sortMinutes;
    if (a.kind !== b.kind) return a.kind === 'event' ? -1 : 1;
    const aTitle = a.kind === 'event' ? a.event.title : a.task.title;
    const bTitle = b.kind === 'event' ? b.event.title : b.task.title;
    return aTitle.localeCompare(bTitle);
  });

  const untimedTodayTasks = dueTodayTasks.filter((t) => !t.dueTime);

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

  const isEverythingTodayAndWeekDone =
    overdueTasks.length === 0 &&
    dueTodayTasks.length === 0 &&
    laterThisWeekTasks.length === 0;

  const lastSyncedLabel = calendarSettings.lastSyncedAt
    ? `Last synced ${calendarSettings.lastSyncedAt.toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      })}`
    : null;

  return (
    <div className="space-y-8 pb-24 lg:pb-12">
      {/* Greeting, Today's Date, and Tasks Left Today */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {getGreetingForCurrentTime()}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
            {' · '}
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {tasksLeftTodayCount === 0
                ? '0 tasks left today'
                : `${tasksLeftTodayCount} ${
                    tasksLeftTodayCount === 1 ? 'task' : 'tasks'
                  } left today`}
            </span>
          </p>
        </div>

        {/* Grouping Mode Toggle: By Area vs By Time of Day vs Combined Timeline */}
        <div
          role="group"
          aria-label="Group today tasks by"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 self-start sm:self-auto"
        >
          <button
            type="button"
            onClick={() => setGroupingMode('area')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              groupingMode === 'area'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            By Area
          </button>
          <button
            type="button"
            onClick={() => setGroupingMode('timeOfDay')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              groupingMode === 'timeOfDay'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            By Time of Day
          </button>
          <button
            type="button"
            onClick={() => setGroupingMode('timeline')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              groupingMode === 'timeline'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Timeline
          </button>
        </div>
      </div>

      {/* Live Calendar Events Section at top of Today */}
      <section
        aria-label="Calendar events"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
      >
        <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Calendar events
            </h2>
            {calendarSettings.connected && (
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                ({todayEvents.length})
                {lastSyncedLabel ? ` · ${lastSyncedLabel}` : ''}
              </span>
            )}
          </div>

          {!calendarSettings.connected ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              Connect in Settings
            </button>
          ) : calendarTokenExpired ? (
            <button
              type="button"
              onClick={onReconnectCalendar}
              className="min-h-[32px] px-3 py-1 rounded-lg bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 transition-colors whitespace-nowrap shrink-0"
            >
              Reconnect
            </button>
          ) : (
            <button
              type="button"
              onClick={onSyncCalendarNow}
              disabled={isSyncingCalendar}
              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${isSyncingCalendar ? 'animate-spin' : ''}`}
              />
              {isSyncingCalendar ? 'Syncing...' : 'Sync now'}
            </button>
          )}
        </div>

        {calendarSyncError && (
          <div className="px-4 py-2.5 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-100 dark:border-amber-900/40 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{calendarSyncError}</span>
          </div>
        )}

        {!calendarSettings.connected ? (
          <div className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
            Calendar not connected yet. Connect your Google Calendar in Settings to view read-only events alongside your tasks.
          </div>
        ) : groupingMode === 'timeline' ? (
          <div className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            {todayEvents.length === 0
              ? 'No calendar events scheduled for today.'
              : `Showing ${todayEvents.length} ${
                  todayEvents.length === 1 ? 'event' : 'events'
                } merged into Today's chronological timeline below.`}
          </div>
        ) : todayEvents.length === 0 ? (
          <div className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
            No calendar events scheduled for today.
          </div>
        ) : (
          <div>
            {todayEvents.map((ev) => (
              <CalendarEventRow
                key={ev.id}
                event={ev}
                areasMap={areasMap}
                calendarsMap={calendarsMap}
                todayStr={todayStr}
                isOverlapping={todayOverlappingEventIds.has(ev.id)}
                onMakeTaskFromEvent={onMakeTaskFromEvent}
              />
            ))}
          </div>
        )}
      </section>

      {/* Pinned Card: Top 3 for Today */}
      <section
        aria-labelledby="section-top-3"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/90 dark:border-amber-900/50 overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-100 dark:border-amber-900/40 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
            <h2 id="section-top-3">Top 3 for today</h2>
          </div>
          <span className="text-xs text-amber-700 dark:text-amber-400 tabular-nums">
            {topThreeTasks.length} / 3
          </span>
        </div>

        {topThreeTasks.length === 0 ? (
          <div className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
            Star up to three tasks to pin your highest priorities here for today. Stars reset automatically each day.
          </div>
        ) : (
          <div>
            {topThreeTasks.map((task) => (
              <TaskRowItem
                key={`top3-${task.id}`}
                task={task}
                allTasks={tasks}
                areasMap={areasMap}
                todayStr={todayStr}
                showAreaLabel={true}
                canStarMore={canStarMore}
                onToggleStatus={onToggleStatus}
                onSelectTask={onSelectTask}
                onQuickAssign={onQuickAssign}
                onToggleStar={onToggleStar}
              />
            ))}
          </div>
        )}
      </section>

      {/* Desktop 2-column layout: Today sections on left, Inbox on right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-8">
          {/* Global "All clear" empty state when Overdue, Today, and Later This Week are all empty */}
          {isEverythingTodayAndWeekDone && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 stroke-[1.75]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                All clear
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Everything scheduled for today and this week is complete.
              </p>
            </div>
          )}

          {/* 1. OVERDUE SECTION (First in order, collapsible, with count beside header) */}
          <section aria-labelledby="section-overdue">
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={() => setOverdueCollapsed((prev) => !prev)}
                className="inline-flex items-center gap-2 text-left group focus-visible:outline-2 focus-visible:outline-sky-500 rounded-lg py-1"
              >
                {overdueCollapsed ? (
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
                <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                <h2
                  id="section-overdue"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Overdue
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums ml-1">
                  ({overdueTasks.length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setOverdueCollapsed((prev) => !prev)}
                className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                {overdueCollapsed ? 'Expand' : 'Collapse'}
              </button>
            </div>

            {!overdueCollapsed && (
              <>
                {overdueTasks.length === 0 ? (
                  <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 text-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      All clear — no overdue tasks.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 overflow-hidden">
                    {overdueTasks.map((task) => (
                      <TaskRowItem
                        key={task.id}
                        task={task}
                        allTasks={tasks}
                        areasMap={areasMap}
                        todayStr={todayStr}
                        showAreaLabel={true}
                        canStarMore={canStarMore}
                        onToggleStatus={onToggleStatus}
                        onSelectTask={onSelectTask}
                        onQuickAssign={onQuickAssign}
                        onToggleStar={onToggleStar}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          {/* 2. TODAY SECTION (Second in order, with count beside header, grouped by Area, Time of Day, or Combined Timeline) */}
          <section aria-labelledby="section-today">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <CalendarCheck className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                <h2
                  id="section-today"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  {groupingMode === 'timeline' ? 'Today Timeline' : 'Today'}
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums ml-1">
                  (
                  {groupingMode === 'timeline'
                    ? dueTodayTasks.length + todayEvents.length
                    : dueTodayTasks.length}
                  )
                </span>
              </div>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 sm:hidden">
                Swipe right to complete · left to reschedule
              </span>
            </div>

            {groupingMode === 'timeline' ? (
              dueTodayTasks.length === 0 && todayEvents.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-7 text-center">
                  <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2 stroke-[1.75]" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    All clear
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    No events or tasks remaining for today.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* All-day events at top of timeline */}
                  {allDayTodayEvents.length > 0 && (
                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          All Day
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {allDayTodayEvents.length}
                        </span>
                      </div>
                      <div>
                        {allDayTodayEvents.map((ev) => (
                          <CalendarEventRow
                            key={`tl-allday-${ev.id}`}
                            event={ev}
                            areasMap={areasMap}
                            calendarsMap={calendarsMap}
                            todayStr={todayStr}
                            isOverlapping={false}
                            onMakeTaskFromEvent={onMakeTaskFromEvent}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Chronological schedule: timed events + timed tasks merged */}
                  {timedTimelineEntries.length > 0 && (
                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Schedule
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {timedTimelineEntries.length}
                        </span>
                      </div>
                      <div>
                        {timedTimelineEntries.map((entry) =>
                          entry.kind === 'event' ? (
                            <CalendarEventRow
                              key={`tl-ev-${entry.event.id}`}
                              event={entry.event}
                              areasMap={areasMap}
                              calendarsMap={calendarsMap}
                              todayStr={todayStr}
                              isOverlapping={todayOverlappingEventIds.has(
                                entry.event.id
                              )}
                              onMakeTaskFromEvent={onMakeTaskFromEvent}
                            />
                          ) : (
                            <TaskRowItem
                              key={`tl-task-${entry.task.id}`}
                              task={entry.task}
                              allTasks={tasks}
                              areasMap={areasMap}
                              todayStr={todayStr}
                              showAreaLabel={true}
                              canStarMore={canStarMore}
                              onToggleStatus={onToggleStatus}
                              onSelectTask={onSelectTask}
                              onQuickAssign={onQuickAssign}
                              onToggleStar={onToggleStar}
                            />
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {/* Untimed tasks due today under Anytime */}
                  {untimedTodayTasks.length > 0 && (
                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Anytime
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {untimedTodayTasks.length}
                        </span>
                      </div>
                      <div>
                        {untimedTodayTasks.map((task) => (
                          <TaskRowItem
                            key={`tl-any-${task.id}`}
                            task={task}
                            allTasks={tasks}
                            areasMap={areasMap}
                            todayStr={todayStr}
                            showAreaLabel={true}
                            canStarMore={canStarMore}
                            onToggleStatus={onToggleStatus}
                            onSelectTask={onSelectTask}
                            onQuickAssign={onQuickAssign}
                            onToggleStar={onToggleStar}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            ) : dueTodayTasks.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-7 text-center">
                <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2 stroke-[1.75]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  All clear
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  No tasks remaining for today.
                </p>
              </div>
            ) : groupingMode === 'area' ? (
              <div className="space-y-4">
                {todayAreaGroups.map((group) => (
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
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: group.area.color }}
                          />
                          <AreaIcon
                            name={group.area.icon}
                            className="w-3.5 h-3.5"
                          />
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
                          showAreaLabel={true}
                          accentColor={group.area?.color}
                          canStarMore={canStarMore}
                          onToggleStatus={onToggleStatus}
                          onSelectTask={onSelectTask}
                          onQuickAssign={onQuickAssign}
                          onToggleStar={onToggleStar}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {todayTimeGroups.map((group) => (
                  <div
                    key={group.key}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {group.label}
                      </span>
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
                          showAreaLabel={true}
                          canStarMore={canStarMore}
                          onToggleStatus={onToggleStatus}
                          onSelectTask={onSelectTask}
                          onQuickAssign={onQuickAssign}
                          onToggleStar={onToggleStar}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. LATER THIS WEEK SECTION (Third in order, with count beside header) */}
          <section aria-labelledby="section-later-week">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <h2
                  id="section-later-week"
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Later This Week
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums ml-1">
                  ({laterThisWeekTasks.length})
                </span>
              </div>
            </div>

            {laterThisWeekTasks.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  All clear for the rest of the week.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                {laterThisWeekTasks.map((task) => (
                  <TaskRowItem
                    key={task.id}
                    task={task}
                    allTasks={tasks}
                    areasMap={areasMap}
                    todayStr={todayStr}
                    showAreaLabel={true}
                    canStarMore={canStarMore}
                    onToggleStatus={onToggleStatus}
                    onSelectTask={onSelectTask}
                    onQuickAssign={onQuickAssign}
                    onToggleStar={onToggleStar}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: INBOX with 1-tap quick triage */}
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
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums ml-1">
                  ({inboxTasks.length})
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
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
                    All clear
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
                      canStarMore={canStarMore}
                      onToggleStatus={onToggleStatus}
                      onSelectTask={onSelectTask}
                      onQuickAssign={onQuickAssign}
                      onToggleStar={onToggleStar}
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
