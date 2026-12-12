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
      className="fixed bottom-20 lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-50 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-lg border border-slate-700/80 dark:border-slate-300"
    >
      <span className="text-xs sm:text-sm font-medium leading-snug truncate">
        {toast.message}
      </span>
      <div className="flex items-center gap-1.5 shrink-0">
        {toast.onUndo && (
          <button
            type="button"
            onClick={handleUndo}
            disabled={isUndoing}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold transition-colors disabled:opacity-60"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {isUndoing ? 'Undoing…' : toast.undoLabel || 'Undo'}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-300 dark:text-slate-600 hover:text-white dark:hover:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
