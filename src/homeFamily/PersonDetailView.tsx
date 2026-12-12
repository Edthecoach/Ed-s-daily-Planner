import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Edit2,
  Gift,
  Lock,
  Mail,
  MapPin,
  MessageSquarePlus,
  Phone,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { TaskRowItem } from '../components/TaskRowItem';
import { createTask, generateSafeId } from '../services/plannerRepository';
import { formatReadableDate } from '../utils/plannerUtils';
import { CONTACT_FREQUENCY_LABELS, Person } from './types';
import {
  addDaysYMD,
  calculateAgeOnDate,
  evaluateContactStatus,
  getNextAnnualOccurrence,
} from './homeFamilyStats';
import {
  createReachOutTask,
  deletePerson,
  logPersonContact,
  updatePerson,
} from './homeFamilyRepository';

interface PersonDetailViewProps {
  uid: string;
  area: Area;
  person: Person;
  todayStr: string;
  allTasks: Task[];
  areasMap: Map<string, Area>;
  activeAreas: Area[];
  onBack: () => void;
  onEditPerson: (person: Person) => void;
  onToggleTask: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onToggleStarTask: (task: Task) => void;
  onStatusMessage: (msg: string) => void;
}

export const PersonDetailView: React.FC<PersonDetailViewProps> = ({
  uid,
  area,
  person,
  todayStr,
  allTasks,
  areasMap,
  activeAreas,
  onBack,
  onEditPerson,
  onToggleTask,
  onSelectTask,
  onToggleStarTask,
  onStatusMessage,
}) => {
  const [notesDraft, setNotesDraft] = useState(person.notes);
  const [savingNotes, setSavingNotes] = useState(false);
  const [giftDraft, setGiftDraft] = useState('');
  const [taskDraft, setTaskDraft] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const [logDate, setLogDate] = useState(todayStr);
  const [logMethod, setLogMethod] = useState('Call');
  const [logNotes, setLogNotes] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setNotesDraft(person.notes);
  }, [person.id, person.notes]);

  const contactStatus = useMemo(
    () => evaluateContactStatus(person, todayStr),
    [person, todayStr]
  );

  const linkedTasks = useMemo(
    () =>
      allTasks.filter(
        (t) => t.personId === person.id && t.parentId === null
      ),
    [allTasks, person.id]
  );

  const nextBirthday = useMemo(() => {
    if (!person.birthday) return null;
    const occ = getNextAnnualOccurrence(person.birthday, todayStr);
    const turning = person.birthdayYearKnown
      ? calculateAgeOnDate(person.birthday, occ)
      : null;
    return { occ, turning };
  }, [person.birthday, person.birthdayYearKnown, todayStr]);

  const nextAnniversary = useMemo(() => {
    if (!person.anniversary) return null;
    const occ = getNextAnnualOccurrence(person.anniversary, todayStr);
    const years = person.anniversaryYearKnown
      ? calculateAgeOnDate(person.anniversary, occ)
      : null;
    return { occ, years };
  }, [person.anniversary, person.anniversaryYearKnown, todayStr]);

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      await updatePerson(person.id, { notes: notesDraft });
      onStatusMessage('Private notes saved.');
    } finally {
      setSavingNotes(false);
    }
  };

  const handleAddGiftIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!giftDraft.trim()) return;
    const next = [
      { id: generateSafeId('gift'), text: giftDraft.trim(), purchased: false },
      ...person.giftIdeas,
    ];
    await updatePerson(person.id, { giftIdeas: next });
    setGiftDraft('');
  };

  const handleToggleGift = async (giftId: string) => {
    const next = person.giftIdeas.map((g) =>
      g.id === giftId ? { ...g, purchased: !g.purchased } : g
    );
    await updatePerson(person.id, { giftIdeas: next });
  };

  const handleDeleteGift = async (giftId: string) => {
    await updatePerson(person.id, {
      giftIdeas: person.giftIdeas.filter((g) => g.id !== giftId),
    });
  };

  const handleLogContact = async (e: React.FormEvent) => {
    e.preventDefault();
    await logPersonContact(person, {
      date: logDate || todayStr,
      method: logMethod,
      notes: logNotes.trim(),
    });
    setLogOpen(false);
    setLogNotes('');
    onStatusMessage(`Logged contact with ${person.name}.`);
  };

  const handleSnooze = async (days: number) => {
    const until = addDaysYMD(todayStr, days);
    await updatePerson(person.id, { contactSnoozedUntil: until });
    onStatusMessage(`Snoozed reach-out reminder for ${person.name} until ${formatReadableDate(until, todayStr)}.`);
  };

  const handleDismissOverdue = async () => {
    await updatePerson(person.id, {
      lastContacted: todayStr,
      contactSnoozedUntil: null,
    });
    onStatusMessage(`Dismissed overdue reach-out for ${person.name}.`);
  };

  const handleCreateReachOut = async () => {
    await createReachOutTask(uid, area.id, person, todayStr);
    onStatusMessage(`Added "Reach out to ${person.name}" to ${area.name} tasks.`);
  };

  const handleAddLinkedTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskDraft.trim()) return;
    await createTask(uid, {
      title: taskDraft.trim(),
      areaId: area.id,
      personId: person.id,
    });
    setTaskDraft('');
    onStatusMessage(`Task linked to ${person.name}.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          All people
        </button>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
            <Lock className="w-3 h-3" />
            Private to you
          </span>
          <button
            type="button"
            onClick={() => onEditPerson(person)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Edit2 className="w-3.5 h-3.5" />
            Edit
          </button>
          {confirmDelete ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={async () => {
                  await deletePerson(person.id);
                  onStatusMessage(`Removed ${person.name}.`);
                  onBack();
                }}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-rose-600 text-white"
              >
                Confirm delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="p-1 text-slate-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600"
              title="Delete person"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Header Card */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {person.name}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {person.relationship && <span>{person.relationship}</span>}
              {person.relationship && <span>·</span>}
              <span>Stay in touch: {CONTACT_FREQUENCY_LABELS[person.contactFrequency]}</span>
              {person.lastContacted && (
                <>
                  <span>·</span>
                  <span>Last contacted {formatReadableDate(person.lastContacted, todayStr)}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setLogOpen((p) => !p)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white transition-colors"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              Log contact
            </button>
            <button
              type="button"
              onClick={handleCreateReachOut}
              className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Make reach-out task
            </button>
          </div>
        </div>

        {/* Contact details */}
        {(person.contactPhone || person.contactEmail || person.address) && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            {person.contactPhone && (
              <span className="inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                {person.contactPhone}
              </span>
            )}
            {person.contactEmail && (
              <span className="inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                {person.contactEmail}
              </span>
            )}
            {person.address && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                {person.address}
              </span>
            )}
          </div>
        )}

        {/* Overdue banner */}
        {contactStatus.isOverdue && (
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-amber-700 dark:text-amber-300 font-medium">
              Overdue to reach out
              {contactStatus.daysSinceLastContact !== null
                ? ` (${contactStatus.daysSinceLastContact} days since last contact)`
                : ' (no contact logged yet)'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSnooze(7)}
                className="text-slate-600 dark:text-slate-300 hover:underline font-medium"
              >
                Snooze 7d
              </button>
              <button
                type="button"
                onClick={handleDismissOverdue}
                className="text-slate-500 dark:text-slate-400 hover:underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Log Contact Inline Form */}
        {logOpen && (
          <form
            onSubmit={handleLogContact}
            className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2"
          >
            <input
              type="date"
              value={logDate}
              onChange={(e) => setLogDate(e.target.value)}
              className="sm:col-span-3 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <select
              value={logMethod}
              onChange={(e) => setLogMethod(e.target.value)}
              className="sm:col-span-2 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            >
              <option value="Call">Call</option>
              <option value="Text">Text</option>
              <option value="Visit">Visit</option>
              <option value="Meal">Meal</option>
              <option value="Card">Card</option>
              <option value="Other">Other</option>
            </select>
            <input
              type="text"
              placeholder="Quick note about how they're doing..."
              value={logNotes}
              onChange={(e) => setLogNotes(e.target.value)}
              className="sm:col-span-5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <button
              type="submit"
              className="sm:col-span-2 px-3 py-1.5 rounded-md text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white"
            >
              Save log
            </button>
          </form>
        )}
      </div>

      {/* Upcoming Dates */}
      {(nextBirthday || nextAnniversary) && (
        <section className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <Calendar className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Upcoming Dates
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {nextBirthday && (
              <div className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="tabular-nums">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    Birthday
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 ml-2">
                    {formatReadableDate(nextBirthday.occ, todayStr)}
                    {nextBirthday.turning !== null ? ` · Turning ${nextBirthday.turning}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={person.remindBirthdayWeekBefore}
                      onChange={(e) =>
                        updatePerson(person.id, {
                          remindBirthdayWeekBefore: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-rose-600"
                    />
                    1 wk before
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={person.remindBirthdayOnDay}
                      onChange={(e) =>
                        updatePerson(person.id, {
                          remindBirthdayOnDay: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-rose-600"
                    />
                    On the day
                  </label>
                </div>
              </div>
            )}
            {nextAnniversary && (
              <div className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="tabular-nums">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    Anniversary
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 ml-2">
                    {formatReadableDate(nextAnniversary.occ, todayStr)}
                    {nextAnniversary.years !== null && nextAnniversary.years > 0
                      ? ` · ${nextAnniversary.years} yrs`
                      : ''}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={person.remindAnniversaryWeekBefore}
                      onChange={(e) =>
                        updatePerson(person.id, {
                          remindAnniversaryWeekBefore: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-rose-600"
                    />
                    1 wk before
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={person.remindAnniversaryOnDay}
                      onChange={(e) =>
                        updatePerson(person.id, {
                          remindAnniversaryOnDay: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-rose-600"
                    />
                    On the day
                  </label>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Private Notes & Gift Ideas grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              Private Notes (interests, sizes, preferences)
            </div>
            {notesDraft !== person.notes && (
              <button
                type="button"
                disabled={savingNotes}
                onClick={handleSaveNotes}
                className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
              >
                {savingNotes ? 'Saving...' : 'Save notes'}
              </button>
            )}
          </div>
          <textarea
            rows={5}
            placeholder="Shirt/shoe sizes, coffee order, hobbies, dietary notes, prayer requests..."
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            onBlur={() => {
              if (notesDraft !== person.notes) handleSaveNotes();
            }}
            className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
          />
        </section>

        <section className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <Gift className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Gift Ideas ({person.giftIdeas.length})
          </div>
          <form onSubmit={handleAddGiftIdea} className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Add a gift idea..."
              value={giftDraft}
              onChange={(e) => setGiftDraft(e.target.value)}
              className="flex-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <button
              type="submit"
              disabled={!giftDraft.trim()}
              className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
            >
              Add
            </button>
          </form>
          {person.giftIdeas.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500 py-2">
              Jot down ideas whenever they mention something they’d love.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {person.giftIdeas.map((gift) => (
                <div
                  key={gift.id}
                  className="py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleGift(gift.id)}
                    className="flex items-center gap-2 text-left flex-1 min-w-0"
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        gift.purchased
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {gift.purchased && <Check className="w-3 h-3" />}
                    </span>
                    <span
                      className={
                        gift.purchased
                          ? 'line-through text-slate-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }
                    >
                      {gift.text}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteGift(gift.id)}
                    className="text-slate-300 hover:text-rose-500"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Contact Log */}
      <section className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          Contact History ({person.contactLog.length})
        </div>
        {person.contactLog.length === 0 ? (
          <p className="text-xs text-slate-400 dark:text-slate-500">
            No contacts logged yet. Use “Log contact” above whenever you connect.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {person.contactLog.slice(0, 15).map((entry) => (
              <div key={entry.id} className="py-2 text-xs flex items-baseline justify-between gap-2">
                <div>
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {entry.method}
                  </span>
                  {entry.notes && (
                    <span className="text-slate-500 dark:text-slate-400 ml-2">
                      {entry.notes}
                    </span>
                  )}
                </div>
                <span className="text-slate-400 tabular-nums shrink-0">
                  {formatReadableDate(entry.date, todayStr)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Linked Tasks */}
      <section className="space-y-2.5">
        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
          Linked Tasks ({linkedTasks.filter((t) => t.status === 'open').length} open)
        </div>
        <form onSubmit={handleAddLinkedTask} className="flex items-center gap-2">
          <input
            type="text"
            placeholder={`Add a task linked to ${person.name}...`}
            value={taskDraft}
            onChange={(e) => setTaskDraft(e.target.value)}
            className="flex-1 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
          <button
            type="submit"
            disabled={!taskDraft.trim()}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </form>
        {linkedTasks.length > 0 && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
            {linkedTasks.map((task) => (
              <TaskRowItem
                key={task.id}
                task={task}
                allTasks={allTasks}
                areasMap={areasMap}
                activeAreas={activeAreas}
                todayStr={todayStr}
                showAreaLabel={false}
                accentColor={area.color}
                onToggleStatus={onToggleTask}
                onSelectTask={onSelectTask}
                onToggleStar={onToggleStarTask}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
