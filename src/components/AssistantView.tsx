import React, { useEffect, useState } from 'react';
import { MessageSquare, Mic } from 'lucide-react';
import { Area, Task } from '../types/planner';
import { CalendarEvent } from '../types/calendar';
import { AudioTranscribePanel } from './AudioTranscribePanel';
import { GeminiChatPanel } from './GeminiChatPanel';
import { ProposedPlannerAction } from '../services/geminiClient';

export type AssistantTabId = 'chat' | 'transcribe';

interface AssistantViewProps {
  uid?: string | null;
  initialTab?: AssistantTabId;
  todayStr: string;
  areas: Area[];
  tasks: Task[];
  events: CalendarEvent[];
  onAddTaskToInbox: (title: string) => Promise<void>;
  onExecuteProposedAction?: (action: ProposedPlannerAction) => Promise<void>;
}

export const AssistantView: React.FC<AssistantViewProps> = ({
  uid,
  initialTab = 'chat',
  todayStr,
  areas,
  tasks,
  events,
  onAddTaskToInbox,
  onExecuteProposedAction,
}) => {
  const [activeTab, setActiveTab] = useState<AssistantTabId>(initialTab);
  const [pendingTranscriptDraft, setPendingTranscriptDraft] = useState<
    string | null
  >(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="space-y-6 pb-8">
      {/* Header + Mode Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Assistant
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Multi-turn planning chat with custom roles and live or recorded voice transcription.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Assistant tools"
          className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chat'}
            onClick={() => setActiveTab('chat')}
            className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-sm sm:text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'chat'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'transcribe'}
            onClick={() => setActiveTab('transcribe')}
            className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-sm sm:text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'transcribe'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Mic className="w-4 h-4 shrink-0" />
            Transcribe Audio
          </button>
        </div>
      </div>

      {activeTab === 'transcribe' ? (
        <AudioTranscribePanel
          onAddTaskToInbox={onAddTaskToInbox}
          onSendToChat={(text) => {
            setPendingTranscriptDraft(text);
            setActiveTab('chat');
          }}
        />
      ) : (
        <GeminiChatPanel
          uid={uid}
          todayStr={todayStr}
          areas={areas}
          tasks={tasks}
          events={events}
          onAddTaskToInbox={onAddTaskToInbox}
          onExecuteProposedAction={onExecuteProposedAction}
          variant="page"
          externalDraft={pendingTranscriptDraft}
          onConsumeExternalDraft={() => setPendingTranscriptDraft(null)}
        />
      )}
    </div>
  );
};
