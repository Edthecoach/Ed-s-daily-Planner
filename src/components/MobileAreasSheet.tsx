import React, { useEffect } from 'react';
import { Archive, Settings as SettingsIcon, X } from 'lucide-react';
import { Area } from '../types/planner';
import { AreaIcon } from './AreaIcon';

interface MobileAreasSheetProps {
  open: boolean;
  areas: Area[];
  activeAreaId: string | null;
  openTasksByArea: Map<string, number>;
  somedayCount: number;
  isSomedayActive: boolean;
  isSettingsActive: boolean;
  onClose: () => void;
  onSelectArea: (areaId: string) => void;
  onSelectSomeday: () => void;
  onSelectSettings: () => void;
}

export const MobileAreasSheet: React.FC<MobileAreasSheetProps> = ({
  open,
  areas,
  activeAreaId,
  openTasksByArea,
  somedayCount,
  isSomedayActive,
  isSettingsActive,
  onClose,
  onSelectArea,
  onSelectSomeday,
  onSelectSettings,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="lg:hidden fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Choose a life area"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[84dvh] rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Sheet Drag Handle */}
        <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="px-5 pt-2.5 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Life Areas
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close areas menu"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Area Grid */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            {areas.map((area) => {
              const isSelected = activeAreaId === area.id;
              const count = openTasksByArea.get(area.id) || 0;
              return (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => {
                    onSelectArea(area.id);
                    onClose();
                  }}
                  className={`min-h-[60px] px-3.5 py-3 rounded-2xl border text-left flex items-center gap-3 transition-colors active:scale-[0.98] ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                      : 'bg-slate-50/90 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: isSelected
                        ? 'rgba(255,255,255,0.16)'
                        : `${area.color}1a`,
                      color: isSelected ? 'currentColor' : area.color,
                    }}
                  >
                    <AreaIcon name={area.icon} className="w-4.5 h-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold truncate">
                      {area.name}
                    </span>
                    <span
                      className={`block text-[11px] tabular-nums ${
                        isSelected
                          ? 'opacity-75'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {count === 0
                        ? 'Clear'
                        : count === 1
                        ? '1 open'
                        : `${count} open`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                onSelectSomeday();
                onClose();
              }}
              className={`min-h-[52px] px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-2 text-sm font-medium transition-colors active:scale-[0.98] ${
                isSomedayActive
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Archive className="w-4 h-4 shrink-0" />
                <span className="truncate">Someday</span>
              </span>
              {somedayCount > 0 && (
                <span className="text-xs opacity-75 tabular-nums">
                  {somedayCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectSettings();
                onClose();
              }}
              className={`min-h-[52px] px-3.5 py-2.5 rounded-2xl border flex items-center gap-2 text-sm font-medium transition-colors active:scale-[0.98] ${
                isSettingsActive
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <SettingsIcon className="w-4 h-4 shrink-0" />
              <span className="truncate">Settings</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
