import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Lock,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { formatReadableDate } from '../utils/plannerUtils';
import {
  CONTACT_FREQUENCY_LABELS,
  ContactFrequency,
  Person,
} from './types';
import {
  addDaysYMD,
  evaluateContactStatus,
} from './homeFamilyStats';
import {
  createPerson,
  createReachOutTask,
  logPersonContact,
  updatePerson,
} from './homeFamilyRepository';
import { PersonDetailView } from './PersonDetailView';

interface FamilyPeopleTabProps {
  uid: string;
  area: Area;
  todayStr: string;
  people: Person[];
  allTasks: Task[];
  areasMap: Map<string, Area>;
  activeAreas: Area[];
  onToggleTask: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onToggleStarTask: (task: Task) => void;
  onStatusMessage: (msg: string) => void;
}

export const FamilyPeopleTab: React.FC<FamilyPeopleTabProps> = ({
  uid,
  area,
  todayStr,
  people,
  allTasks,
  areasMap,
  activeAreas,
  onToggleTask,
  onSelectTask,
  onToggleStarTask,
  onStatusMessage,
}) => {
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'overdue'>('all');

  // Add / Edit Person modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [pName, setPName] = useState('');
  const [pRelationship, setPRelationship] = useState('');
  const [pBirthday, setPBirthday] = useState('');
  const [pBirthdayYearKnown, setPBirthdayYearKnown] = useState(true);
  const [pAnniversary, setPAnniversary] = useState('');
  const [pAnniversaryYearKnown, setPAnniversaryYearKnown] = useState(true);
  const [pPhone, setPPhone] = useState('');
  const [pEmail, setPEmail] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pFrequency, setPFrequency] = useState<ContactFrequency>('monthly');
  const [pLastContacted, setPLastContacted] = useState('');
  const [pNotes, setPNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const areaPeople = useMemo(
    () => people.filter((p) => p.areaId === area.id && !p.archived),
    [people, area.id]
  );

  const selectedPerson = useMemo(
    () => areaPeople.find((p) => p.id === selectedPersonId) || null,
    [areaPeople, selectedPersonId]
  );

  const evaluatedPeople = useMemo(
    () =>
      areaPeople.map((person) => ({
        person,
        status: evaluateContactStatus(person, todayStr),
      })),
    [areaPeople, todayStr]
  );

  const overdueCount = useMemo(
    () => evaluatedPeople.filter((e) => e.status.isOverdue).length,
    [evaluatedPeople]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluatedPeople.filter(({ person, status }) => {
      if (filterMode === 'overdue' && !status.isOverdue) return false;
      if (!q) return true;
      return (
        person.name.toLowerCase().includes(q) ||
        person.relationship.toLowerCase().includes(q)
      );
    });
  }, [evaluatedPeople, filterMode, searchQuery]);

  const openNewModal = () => {
    setEditingPerson(null);
    setPName('');
    setPRelationship('');
    setPBirthday('');
    setPBirthdayYearKnown(true);
    setPAnniversary('');
    setPAnniversaryYearKnown(true);
    setPPhone('');
    setPEmail('');
    setPAddress('');
    setPFrequency('monthly');
    setPLastContacted(todayStr);
    setPNotes('');
    setModalOpen(true);
  };

  const openEditModal = (person: Person) => {
    setEditingPerson(person);
    setPName(person.name);
    setPRelationship(person.relationship);
    setPBirthday(person.birthday || '');
    setPBirthdayYearKnown(person.birthdayYearKnown);
    setPAnniversary(person.anniversary || '');
    setPAnniversaryYearKnown(person.anniversaryYearKnown);
    setPPhone(person.contactPhone);
    setPEmail(person.contactEmail);
    setPAddress(person.address);
    setPFrequency(person.contactFrequency);
    setPLastContacted(person.lastContacted || '');
    setPNotes(person.notes);
    setModalOpen(true);
  };

  const handleSavePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    setSaving(true);
    try {
      if (editingPerson) {
        await updatePerson(editingPerson.id, {
          name: pName.trim(),
          relationship: pRelationship.trim(),
          birthday: pBirthday || null,
          birthdayYearKnown: pBirthdayYearKnown,
          anniversary: pAnniversary || null,
          anniversaryYearKnown: pAnniversaryYearKnown,
          contactPhone: pPhone.trim(),
          contactEmail: pEmail.trim(),
          address: pAddress.trim(),
          contactFrequency: pFrequency,
          lastContacted: pLastContacted || null,
          notes: pNotes,
        });
        onStatusMessage(`Updated ${pName.trim()}.`);
      } else {
        await createPerson(uid, {
          areaId: area.id,
          name: pName.trim(),
          relationship: pRelationship.trim(),
          birthday: pBirthday || null,
          birthdayYearKnown: pBirthdayYearKnown,
          anniversary: pAnniversary || null,
          anniversaryYearKnown: pAnniversaryYearKnown,
          contactPhone: pPhone.trim(),
          contactEmail: pEmail.trim(),
          address: pAddress.trim(),
          contactFrequency: pFrequency,
          lastContacted: pLastContacted || null,
          notes: pNotes,
        });
        onStatusMessage(`Added ${pName.trim()}.`);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  if (selectedPerson) {
    return (
      <>
        <PersonDetailView
          uid={uid}
          area={area}
          person={selectedPerson}
          todayStr={todayStr}
          allTasks={allTasks}
          areasMap={areasMap}
          activeAreas={activeAreas}
          onBack={() => setSelectedPersonId(null)}
          onEditPerson={openEditModal}
          onToggleTask={onToggleTask}
          onSelectTask={onSelectTask}
          onToggleStarTask={onToggleStarTask}
          onStatusMessage={onStatusMessage}
        />
        {modalOpen && renderPersonModal()}
      </>
    );
  }

  function renderPersonModal() {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
        <form
          onSubmit={handleSavePerson}
          className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 my-auto"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingPerson ? 'Edit Person' : 'Add Person'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                <Lock className="w-3 h-3" />
                Stored privately in your personal account only.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Mom, Sarah, Uncle Dave"
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Relationship
                </label>
                <input
                  type="text"
                  placeholder="e.g. Spouse, Sister, Friend"
                  value={pRelationship}
                  onChange={(e) => setPRelationship(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Birthday
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <input
                      type="checkbox"
                      checked={pBirthdayYearKnown}
                      onChange={(e) => setPBirthdayYearKnown(e.target.checked)}
                      className="rounded border-slate-300 text-rose-600"
                    />
                    Year known
                  </label>
                </div>
                <input
                  type="date"
                  value={pBirthday}
                  onChange={(e) => setPBirthday(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Anniversary
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <input
                      type="checkbox"
                      checked={pAnniversaryYearKnown}
                      onChange={(e) => setPAnniversaryYearKnown(e.target.checked)}
                      className="rounded border-slate-300 text-rose-600"
                    />
                    Year known
                  </label>
                </div>
                <input
                  type="date"
                  value={pAnniversary}
                  onChange={(e) => setPAnniversary(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Contact frequency
                </label>
                <select
                  value={pFrequency}
                  onChange={(e) => setPFrequency(e.target.value as ContactFrequency)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="none">No schedule</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Last contacted
                </label>
                <input
                  type="date"
                  value={pLastContacted}
                  onChange={(e) => setPLastContacted(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Phone (optional)
                </label>
                <input
                  type="tel"
                  value={pPhone}
                  onChange={(e) => setPPhone(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Email (optional)
                </label>
                <input
                  type="email"
                  value={pEmail}
                  onChange={(e) => setPEmail(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Address (optional)
              </label>
              <input
                type="text"
                value={pAddress}
                onChange={(e) => setPAddress(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Private notes (interests, sizes, preferences)
              </label>
              <textarea
                rows={3}
                value={pNotes}
                onChange={(e) => setPNotes(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3 py-1.5 rounded-md text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !pName.trim()}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
            >
              {saving ? 'Saving...' : editingPerson ? 'Save changes' : 'Add person'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search people..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-800 rounded-md p-0.5 bg-slate-50 dark:bg-slate-900/60">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-2.5 py-1 rounded text-xs font-medium ${
                filterMode === 'all'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              All ({areaPeople.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('overdue')}
              className={`px-2.5 py-1 rounded text-xs font-medium ${
                filterMode === 'overdue'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Reach out ({overdueCount})
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add person
        </button>
      </div>

      {areaPeople.length === 0 ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 bg-white dark:bg-slate-900 text-center space-y-2.5">
          <Users className="w-7 h-7 mx-auto text-rose-600 dark:text-rose-400" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Keep your circle close
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Store birthdays, anniversaries, gift ideas, private notes, and gentle stay-in-touch schedules for family and close friends.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Add your first person
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 bg-white dark:bg-slate-900 text-center text-xs text-slate-500">
          No people match your filter.
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
          {filtered.map(({ person, status }) => (
            <div
              key={person.id}
              className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
            >
              <button
                type="button"
                onClick={() => setSelectedPersonId(person.id)}
                className="text-left flex-1 min-w-0"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {person.name}
                  </span>
                  {person.relationship && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {person.relationship}
                    </span>
                  )}
                  {status.isOverdue && (
                    <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                      · Overdue to reach out
                    </span>
                  )}
                  {status.isSnoozed && person.contactSnoozedUntil && (
                    <span className="text-xs text-slate-400">
                      · Snoozed until {formatReadableDate(person.contactSnoozedUntil, todayStr)}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{CONTACT_FREQUENCY_LABELS[person.contactFrequency]}</span>
                  <span>·</span>
                  <span>
                    {person.lastContacted
                      ? `Last contacted ${formatReadableDate(person.lastContacted, todayStr)}`
                      : 'Never logged'}
                  </span>
                  {person.giftIdeas.filter((g) => !g.purchased).length > 0 && (
                    <>
                      <span>·</span>
                      <span>
                        {person.giftIdeas.filter((g) => !g.purchased).length} gift idea
                        {person.giftIdeas.filter((g) => !g.purchased).length === 1 ? '' : 's'}
                      </span>
                    </>
                  )}
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={async () => {
                    await logPersonContact(person, {
                      date: todayStr,
                      method: 'Check-in',
                      notes: '',
                    });
                    onStatusMessage(`Logged contact with ${person.name}.`);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  Log contact
                </button>
                {status.isOverdue && (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        await createReachOutTask(uid, area.id, person, todayStr);
                        onStatusMessage(`Added reach-out task for ${person.name}.`);
                      }}
                      className="px-2 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Task
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const until = addDaysYMD(todayStr, 7);
                        await updatePerson(person.id, { contactSnoozedUntil: until });
                        onStatusMessage(`Snoozed ${person.name} for 7 days.`);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Snooze 7 days"
                    >
                      <Clock className="w-3 h-3" />
                      7d
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await updatePerson(person.id, {
                          lastContacted: todayStr,
                          contactSnoozedUntil: null,
                        });
                        onStatusMessage(`Dismissed reach-out for ${person.name}.`);
                      }}
                      className="px-2 py-1 rounded-md text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      Dismiss
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && renderPersonModal()}
    </div>
  );
};
