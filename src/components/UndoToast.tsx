import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';

export interface UndoToastItem {
  id: string;
  message: string;
  undoLabel?: string;
  onUndo?: () => Promise<void> | void;
}

interface UndoToastProps {
  toast: UndoToastItem | null;
  onDismiss: () => void;
}

export const UndoToast: React.FC<UndoToastProps> = ({ toast, onDismiss }) => {
  const [isUndoing, setIsUndoing] = useState(false);
  const pausedRef = useRef(false);

  useEffect(() => {
    if (!toast) return;
    setIsUndoing(false);

    const timer = window.setInterval(() => {
      if (!pausedRef.current) {
        onDismiss();
      }
    }, 6500);

    return () => window.clearInterval(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const handleUndo = async () => {
    if (!toast.onUndo || isUndoing) return;
    setIsUndoing(true);
    try {
      await toast.onUndo();
    } finally {
      setIsUndoing(false);
      onDismiss();
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => {
        pausedRef.current = true;
      }}
      onMouseLeave={() => {
        pausedRef.current = false;
      }}
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 left-3 right-20 sm:left-auto sm:right-6 sm:max-w-md z-50 flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-lg border border-slate-700/80 dark:border-slate-300"
    >
      <span className="text-xs sm:text-sm font-medium leading-snug truncate">
        {toast.message}
      </span>
      <div className="flex items-center gap-1 shrink-0">
        {toast.onUndo && (
          <button
            type="button"
            onClick={handleUndo}
            disabled={isUndoing}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold transition-colors disabled:opacity-60"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {isUndoing ? 'Undoing…' : toast.undoLabel || 'Undo'}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 dark:text-slate-600 hover:text-white dark:hover:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
