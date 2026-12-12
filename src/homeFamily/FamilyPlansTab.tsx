import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Edit2,
  MapPin,
  Plus,
  Repeat,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { CalendarEvent, CalendarMapping } from '../types/calendar';
import { CalendarEventRow } from '../components/CalendarEventRow';
import { createTask, deleteTaskWithSubtasks } from '../services/plannerRepository';
import { getEventLocalStartDate } from '../utils/calendarUtils';
import { formatReadableDate } from '../utils/plannerUtils';
import { FamilyPlan, Person } from './types';
import {
  createFamilyPlan,
  createWeeklyFamilyCheckInTemplate,
  deleteFamilyPlan,
  updateFamilyPlan,
} from './homeFamilyRepository';

interface FamilyPlansTabProps {
  uid: string;
  area: Area;
  todayStr: string;
  plans: FamilyPlan[];
  people: Person[];
  allTasks: Task[];
  events: CalendarEvent[];
  areasMap: Map<string, Area>;
  calendarsMap: Map<string, CalendarMapping>;
  onToggleTask: (task: Task) => void;
  onMakeTaskFromEvent: (event: CalendarEvent) => Promise<void>;
  onStatusMessage: (msg: string) => void;
}

export const FamilyPlansTab: React.FC<FamilyPlansTabProps> = ({
  uid,
  area,
  todayStr,
  plans,
  people,
  allTasks,
  events,
  areasMap,
  calendarsMap,
  onToggleTask,
  onMakeTaskFromEvent,
  onStatusMessage,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<FamilyPlan | null>(null);
  const [fTitle, setFTitle] = useState('');
  const [fDate, setFDate] = useState(todayStr);
  const [fEndDate, setFEndDate] = useState('');
  const [fLocation, setFLocation] = useState('');
  const [fPeopleText, setFPeopleText] = useState('');
  const [fNotes, setFNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [expandedPlanIds, setExpandedPlanIds] = useState<Record<string, boolean>>({});
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});
  const [creatingCheckIn, setCreatingCheckIn] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const areaPlans = useMemo(
    () => plans.filter((p) => p.areaId === area.id),
    [plans, area.id]
  );

  const familyCalendarEvents = useMemo(
    () =>
      events
        .filter((ev) => ev.areaId === area.id && ev.status !== 'cancelled')
        .filter((ev) => {
          const startDate = getEventLocalStartDate(ev);
          return !startDate || startDate >= todayStr;
        }),
    [events, area.id, todayStr]
  );

  // Unified chronological stream combining Family Plans and synced Family Calendar Events
  const combinedUpcoming = useMemo(() => {
    type Row =
      | { kind: 'plan'; sortDate: string; plan: FamilyPlan }
      | { kind: 'event'; sortDate: string; event: CalendarEvent };

    const rows: Row[] = [];
    for (const plan of areaPlans) {
      rows.push({ kind: 'plan', sortDate: plan.date, plan });
    }
    for (const ev of familyCalendarEvents) {
      rows.push({
        kind: 'event',
        sortDate: getEventLocalStartDate(ev) || todayStr,
        event: ev,
      });
    }
    rows.sort((a, b) => a.sortDate.localeCompare(b.sortDate));
    return rows;
  }, [areaPlans, familyCalendarEvents, todayStr]);

  const hasWeeklyCheckIn = useMemo(
    () =>
      allTasks.some(
        (t) =>
          t.areaId === area.id &&
          t.status === 'open' &&
          t.recurrence !== null &&
          t.title.toLowerCase().includes('family check-in')
      ),
    [allTasks, area.id]
  );

  const openNewModal = () => {
    setEditingPlan(null);
    setFTitle('');
    setFDate(todayStr);
    setFEndDate('');
    setFLocation('');
    setFPeopleText('');
    setFNotes('');
    setModalOpen(true);
  };

  const openEditModal = (plan: FamilyPlan) => {
    setEditingPlan(plan);
    setFTitle(plan.title);
    setFDate(plan.date);
    setFEndDate(plan.endDate || '');
    setFLocation(plan.location);
    setFPeopleText(plan.involvedPeople.join(', '));
    setFNotes(plan.notes);
    setModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fTitle.trim() || !fDate) return;
    setSaving(true);
    try {
      const involvedPeople = fPeopleText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (editingPlan) {
        await updateFamilyPlan(editingPlan.id, {
          title: fTitle.trim(),
          date: fDate,
          endDate: fEndDate || null,
          location: fLocation.trim(),
          involvedPeople,
          notes: fNotes.trim(),
        });
        onStatusMessage('Plan updated.');
      } else {
        const id = await createFamilyPlan(uid, {
          areaId: area.id,
          title: fTitle.trim(),
          date: fDate,
          endDate: fEndDate || null,
          location: fLocation.trim(),
          involvedPeople,
          notes: fNotes.trim(),
        });
        setExpandedPlanIds((prev) => ({ ...prev, [id]: true }));
        onStatusMessage('Family plan created with checklist.');
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAddChecklistSubtask = async (plan: FamilyPlan) => {
    const text = (subtaskDrafts[plan.id] || '').trim();
    if (!text) return;

    let parentTaskId = plan.linkedTaskId;
    if (!parentTaskId || !allTasks.some((t) => t.id === parentTaskId)) {
      parentTaskId = await createTask(uid, {
        title: `Plan: ${plan.title}`,
        areaId: area.id,
        dueDate: plan.date,
        familyPlanId: plan.id,
      });
      await updateFamilyPlan(plan.id, { linkedTaskId: parentTaskId });
    }

    await createTask(uid, {
      title: text,
      areaId: area.id,
      parentId: parentTaskId,
    });
    setSubtaskDrafts((prev) => ({ ...prev, [plan.id]: '' }));
  };

  const handleCreateWeeklyCheckIn = async () => {
    setCreatingCheckIn(true);
    try {
      await createWeeklyFamilyCheckInTemplate(uid, area.id, todayStr);
      onStatusMessage(
        'Created recurring "Weekly family check-in" task with agenda subtasks.'
      );
    } finally {
      setCreatingCheckIn(false);
    }
  };

  const areaPeopleNames = useMemo(
    () => people.filter((p) => p.areaId === area.id && !p.archived).map((p) => p.name),
    [people, area.id]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Family Plans & Calendar
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Trips, gatherings, checklists (powered by subtasks), and synced Family calendar events.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={creatingCheckIn}
            onClick={handleCreateWeeklyCheckIn}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Repeat className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            {hasWeeklyCheckIn ? 'Add another check-in' : 'Weekly family check-in'}
          </button>
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            New plan
          </button>
        </div>
      </div>

      {combinedUpcoming.length === 0 ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 bg-white dark:bg-slate-900 text-center space-y-2.5">
          <Calendar className="w-7 h-7 mx-auto text-rose-600 dark:text-rose-400" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No family plans or upcoming events yet
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Plan trips, dinners, or holiday gatherings with built-in checklists, or map a Google Calendar to Family in Settings.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {combinedUpcoming.map((row) => {
            if (row.kind === 'event') {
              return (
                <div
                  key={`ev_${row.event.id}`}
                  className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden"
                >
                  <CalendarEventRow
                    event={row.event}
                    areasMap={areasMap}
                    calendarsMap={calendarsMap}
                    todayStr={todayStr}
                    showDate={true}
                    onMakeTaskFromEvent={onMakeTaskFromEvent}
                  />
                </div>
              );
            }

            const plan = row.plan;
            const expanded = Boolean(expandedPlanIds[plan.id]);
            const subtasks = plan.linkedTaskId
              ? allTasks
                  .filter((t) => t.parentId === plan.linkedTaskId)
                  .sort((a, b) => a.position - b.position)
              : [];
            const doneCount = subtasks.filter((s) => s.status === 'done').length;

            return (
              <div
                key={`plan_${plan.id}`}
                className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedPlanIds((prev) => ({
                        ...prev,
                        [plan.id]: !prev[plan.id],
                      }))
                    }
                    className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                  >
                    {expanded ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {plan.title}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          {formatReadableDate(plan.date, todayStr)}
                          {plan.endDate ? ` – ${formatReadableDate(plan.endDate, todayStr)}` : ''}
                        </span>
                        {plan.location && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {plan.location}
                            </span>
                          </>
                        )}
                        {plan.involvedPeople.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3 h-3" />
                              {plan.involvedPeople.join(', ')}
                            </span>
                          </>
                        )}
                        {subtasks.length > 0 && (
                          <>
                            <span>·</span>
                            <span>
                              {doneCount}/{subtasks.length} checklist done
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(plan)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      title="Edit plan"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteId === plan.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteFamilyPlan(plan.id);
                            if (plan.linkedTaskId) {
                              await deleteTaskWithSubtasks(plan.linkedTaskId, allTasks);
                            }
                            setConfirmDeleteId(null);
                            onStatusMessage('Plan deleted.');
                          }}
                          className="px-2 py-1 rounded text-xs font-medium bg-rose-600 text-white"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="p-1 text-slate-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(plan.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600"
                        title="Delete plan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="pl-6 space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {plan.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                        {plan.notes}
                      </p>
                    )}

                    {/* Checklist backed by existing task subtasks */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Plan Checklist
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleAddChecklistSubtask(plan);
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          placeholder="Add checklist item..."
                          value={subtaskDrafts[plan.id] || ''}
                          onChange={(e) =>
                            setSubtaskDrafts((prev) => ({
                              ...prev,
                              [plan.id]: e.target.value,
                            }))
                          }
                          className="flex-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={!(subtaskDrafts[plan.id] || '').trim()}
                          className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
                        >
                          Add
                        </button>
                      </form>

                      {subtasks.length > 0 && (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-md">
                          {subtasks.map((sub) => (
                            <div
                              key={sub.id}
                              className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <button
                                type="button"
                                onClick={() => onToggleTask(sub)}
                                className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                              >
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                    sub.status === 'done'
                                      ? 'bg-rose-600 border-rose-600 text-white'
                                      : 'border-slate-300 dark:border-slate-600'
                                  }`}
                                >
                                  {sub.status === 'done' && <Check className="w-3 h-3" />}
                                </span>
                                <span
                                  className={
                                    sub.status === 'done'
                                      ? 'line-through text-slate-400'
                                      : 'text-slate-800 dark:text-slate-200'
                                  }
                                >
                                  {sub.title}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteTaskWithSubtasks(sub.id, allTasks)}
                                className="text-slate-300 hover:text-rose-500"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Family Plan Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePlan}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingPlan ? 'Edit Family Plan' : 'New Family Plan'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Thanksgiving dinner, Cuyahoga Valley hike, Beach trip"
                  value={fTitle}
                  onChange={(e) => setFTitle(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={fDate}
                    onChange={(e) => setFDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    End date (optional)
                  </label>
                  <input
                    type="date"
                    value={fEndDate}
                    onChange={(e) => setFEndDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Location (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Akron, Grandma’s house"
                  value={fLocation}
                  onChange={(e) => setFLocation(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Involved people (comma-separated)
                </label>
                <input
                  type="text"
                  placeholder={
                    areaPeopleNames.length > 0
                      ? areaPeopleNames.slice(0, 3).join(', ')
                      : 'e.g. Everyone, Mom, Dad'
                  }
                  value={fPeopleText}
                  onChange={(e) => setFPeopleText(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Notes
                </label>
                <textarea
                  rows={3}
                  placeholder="Details, confirmations, meal ideas..."
                  value={fNotes}
                  onChange={(e) => setFNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3 py-1.5 rounded-md text-xs text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !fTitle.trim()}
                className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
              >
                {saving ? 'Saving...' : editingPlan ? 'Save' : 'Create plan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
