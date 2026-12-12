import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  FileText,
  Link2,
  Plus,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { CalendarEvent } from '../types/calendar';
import { Area, CreateTaskInput, Task } from '../types/planner';
import { TaskRowItem } from '../components/TaskRowItem';
import {
  Client,
  CreateSessionInput,
  Session,
  SessionActionItem,
  SessionFormat,
  SessionRecurrence,
  SessionReminderPreset,
  SessionStatus,
  SESSION_RECURRENCE_LABELS,
  SESSION_REMINDER_LABELS,
  UpdateSessionInput,
} from './types';
import {
  extractScheduleFromCalendarEvent,
  formatHHMMShort,
  formatShortDate,
  suggestCalendarEventsForClient,
} from './coachingUtils';

export type SessionModalMode = 'standard' | 'quick_note' | 'schedule_next';

interface SessionModalProps {
  open: boolean;
  areaId: string;
  todayStr: string;
  clients: Client[];
  initialClientId: string | null;
  editingSession: Session | null;
  initialMode: SessionModalMode;
  noteTemplate: string;
  calendarEvents: CalendarEvent[];
  allTasks: Task[];
  areasMap: Map<string, Area>;
  onClose: () => void;
  onCreateSession: (
    input: CreateSessionInput,
    occurrences: number
  ) => Promise<Session[]>;
  onUpdateSession: (
    sessionId: string,
    input: UpdateSessionInput
  ) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onMakeTaskFromItem: (input: CreateTaskInput) => Promise<string>;
  onToggleTask: (task: Task) => Promise<void>;
  onSelectTask: (task: Task) => void;
}

