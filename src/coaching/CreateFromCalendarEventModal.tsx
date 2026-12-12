import React, { useEffect, useState } from 'react';
import { Calendar, UserPlus, X } from 'lucide-react';
import { CalendarEvent } from '../types/calendar';
import {
  Client,
  CLIENT_COLOR_TAGS,
  CreateClientInput,
  CreateSessionInput,
  SessionFormat,
  SessionReminderPreset,
} from './types';
import {
  extractScheduleFromCalendarEvent,
  formatHHMMShort,
  formatShortDate,
} from './coachingUtils';

interface CreateFromCalendarEventModalProps {
  event: CalendarEvent | null;
  guessedName: string;
  coachingAreaId: string | null;
  clients: Client[];
  onClose: () => void;
  onCreateClientAndSession: (
    clientInput: CreateClientInput,
    sessionDraft: Omit<CreateSessionInput, 'clientId'>
  ) => Promise<void>;
  onCreateSessionForExistingClient: (
    sessionInput: CreateSessionInput
  ) => Promise<void>;
}

export const CreateFromCalendarEventModal: React.FC<
  CreateFromCalendarEventModalProps
> = ({
  event,
  guessedName,
  coachingAreaId,
  clients,
  onClose,
  onCreateClientAndSession,
  onCreateSessionForExistingClient,
}) => {
  const [mode, setMode] = useState<'new_client' | 'existing_client'>('new_client');
  const [newClientName, setNewClientName] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [format, setFormat] = useState<SessionFormat>('video');
  const [reminderPreset, setReminderPreset] =
    useState<SessionReminderPreset>('1h_before');
  const [saving, setSaving] = useState(false);

  const activeClients = clients.filter((c) => !c.archived);

  useEffect(() => {
    if (!event) return;
    setNewClientName(guessedName || event.title || '');
    setMode(guessedName ? 'new_client' : activeClients.length > 0 ? 'existing_client' : 'new_client');
    setSelectedClientId(activeClients[0]?.id || '');
    const loc = (event.location || '').toLowerCase();
    if (/phone|call|\+?\d{3}/.test(loc)) {
      setFormat('phone');
    } else if (/zoom|meet\.google|teams|http/.test(loc) || !loc) {
      setFormat('video');
    } else {
      setFormat('in_person');
    }
    setReminderPreset('1h_before');
  }, [event, guessedName]);

  if (!event || !coachingAreaId) return null;

  const schedule = extractScheduleFromCalendarEvent(event);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const baseSession: Omit<CreateSessionInput, 'clientId'> = {
        areaId: coachingAreaId,
        date: schedule.date,
        startTime: schedule.startTime,
        duration: schedule.duration,
        format,
        topic: event.title || 'Coaching session',
        notes: '',
        keyTakeaways: '',
        commitments: [],
        nextSteps: [],
        status: 'scheduled',
        linkedCalendarEventId: event.id,
        recurrence: 'none',
        reminderPreset,
      };

      if (mode === 'new_client') {
        if (!newClientName.trim()) return;
        await onCreateClientAndSession(
          {
            areaId: coachingAreaId,
            name: newClientName.trim(),
            status: 'active',
            startDate: schedule.date,
            contactEmail: '',
            contactPhone: '',
            goals: '',
            notes: '',
            colorTag: CLIENT_COLOR_TAGS[0].value,
          },
          baseSession
        );
      } else {
        if (!selectedClientId) return;
        await onCreateSessionForExistingClient({
          ...baseSession,
          clientId: selectedClientId,
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Create from calendar event
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[38px] min-w-[38px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 px-3.5 py-2.5 text-xs">
            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {event.title}
            </div>
            <div className="mt-0.5 text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 tabular-nums">
              <Calendar className="w-3.5 h-3.5" />
              {formatShortDate(schedule.date)}
              {schedule.startTime ? ` · ${formatHHMMShort(schedule.startTime)}` : ''}
              {` · ${schedule.duration} min`}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setMode('new_client')}
              className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                mode === 'new_client'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              New client + session
            </button>
            <button
              type="button"
              onClick={() => setMode('existing_client')}
              disabled={activeClients.length === 0}
              className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 ${
                mode === 'existing_client'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Link existing client
            </button>
          </div>

          {mode === 'new_client' ? (
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                New client name
              </label>
              <input
                type="text"
                required
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                maxLength={120}
                placeholder="Client full name"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Existing client
              </label>
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {activeClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Format
              </label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as SessionFormat)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="video">Video</option>
                <option value="phone">Phone</option>
                <option value="in_person">In person</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Reminder
              </label>
              <select
                value={reminderPreset}
                onChange={(e) =>
                  setReminderPreset(e.target.value as SessionReminderPreset)
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="none">No reminder</option>
                <option value="1h_before">1 hour before</option>
                <option value="evening_before">Evening before</option>
              </select>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Date, time, and duration stay linked to this synced calendar event and update automatically after each sync.
          </p>

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                saving ||
                (mode === 'new_client' ? !newClientName.trim() : !selectedClientId)
              }
              className="min-h-[42px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
            >
              {saving
                ? 'Creating...'
                : mode === 'new_client'
                ? 'Create client & session'
                : 'Create linked session'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
