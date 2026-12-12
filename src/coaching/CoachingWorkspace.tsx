import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calendar,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Lock,
  Plus,
  Search,
  UserPlus,
  Zap,
} from 'lucide-react';
import { Area, CreateTaskInput, Task } from '../types/planner';
import { CalendarEvent } from '../types/calendar';
import { AreaIcon } from '../components/AreaIcon';
import { TaskRowItem } from '../components/TaskRowItem';
import {
  Client,
  CLIENT_STATUS_LABELS,
  ClientStatus,
  CreateClientInput,
  CreateSessionInput,
  Session,
  SessionActionItem,
  SESSION_FORMAT_LABELS,
  SESSION_STATUS_LABELS,
  UpdateClientInput,
  UpdateSessionInput,
} from './types';
import {
  computeCoachingOverviewStats,
  detectUnknownCoachingCalendarEvent,
  formatHHMMShort,
  formatShortDate,
  getLastSessionForClient,
  getNextScheduledSessionForClient,
  isClientNeedingAttention,
  isSessionMissingNotes,
} from './coachingUtils';
import { ClientFormModal } from './ClientFormModal';
import { SessionModal, SessionModalMode } from './SessionModal';
import { ClientDetailView } from './ClientDetailView';

type CoachingTab = 'clients' | 'sessions' | 'tasks' | 'overview';

const PRIORITY_RANK: Record<Task['priority'], number> = {
  high: 0,
  medium: 1,
  low: 2,
  none: 3,
};

function sortCoachingTasks(list: Task[]): Task[] {
  return [...list].sort((a, b) => {
    const aDue = a.dueDate || '9999-99-99';
    const bDue = b.dueDate || '9999-99-99';
    if (aDue !== bDue) return aDue.localeCompare(bDue);
    const pr = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pr !== 0) return pr;
    return a.position - b.position;
  });
}

interface CoachingWorkspaceProps {
  area: Area;
  clients: Client[];
  sessions: Session[];
  tasks: Task[];
  areasMap: Map<string, Area>;
  calendarEvents: CalendarEvent[];
  coachingAreaIds: Set<string>;
  todayStr: string;
  attentionDays: number;
  noteTemplate: string;
  pinEnabled: boolean;
  canStarMore: boolean;
  deepLinkSessionId?: string | null;
  deepLinkQuickNote?: boolean;
  onClearDeepLink?: () => void;
  onLockNow: () => void;
  onCreateClient: (input: CreateClientInput) => Promise<string>;
  onUpdateClient: (clientId: string, input: UpdateClientInput) => Promise<void>;
  onSaveClientGoals: (clientId: string, goals: string) => Promise<void>;
  onSaveClientNotes: (clientId: string, notes: string) => Promise<void>;
  onArchiveClient: (clientId: string, archived: boolean) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
  onCreateSession: (
    input: CreateSessionInput,
    occurrences: number
  ) => Promise<Session[]>;
  onUpdateSession: (
    sessionId: string,
    input: UpdateSessionInput
  ) => Promise<void>;
  onUpdateSessionActionItems: (
    sessionId: string,
    commitments: SessionActionItem[],
    nextSteps: SessionActionItem[]
  ) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onCreateTask: (input: CreateTaskInput) => Promise<string>;
  onToggleTask: (task: Task) => Promise<void>;
  onToggleStar: (task: Task) => Promise<void>;
  onSelectTask: (task: Task) => void;
  onCreateCoachingFromCalendarEvent: (
    event: CalendarEvent,
    guessedName: string
  ) => void;
}