export const SessionModal: React.FC<SessionModalProps> = ({
  open,
  areaId,
  todayStr,
  clients,
  initialClientId,
  editingSession,
  initialMode,
  noteTemplate,
  calendarEvents,
  allTasks,
  areasMap,
  onClose,
  onCreateSession,
  onUpdateSession,
  onDeleteSession,
  onMakeTaskFromItem,
  onToggleTask,
  onSelectTask,
}) => {
  const [quickNoteMode, setQuickNoteMode] = useState(false);
  const [clientId, setClientId] = useState('');
  const [date, setDate] = useState(todayStr);
  const [startTime, setStartTime] = useState('10:00');
  const [duration, setDuration] = useState(60);
  const [format, setFormat] = useState<SessionFormat>('video');
  const [status, setStatus] = useState<SessionStatus>('completed');
  const [topic, setTopic] = useState('');
  const [notes, setNotes] = useState('');
  const [keyTakeaways, setKeyTakeaways] = useState('');
  const [commitments, setCommitments] = useState<SessionActionItem[]>([]);
  const [nextSteps, setNextSteps] = useState<SessionActionItem[]>([]);
  const [newCommitmentText, setNewCommitmentText] = useState('');
  const [newNextStepText, setNewNextStepText] = useState('');
  const [linkedCalendarEventId, setLinkedCalendarEventId] = useState<string | null>(
    null
  );
  const [recurrence, setRecurrence] = useState<SessionRecurrence>('none');
  const [occurrences, setOccurrences] = useState<number>(4);
  const [reminderPreset, setReminderPreset] =
    useState<SessionReminderPreset>('none');
  const [showAllCalendarEvents, setShowAllCalendarEvents] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const nonArchivedClients = useMemo(
    () => clients.filter((c) => !c.archived || c.id === editingSession?.clientId),
    [clients, editingSession]
  );

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setShowAllCalendarEvents(false);
    setNewCommitmentText('');
    setNewNextStepText('');

    if (editingSession) {
      setClientId(editingSession.clientId);
      setDate(editingSession.date);
      setStartTime(editingSession.startTime || '');
      setDuration(editingSession.duration || 60);
      setFormat(editingSession.format);
      // In quick-note mode for a past scheduled session, pre-switch status to completed if user wants to save notes
      setStatus(
        initialMode === 'quick_note' && editingSession.status === 'scheduled'
          ? 'completed'
          : editingSession.status
      );
      setTopic(editingSession.topic);
      setNotes(editingSession.notes);
      setKeyTakeaways(editingSession.keyTakeaways);
      setCommitments(editingSession.commitments);
      setNextSteps(editingSession.nextSteps);
      setLinkedCalendarEventId(editingSession.linkedCalendarEventId);
      setRecurrence(editingSession.recurrence);
      setOccurrences(1);
      setReminderPreset(editingSession.reminderPreset);
      setQuickNoteMode(initialMode === 'quick_note');
    } else {
      const defaultClient =
        initialClientId || nonArchivedClients[0]?.id || '';
      setClientId(defaultClient);
      setDate(todayStr);
      setStartTime('10:00');
      setDuration(60);
      setFormat('video');
      setStatus(initialMode === 'schedule_next' ? 'scheduled' : 'completed');
      setTopic('');
      setNotes(initialMode === 'quick_note' ? noteTemplate : '');
      setKeyTakeaways('');
      setCommitments([]);
      setNextSteps([]);
      setLinkedCalendarEventId(null);
      setRecurrence(initialMode === 'schedule_next' ? 'biweekly' : 'none');
      setOccurrences(4);
      setReminderPreset(
        initialMode === 'schedule_next' ? '1h_before' : 'none'
      );
      setQuickNoteMode(initialMode === 'quick_note');
    }
  }, [open, editingSession, initialClientId, initialMode, todayStr, noteTemplate]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === clientId) || null,
    [clients, clientId]
  );

  const suggestedEvents = useMemo(() => {
    if (!selectedClient) return [];
    return suggestCalendarEventsForClient(
      selectedClient.name,
      calendarEvents,
      linkedCalendarEventId
    );
  }, [selectedClient, calendarEvents, linkedCalendarEventId]);

  const allNonCancelledEvents = useMemo(
    () =>
      calendarEvents
        .filter((e) => e.status !== 'cancelled')
        .sort((a, b) => b.start.localeCompare(a.start))
        .slice(0, 40),
    [calendarEvents]
  );

  const calendarPickerList = showAllCalendarEvents
    ? allNonCancelledEvents
    : suggestedEvents;

  const linkedEvent = useMemo(
    () =>
      linkedCalendarEventId
        ? calendarEvents.find((e) => e.id === linkedCalendarEventId) || null
        : null,
    [linkedCalendarEventId, calendarEvents]
  );

  const linkedTasksForSession = useMemo(() => {
    if (!editingSession) return [];
    return allTasks.filter((t) => t.sessionId === editingSession.id);
  }, [allTasks, editingSession]);

  if (!open) return null;

  const handleLinkCalendarEvent = (eventId: string) => {
    if (!eventId) {
      setLinkedCalendarEventId(null);
      return;
    }
    const ev = calendarEvents.find((e) => e.id === eventId);
    setLinkedCalendarEventId(eventId);
    if (ev) {
      const extracted = extractScheduleFromCalendarEvent(ev);
      setDate(extracted.date);
      setStartTime(extracted.startTime || '');
      setDuration(extracted.duration);
      if (!topic.trim() && ev.title) {
        setTopic(ev.title);
      }
    }
  };

  const handleInsertTemplate = () => {
    setNotes((prev) =>
      prev.trim() ? `${prev.trim()}\n\n${noteTemplate}` : noteTemplate
    );
  };

  const handleAddCommitment = () => {
    const cleaned = newCommitmentText.trim();
    if (!cleaned) return;
    setCommitments((prev) => [
      ...prev,
      { id: `com_${Date.now().toString(36)}`, text: cleaned, linkedTaskId: null },
    ]);
    setNewCommitmentText('');
  };

  const handleAddNextStep = () => {
    const cleaned = newNextStepText.trim();
    if (!cleaned) return;
    setNextSteps((prev) => [
      ...prev,
      { id: `nxt_${Date.now().toString(36)}`, text: cleaned, linkedTaskId: null },
    ]);
    setNewNextStepText('');
  };

  const handleConvertActionToTask = async (
    kind: 'commitment' | 'next_step',
    item: SessionActionItem
  ) => {
    if (!clientId || item.linkedTaskId) return;
    const taskId = await onMakeTaskFromItem({
      title: item.text,
      areaId,
      dueDate: null,
      clientId,
      sessionId: editingSession?.id ?? null,
      waitingOnClient: kind === 'commitment',
      notes: selectedClient
        ? `${
            kind === 'commitment' ? 'Client commitment' : 'Follow-up'
          } from session with ${selectedClient.name} (${date})`
        : '',
    });

    if (kind === 'commitment') {
      setCommitments((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, linkedTaskId: taskId } : c))
      );
    } else {
      setNextSteps((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, linkedTaskId: taskId } : n))
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || !date || saving) return;
    setSaving(true);
    try {
      const payload: UpdateSessionInput = {
        date,
        startTime: startTime.trim() || null,
        duration: Math.min(600, Math.max(5, Number(duration) || 60)),
        format,
        topic: topic.trim(),
        notes,
        keyTakeaways,
        commitments,
        nextSteps,
        status,
        linkedCalendarEventId,
        recurrence,
        reminderPreset: status === 'scheduled' ? reminderPreset : 'none',
      };

      if (editingSession) {
        await onUpdateSession(editingSession.id, payload);
      } else {
        await onCreateSession(
          {
            areaId,
            clientId,
            ...payload,
          },
          status === 'scheduled' && recurrence !== 'none' ? occurrences : 1
        );
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingSession) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await onDeleteSession(editingSession.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`w-full ${
          quickNoteMode ? 'sm:max-w-3xl' : 'sm:max-w-2xl'
        } max-h-[94vh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {editingSession
                ? quickNoteMode
                  ? `Quick notes · ${selectedClient?.name || 'Session'}`
                  : 'Edit session'
                : initialMode === 'schedule_next'
                ? 'Schedule next session'
                : quickNoteMode
                ? 'New session (Quick-note mode)'
                : 'New session'}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setQuickNoteMode((v) => !v)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                quickNoteMode
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              Quick-note mode
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close session editor"
              className="min-h-[38px] min-w-[38px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form
          id="coaching-session-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-5"
        >
          {/* Compact header metadata row in Quick-note mode vs full controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Client
              </label>
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                disabled={Boolean(editingSession)}
                required
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-65"
              >
                <option value="">Select client...</option>
                {nonArchivedClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SessionStatus)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
                <option value="canceled">Canceled</option>
                <option value="no_show">No-show</option>
              </select>
            </div>
          </div>

          {!quickNoteMode && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Start time
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Duration (min)
                </label>
                <input
                  type="number"
                  min={5}
                  max={600}
                  step={5}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value) || 60)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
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
            </div>
          )}

          {/* Scheduling options: Recurrence & Pre-session Reminder */}
          {status === 'scheduled' && !quickNoteMode && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Recurrence
                  </label>
                  <select
                    value={recurrence}
                    onChange={(e) =>
                      setRecurrence(e.target.value as SessionRecurrence)
                    }
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {(
                      Object.keys(SESSION_RECURRENCE_LABELS) as SessionRecurrence[]
                    ).map((key) => (
                      <option key={key} value={key}>
                        {SESSION_RECURRENCE_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Reminder before session
                  </label>
                  <select
                    value={reminderPreset}
                    onChange={(e) =>
                      setReminderPreset(
                        e.target.value as SessionReminderPreset
                      )
                    }
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {(
                      Object.keys(
                        SESSION_REMINDER_LABELS
                      ) as SessionReminderPreset[]
                    ).map((key) => (
                      <option key={key} value={key}>
                        {SESSION_REMINDER_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!editingSession && recurrence !== 'none' && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    Number of sessions to schedule in this series
                  </span>
                  <input
                    type="number"
                    min={2}
                    max={12}
                    value={occurrences}
                    onChange={(e) =>
                      setOccurrences(
                        Math.min(12, Math.max(2, Number(e.target.value) || 4))
                      )
                    }
                    className="w-20 min-h-[36px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-center tabular-nums"
                  />
                </div>
              )}

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Scheduled in Cadence only (nothing is written to Google Calendar).
              </p>
            </div>
          )}

          {/* Link to Synced Google Calendar Event */}
          {!quickNoteMode && calendarEvents.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Link2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  Link synced Google Calendar event
                </label>
                {selectedClient && (
                  <button
                    type="button"
                    onClick={() => setShowAllCalendarEvents((v) => !v)}
                    className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                  >
                    {showAllCalendarEvents
                      ? `Suggested (${suggestedEvents.length})`
                      : 'Browse all synced events'}
                  </button>
                )}
              </div>

              <select
                value={linkedCalendarEventId || ''}
                onChange={(e) => handleLinkCalendarEvent(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">Not linked to a calendar event</option>
                {calendarPickerList.map((ev) => {
                  const s = extractScheduleFromCalendarEvent(ev);
                  return (
                    <option key={ev.id} value={ev.id}>
                      {formatShortDate(s.date)}
                      {s.startTime ? ` ${formatHHMMShort(s.startTime)}` : ''} —{' '}
                      {ev.title} ({s.duration}m)
                    </option>
                  );
                })}
              </select>

              {linkedEvent && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-400">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    Linked to “{linkedEvent.title}” — date, time & duration sync automatically.
                  </span>
                  <button
                    type="button"
                    onClick={() => setLinkedCalendarEventId(null)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                  >
                    Unlink
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Topic */}
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Session topic
            </label>
            <input
              type="text"
              maxLength={200}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Leadership transition & Q3 boundaries"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* Session Notes (large textarea in Quick-note mode + Insert Template button) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Session notes
              </label>
              <button
                type="button"
                onClick={handleInsertTemplate}
                className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                Insert note template
              </button>
            </div>
            <textarea
              rows={quickNoteMode ? 12 : 6}
              maxLength={20000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Capture check-in, themes, client reflections, and coaching questions..."
              className={`w-full px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 ${
                quickNoteMode ? 'text-base leading-relaxed' : 'text-sm leading-relaxed'
              } text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500`}
            />
          </div>

          {/* Key Takeaways */}
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Key takeaways
            </label>
            <textarea
              rows={quickNoteMode ? 4 : 3}
              maxLength={5000}
              value={keyTakeaways}
              onChange={(e) => setKeyTakeaways(e.target.value)}
              placeholder="Core insights or breakthroughs to remember for next time..."
              className={`w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 ${
                quickNoteMode ? 'text-base' : 'text-sm'
              } text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500`}
            />
          </div>

          {/* Client Commitments (can Make Task tagged "Waiting on client") */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Client commitments
              </label>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                Make task adds “Waiting on client”
              </span>
            </div>

            {commitments.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {commitments.map((item) => (
                  <div
                    key={item.id}
                    className="px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-sm text-slate-800 dark:text-slate-200 min-w-0 flex-1 break-words">
                      {item.text}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.linkedTaskId ? (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 whitespace-nowrap">
                          <Check className="w-3.5 h-3.5" />
                          Waiting on client
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            handleConvertActionToTask('commitment', item)
                          }
                          disabled={!clientId}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap"
                        >
                          Make task
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setCommitments((prev) =>
                            prev.filter((c) => c.id !== item.id)
                          )
                        }
                        aria-label="Remove commitment"
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newCommitmentText}
                onChange={(e) => setNewCommitmentText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCommitment();
                  }
                }}
                placeholder="Add what the client committed to do..."
                className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddCommitment}
                disabled={!newCommitmentText.trim()}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </div>

          {/* My Follow-ups / Next Steps */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              My follow-ups & next steps
            </label>

            {nextSteps.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {nextSteps.map((item) => (
                  <div
                    key={item.id}
                    className="px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-sm text-slate-800 dark:text-slate-200 min-w-0 flex-1 break-words">
                      {item.text}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.linkedTaskId ? (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 whitespace-nowrap">
                          <Check className="w-3.5 h-3.5" />
                          Task created
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            handleConvertActionToTask('next_step', item)
                          }
                          disabled={!clientId}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap"
                        >
                          Make task
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setNextSteps((prev) =>
                            prev.filter((n) => n.id !== item.id)
                          )
                        }
                        aria-label="Remove follow-up"
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newNextStepText}
                onChange={(e) => setNewNextStepText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddNextStep();
                  }
                }}
                placeholder="Add a follow-up action for yourself..."
                className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddNextStep}
                disabled={!newNextStepText.trim()}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </div>

          {/* Linked Tasks for this Session */}
          {linkedTasksForSession.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Linked tasks ({linkedTasksForSession.length})
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                {linkedTasksForSession.map((t) => (
                  <TaskRowItem
                    key={t.id}
                    task={t}
                    allTasks={allTasks}
                    areasMap={areasMap}
                    todayStr={todayStr}
                    showAreaLabel={false}
                    onToggleStatus={onToggleTask}
                    onSelectTask={onSelectTask}
                  />
                ))}
              </div>
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900">
          <div>
            {editingSession && (
              <button
                type="button"
                onClick={handleDelete}
                className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {confirmDelete ? 'Confirm delete session' : 'Delete'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="coaching-session-form"
              disabled={!clientId || !date || saving}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
            >
              {saving
                ? 'Saving...'
                : editingSession
                ? 'Save session'
                : status === 'scheduled' && recurrence !== 'none'
                ? `Schedule ${occurrences} sessions`
                : 'Save session'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
