import React from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { Area, Task } from '../types/planner';
import {
  formatPriorityLabel,
  formatReadableDate,
  getOffsetDateString,
  getSubtaskProgress,
} from '../utils/plannerUtils';

interface TaskRowItemProps {
  task: Task;
  allTasks: Task[];
  areasMap: Map<string, Area>;
  activeAreas?: Area[];
  todayStr: string;
  showAreaLabel?: boolean;
  showQuickTriage?: boolean;
  accentColor?: string;
  onToggleStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onQuickAssign?: (taskId: string, areaId: string | null, dueDate: string | null) => void;
}

export const TaskRowItem: React.FC<TaskRowItemProps> = ({
  task,
  allTasks,
  areasMap,
  activeAreas = [],
  todayStr,
  showAreaLabel = false,
  showQuickTriage = false,
  accentColor,
  onToggleStatus,
  onSelectTask,
  onQuickAssign,
}) => {
  const isDone = task.status === 'done';
  const parentTask = task.parentId ? allTasks.find((t) => t.id === task.parentId) : null;
  const subtaskProgress = !task.parentId ? getSubtaskProgress(task.id, allTasks) : null;
  const area = task.areaId ? areasMap.get(task.areaId) : null;
  const effectiveColor = accentColor || area?.color || '#0284c7';

  const isOverdue = Boolean(task.dueDate && task.dueDate < todayStr && !isDone);
  const priorityLabel = formatPriorityLabel(task.priority);

  const metadataItems: { text: string; highlight?: 'overdue' | 'high' | 'progress' }[] = [];

  if (showAreaLabel) {
    metadataItems.push({ text: area ? area.name : 'Inbox' });
  }

  if (subtaskProgress?.label) {
    metadataItems.push({ text: subtaskProgress.label, highlight: 'progress' });
  }

  if (task.dueDate) {
    const dateLabel = formatReadableDate(task.dueDate, todayStr);
    const timeSuffix = task.dueTime ? ` at ${task.dueTime}` : '';
    metadataItems.push({
      text: `${dateLabel}${timeSuffix}`,
      highlight: isOverdue ? 'overdue' : undefined,
    });
  }

  if (priorityLabel) {
    metadataItems.push({
      text: priorityLabel,
      highlight: task.priority === 'high' ? 'high' : undefined,
    });
  }

  const tomorrowStr = getOffsetDateString(1);
  const nextWeekStr = getOffsetDateString(7);

  return (
    <div className="group border-b border-slate-100 dark:border-slate-800/80 last:border-b-0 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
      <div className="flex items-center gap-2 px-3 sm:px-4 py-2.5 min-h-[58px]">
        {/* Large 44x44px touch target for task completion checkbox */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleStatus(task);
          }}
          aria-label={isDone ? `Mark "${task.title}" as open` : `Mark "${task.title}" as done`}
          className="min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          <span
            className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all duration-150 ${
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
            {isDone && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
          </span>
        </button>

        {/* Main clickable task row body */}
        <button
          type="button"
          onClick={() => onSelectTask(task)}
          className="flex-1 min-w-0 text-left py-1 focus-visible:outline-2 focus-visible:outline-sky-500 rounded-lg"
        >
          {/* Small parent task label when a subtask appears on its own */}
          {parentTask && (
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mb-0.5">
              {parentTask.title}
            </div>
          )}

          <div
            className={`text-[15px] font-medium leading-snug break-words ${
              isDone
                ? 'line-through text-slate-400 dark:text-slate-500'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {task.title}
          </div>

          {metadataItems.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {metadataItems.map((item, index) => (
                <React.Fragment key={index}>
                  {index > 0 && <span aria-hidden="true">·</span>}
                  <span
                    className={
                      item.highlight === 'overdue'
                        ? 'text-rose-600 dark:text-rose-400 font-medium'
                        : item.highlight === 'high'
                        ? 'text-amber-600 dark:text-amber-400 font-medium'
                        : item.highlight === 'progress'
                        ? 'text-slate-700 dark:text-slate-300 font-medium'
                        : ''
                    }
                  >
                    {item.text}
                  </span>
                </React.Fragment>
              ))}
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectTask(task)}
          aria-label={`Open details for ${task.title}`}
          className="min-h-[44px] min-w-[44px] -mr-1 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* One-Tap Quick Triage Bar for Inbox tasks */}
      {showQuickTriage && onQuickAssign && !isDone && (
        <div className="px-4 pb-3 pt-0.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400 dark:text-slate-500 mr-1">
            Due:
          </span>
          <button
            type="button"
            onClick={() => onQuickAssign(task.id, task.areaId, todayStr)}
            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              task.dueDate === nextWeekStr
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            +7d
          </button>

          {activeAreas.length > 0 && (
            <>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 ml-2 mr-1">
                Move to:
              </span>
              {activeAreas.map((areaItem) => (
                <button
                  key={areaItem.id}
                  type="button"
                  onClick={() => onQuickAssign(task.id, areaItem.id, task.dueDate)}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <span
                    className="w-2 h-2 rounded-sm shrink-0"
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
  );
};
