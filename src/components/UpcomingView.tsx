import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  CheckSquare,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import {
  CalendarEvent,
  CalendarMapping,
  CalendarSettings,
} from '../types/calendar';
import {
  doesEventOccurOnLocalDate,
  findOverlappingEventIds,
  sortEventsForDay,
} from '../utils/calendarUtils';
import { formatReadableDate, getOffsetDateString } from '../utils/plannerUtils';
import { BatchTaskUpdatePatch } from '../services/plannerRepository';
import { Client, Session } from '../coaching/types';
import { detectUnknownCoachingCalendarEvent } from '../coaching/coachingUtils';
import { CalendarEventRow } from './CalendarEventRow';
import { TaskRowItem } from './TaskRowItem';
import { BatchActionToolbar } from './BatchActionToolbar';
import {
  AuthorizationRecord,
  CreateAuthorizationInput,
  UpdateAuthorizationInput,
} from '../services/authorizationRepository';
import { UpcomingAuthorizationsSection } from './UpcomingAuthorizationsSection';

interface UpcomingViewProps {
  tasks: Task[];
  events: CalendarEvent[];
  areas: Area[];
  calendarSettings: CalendarSettings;
  todayStr: string;
  canStarMore: boolean;
  isSyncingCalendar: boolean;
  calendarTokenExpired: boolean;
  calendarSyncError: string | null;
  clients?: Client[];
  sessions?: Session[];
  coachingAreaIds?: Set<string>;
  onCreateCoachingFromCalendarEvent?: (
    event: CalendarEvent,
    guessedName: string
  ) => void;
  onSyncNow: () => void;
  onReconnectCalendar: () => void;
  onToggleStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onQuickAssign: (taskId: string, areaId: string | null, dueDate: string | null) => void;
  onBatchUpdateTasks?: (
    taskIds: string[],
    patch: BatchTaskUpdatePatch
  ) => Promise<void>;
  onToggleStar: (task: Task) => void;
  onMakeTaskFromEvent: (event: CalendarEvent) => Promise<void>;
  onBlockTimeOnCalendar?: (task: Task) => void;
  authorizations?: AuthorizationRecord[];
  onCreateAuthorization?: (input: CreateAuthorizationInput) => Promise<void>;
  onUpdateAuthorization?: (
    authId: string,
    input: UpdateAuthorizationInput
  ) => Promise<void>;
  onDeleteAuthorization?: (authId: string) => Promise<void>;
}

