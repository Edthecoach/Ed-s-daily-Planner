import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarPlus,
  Check,
  Download,
  Edit3,
  FileText,
  Link2,
  Mail,
  Phone,
  Plus,
  Printer,
  Trash2,
  Zap,
} from 'lucide-react';
import { Area, CreateTaskInput, Task } from '../types/planner';
import { TaskRowItem } from '../components/TaskRowItem';
import {
  Client,
  CLIENT_STATUS_LABELS,
  Session,
  SessionActionItem,
  SESSION_FORMAT_LABELS,
  SESSION_STATUS_LABELS,
} from './types';
import {
  downloadClientExportText,
  exportClientAsPrintablePdf,
  formatHHMMShort,
  formatShortDate,
  isClientNeedingAttention,
} from './coachingUtils';

interface ClientDetailViewProps {
  client: Client;
  sessions: Session[];
  tasks: Task[];
  allTasks: Task[];
  areasMap: Map<string, Area>;
  todayStr: string;
  attentionDays: number;
  onBack: () => void;
  onEditClient: (client: Client) => void;
  onArchiveClient: (clientId: string, archived: boolean) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
  onSaveClientGoals: (clientId: string, goals: string) => Promise<void>;
  onSaveClientNotes: (clientId: string, notes: string) => Promise<void>;
  onNewSession: (clientId: string) => void;
  onQuickNoteSession: (clientId: string) => void;
  onScheduleNextSession: (clientId: string) => void;
  onOpenSession: (session: Session, quickNote?: boolean) => void;
  onMakeTaskFromSessionItem: (
    session: Session,
    kind: 'commitment' | 'next_step',
    item: SessionActionItem
  ) => Promise<void>;
  onCreateClientTask: (input: CreateTaskInput) => Promise<string>;
  onToggleTask: (task: Task) => Promise<void>;
  onSelectTask: (task: Task) => void;
}

type TimelineEntry =
  | { kind: 'session'; sortKey: string; session: Session }
  | { kind: 'task'; sortKey: string; task: Task };

