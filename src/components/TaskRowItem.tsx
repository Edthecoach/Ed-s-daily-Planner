import React, { useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Repeat,
  Star,
  CalendarClock,
  CalendarPlus,
  X,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { Client } from '../coaching/types';
import { getClientFirstName } from '../coaching/coachingUtils';
import { Project } from '../projects/types';
import {
  formatPriorityLabel,
  formatReadableDate,
  getOffsetDateString,
  getSubtaskProgress,
} from '../utils/plannerUtils';
import { describeRecurrence } from '../utils/recurrence';

interface TaskRowItemProps {
  task: Task;
  allTasks: Task[];
  areasMap: Map<string, Area>;
  activeAreas?: Area[];
  clientsMap?: Map<string, Client>;
  projectsMap?: Map<string, Project>;
  useFirstNameOnly?: boolean;
  todayStr: string;
  showAreaLabel?: boolean;
  showQuickTriage?: boolean;
  accentColor?: string;
  canStarMore?: boolean;
  selectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (taskId: string, shiftKey?: boolean) => void;
  onToggleStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onQuickAssign?: (taskId: string, areaId: string | null, dueDate: string | null) => void;
  onToggleStar?: (task: Task) => void;
  onBlockTimeOnCalendar?: (task: Task) => void;
}

export const TaskRowItem: React.FC<TaskRowItemProps> = ({
  task,
  allTasks,
  areasMap,
  activeAreas = [],
  clientsMap,
  projectsMap,
  useFirstNameOnly = false,
  todayStr,
  showAreaLabel = true,
  showQuickTriage = false,
  accentColor,
  canStarMore = true,
  selectionMode = false,
  isSelected = false,
  onToggleSelect,
  onToggleStatus,
  onSelectTask,
  onQuickAssign,
  onToggleStar,
  onBlockTimeOnCalendar,
}) => {
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [customDateOpen, setCustomDateOpen] = useState(false);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const isDone = task.status === 'done';
  const isStarredToday = task.starredDate === todayStr;
  const isRecurring = Boolean(task.recurrence);

  const parentTask = task.parentId
    ? allTasks.find((t) => t.id === task.parentId)
    : null;
  const subtaskProgress = !task.parentId
    ? getSubtaskProgress(task.id, allTasks)
    : null;
  const area = task.areaId ? areasMap.get(task.areaId) : null;
  const linkedClient =
    task.clientId && clientsMap ? clientsMap.get(task.clientId) || null : null;
  const linkedClientLabel = linkedClient
    ? useFirstNameOnly
      ? getClientFirstName(linkedClient.name)
      : linkedClient.name
    : null;
  const linkedProject =
    task.projectId && projectsMap ? projectsMap.get(task.projectId) || null : null;
  const effectiveColor = accentColor || area?.color || '#0284c7';

  const isOverdue = Boolean(task.dueDate && task.dueDate < todayStr && !isDone);
  const priorityLabel = formatPriorityLabel(task.priority);

  const tomorrowStr = getOffsetDateString(1);
  const nextWeekStr = getOffsetDateString(7);

  // Mobile Touch Swipe Handlers: Swipe Right to Complete, Swipe Left to Reschedule
  const handleTouchStart = (e: React.TouchEvent) => {
    if (selectionMode || e.touches.length !== 1) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (selectionMode || touchStartX.current === null || touchStartY.current === null) return;
    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;
    // Ignore vertical scrolling gestures or tiny thumb drift
    if (Math.abs(dx) < 14 || Math.abs(dy) * 1.4 > Math.abs(dx)) return;
    const clamped = Math.max(-96, Math.min(96, dx));
    setSwipeOffset(clamped);
  };

  const handleTouchEnd = () => {
    if (swipeOffset >= 64) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
      onToggleStatus(task);
    } else if (swipeOffset <= -64 && onQuickAssign) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
      setRescheduleOpen(true);
    }
    setSwipeOffset(0);
    touchStartX.current = null;
    touchStartY.current = null;
  };

  const handleRescheduleTo = (targetDate: string | null) => {
    if (!onQuickAssign) return;
    onQuickAssign(task.id, task.areaId, targetDate);
    setRescheduleOpen(false);
    setCustomDateOpen(false);
  };

  return (
    <div className="group relative border-b border-slate-100 dark:border-slate-800/80 last:border-b-0 overflow-hidden">
      {/* Mobile Swipe Action Backdrop */}
      {swipeOffset !== 0 && (
        <div
          className={`absolute inset-0 flex items-center justify-between px-5 text-xs font-semibold text-white pointer-events-none ${
            swipeOffset > 0 ? 'bg-emerald-600' : 'bg-sky-600'
          }`}
        >
          <span>{swipeOffset > 0 ? 'Complete' : ''}</span>
          <span>{swipeOffset < 0 ? 'Reschedule' : ''}</span>
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={
          swipeOffset !== 0
            ? { transform: `translateX(${swipeOffset}px)` }
            : undefined
        }
        className={`relative touch-pan-y transition-colors ${
          selectionMode && isSelected
            ? 'bg-sky-50/80 dark:bg-sky-950/35'
            : 'bg-white dark:bg-slate-900 group-hover:bg-slate-50/70 dark:group-hover:bg-slate-800/40'
        }`}
      >
        <div className="flex items-center gap-2 px-3 sm:px-4 py-3 sm:py-2.5 min-h-[68px] sm:min-h-[60px]">
          {/* Checkbox (switches to multi-select checkbox in selectionMode) */}
          {selectionMode && onToggleSelect ? (
            <button
              type="button"
              role="checkbox"
              aria-checked={isSelected}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect(task.id, e.shiftKey);
              }}
              aria-label={
                isSelected
                  ? `Deselect "${task.title}"`
                  : `Select "${task.title}"`
              }
              className="min-h-[48px] min-w-[48px] sm:min-h-[44px] sm:min-w-[44px] -ml-1.5 sm:-ml-1 flex items-center justify-center shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-sky-500"
            >
              <span
                className={`w-6 h-6 sm:w-5 sm:h-5 rounded-md flex items-center justify-center border-2 transition-all duration-150 ${
                  isSelected
                    ? 'bg-sky-600 border-sky-600 text-white dark:bg-sky-500 dark:border-sky-500 dark:text-slate-950'
                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                }`}
              >
                {isSelected && (
                  <Check className="w-4 h-4 sm:w-3.5 sm:h-3.5 stroke-[2.5]" />
                )}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleStatus(task);
              }}
              aria-label={
                isDone
                  ? `Mark "${task.title}" as open`
                  : `Mark "${task.title}" as done`
              }
              className="min-h-[48px] min-w-[48px] sm:min-h-[44px] sm:min-w-[44px] -ml-1.5 sm:-ml-1 flex items-center justify-center shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-sky-500"
            >
              <span
                className={`w-6 h-6 sm:w-5 sm:h-5 rounded-md flex items-center justify-center border-2 sm:border transition-all duration-150 ${
                  isDone
                    ? 'bg-slate-900 border-slate-900 text-white dark:bg-sky-500 dark:border-sky-500 dark:text-slate-950'
                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 group-hover:border-slate-400'
                }`}
                style={
                  !isDone && effectiveColor
                    ? { borderColor: effectiveColor }
                    : undefined
                }
              >
                {isDone && (
                  <Check className="w-4 h-4 sm:w-3.5 sm:h-3.5 stroke-[2.5]" />
                )}
              </span>
            </button>
          )}

          {/* Main Clickable Row Body */}
          <button
            type="button"
            onClick={(e) => {
              if (selectionMode && onToggleSelect) {
                onToggleSelect(task.id, e.shiftKey);
              } else {
                onSelectTask(task);
              }
            }}
            className="flex-1 min-w-0 text-left py-1 focus-visible:outline-2 focus-visible:outline-sky-500 rounded-lg"
          >
            {/* Small parent task label when a subtask appears on its own row */}
            {parentTask && (
              <div className="text-xs sm:text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mb-0.5">
                {parentTask.title}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <span
                className={`text-base sm:text-[15px] font-medium leading-snug break-words ${
                  isDone
                    ? 'line-through text-slate-400 dark:text-slate-500'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {task.title}
              </span>
              {isRecurring && (
                <span
                  title={describeRecurrence(task.recurrence)}
                  className="inline-flex items-center text-slate-400 dark:text-slate-500 shrink-0"
                >
                  <Repeat className="w-3.5 h-3.5" />
                </span>
              )}
            </div>

            {/* Clean unboxed metadata row: Area dot + name, due date/time, priority, subtask progress, recurrence */}
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {showAreaLabel && (
                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: area ? area.color : '#94a3b8',
                    }}
                  />
                  <span>{area ? area.name : 'Inbox'}</span>
                </span>
              )}

              {task.dueTime && (
                <>
                  {showAreaLabel && <span aria-hidden="true">·</span>}
                  <span
                    className={
                      isOverdue
                        ? 'text-rose-600 dark:text-rose-400 font-medium'
                        : 'text-slate-700 dark:text-slate-300 font-medium'
                    }
                  >
                    {task.dueTime}
                  </span>
                </>
              )}

              {task.dueDate && task.dueDate !== todayStr && (
                <>
                  {(showAreaLabel || task.dueTime) && (
                    <span aria-hidden="true">·</span>
                  )}
                  <span
                    className={
                      isOverdue
                        ? 'text-rose-600 dark:text-rose-400 font-medium'
                        : ''
                    }
                  >
                    {formatReadableDate(task.dueDate, todayStr)}
                  </span>
                </>
              )}

              {priorityLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      task.priority === 'high'
                        ? 'text-amber-600 dark:text-amber-400 font-medium'
                        : task.priority === 'medium'
                        ? 'text-sky-600 dark:text-sky-400'
                        : ''
                    }
                  >
                    {priorityLabel}
                  </span>
                </>
              )}

              {subtaskProgress?.label && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    {subtaskProgress.label}
                  </span>
                </>
              )}

              {linkedClientLabel && (
                <>
                  {(showAreaLabel ||
                    task.dueTime ||
                    (task.dueDate && task.dueDate !== todayStr) ||
                    priorityLabel ||
                    subtaskProgress?.label) && <span aria-hidden="true">·</span>}
                  <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium">
                    {linkedClient && (
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: linkedClient.colorTag }}
                      />
                    )}
                    <span>{linkedClientLabel}</span>
                  </span>
                </>
              )}

              {task.waitingOnClient && (
                <>
                  {(showAreaLabel ||
                    task.dueTime ||
                    (task.dueDate && task.dueDate !== todayStr) ||
                    priorityLabel ||
                    subtaskProgress?.label ||
                    linkedClientLabel) && <span aria-hidden="true">·</span>}
                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                    Waiting on client
                  </span>
                </>
              )}

              {linkedProject && (
                <>
                  {(showAreaLabel ||
                    task.dueTime ||
                    (task.dueDate && task.dueDate !== todayStr) ||
                    priorityLabel ||
                    subtaskProgress?.label ||
                    linkedClientLabel ||
                    task.waitingOnClient) && <span aria-hidden="true">·</span>}
                  <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium max-w-[180px]">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: linkedProject.color }}
                    />
                    <span className="truncate">{linkedProject.title}</span>
                  </span>
                </>
              )}
            </div>
          </button>

          {/* Desktop Hover & Quick Action Buttons (hidden during multi-select mode) */}
          {!selectionMode && (
            <div className="flex items-center gap-0.5 shrink-0">
              {/* Star for Top 3 Today */}
              {onToggleStar && !isDone && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleStar(task);
                  }}
                  disabled={!isStarredToday && !canStarMore}
                  title={
                    isStarredToday
                      ? 'Remove from Top 3 for today'
                      : canStarMore
                      ? 'Star for Top 3 today'
                      : 'Maximum 3 tasks starred for today'
                  }
                  aria-label={
                    isStarredToday
                      ? 'Remove from Top 3 for today'
                      : 'Star for Top 3 today'
                  }
                  className={`min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl flex items-center justify-center transition-opacity ${
                    isStarredToday
                      ? 'text-amber-500 opacity-100'
                      : 'text-slate-400 hover:text-amber-500 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 disabled:opacity-25'
                  }`}
                >
                  <Star
                    className={`w-5 h-5 sm:w-4 sm:h-4 ${isStarredToday ? 'fill-current' : ''}`}
                  />
                </button>
              )}

              {/* Quick Reschedule Trigger */}
              {onQuickAssign && !isDone && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRescheduleOpen((prev) => !prev);
                  }}
                  title="Reschedule task"
                  aria-label="Reschedule task"
                  className={`min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl flex items-center justify-center transition-opacity ${
                    rescheduleOpen
                      ? 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50 opacity-100'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100'
                  }`}
                >
                  <CalendarClock className="w-5 h-5 sm:w-4 sm:h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onSelectTask(task)}
                aria-label={`Open details for ${task.title}`}
                className="min-h-[44px] min-w-[38px] sm:min-w-[36px] -mr-1 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <ChevronRight className="w-5 h-5 sm:w-4 sm:h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Reschedule Options Bar (opened via swipe left on mobile or hover button on desktop) */}
        {!selectionMode && rescheduleOpen && onQuickAssign && !isDone && (
          <div className="px-4 pb-3.5 pt-2 bg-slate-50/90 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 sm:gap-1.5">
              <span className="text-xs sm:text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                Reschedule:
              </span>
              <button
                type="button"
                onClick={() => handleRescheduleTo(todayStr)}
                className="min-h-[42px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-sm sm:text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => handleRescheduleTo(tomorrowStr)}
                className="min-h-[42px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-sm sm:text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() => handleRescheduleTo(nextWeekStr)}
                className="min-h-[42px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-sm sm:text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Next Week
              </button>
              {!customDateOpen ? (
                <button
                  type="button"
                  onClick={() => setCustomDateOpen(true)}
                  className="min-h-[42px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-sm sm:text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Pick a Date
                </button>
              ) : (
                <input
                  type="date"
                  defaultValue={task.dueDate || todayStr}
                  onChange={(e) => {
                    if (e.target.value) {
                      handleRescheduleTo(e.target.value);
                    }
                  }}
                  aria-label="Pick reschedule date"
                  className="min-h-[42px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-sm sm:text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                />
              )}
              {onBlockTimeOnCalendar && (
                <button
                  type="button"
                  onClick={() => {
                    setRescheduleOpen(false);
                    setCustomDateOpen(false);
                    onBlockTimeOnCalendar(task);
                  }}
                  className="min-h-[42px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-sm sm:text-xs font-medium bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  Block time
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setRescheduleOpen(false);
                setCustomDateOpen(false);
              }}
              aria-label="Close reschedule menu"
              className="min-h-[42px] min-w-[42px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
        )}

        {/* One-Tap Quick Triage Bar for Inbox tasks */}
        {!selectionMode && showQuickTriage && onQuickAssign && !isDone && (
          <div className="px-4 pb-3.5 pt-1 flex flex-wrap items-center gap-2 sm:gap-1.5">
            <span className="text-xs sm:text-[11px] text-slate-400 dark:text-slate-500 mr-1">
              Due:
            </span>
            <button
              type="button"
              onClick={() => onQuickAssign(task.id, task.areaId, todayStr)}
              className={`min-h-[40px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-sm sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                task.dueDate === todayStr
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => onQuickAssign(task.id, task.areaId, tomorrowStr)}
              className={`min-h-[40px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-sm sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                task.dueDate === tomorrowStr
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Tomorrow
            </button>
            <button
              type="button"
              onClick={() => onQuickAssign(task.id, task.areaId, nextWeekStr)}
              className={`min-h-[40px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-sm sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                task.dueDate === nextWeekStr
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              +7d
            </button>

            {activeAreas.length > 0 && (
              <>
                <span className="text-xs sm:text-[11px] text-slate-400 dark:text-slate-500 ml-1 sm:ml-2 mr-1">
                  Move to:
                </span>
                {activeAreas.map((areaItem) => (
                  <button
                    key={areaItem.id}
                    type="button"
                    onClick={() =>
                      onQuickAssign(task.id, areaItem.id, task.dueDate)
                    }
                    className="min-h-[40px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-sm sm:text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <span
                      className="w-2.5 h-2.5 sm:w-2 sm:h-2 rounded-full shrink-0"
                      style={{ backgroundColor: areaItem.color }}
                    />
                    {areaItem.name}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
