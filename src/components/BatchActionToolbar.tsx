import React, { useEffect, useState } from 'react';
import {
  Archive,
  CalendarClock,
  Check,
  Flag,
  FolderInput,
  Inbox,
  Loader2,
  X,
} from 'lucide-react';
import { Area, TaskPriority } from '../types/planner';
import { BatchTaskUpdatePatch } from '../services/plannerRepository';
import { getOffsetDateString } from '../utils/plannerUtils';

type ActivePopover = 'reschedule' | 'area' | 'priority' | null;

interface BatchActionToolbarProps {
  selectedCount: number;
  totalSelectableCount: number;
  areas: Area[];
  todayStr: string;
  isApplying: boolean;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onExitSelectionMode: () => void;
  onApplyBatchUpdate: (patch: BatchTaskUpdatePatch) => Promise<void>;
}

const PRIORITY_OPTIONS: Array<{
  value: TaskPriority;
  label: string;
  dotClass: string;
}> = [
  { value: 'high', label: 'High priority', dotClass: 'bg-amber-500' },
  { value: 'medium', label: 'Medium priority', dotClass: 'bg-sky-500' },
  { value: 'low', label: 'Low priority', dotClass: 'bg-slate-400' },
  { value: 'none', label: 'No priority', dotClass: 'bg-slate-200 dark:bg-slate-700' },
];

