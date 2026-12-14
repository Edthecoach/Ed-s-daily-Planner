import React, { useEffect, useRef, useState } from 'react';
import { X, CornerDownLeft, Mic, Square, Loader2 } from 'lucide-react';
import { useLiveTranscription } from '../hooks/useLiveTranscription';

interface QuickCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCaptureToInbox: (title: string) => Promise<void>;
}

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = ({
  isOpen,
  onClose,
  onCaptureToInbox,
}) => {
  const [title, setTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const liveMic = useLiveTranscription({
    onFinalSegment: (segment) => {
      setTitle((prev) => {
        const base = prev.trim();
        const combined = base ? `${base} ${segment}` : segment;
        return combined.slice(0, 300);
      });
    },
  });

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      liveMic.resetTranscript();
      setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
    } else if (liveMic.isListening || liveMic.isConnecting) {
      liveMic.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const isActiveMic = liveMic.isListening || liveMic.isConnecting;

  const handleClose = () => {
    if (isActiveMic) {
      liveMic.stop();
    }
    onClose();
  };

  const handleToggleMic = async () => {
    if (isActiveMic) {
      liveMic.stop();
    } else {
      await liveMic.start();
    }
  };

  const effectiveTitle = liveMic.interimText
    ? `${title.trim()} ${liveMic.interimText}`.trim()
    : title.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActiveMic) {
      liveMic.stop();
    }
    const trimmed = effectiveTitle.slice(0, 300);
    if (!trimmed || isSaving) return;
    setIsSaving(true);
    try {
      await onCaptureToInbox(trimmed);
      setTitle('');
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs sm:p-4"
      onClick={handleClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 px-4 pt-3 sm:pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-2.5" />
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Quick Capture to Inbox
          </span>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close quick capture"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="relative flex items-center">
            <input
              ref={inputRef}
              type="text"
              enterKeyHint="done"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isActiveMic ? 'Listening… speak your task' : "What's on your mind?"
              }
              maxLength={300}
              className="w-full min-h-[50px] pl-4 pr-26 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <div className="absolute right-1.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMic}
                aria-label={isActiveMic ? 'Stop voice capture' : 'Dictate task with microphone'}
                title={isActiveMic ? 'Stop listening' : 'Dictate with voice'}
                className={`min-h-[42px] min-w-[42px] rounded-lg flex items-center justify-center transition-colors active:scale-95 ${
                  liveMic.isListening
                    ? 'bg-rose-600 text-white'
                    : liveMic.isConnecting
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300/80 dark:hover:bg-slate-600'
                }`}
              >
                {liveMic.isConnecting ? (
                  <Loader2 className="w-4.5 h-4.5 animate-spin" />
                ) : liveMic.isListening ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <Mic className="w-4.5 h-4.5" />
                )}
              </button>
              <button
                type="submit"
                disabled={!effectiveTitle || isSaving}
                aria-label="Save task to Inbox"
                className="min-h-[42px] min-w-[42px] rounded-lg bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 flex items-center justify-center disabled:opacity-30 active:scale-95 transition-transform"
              >
                <CornerDownLeft className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {liveMic.interimText && (
            <p className="mt-2 text-xs text-sky-600 dark:text-sky-400 italic truncate">
              Hearing: {liveMic.interimText}
            </p>
          )}
          {liveMic.error && (
            <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
              {liveMic.error}
            </p>
          )}
          <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
            Type or tap the mic to dictate directly into your Inbox.
          </p>
        </form>
      </div>
    </div>
  );
};