export const UpcomingView: React.FC<UpcomingViewProps> = ({
  tasks,
  events,
  areas,
  calendarSettings,
  todayStr,
  canStarMore,
  isSyncingCalendar,
  calendarTokenExpired,
  calendarSyncError,
  clients = [],
  sessions = [],
  coachingAreaIds,
  onCreateCoachingFromCalendarEvent,
  onSyncNow,
  onReconnectCalendar,
  onToggleStatus,
  onSelectTask,
  onQuickAssign,
  onBatchUpdateTasks,
  onToggleStar,
  onMakeTaskFromEvent,
  onBlockTimeOnCalendar,
  authorizations = [],
  onCreateAuthorization,
  onUpdateAuthorization,
  onDeleteAuthorization,
}) => {
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(
    () => new Set()
  );
  const [isApplyingBatch, setIsApplyingBatch] = useState(false);
  const lastSelectedTaskIdRef = useRef<string | null>(null);

  const areasMap = new Map<string, Area>(areas.map((a) => [a.id, a]));
  const clientsMap = new Map<string, Client>(clients.map((c) => [c.id, c]));
  const calendarsMap = new Map<string, CalendarMapping>(
    calendarSettings.calendars.map((c) => [c.calendarId, c])
  );
  const openTasks = tasks.filter((t) => t.status === 'open');

  // Build next 7 days starting from Today (Today + next 6 days)
  const days = Array.from({ length: 7 }, (_, idx) => {
    const dateStr = idx === 0 ? todayStr : getOffsetDateString(idx);
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
    const fullDateLabel = dt.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });

    const dayEvents = sortEventsForDay(
      events.filter((ev) => doesEventOccurOnLocalDate(ev, dateStr))
    );
    const overlapIds = findOverlappingEventIds(dayEvents);

    const rawDayTasks = openTasks
      .filter((t) => t.dueDate === dateStr)
      .sort(
        (a, b) =>
          (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99') ||
          a.position - b.position
      );
    // Deduplicate subtasks if parent is also due the same day
    const parentIds = new Set(
      rawDayTasks.filter((t) => t.parentId === null).map((t) => t.id)
    );
    const dayTasks = rawDayTasks.filter(
      (t) => !t.parentId || !parentIds.has(t.parentId)
    );

    return {
      dateStr,
      title:
        idx === 0
          ? `Today · ${fullDateLabel}`
          : idx === 1
          ? `Tomorrow · ${fullDateLabel}`
          : formatReadableDate(dateStr, todayStr),
      dayEvents,
      overlapIds,
      dayTasks,
    };
  });

  const selectableTaskIds = useMemo(() => {
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const day of days) {
      for (const task of day.dayTasks) {
        if (!seen.has(task.id)) {
          seen.add(task.id);
          ordered.push(task.id);
        }
      }
    }
    return ordered;
  }, [days]);

  const selectableIdsKey = selectableTaskIds.join('|');
  useEffect(() => {
    const visibleSet = new Set(selectableTaskIds);
    setSelectedTaskIds((prev) => {
      let changed = false;
      for (const id of prev) {
        if (!visibleSet.has(id)) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleSet.has(id)) next.add(id);
      }
      return next;
    });
  }, [selectableIdsKey]);

  const handleExitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedTaskIds(new Set());
    lastSelectedTaskIdRef.current = null;
  };

  const handleToggleSelect = (taskId: string, shiftKey?: boolean) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastSelectedTaskIdRef.current) {
        const startIdx = selectableTaskIds.indexOf(
          lastSelectedTaskIdRef.current
        );
        const endIdx = selectableTaskIds.indexOf(taskId);
        if (startIdx !== -1 && endIdx !== -1) {
          const [from, to] =
            startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
          const shouldSelect = !prev.has(taskId);
          for (let i = from; i <= to; i += 1) {
            if (shouldSelect) {
              next.add(selectableTaskIds[i]);
            } else {
              next.delete(selectableTaskIds[i]);
            }
          }
          lastSelectedTaskIdRef.current = taskId;
          return next;
        }
      }
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      lastSelectedTaskIdRef.current = taskId;
      return next;
    });
  };

  const handleToggleDaySelection = (dayTasks: Task[]) => {
    const ids = dayTasks.map((t) => t.id);
    if (ids.length === 0) return;
    setSelectedTaskIds((prev) => {
      const allInDaySelected = ids.every((id) => prev.has(id));
      const next = new Set(prev);
      for (const id of ids) {
        if (allInDaySelected) {
          next.delete(id);
        } else {
          next.add(id);
        }
      }
      return next;
    });
  };

  const handleApplyBatchUpdate = async (patch: BatchTaskUpdatePatch) => {
    if (!onBatchUpdateTasks || selectedTaskIds.size === 0 || isApplyingBatch) {
      return;
    }
    setIsApplyingBatch(true);
    try {
      await onBatchUpdateTasks(Array.from(selectedTaskIds), patch);
      handleExitSelectionMode();
    } finally {
      setIsApplyingBatch(false);
    }
  };

  const totalItemsNext7Days = days.reduce(
    (sum, day) => sum + day.dayEvents.length + day.dayTasks.length,
    0
  );

  const lastSyncedLabel = calendarSettings.lastSyncedAt
    ? `Last synced ${calendarSettings.lastSyncedAt.toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      })}`
    : null;

  return (
    <div
      className={`space-y-6 max-w-4xl ${
        selectionMode ? 'pb-44 lg:pb-28' : 'pb-24 lg:pb-12'
      }`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <CalendarDays className="w-6 h-6 text-sky-600 dark:text-sky-400" />
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Upcoming
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            Next 7 days · Events and tasks together
            {lastSyncedLabel ? ` · ${lastSyncedLabel}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {onBatchUpdateTasks && (
            <button
              type="button"
              onClick={() => {
                if (selectionMode) {
                  handleExitSelectionMode();
                } else {
                  setSelectionMode(true);
                }
              }}
              disabled={!selectionMode && selectableTaskIds.length === 0}
              className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl text-sm sm:text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
                selectionMode
                  ? 'bg-sky-600 text-white hover:bg-sky-700'
                  : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <CheckSquare className="w-4 h-4 shrink-0" />
              <span>{selectionMode ? 'Done selecting' : 'Select'}</span>
            </button>
          )}

          {calendarSettings.connected &&
            (calendarTokenExpired ? (
              <button
                type="button"
                onClick={onReconnectCalendar}
                className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 transition-colors whitespace-nowrap shrink-0"
              >
                Reconnect Google Calendar
              </button>
            ) : (
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncingCalendar}
                className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isSyncingCalendar ? 'animate-spin' : ''}`}
                />
                {isSyncingCalendar ? 'Syncing...' : 'Sync now'}
              </button>
            ))}
        </div>
      </div>

      {calendarSyncError && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{calendarSyncError}</span>
        </div>
      )}

      {onCreateAuthorization &&
        onUpdateAuthorization &&
        onDeleteAuthorization && (
          <UpcomingAuthorizationsSection
            authorizations={authorizations}
            todayStr={todayStr}
            onCreateAuthorization={onCreateAuthorization}
            onUpdateAuthorization={onUpdateAuthorization}
            onDeleteAuthorization={onDeleteAuthorization}
          />
        )}

      {totalItemsNext7Days === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 stroke-[1.75]" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            All clear for the next 7 days
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            No scheduled tasks or synced calendar events in the coming week.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {days.map((day) => {
            const totalForDay = day.dayEvents.length + day.dayTasks.length;
            const allDayTasksSelected =
              day.dayTasks.length > 0 &&
              day.dayTasks.every((t) => selectedTaskIds.has(t.id));

            return (
              <section
                key={day.dateStr}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {day.title}
                  </h2>
                  <div className="flex items-center gap-3">
                    {selectionMode && day.dayTasks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleToggleDaySelection(day.dayTasks)}
                        className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        {allDayTasksSelected ? 'Deselect day' : 'Select day'}
                      </button>
                    )}
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {day.dayEvents.length > 0
                        ? `${day.dayEvents.length} ${
                            day.dayEvents.length === 1 ? 'event' : 'events'
                          }`
                        : ''}
                      {day.dayEvents.length > 0 && day.dayTasks.length > 0
                        ? ' · '
                        : ''}
                      {day.dayTasks.length > 0
                        ? `${day.dayTasks.length} ${
                            day.dayTasks.length === 1 ? 'task' : 'tasks'
                          }`
                        : ''}
                      {totalForDay === 0 ? 'Clear' : ''}
                    </span>
                  </div>
                </div>

                {totalForDay === 0 ? (
                  <div className="px-4 py-4 text-xs text-slate-400 dark:text-slate-500">
                    No events or tasks scheduled.
                  </div>
                ) : (
                  <div>
                    {/* Events first */}
                    {day.dayEvents.map((ev) => {
                      const candidate =
                        coachingAreaIds &&
                        coachingAreaIds.size > 0 &&
                        onCreateCoachingFromCalendarEvent
                          ? detectUnknownCoachingCalendarEvent(
                              ev,
                              clients,
                              sessions,
                              coachingAreaIds
                            )
                          : null;
                      return (
                        <CalendarEventRow
                          key={ev.id}
                          event={ev}
                          areasMap={areasMap}
                          calendarsMap={calendarsMap}
                          todayStr={todayStr}
                          isOverlapping={day.overlapIds.has(ev.id)}
                          unknownCoachingCandidate={
                            candidate?.isCandidate
                              ? { guessedName: candidate.guessedName }
                              : null
                          }
                          onMakeTaskFromEvent={onMakeTaskFromEvent}
                          onCreateCoachingFromEvent={
                            onCreateCoachingFromCalendarEvent
                          }
                        />
                      );
                    })}

                    {/* Tasks due on this day */}
                    {day.dayTasks.map((task) => (
                      <TaskRowItem
                        key={task.id}
                        task={task}
                        allTasks={tasks}
                        areasMap={areasMap}
                        clientsMap={clientsMap}
                        useFirstNameOnly={true}
                        todayStr={todayStr}
                        showAreaLabel={true}
                        canStarMore={canStarMore}
                        selectionMode={selectionMode}
                        isSelected={selectedTaskIds.has(task.id)}
                        onToggleSelect={handleToggleSelect}
                        onToggleStatus={onToggleStatus}
                        onSelectTask={onSelectTask}
                        onQuickAssign={onQuickAssign}
                        onToggleStar={onToggleStar}
                        onBlockTimeOnCalendar={onBlockTimeOnCalendar}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {selectionMode && onBatchUpdateTasks && (
        <BatchActionToolbar
          selectedCount={selectedTaskIds.size}
          totalSelectableCount={selectableTaskIds.length}
          areas={areas}
          todayStr={todayStr}
          isApplying={isApplyingBatch}
          onSelectAll={() => setSelectedTaskIds(new Set(selectableTaskIds))}
          onClearSelection={() => {
            setSelectedTaskIds(new Set());
            lastSelectedTaskIdRef.current = null;
          }}
          onExitSelectionMode={handleExitSelectionMode}
          onApplyBatchUpdate={handleApplyBatchUpdate}
        />
      )}
    </div>
  );
};

