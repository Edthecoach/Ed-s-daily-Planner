import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Edit3,
  Plus,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Area } from '../types/planner';
import {
  CoachingActionItem,
  CoachingClient,
  CoachingClientStatus,
  CoachingSession,
  CreateCoachingClientInput,
  CreateCoachingSessionInput,
  UpdateCoachingClientInput,
  UpdateCoachingSessionInput,
} from '../types/modules';
import { formatReadableDate } from '../utils/plannerUtils';

interface CoachingModuleProps {
  area: Area;
  todayStr: string;
  clients: CoachingClient[];
  sessions: CoachingSession[];
  onCreateClient: (input: CreateCoachingClientInput) => Promise<string>;
  onUpdateClient: (
    clientId: string,
    input: UpdateCoachingClientInput
  ) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
  onCreateSession: (input: CreateCoachingSessionInput) => Promise<string>;
  onUpdateSession: (
    sessionId: string,
    input: UpdateCoachingSessionInput
  ) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onCreateTaskFromActionItem: (
    title: string,
    areaId: string,
    dueDate: string | null
  ) => Promise<string>;
}

type ClientFilter = 'active' | 'paused' | 'completed' | 'all';

export const CoachingModule: React.FC<CoachingModuleProps> = ({
  area,
  todayStr,
  clients,
  sessions,
  onCreateClient,
  onUpdateClient,
  onDeleteClient,
  onCreateSession,
  onUpdateSession,
  onDeleteSession,
  onCreateTaskFromActionItem,
}) => {
  const areaClients = useMemo(
    () => clients.filter((c) => c.areaId === area.id),
    [clients, area.id]
  );

  const areaSessions = useMemo(
    () => sessions.filter((s) => s.areaId === area.id),
    [sessions, area.id]
  );

  const [filter, setFilter] = useState<ClientFilter>('active');
  const [search, setSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  // Client form state
  const [showClientForm, setShowClientForm] = useState(false);
  const [editingClient, setEditingClient] = useState<CoachingClient | null>(
    null
  );
  const [clientName, setClientName] = useState('');
  const [roleOrFocus, setRoleOrFocus] = useState('');
  const [clientStatus, setClientStatus] =
    useState<CoachingClientStatus>('active');
  const [cadence, setCadence] = useState('Bi-weekly');
  const [nextSessionDate, setNextSessionDate] = useState('');
  const [goals, setGoals] = useState('');
  const [clientNotes, setClientNotes] = useState('');
  const [savingClient, setSavingClient] = useState(false);
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<
    string | null
  >(null);

  // Session form state
  const [showSessionForm, setShowSessionForm] = useState(false);
  const [editingSession, setEditingSession] = useState<CoachingSession | null>(
    null
  );
  const [sessionDate, setSessionDate] = useState(todayStr);
  const [sessionSummary, setSessionSummary] = useState('');
  const [sessionWins, setSessionWins] = useState('');
  const [sessionActionDraft, setSessionActionDraft] = useState('');
  const [sessionActions, setSessionActions] = useState<CoachingActionItem[]>(
    []
  );
  const [savingSession, setSavingSession] = useState(false);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<
    string | null
  >(null);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return areaClients.filter((c) => {
      if (filter !== 'all' && c.status !== filter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.roleOrFocus.toLowerCase().includes(q) ||
        c.goals.toLowerCase().includes(q)
      );
    });
  }, [areaClients, filter, search]);

  const effectiveSelectedClient = useMemo(() => {
    if (selectedClientId) {
      const found = areaClients.find((c) => c.id === selectedClientId);
      if (found) return found;
    }
    return filteredClients[0] || areaClients[0] || null;
  }, [selectedClientId, areaClients, filteredClients]);

  const clientSessions = useMemo(() => {
    if (!effectiveSelectedClient) return [];
    return areaSessions.filter(
      (s) => s.clientId === effectiveSelectedClient.id
    );
  }, [areaSessions, effectiveSelectedClient]);

  const stats = useMemo(() => {
    const activeCount = areaClients.filter((c) => c.status === 'active').length;
    const upcomingCount = areaClients.filter(
      (c) =>
        c.status === 'active' &&
        c.nextSessionDate !== null &&
        c.nextSessionDate >= todayStr
    ).length;
    let openActionsCount = 0;
    for (const s of areaSessions) {
      openActionsCount += s.actionItems.filter((a) => !a.done).length;
    }
    return { activeCount, upcomingCount, openActionsCount };
  }, [areaClients, areaSessions, todayStr]);

  const openCreateClient = () => {
    setEditingClient(null);
    setClientName('');
    setRoleOrFocus('');
    setClientStatus('active');
    setCadence('Bi-weekly');
    setNextSessionDate('');
    setGoals('');
    setClientNotes('');
    setShowClientForm(true);
  };

  const openEditClient = (client: CoachingClient) => {
    setEditingClient(client);
    setClientName(client.name);
    setRoleOrFocus(client.roleOrFocus);
    setClientStatus(client.status);
    setCadence(client.cadence);
    setNextSessionDate(client.nextSessionDate || '');
    setGoals(client.goals);
    setClientNotes(client.notes);
    setShowClientForm(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = clientName.trim();
    if (!cleanName) return;

    setSavingClient(true);
    try {
      if (editingClient) {
        await onUpdateClient(editingClient.id, {
          name: cleanName,
          roleOrFocus,
          status: clientStatus,
          cadence,
          nextSessionDate: nextSessionDate || null,
          goals,
          notes: clientNotes,
        });
      } else {
        const createdId = await onCreateClient({
          areaId: area.id,
          name: cleanName,
          roleOrFocus,
          status: clientStatus,
          cadence,
          nextSessionDate: nextSessionDate || null,
          goals,
          notes: clientNotes,
        });
        setSelectedClientId(createdId);
      }
      setShowClientForm(false);
      setEditingClient(null);
    } finally {
      setSavingClient(false);
    }
  };

  const openCreateSession = () => {
    setEditingSession(null);
    setSessionDate(todayStr);
    setSessionSummary('');
    setSessionWins('');
    setSessionActionDraft('');
    setSessionActions([]);
    setShowSessionForm(true);
  };

  const openEditSession = (session: CoachingSession) => {
    setEditingSession(session);
    setSessionDate(session.sessionDate);
    setSessionSummary(session.summary);
    setSessionWins(session.wins);
    setSessionActionDraft('');
    setSessionActions(session.actionItems);
    setShowSessionForm(true);
  };

  const addDraftActionItem = () => {
    const text = sessionActionDraft.trim();
    if (!text) return;
    setSessionActions((prev) => [
      ...prev,
      {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text,
        done: false,
        linkedTaskId: null,
      },
    ]);
    setSessionActionDraft('');
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSelectedClient) return;

    const finalActions = sessionActionDraft.trim()
      ? [
          ...sessionActions,
          {
            id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: sessionActionDraft.trim(),
            done: false,
            linkedTaskId: null,
          },
        ]
      : sessionActions;

    setSavingSession(true);
    try {
      if (editingSession) {
        await onUpdateSession(editingSession.id, {
          sessionDate,
          summary: sessionSummary,
          wins: sessionWins,
          actionItems: finalActions,
        });
      } else {
        await onCreateSession({
          areaId: area.id,
          clientId: effectiveSelectedClient.id,
          sessionDate,
          summary: sessionSummary,
          wins: sessionWins,
          actionItems: finalActions,
        });
      }
      setShowSessionForm(false);
      setEditingSession(null);
      setSessionActionDraft('');
    } finally {
      setSavingSession(false);
    }
  };

  const handleToggleActionItem = async (
    session: CoachingSession,
    actionId: string
  ) => {
    const nextItems = session.actionItems.map((item) =>
      item.id === actionId ? { ...item, done: !item.done } : item
    );
    await onUpdateSession(session.id, { actionItems: nextItems });
  };

  const handleSendActionToTask = async (
    client: CoachingClient,
    session: CoachingSession,
    item: CoachingActionItem
  ) => {
    const createdTaskId = await onCreateTaskFromActionItem(
      `${client.name}: ${item.text}`,
      area.id,
      todayStr
    );
    const nextItems = session.actionItems.map((a) =>
      a.id === item.id ? { ...a, linkedTaskId: createdTaskId } : a
    );
    await onUpdateSession(session.id, { actionItems: nextItems });
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip & Primary CTA */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center flex-wrap gap-x-6 gap-y-2">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Active Clients
            </div>
            <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {stats.activeCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Scheduled Next
            </div>
            <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {stats.upcomingCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Open Follow-ups
            </div>
            <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {stats.openActionsCount}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateClient}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          Add Client
        </button>
      </div>

      {/* Add / Edit Client Form */}
      {showClientForm && (
        <form
          onSubmit={handleSaveClient}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingClient ? 'Edit Client' : 'New Coaching Client'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowClientForm(false);
                setEditingClient(null);
              }}
              aria-label="Close client form"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Client Name
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Full name"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Role or Coaching Focus
              </label>
              <input
                type="text"
                value={roleOrFocus}
                onChange={(e) => setRoleOrFocus(e.target.value)}
                placeholder="e.g., Leadership transition, Ministry, Career"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Status
              </label>
              <select
                value={clientStatus}
                onChange={(e) =>
                  setClientStatus(e.target.value as CoachingClientStatus)
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Cadence
                </label>
                <input
                  type="text"
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value)}
                  placeholder="Bi-weekly"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Next Session
                </label>
                <input
                  type="date"
                  value={nextSessionDate}
                  onChange={(e) => setNextSessionDate(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Coaching Goals
              </label>
              <textarea
                rows={2}
                value={goals}
                onChange={(e) => setGoals(e.target.value)}
                placeholder="Primary outcomes this client is working toward..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Background Notes
              </label>
              <textarea
                rows={2}
                value={clientNotes}
                onChange={(e) => setClientNotes(e.target.value)}
                placeholder="Context, strengths, key themes..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowClientForm(false);
                setEditingClient(null);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingClient || !clientName.trim()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
            >
              {editingClient ? 'Save Client' : 'Create Client'}
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-1">
          {(['active', 'paused', 'completed', 'all'] as ClientFilter[]).map(
            (tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  filter === tab
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab}
              </button>
            )
          )}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search clients..."
          className="min-h-[40px] w-full sm:w-60 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
        />
      </div>

      {/* Empty State */}
      {areaClients.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-8 text-center">
          <Users className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No coaching clients yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Add your clients, track goals and upcoming sessions, and turn session action items into follow-up tasks in one click.
          </p>
          <button
            type="button"
            onClick={openCreateClient}
            className="mt-4 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
          >
            Add First Client
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Client Roster */}
          <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Clients ({filteredClients.length})
            </div>
            {filteredClients.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No clients match this filter.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredClients.map((client) => {
                  const isSelected = effectiveSelectedClient?.id === client.id;
                  const count = areaSessions.filter(
                    (s) => s.clientId === client.id
                  ).length;
                  return (
                    <li key={client.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClientId(client.id);
                          setShowSessionForm(false);
                          setConfirmDeleteClientId(null);
                        }}
                        className={`w-full px-4 py-3.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-slate-100/90 dark:bg-slate-800/80'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {client.name}
                          </span>
                          <span className="text-xs text-slate-400 tabular-nums shrink-0">
                            {count} {count === 1 ? 'session' : 'sessions'}
                          </span>
                        </div>
                        {client.roleOrFocus && (
                          <div className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                            {client.roleOrFocus}
                          </div>
                        )}
                        <div className="text-xs text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
                          <span className="capitalize">{client.status}</span>
                          {client.cadence && ` · ${client.cadence}`}
                          {client.nextSessionDate &&
                            ` · Next ${formatReadableDate(
                              client.nextSessionDate,
                              todayStr
                            )}`}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Selected Client Detail & Sessions */}
          <div className="lg:col-span-7 space-y-4">
            {effectiveSelectedClient && (
              <>
                <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        {effectiveSelectedClient.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {effectiveSelectedClient.roleOrFocus || 'Coaching Client'}
                        {effectiveSelectedClient.cadence &&
                          ` · ${effectiveSelectedClient.cadence}`}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        aria-label="Client status"
                        value={effectiveSelectedClient.status}
                        onChange={(e) =>
                          void onUpdateClient(effectiveSelectedClient.id, {
                            status: e.target.value as CoachingClientStatus,
                          })
                        }
                        className="min-h-[36px] px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200"
                      >
                        <option value="active">Active</option>
                        <option value="paused">Paused</option>
                        <option value="completed">Completed</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => openEditClient(effectiveSelectedClient)}
                        aria-label="Edit client"
                        className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Next Session Quick Picker */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>Next session:</span>
                      <input
                        type="date"
                        value={effectiveSelectedClient.nextSessionDate || ''}
                        onChange={(e) =>
                          void onUpdateClient(effectiveSelectedClient.id, {
                            nextSessionDate: e.target.value || null,
                          })
                        }
                        className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={openCreateSession}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Log Session
                    </button>
                  </div>

                  {effectiveSelectedClient.goals && (
                    <div className="pt-2">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Goals
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                        {effectiveSelectedClient.goals}
                      </p>
                    </div>
                  )}

                  {effectiveSelectedClient.notes && (
                    <div>
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Notes
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                        {effectiveSelectedClient.notes}
                      </p>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                    {confirmDeleteClientId === effectiveSelectedClient.id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-rose-600 dark:text-rose-400">
                          Delete client &amp; all sessions?
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const idToDelete = effectiveSelectedClient.id;
                            setConfirmDeleteClientId(null);
                            setSelectedClientId(null);
                            void onDeleteClient(idToDelete);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteClientId(null)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteClientId(effectiveSelectedClient.id)
                        }
                        className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Client
                      </button>
                    )}
                  </div>
                </section>

                {/* Log / Edit Session Form */}
                {showSessionForm && (
                  <form
                    onSubmit={handleSaveSession}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {editingSession
                          ? 'Edit Session'
                          : `Log Session — ${effectiveSelectedClient.name}`}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSessionForm(false);
                          setEditingSession(null);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Session Date
                      </label>
                      <input
                        type="date"
                        required
                        value={sessionDate}
                        onChange={(e) => setSessionDate(e.target.value)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Session Notes &amp; Key Insights
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={sessionSummary}
                        onChange={(e) => setSessionSummary(e.target.value)}
                        placeholder="What did you discuss? Key breakthroughs or challenges..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Client Wins (optional)
                      </label>
                      <input
                        type="text"
                        value={sessionWins}
                        onChange={(e) => setSessionWins(e.target.value)}
                        placeholder="Progress since last session..."
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Follow-up Action Items
                      </label>
                      {sessionActions.length > 0 && (
                        <ul className="space-y-1.5">
                          {sessionActions.map((act) => (
                            <li
                              key={act.id}
                              className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
                            >
                              <span className="truncate">{act.text}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSessionActions((prev) =>
                                    prev.filter((i) => i.id !== act.id)
                                  )
                                }
                                className="text-slate-400 hover:text-rose-500"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={sessionActionDraft}
                          onChange={(e) =>
                            setSessionActionDraft(e.target.value)
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addDraftActionItem();
                            }
                          }}
                          placeholder="Add an action item..."
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={addDraftActionItem}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          Add
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSessionForm(false);
                          setEditingSession(null);
                        }}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingSession || !sessionSummary.trim()}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
                      >
                        {editingSession ? 'Update Session' : 'Save Session'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Session History */}
                <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Session History ({clientSessions.length})
                    </h3>
                  </div>

                  {clientSessions.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      No sessions logged for {effectiveSelectedClient.name} yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {clientSessions.map((session) => (
                        <article key={session.id} className="p-5 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatReadableDate(
                                session.sessionDate,
                                todayStr
                              )}{' '}
                              <span className="font-normal text-slate-400">
                                · {session.sessionDate}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditSession(session)}
                                aria-label="Edit session"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteSessionId === session.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmDeleteSessionId(null);
                                      void onDeleteSession(session.id);
                                    }}
                                    className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-semibold"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDeleteSessionId(null)
                                    }
                                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteSessionId(session.id)
                                  }
                                  aria-label="Delete session"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                            {session.summary}
                          </p>

                          {session.wins && (
                            <p className="text-xs text-emerald-700 dark:text-emerald-400">
                              <span className="font-semibold">Win: </span>
                              {session.wins}
                            </p>
                          )}

                          {session.actionItems.length > 0 && (
                            <ul className="pt-2 space-y-1.5 border-t border-slate-100 dark:border-slate-800">
                              {session.actionItems.map((item) => (
                                <li
                                  key={item.id}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleToggleActionItem(
                                        session,
                                        item.id
                                      )
                                    }
                                    className="flex items-center gap-2 text-left min-w-0 flex-1"
                                  >
                                    <span
                                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                        item.done
                                          ? 'bg-emerald-500 border-emerald-500 text-white'
                                          : 'border-slate-300 dark:border-slate-600'
                                      }`}
                                    >
                                      {item.done && (
                                        <Check className="w-3 h-3" />
                                      )}
                                    </span>
                                    <span
                                      className={`truncate ${
                                        item.done
                                          ? 'line-through text-slate-400'
                                          : 'text-slate-800 dark:text-slate-200'
                                      }`}
                                    >
                                      {item.text}
                                    </span>
                                  </button>

                                  {item.linkedTaskId ? (
                                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 shrink-0">
                                      In Tasks
                                    </span>
                                  ) : (
                                    !item.done && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleSendActionToTask(
                                            effectiveSelectedClient,
                                            session,
                                            item
                                          )
                                        }
                                        className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 shrink-0"
                                      >
                                        <Send className="w-3 h-3" />
                                        Create Task
                                      </button>
                                    )
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