export const ClientDetailView: React.FC<ClientDetailViewProps> = ({
  client,
  sessions,
  tasks,
  allTasks,
  areasMap,
  todayStr,
  attentionDays,
  onBack,
  onEditClient,
  onArchiveClient,
  onDeleteClient,
  onSaveClientGoals,
  onSaveClientNotes,
  onNewSession,
  onQuickNoteSession,
  onScheduleNextSession,
  onOpenSession,
  onMakeTaskFromSessionItem,
  onCreateClientTask,
  onToggleTask,
  onSelectTask,
}) => {
  const [goalsDraft, setGoalsDraft] = useState(client.goals);
  const [notesDraft, setNotesDraft] = useState(client.notes);
  const [savingGoals, setSavingGoals] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [savedNotice, setSavedNotice] = useState<'goals' | 'notes' | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [quickTaskWaiting, setQuickTaskWaiting] = useState(false);
  const [addingTask, setAddingTask] = useState(false);

  useEffect(() => {
    setGoalsDraft(client.goals);
    setNotesDraft(client.notes);
    setConfirmDeleteOpen(false);
  }, [client.id, client.goals, client.notes]);

  const clientSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.clientId === client.id)
        .sort((a, b) => {
          const cmp = b.date.localeCompare(a.date);
          if (cmp !== 0) return cmp;
          return (b.startTime || '').localeCompare(a.startTime || '');
        }),
    [sessions, client.id]
  );

  const clientTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.clientId === client.id)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
          return (a.dueDate || '9999-99-99').localeCompare(
            b.dueDate || '9999-99-99'
          );
        }),
    [tasks, client.id]
  );

  const openClientTasks = useMemo(
    () => clientTasks.filter((t) => t.status === 'open'),
    [clientTasks]
  );

  const attention = useMemo(
    () => isClientNeedingAttention(client, sessions, todayStr, attentionDays),
    [client, sessions, todayStr, attentionDays]
  );

  const timeline = useMemo<TimelineEntry[]>(() => {
    const entries: TimelineEntry[] = [];
    for (const s of clientSessions) {
      entries.push({
        kind: 'session',
        sortKey: `${s.date}T${s.startTime || '23:59'}`,
        session: s,
      });
    }
    for (const t of clientTasks) {
      const datePart =
        t.dueDate ||
        (t.createdAt ? t.createdAt.toISOString().slice(0, 10) : todayStr);
      entries.push({
        kind: 'task',
        sortKey: `${datePart}T${t.dueTime || '12:00'}`,
        task: t,
      });
    }
    return entries.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [clientSessions, clientTasks, todayStr]);

  const handleSaveGoals = async () => {
    if (goalsDraft === client.goals || savingGoals) return;
    setSavingGoals(true);
    try {
      await onSaveClientGoals(client.id, goalsDraft);
      setSavedNotice('goals');
      window.setTimeout(() => setSavedNotice(null), 1800);
    } finally {
      setSavingGoals(false);
    }
  };

  const handleSaveNotes = async () => {
    if (notesDraft === client.notes || savingNotes) return;
    setSavingNotes(true);
    try {
      await onSaveClientNotes(client.id, notesDraft);
      setSavedNotice('notes');
      window.setTimeout(() => setSavedNotice(null), 1800);
    } finally {
      setSavingNotes(false);
    }
  };

  const handleAddQuickTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickTaskTitle.trim();
    if (!cleaned || addingTask) return;
    setAddingTask(true);
    try {
      await onCreateClientTask({
        title: cleaned,
        areaId: client.areaId,
        clientId: client.id,
        waitingOnClient: quickTaskWaiting,
      });
      setQuickTaskTitle('');
      setQuickTaskWaiting(false);
    } finally {
      setAddingTask(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await onDeleteClient(client.id);
      onBack();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Back navigation + utility actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[38px] px-2.5 py-1.5 -ml-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          All clients
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              downloadClientExportText(client, clientSessions, clientTasks)
            }
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export TXT
          </button>
          <button
            type="button"
            onClick={() =>
              exportClientAsPrintablePdf(client, clientSessions, clientTasks)
            }
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => onEditClient(client)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => onArchiveClient(client.id, !client.archived)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {client.archived ? (
              <>
                <ArchiveRestore className="w-3.5 h-3.5" />
                Unarchive
              </>
            ) : (
              <>
                <Archive className="w-3.5 h-3.5" />
                Archive
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/70 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        </div>
      </div>

      {/* Delete confirmation banner */}
      {confirmDeleteOpen && (
        <div className="rounded-2xl bg-rose-50/90 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="text-sm text-rose-900 dark:text-rose-200">
              <div className="font-semibold">
                Delete {client.name} permanently?
              </div>
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                This will permanently remove {client.name} along with all{' '}
                <strong className="tabular-nums">{clientSessions.length}</strong>{' '}
                recorded session{clientSessions.length === 1 ? '' : 's'}, session notes, and general notes. If you only want to hide this client without losing data, use Archive instead.
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="min-h-[36px] px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
            >
              {deleting ? 'Deleting...' : 'Delete client & all sessions'}
            </button>
          </div>
        </div>
      )}

      {/* Client Header Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0 mt-2"
              style={{ backgroundColor: client.colorTag }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                {client.name}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {CLIENT_STATUS_LABELS[client.status]}
                </span>
                {client.archived && (
                  <>
                    <span>·</span>
                    <span className="text-amber-600 dark:text-amber-400 font-medium">
                      Archived
                    </span>
                  </>
                )}
                {client.startDate && (
                  <>
                    <span>·</span>
                    <span className="tabular-nums">
                      Started {formatShortDate(client.startDate)}
                    </span>
                  </>
                )}
                <span>·</span>
                <span className="tabular-nums">
                  {clientSessions.length} session
                  {clientSessions.length === 1 ? '' : 's'}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  {openClientTasks.length} open follow-up
                  {openClientTasks.length === 1 ? '' : 's'}
                </span>
                {attention.needsAttention && (
                  <>
                    <span>·</span>
                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                      Needs attention ({attention.reason})
                    </span>
                  </>
                )}
              </div>

              {(client.contactEmail || client.contactPhone) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  {client.contactEmail && (
                    <a
                      href={`mailto:${client.contactEmail}`}
                      className="inline-flex items-center gap-1.5 hover:text-sky-600 dark:hover:text-sky-400"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      {client.contactEmail}
                    </a>
                  )}
                  {client.contactPhone && (
                    <a
                      href={`tel:${client.contactPhone}`}
                      className="inline-flex items-center gap-1.5 hover:text-sky-600 dark:hover:text-sky-400 tabular-nums"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      {client.contactPhone}
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Primary session actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNewSession(client.id)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New session
            </button>
            <button
              type="button"
              onClick={() => onQuickNoteSession(client.id)}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5" />
              Quick note
            </button>
            <button
              type="button"
              onClick={() => onScheduleNextSession(client.id)}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Schedule next
            </button>
          </div>
        </div>
      </div>

      {/* Goals & Editable General Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Goals
            </h3>
            <div className="flex items-center gap-2">
              {savedNotice === 'goals' && (
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  Saved
                </span>
              )}
              {goalsDraft !== client.goals && (
                <button
                  type="button"
                  onClick={handleSaveGoals}
                  disabled={savingGoals}
                  className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  {savingGoals ? 'Saving...' : 'Save'}
                </button>
              )}
            </div>
          </div>
          <textarea
            rows={4}
            maxLength={4000}
            value={goalsDraft}
            onChange={(e) => setGoalsDraft(e.target.value)}
            onBlur={handleSaveGoals}
            placeholder="Document coaching goals, outcomes, and growth areas..."
            className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 text-sm text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              General notes
            </h3>
            <div className="flex items-center gap-2">
              {savedNotice === 'notes' && (
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  Saved
                </span>
              )}
              {notesDraft !== client.notes && (
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  disabled={savingNotes}
                  className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  {savingNotes ? 'Saving...' : 'Save'}
                </button>
              )}
            </div>
          </div>
          <textarea
            rows={4}
            maxLength={10000}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            onBlur={handleSaveNotes}
            placeholder="Background context, preferences, running notes..."
            className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 text-sm text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
      </div>

      {/* Linked Follow-up Tasks */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Linked tasks & follow-ups ({openClientTasks.length} open)
          </h3>
        </div>

        <form
          onSubmit={handleAddQuickTask}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <input
            type="text"
            value={quickTaskTitle}
            onChange={(e) => setQuickTaskTitle(e.target.value)}
            placeholder={`Add a follow-up task for ${client.name}...`}
            className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <label className="inline-flex items-center gap-2 px-3 min-h-[42px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={quickTaskWaiting}
              onChange={(e) => setQuickTaskWaiting(e.target.checked)}
              className="rounded border-slate-300"
            />
            Waiting on client
          </label>
          <button
            type="submit"
            disabled={!quickTaskTitle.trim() || addingTask}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
          >
            Add task
          </button>
        </form>

        {clientTasks.length > 0 && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {clientTasks.map((t) => (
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
        )}
      </section>

      {/* Timeline of Sessions & Follow-ups (Newest First) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Timeline (newest first)
          </h3>
          <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
            {timeline.length} item{timeline.length === 1 ? '' : 's'}
          </span>
        </div>

        {timeline.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No sessions or follow-ups yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Log your first coaching session or schedule the next meeting above.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {timeline.map((entry) => {
              if (entry.kind === 'task') {
                const t = entry.task;
                return (
                  <div
                    key={`task_${t.id}`}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
                  >
                    <div className="px-4 pt-2.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      Follow-up task
                      {t.waitingOnClient ? ' · Waiting on client' : ''}
                    </div>
                    <TaskRowItem
                      task={t}
                      allTasks={allTasks}
                      areasMap={areasMap}
                      todayStr={todayStr}
                      showAreaLabel={false}
                      onToggleStatus={onToggleTask}
                      onSelectTask={onSelectTask}
                    />
                  </div>
                );
              }

              const s = entry.session;
              const missingNotes =
                !s.notes.trim() && !s.keyTakeaways.trim() && s.status !== 'canceled';

              return (
                <div
                  key={`sess_${s.id}`}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatShortDate(s.date)}
                        </span>
                        {s.startTime && (
                          <>
                            <span>·</span>
                            <span>{formatHHMMShort(s.startTime)}</span>
                          </>
                        )}
                        <span>·</span>
                        <span>{s.duration} min</span>
                        <span>·</span>
                        <span>{SESSION_FORMAT_LABELS[s.format]}</span>
                        <span>·</span>
                        <span
                          className={
                            s.status === 'scheduled'
                              ? 'text-sky-600 dark:text-sky-400 font-medium'
                              : s.status === 'canceled' || s.status === 'no_show'
                              ? 'text-rose-600 dark:text-rose-400 font-medium'
                              : 'text-emerald-600 dark:text-emerald-400 font-medium'
                          }
                        >
                          {SESSION_STATUS_LABELS[s.status]}
                        </span>
                        {s.linkedCalendarEventId && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                              <Link2 className="w-3 h-3" />
                              Calendar linked
                            </span>
                          </>
                        )}
                      </div>

                      {s.topic && (
                        <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {s.topic}
                        </h4>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {missingNotes && (
                        <button
                          type="button"
                          onClick={() => onOpenSession(s, true)}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Add notes
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenSession(s, false)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Open
                      </button>
                    </div>
                  </div>

                  {s.notes.trim() && (
                    <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed line-clamp-5">
                      {s.notes}
                    </p>
                  )}

                  {s.keyTakeaways.trim() && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Key takeaways
                      </div>
                      <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                        {s.keyTakeaways}
                      </p>
                    </div>
                  )}

                  {(s.commitments.length > 0 || s.nextSteps.length > 0) && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {s.commitments.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            Client commitments
                          </div>
                          {s.commitments.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                            >
                              <span className="min-w-0 break-words">
                                · {item.text}
                              </span>
                              {item.linkedTaskId ? (
                                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5 shrink-0">
                                  <Check className="w-3 h-3" />
                                  Task
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onMakeTaskFromSessionItem(
                                      s,
                                      'commitment',
                                      item
                                    )
                                  }
                                  className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline shrink-0 whitespace-nowrap"
                                >
                                  Make task
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {s.nextSteps.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            My follow-ups
                          </div>
                          {s.nextSteps.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                            >
                              <span className="min-w-0 break-words">
                                · {item.text}
                              </span>
                              {item.linkedTaskId ? (
                                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5 shrink-0">
                                  <Check className="w-3 h-3" />
                                  Task
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onMakeTaskFromSessionItem(
                                      s,
                                      'next_step',
                                      item
                                    )
                                  }
                                  className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline shrink-0 whitespace-nowrap"
                                >
                                  Make task
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