export const BatchActionToolbar: React.FC<BatchActionToolbarProps> = ({
  selectedCount,
  totalSelectableCount,
  areas,
  todayStr,
  isApplying,
  onSelectAll,
  onClearSelection,
  onExitSelectionMode,
  onApplyBatchUpdate,
}) => {
  const [openPopover, setOpenPopover] = useState<ActivePopover>(null);
  const [customDate, setCustomDate] = useState(todayStr);

  const activeAreas = areas.filter((a) => !a.archived);
  const tomorrowStr = getOffsetDateString(1);
  const nextWeekStr = getOffsetDateString(7);
  const allSelected =
    totalSelectableCount > 0 && selectedCount >= totalSelectableCount;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openPopover) {
          setOpenPopover(null);
        } else {
          onExitSelectionMode();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openPopover, onExitSelectionMode]);

  const runAction = async (patch: BatchTaskUpdatePatch) => {
    if (selectedCount === 0 || isApplying) return;
    setOpenPopover(null);
    await onApplyBatchUpdate(patch);
  };

  return (
    <div
      role="region"
      aria-label="Batch task actions"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 left-3 right-3 lg:left-[calc(18rem+2rem)] lg:right-8 z-40 pointer-events-none"
    >
      <div className="max-w-4xl mx-auto pointer-events-auto relative">
        {/* Contextual Popover Panel (opens cleanly above toolbar) */}
        {openPopover && selectedCount > 0 && (
          <div className="mb-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {openPopover === 'reschedule'
                  ? `Reschedule ${selectedCount} ${
                      selectedCount === 1 ? 'task' : 'tasks'
                    }`
                  : openPopover === 'area'
                  ? `Assign ${selectedCount} ${
                      selectedCount === 1 ? 'task' : 'tasks'
                    } to area`
                  : `Set priority for ${selectedCount} ${
                      selectedCount === 1 ? 'task' : 'tasks'
                    }`}
              </span>
              <button
                type="button"
                onClick={() => setOpenPopover(null)}
                aria-label="Close options"
                className="min-h-[36px] min-w-[36px] -mr-1.5 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {openPopover === 'reschedule' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isApplying}
                    onClick={() => void runAction({ dueDate: todayStr })}
                    className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm sm:text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 transition-colors"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    disabled={isApplying}
                    onClick={() => void runAction({ dueDate: tomorrowStr })}
                    className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm sm:text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 transition-colors"
                  >
                    Tomorrow
                  </button>
                  <button
                    type="button"
                    disabled={isApplying}
                    onClick={() => void runAction({ dueDate: nextWeekStr })}
                    className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm sm:text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 transition-colors"
                  >
                    Next Week (+7d)
                  </button>
                  <button
                    type="button"
                    disabled={isApplying}
                    onClick={() => void runAction({ dueDate: null })}
                    className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm sm:text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0 transition-colors"
                  >
                    Clear date
                  </button>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label
                    htmlFor="batch-custom-date"
                    className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
                  >
                    Pick a date:
                  </label>
                  <input
                    id="batch-custom-date"
                    type="date"
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                    className="min-h-[42px] sm:min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm sm:text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={!customDate || isApplying}
                    onClick={() => void runAction({ dueDate: customDate })}
                    className="min-h-[42px] sm:min-h-[36px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-sm sm:text-xs font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}

            {openPopover === 'area' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={() => void runAction({ areaId: null })}
                  className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm sm:text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Inbox className="w-3.5 h-3.5 text-slate-400" />
                  <span>Inbox (unassigned)</span>
                </button>

                {activeAreas.map((area) => (
                  <button
                    key={area.id}
                    type="button"
                    disabled={isApplying}
                    onClick={() => void runAction({ areaId: area.id })}
                    className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm sm:text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: area.color }}
                    />
                    <span>{area.name}</span>
                  </button>
                ))}
              </div>
            )}

            {openPopover === 'priority' && (
              <div className="flex flex-wrap items-center gap-2">
                {PRIORITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isApplying}
                    onClick={() => void runAction({ priority: opt.value })}
                    className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm sm:text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dotClass}`} />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Primary Floating Batch Toolbar */}
        <div className="rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-2xl border border-slate-800 dark:border-slate-300 px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          {/* Selection Count & Select All / Clear */}
          <div className="flex items-center justify-between sm:justify-start gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-sky-500 text-white text-xs font-bold tabular-nums shrink-0">
                {isApplying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  selectedCount
                )}
              </span>
              <span className="text-sm sm:text-xs font-semibold whitespace-nowrap">
                {selectedCount === 0
                  ? 'Tap tasks to select'
                  : `${selectedCount} ${selectedCount === 1 ? 'task' : 'tasks'} selected`}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {totalSelectableCount > 0 && (
                <button
                  type="button"
                  onClick={allSelected ? onClearSelection : onSelectAll}
                  className="min-h-[36px] px-2.5 rounded-lg text-sky-300 dark:text-sky-700 hover:bg-white/10 dark:hover:bg-slate-200 font-medium whitespace-nowrap shrink-0 transition-colors"
                >
                  {allSelected ? 'Clear' : 'Select all'}
                </button>
              )}
              <button
                type="button"
                onClick={onExitSelectionMode}
                aria-label="Exit multi-select mode"
                className="sm:hidden min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-300 dark:text-slate-600 hover:bg-white/10 dark:hover:bg-slate-200"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {/* Batch Action Buttons */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
            <button
              type="button"
              disabled={selectedCount === 0 || isApplying}
              onClick={() =>
                setOpenPopover((prev) =>
                  prev === 'reschedule' ? null : 'reschedule'
                )
              }
              className={`min-h-[42px] sm:min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
                openPopover === 'reschedule'
                  ? 'bg-sky-500 text-white'
                  : 'bg-white/12 dark:bg-slate-900/10 hover:bg-white/20 dark:hover:bg-slate-900/15'
              }`}
            >
              <CalendarClock className="w-4 h-4 shrink-0" />
              <span>Reschedule</span>
            </button>

            <button
              type="button"
              disabled={selectedCount === 0 || isApplying}
              onClick={() =>
                setOpenPopover((prev) => (prev === 'area' ? null : 'area'))
              }
              className={`min-h-[42px] sm:min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
                openPopover === 'area'
                  ? 'bg-sky-500 text-white'
                  : 'bg-white/12 dark:bg-slate-900/10 hover:bg-white/20 dark:hover:bg-slate-900/15'
              }`}
            >
              <FolderInput className="w-4 h-4 shrink-0" />
              <span>Assign Area</span>
            </button>

            <button
              type="button"
              disabled={selectedCount === 0 || isApplying}
              onClick={() =>
                setOpenPopover((prev) =>
                  prev === 'priority' ? null : 'priority'
                )
              }
              className={`min-h-[42px] sm:min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
                openPopover === 'priority'
                  ? 'bg-sky-500 text-white'
                  : 'bg-white/12 dark:bg-slate-900/10 hover:bg-white/20 dark:hover:bg-slate-900/15'
              }`}
            >
              <Flag className="w-4 h-4 shrink-0" />
              <span>Priority</span>
            </button>

            <button
              type="button"
              disabled={selectedCount === 0 || isApplying}
              onClick={() => void runAction({ moveToSomeday: true })}
              className="min-h-[42px] sm:min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/12 dark:bg-slate-900/10 hover:bg-white/20 dark:hover:bg-slate-900/15 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-40"
            >
              <Archive className="w-4 h-4 shrink-0" />
              <span>Someday</span>
            </button>

            <button
              type="button"
              onClick={onExitSelectionMode}
              className="hidden sm:inline-flex min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-300 dark:text-slate-600 hover:bg-white/10 dark:hover:bg-slate-200 items-center gap-1 whitespace-nowrap shrink-0 transition-colors ml-1"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