export const CoachingWorkspace: React.FC<CoachingWorkspaceProps> = ({
  area,
  clients,
  sessions,
  tasks,
  areasMap,
  calendarEvents,
  coachingAreaIds,
  todayStr,
  attentionDays,
  noteTemplate,
  pinEnabled,
  canStarMore,
  deepLinkSessionId,
  deepLinkQuickNote,
  onClearDeepLink,
  onLockNow,
  onCreateClient,
  onUpdateClient,
  onSaveClientGoals,
  onSaveClientNotes,
  onArchiveClient,
  onDeleteClient,
  onCreateSession,
  onUpdateSession,
  onUpdateSessionActionItems,
  onDeleteSession,
  onCreateTask,
  onToggleTask,
  onToggleStar,
  onSelectTask,
  onCreateCoachingFromCalendarEvent,
}) => {
  const [activeTab, setActiveTab] = useState<CoachingTab>('clients');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  // Clients filter & search
  const [clientSearch, setClientSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | ClientStatus | 'archived'
  >('active');

  // Sessions filter
  const [sessionFilter, setSessionFilter] = useState<
    'all' | 'upcoming' | 'past' | 'missing_notes'
  >('all');

  // Tasks tab state
  const [taskFilter, setTaskFilter] = useState<'all' | 'waiting'>('all');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [newTaskWaiting, setNewTaskWaiting] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const [showCompletedTasks, setShowCompletedTasks] = useState(false);

  // Modals
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sessionModalClientId, setSessionModalClientId] = useState<
    string | null
  >(null);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [sessionModalMode, setSessionModalMode] =
    useState<SessionModalMode>('standard');

  const areaClients = useMemo(
    () => clients.filter((c) => c.areaId === area.id),
    [clients, area.id]
  );

  const areaSessions = useMemo(
    () => sessions.filter((s) => s.areaId === area.id),
    [sessions, area.id]
  );

  const clientsMap = useMemo(
    () => new Map(areaClients.map((c) => [c.id, c])),
    [areaClients]
  );

  const areaTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.areaId === area.id &&
          t.parentId === null &&
          t.status !== 'someday'
      ),
    [tasks, area.id]
  );

  // Handle deep-linking directly to a session (e.g., from Today's "Add notes for your session with [First Name]")
  useEffect(() => {
    if (!deepLinkSessionId) return;
    const target = areaSessions.find((s) => s.id === deepLinkSessionId);
    if (target) {
      setSelectedClientId(target.clientId);
      setEditingSession(target);
      setSessionModalClientId(target.clientId);
      setSessionModalMode(deepLinkQuickNote ? 'quick_note' : 'standard');
      setSessionModalOpen(true);
      onClearDeepLink?.();
    }
  }, [deepLinkSessionId, deepLinkQuickNote, areaSessions, onClearDeepLink]);

  // Reset selected client if switching area
  useEffect(() => {
    setSelectedClientId(null);
  }, [area.id]);

  const selectedClient = useMemo(
    () =>
      selectedClientId
        ? areaClients.find((c) => c.id === selectedClientId) || null
        : null,
    [areaClients, selectedClientId]
  );

  const overviewStats = useMemo(
    () =>
      computeCoachingOverviewStats(
        areaClients,
        areaSessions,
        tasks,
        todayStr,
        attentionDays
      ),
    [areaClients, areaSessions, tasks, todayStr, attentionDays]
  );

  const openFollowUpCountByClient = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      if (t.status === 'open' && t.clientId) {
        map.set(t.clientId, (map.get(t.clientId) || 0) + 1);
      }
    }
    return map;
  }, [tasks]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    return areaClients.filter((c) => {
      if (statusFilter === 'archived') {
        if (!c.archived) return false;
      } else {
        if (c.archived) return false;
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.contactEmail.toLowerCase().includes(q) ||
        c.goals.toLowerCase().includes(q)
      );
    });
  }, [areaClients, clientSearch, statusFilter]);

  const filteredSessions = useMemo(() => {
    return areaSessions
      .filter((s) => {
        const client = clientsMap.get(s.clientId);
        if (client?.archived) return false;
        if (sessionFilter === 'upcoming') {
          return s.status === 'scheduled' && s.date >= todayStr;
        }
        if (sessionFilter === 'past') {
          return s.status === 'completed' || s.date < todayStr;
        }
        if (sessionFilter === 'missing_notes') {
          return (
            (s.status === 'completed' ||
              (s.status === 'scheduled' && s.date <= todayStr)) &&
            isSessionMissingNotes(s)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sessionFilter === 'upcoming') {
          const cmp = a.date.localeCompare(b.date);
          if (cmp !== 0) return cmp;
          return (a.startTime || '').localeCompare(b.startTime || '');
        }
        const cmp = b.date.localeCompare(a.date);
        if (cmp !== 0) return cmp;
        return (b.startTime || '').localeCompare(a.startTime || '');
      });
  }, [areaSessions, clientsMap, sessionFilter, todayStr]);

  // Unknown coaching events from synced Google Calendar
  const unknownCalendarCandidates = useMemo(() => {
    const list: Array<{ event: CalendarEvent; guessedName: string }> = [];
    for (const ev of calendarEvents) {
      const check = detectUnknownCoachingCalendarEvent(
        ev,
        areaClients,
        areaSessions,
        coachingAreaIds
      );
      if (check.isCandidate) {
        list.push({ event: ev, guessedName: check.guessedName });
      }
    }
    return list
      .sort((a, b) => b.event.start.localeCompare(a.event.start))
      .slice(0, 6);
  }, [calendarEvents, areaClients, areaSessions, coachingAreaIds]);

  // Tasks tab groupings
  const waitingOnClientCount = useMemo(
    () =>
      areaTasks.filter((t) => t.status === 'open' && Boolean(t.waitingOnClient))
        .length,
    [areaTasks]
  );

  const visibleOpenTasks = useMemo(() => {
    const base = areaTasks.filter((t) => t.status === 'open');
    const filtered =
      taskFilter === 'waiting'
        ? base.filter((t) => Boolean(t.waitingOnClient))
        : base;
    return sortCoachingTasks(filtered);
  }, [areaTasks, taskFilter]);

  const completedAreaTasks = useMemo(
    () =>
      areaTasks
        .filter((t) => t.status === 'done')
        .sort(
          (a, b) =>
            (b.completedAt?.getTime() || 0) - (a.completedAt?.getTime() || 0)
        ),
    [areaTasks]
  );

  const openNewSessionModal = (
    clientId: string | null,
    mode: SessionModalMode = 'standard'
  ) => {
    setEditingSession(null);
    setSessionModalClientId(clientId);
    setSessionModalMode(mode);
    setSessionModalOpen(true);
  };

  const openEditSessionModal = (session: Session, quickNote = false) => {
    setEditingSession(session);
    setSessionModalClientId(session.clientId);
    setSessionModalMode(quickNote ? 'quick_note' : 'standard');
    setSessionModalOpen(true);
  };

  const handleMakeTaskFromSessionCard = async (
    session: Session,
    kind: 'commitment' | 'next_step',
    item: SessionActionItem
  ) => {
    if (item.linkedTaskId) return;
    const client = clientsMap.get(session.clientId);
    const taskId = await onCreateTask({
      title: item.text,
      areaId: area.id,
      clientId: session.clientId,
      sessionId: session.id,
      waitingOnClient: kind === 'commitment',
      notes: client
        ? `${
            kind === 'commitment' ? 'Client commitment' : 'Follow-up'
          } from session with ${client.name} (${session.date})`
        : '',
    });

    const nextCommitments =
      kind === 'commitment'
        ? session.commitments.map((c) =>
            c.id === item.id ? { ...c, linkedTaskId: taskId } : c
          )
        : session.commitments;
    const nextSteps =
      kind === 'next_step'
        ? session.nextSteps.map((n) =>
            n.id === item.id ? { ...n, linkedTaskId: taskId } : n
          )
        : session.nextSteps;

    await onUpdateSessionActionItems(session.id, nextCommitments, nextSteps);
  };

  const handleQuickAddAreaTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTaskTitle.trim();
    if (!cleaned || addingTask) return;
    setAddingTask(true);
    try {
      await onCreateTask({
        title: cleaned,
        areaId: area.id,
        dueDate: newTaskDueDate || null,
        waitingOnClient: newTaskWaiting || taskFilter === 'waiting',
      });
      setNewTaskTitle('');
      setNewTaskDueDate('');
      setNewTaskWaiting(false);
    } finally {
      setAddingTask(false);
    }
  };

  const maxMonthlyCount = Math.max(
    1,
    ...overviewStats.monthlySeries.map((m) => m.count)
  );

  return (
    <div className="space-y-6">
      {/* Coaching Area Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shadow-xs shrink-0"
            style={{ backgroundColor: area.color }}
          >
            <AreaIcon name={area.icon} className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {area.name}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
              {overviewStats.activeClientsCount} active client
              {overviewStats.activeClientsCount === 1 ? '' : 's'} ·{' '}
              {overviewStats.sessionsThisWeek} session
              {overviewStats.sessionsThisWeek === 1 ? '' : 's'} this week
              {overviewStats.clientsNeedingAttention.length > 0 && (
                <>
                  {' · '}
                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                    {overviewStats.clientsNeedingAttention.length} need attention
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pinEnabled && (
            <button
              type="button"
              onClick={onLockNow}
              title="Lock Coaching area"
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingClient(null);
              setClientModalOpen(true);
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add client
          </button>
          <button
            type="button"
            onClick={() =>
              openNewSessionModal(selectedClient?.id || null, 'standard')
            }
            disabled={areaClients.filter((c) => !c.archived).length === 0}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New session
          </button>
        </div>
      </header>

      {/* Four Primary Tabs: Clients, Sessions, Tasks, Overview */}
      {!selectedClient && (
        <div
          className="inline-flex flex-wrap items-center rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1 gap-0.5"
          role="tablist"
          aria-label="Coaching sections"
        >
          {(
            [
              {
                id: 'clients',
                label: 'Clients',
                count: overviewStats.totalClientsCount,
              },
              {
                id: 'sessions',
                label: 'Sessions',
                count: areaSessions.length,
              },
              {
                id: 'tasks',
                label: 'Tasks',
                count: areaTasks.filter((t) => t.status === 'open').length,
              },
              { id: 'overview', label: 'Overview', count: null },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
              {tab.count !== null && (
                <span className="opacity-65 tabular-nums">{tab.count}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Client Detail Screen */}
      {selectedClient ? (
        <ClientDetailView
          client={selectedClient}
          sessions={areaSessions}
          tasks={tasks}
          allTasks={tasks}
          areasMap={areasMap}
          todayStr={todayStr}
          attentionDays={attentionDays}
          onBack={() => setSelectedClientId(null)}
          onEditClient={(c) => {
            setEditingClient(c);
            setClientModalOpen(true);
          }}
          onArchiveClient={onArchiveClient}
          onDeleteClient={onDeleteClient}
          onSaveClientGoals={onSaveClientGoals}
          onSaveClientNotes={onSaveClientNotes}
          onNewSession={(cid) => openNewSessionModal(cid, 'standard')}
          onQuickNoteSession={(cid) => openNewSessionModal(cid, 'quick_note')}
          onScheduleNextSession={(cid) =>
            openNewSessionModal(cid, 'schedule_next')
          }
          onOpenSession={openEditSessionModal}
          onMakeTaskFromSessionItem={handleMakeTaskFromSessionCard}
          onCreateClientTask={onCreateTask}
          onToggleTask={onToggleTask}
          onSelectTask={onSelectTask}
        />
      ) : (
        <>
          {/* TAB 1: CLIENTS */}
          {activeTab === 'clients' && (
            <div className="space-y-4">
              {/* Search & Status Filters */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Search clients..."
                    className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'active', label: 'Active' },
                      { id: 'paused', label: 'Paused' },
                      { id: 'completed', label: 'Completed' },
                      { id: 'all', label: 'All' },
                      { id: 'archived', label: 'Archived' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        statusFilter === f.id
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredClients.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    {areaClients.length === 0
                      ? 'No coaching clients yet'
                      : 'No clients match this filter'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {areaClients.length === 0
                      ? 'Add your first client to track sessions, notes, commitments, and follow-ups.'
                      : 'Try switching status filters or clearing your search.'}
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {filteredClients.map((client) => {
                    const lastSession = getLastSessionForClient(
                      client.id,
                      areaSessions,
                      todayStr
                    );
                    const nextSession = getNextScheduledSessionForClient(
                      client.id,
                      areaSessions,
                      todayStr
                    );
                    const openFollowUps =
                      openFollowUpCountByClient.get(client.id) || 0;
                    const attention = isClientNeedingAttention(
                      client,
                      areaSessions,
                      todayStr,
                      attentionDays
                    );

                    return (
                      <div
                        key={client.id}
                        onClick={() => setSelectedClientId(client.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedClientId(client.id);
                          }
                        }}
                        className="px-4 py-3.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 mt-1.5"
                            style={{ backgroundColor: client.colorTag }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {client.name}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                · {CLIENT_STATUS_LABELS[client.status]}
                              </span>
                              {client.archived && (
                                <span className="text-xs text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                                  · <Archive className="w-3 h-3" /> Archived
                                </span>
                              )}
                              {attention.needsAttention && (
                                <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                                  · <AlertTriangle className="w-3 h-3" /> Needs
                                  attention
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>
                                Last:{' '}
                                {lastSession
                                  ? formatShortDate(lastSession.date)
                                  : 'None'}
                              </span>
                              <span>·</span>
                              <span>
                                Next:{' '}
                                {nextSession
                                  ? `${formatShortDate(nextSession.date)}${
                                      nextSession.startTime
                                        ? ` ${formatHHMMShort(nextSession.startTime)}`
                                        : ''
                                    }`
                                  : 'Not scheduled'}
                              </span>
                              <span>·</span>
                              <span>
                                {openFollowUps} open follow-up
                                {openFollowUps === 1 ? '' : 's'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0 pl-5 sm:pl-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              openNewSessionModal(client.id, 'quick_note')
                            }
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Zap className="w-3 h-3" />
                            Quick note
                          </button>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SESSIONS */}
          {activeTab === 'sessions' && (
            <div className="space-y-4">
              {/* Unknown calendar events candidate strip */}
              {unknownCalendarCandidates.length > 0 && (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Unlinked coaching events from Google Calendar
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {unknownCalendarCandidates.map(({ event, guessedName }) => (
                      <div
                        key={event.id}
                        className="py-2 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                            {event.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {event.start.slice(0, 10)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onCreateCoachingFromCalendarEvent(
                              event,
                              guessedName
                            )
                          }
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          Create client or session from this event
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Session filters */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'all', label: 'All sessions' },
                      { id: 'upcoming', label: 'Upcoming' },
                      { id: 'past', label: 'Past' },
                      { id: 'missing_notes', label: 'Needs notes' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSessionFilter(f.id)}
                      className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        sessionFilter === f.id
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => openNewSessionModal(null, 'schedule_next')}
                  disabled={areaClients.filter((c) => !c.archived).length === 0}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  Schedule session
                </button>
              </div>

              {filteredSessions.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No sessions in this view
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Schedule a session or log notes after meeting with a client.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {filteredSessions.map((session) => {
                    const client = clientsMap.get(session.clientId);
                    const needsNotes =
                      isSessionMissingNotes(session) &&
                      session.status !== 'canceled' &&
                      session.date <= todayStr;

                    return (
                      <div
                        key={session.id}
                        className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {client && (
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: client.colorTag }}
                                aria-hidden="true"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                client && setSelectedClientId(client.id)
                              }
                              className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:underline truncate"
                            >
                              {client?.name || 'Unknown client'}
                            </button>
                            {session.topic && (
                              <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                · {session.topic}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{formatShortDate(session.date)}</span>
                            {session.startTime && (
                              <>
                                <span>·</span>
                                <span>{formatHHMMShort(session.startTime)}</span>
                              </>
                            )}
                            <span>·</span>
                            <span>{session.duration} min</span>
                            <span>·</span>
                            <span>{SESSION_FORMAT_LABELS[session.format]}</span>
                            <span>·</span>
                            <span
                              className={
                                session.status === 'scheduled'
                                  ? 'text-sky-600 dark:text-sky-400 font-medium'
                                  : session.status === 'completed'
                                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                  : 'text-rose-600 dark:text-rose-400 font-medium'
                              }
                            >
                              {SESSION_STATUS_LABELS[session.status]}
                            </span>
                            {needsNotes && (
                              <>
                                <span>·</span>
                                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                  No notes yet
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {needsNotes && (
                            <button
                              type="button"
                              onClick={() =>
                                openEditSessionModal(session, true)
                              }
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Add notes
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditSessionModal(session, false)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            Open
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: TASKS (Reuses existing task system + Waiting on client filter) */}
          {activeTab === 'tasks' && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTaskFilter('all')}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    taskFilter === 'all'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  All open ({areaTasks.filter((t) => t.status === 'open').length})
                </button>
                <button
                  type="button"
                  onClick={() => setTaskFilter('waiting')}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    taskFilter === 'waiting'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  Waiting on client ({waitingOnClientCount})
                </button>
              </div>

              {/* Quick Add Task */}
              <form
                onSubmit={handleQuickAddAreaTask}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder={`Add a task to ${area.name}...`}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <input
                  type="date"
                  value={newTaskDueDate}
                  onChange={(e) => setNewTaskDueDate(e.target.value)}
                  aria-label="Due date"
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300"
                />
                <label className="inline-flex items-center gap-2 px-3 min-h-[44px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={newTaskWaiting || taskFilter === 'waiting'}
                    onChange={(e) => setNewTaskWaiting(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Waiting on client
                </label>
                <button
                  type="submit"
                  disabled={!newTaskTitle.trim() || addingTask}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Add
                </button>
              </form>

              {/* Open Tasks List */}
              {visibleOpenTasks.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    {taskFilter === 'waiting'
                      ? 'No tasks waiting on clients'
                      : `No open tasks in ${area.name}`}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {taskFilter === 'waiting'
                      ? 'Create a task from a client commitment inside any session to track it here.'
                      : 'Add a task above or convert follow-ups from a coaching session.'}
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {visibleOpenTasks.map((task) => (
                    <TaskRowItem
                      key={task.id}
                      task={task}
                      allTasks={tasks}
                      areasMap={areasMap}
                      clientsMap={clientsMap}
                      todayStr={todayStr}
                      showAreaLabel={false}
                      canStarMore={canStarMore}
                      onToggleStatus={onToggleTask}
                      onToggleStar={onToggleStar}
                      onSelectTask={onSelectTask}
                    />
                  ))}
                </div>
              )}

              {/* Completed tasks disclosure */}
              {completedAreaTasks.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowCompletedTasks((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 py-1"
                  >
                    {showCompletedTasks ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    Completed ({completedAreaTasks.length})
                  </button>

                  {showCompletedTasks && (
                    <div className="mt-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                      {completedAreaTasks.map((task) => (
                        <TaskRowItem
                          key={task.id}
                          task={task}
                          allTasks={tasks}
                          areasMap={areasMap}
                          clientsMap={clientsMap}
                          todayStr={todayStr}
                          showAreaLabel={false}
                          onToggleStatus={onToggleTask}
                          onSelectTask={onSelectTask}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Top Metric Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Active clients
                  </div>
                  <div className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                    {overviewStats.activeClientsCount}
                  </div>
                </div>
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Sessions this week
                  </div>
                  <div className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                    {overviewStats.sessionsThisWeek}
                  </div>
                </div>
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Sessions this month
                  </div>
                  <div className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                    {overviewStats.sessionsThisMonth}
                  </div>
                </div>
              </div>

              {/* 6-Month Sessions Chart */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Sessions per month (last 6 months)
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {overviewStats.monthlySeries.reduce(
                      (sum, m) => sum + m.count,
                      0
                    )}{' '}
                    total
                  </span>
                </div>

                <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-36 pt-4">
                  {overviewStats.monthlySeries.map((bucket) => {
                    const pct = Math.max(
                      6,
                      Math.round((bucket.count / maxMonthlyCount) * 100)
                    );
                    return (
                      <div
                        key={bucket.monthKey}
                        className="flex flex-col items-center justify-end h-full gap-1.5"
                      >
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                          {bucket.count}
                        </span>
                        <div className="w-full max-w-[44px] flex-1 flex items-end">
                          <div
                            className="w-full rounded-t-lg transition-all"
                            style={{
                              height: `${bucket.count === 0 ? 4 : pct}%`,
                              backgroundColor:
                                bucket.count === 0
                                  ? 'rgba(148, 163, 184, 0.25)'
                                  : area.color,
                            }}
                          />
                        </div>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {bucket.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Needs Attention + Upcoming Next 7 Days */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Clients Needing Attention */}
                <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Needs attention
                    </h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      &gt;{attentionDays}d since session
                    </span>
                  </div>

                  {overviewStats.clientsNeedingAttention.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                      All active clients have been seen within the last{' '}
                      {attentionDays} days.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {overviewStats.clientsNeedingAttention.map(
                        ({ client, reason }) => (
                          <div
                            key={client.id}
                            className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedClientId(client.id)}
                              className="text-left min-w-0"
                            >
                              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:underline truncate">
                                {client.name}
                              </div>
                              <div className="text-xs text-amber-600 dark:text-amber-400 tabular-nums">
                                {reason}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openNewSessionModal(client.id, 'schedule_next')
                              }
                              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                            >
                              Schedule
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </section>

                {/* Upcoming Sessions (Next 7 Days) */}
                <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Upcoming (next 7 days)
                    </h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {overviewStats.upcomingSessions7Days.length} scheduled
                    </span>
                  </div>

                  {overviewStats.upcomingSessions7Days.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                      No sessions scheduled in the next 7 days.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {overviewStats.upcomingSessions7Days.map(
                        ({ session, client }) => (
                          <div
                            key={session.id}
                            className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => setSelectedClientId(client.id)}
                                className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:underline truncate block"
                              >
                                {client.name}
                              </button>
                              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums inline-flex items-center gap-1.5">
                                <Calendar className="w-3 h-3" />
                                {formatShortDate(session.date)}
                                {session.startTime
                                  ? ` · ${formatHHMMShort(session.startTime)}`
                                  : ''}
                                {` · ${SESSION_FORMAT_LABELS[session.format]}`}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => openEditSessionModal(session)}
                              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                            >
                              Open
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </section>
              </div>

              {/* Open Follow-ups Grouped by Client */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Open follow-ups by client
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {overviewStats.openFollowUpsByClient.reduce(
                      (sum, g) => sum + g.tasks.length,
                      0
                    )}{' '}
                    open
                  </span>
                </div>

                {overviewStats.openFollowUpsByClient.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    No open client follow-up tasks.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {overviewStats.openFollowUpsByClient.map(
                      ({ client, tasks: clientOpenTasks }) => (
                        <div key={client.id} className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedClientId(client.id)}
                            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:underline"
                          >
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: client.colorTag }}
                            />
                            {client.name}
                            <span className="text-slate-400 font-normal tabular-nums">
                              ({clientOpenTasks.length})
                            </span>
                          </button>

                          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                            {clientOpenTasks.map((t) => (
                              <TaskRowItem
                                key={t.id}
                                task={t}
                                allTasks={tasks}
                                areasMap={areasMap}
                                todayStr={todayStr}
                                showAreaLabel={false}
                                onToggleStatus={onToggleTask}
                                onSelectTask={onSelectTask}
                              />
                            ))}
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* Client Add/Edit Modal */}
      <ClientFormModal
        open={clientModalOpen}
        areaId={area.id}
        todayStr={todayStr}
        editingClient={editingClient}
        onClose={() => {
          setClientModalOpen(false);
          setEditingClient(null);
        }}
        onCreateClient={onCreateClient}
        onUpdateClient={onUpdateClient}
      />

      {/* Session Add/Edit/Quick-note/Schedule Modal */}
      <SessionModal
        open={sessionModalOpen}
        areaId={area.id}
        todayStr={todayStr}
        clients={areaClients}
        initialClientId={sessionModalClientId}
        editingSession={editingSession}
        initialMode={sessionModalMode}
        noteTemplate={noteTemplate}
        calendarEvents={calendarEvents}
        allTasks={tasks}
        areasMap={areasMap}
        onClose={() => {
          setSessionModalOpen(false);
          setEditingSession(null);
        }}
        onCreateSession={onCreateSession}
        onUpdateSession={onUpdateSession}
        onDeleteSession={onDeleteSession}
        onMakeTaskFromItem={onCreateTask}
        onToggleTask={onToggleTask}
        onSelectTask={onSelectTask}
      />
    </div>
  );
};
