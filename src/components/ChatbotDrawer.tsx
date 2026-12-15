import React, { useEffect } from 'react';
import { Maximize2, MessageSquare, X } from 'lucide-react';
import { Area, Task } from '../types/planner';
import { CalendarEvent } from '../types/calendar';
import { GeminiChatPanel } from './GeminiChatPanel';
import { ProposedPlannerAction } from '../services/geminiClient';

interface ChatbotDrawerProps {
  uid?: string | null;
  open: boolean;
  onClose: () => void;
  onExpandToFullView: () => void;
  todayStr: string;
  areas: Area[];
  tasks: Task[];
  events: CalendarEvent[];
  onAddTaskToInbox: (title: string) => Promise<void>;
  onExecuteProposedAction?: (action: ProposedPlannerAction) => Promise<void>;
}

export const ChatbotDrawer: React.FC<ChatbotDrawerProps> = ({
  uid,
  open,
  onClose,
  onExpandToFullView,
  todayStr,
  areas,
  tasks,
  events,
  onAddTaskToInbox,
  onExecuteProposedAction,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Cadence Gemini Chatbot"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-[460px] h-[100dvh] bg-white dark:bg-slate-900 border-l border-slate-200/80 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                Cadence Assistant
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Multi-turn planning chat · Cmd/Ctrl + J
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onExpandToFullView();
              }}
              aria-label="Open full Assistant view"
              title="Open full Assistant view"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat drawer"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Shared Multi-Turn Chat Panel */}
        <GeminiChatPanel
          uid={uid}
          todayStr={todayStr}
          areas={areas}
          tasks={tasks}
          events={events}
          onAddTaskToInbox={onAddTaskToInbox}
          onExecuteProposedAction={onExecuteProposedAction}
          variant="drawer"
        />
      </div>
    </div>
  );
};
