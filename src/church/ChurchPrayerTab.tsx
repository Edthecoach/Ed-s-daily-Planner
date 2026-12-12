import React, { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  Heart,
  Lock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Area, UserSettings } from '../types/planner';
import { Person } from '../homeFamily/types';
import {
  PRAYER_CATEGORY_LABELS,
  PRAYER_CATEGORY_LIST,
  PrayerCategory,
  PrayerRequest,
  WEEKDAY_NAMES_FULL,
} from './types';
import { formatShortDateYmd, getDailyPrayerFocus } from './churchStats';
import {
  createPrayerRequest,
  deletePrayerRequest,
  markPrayerAnswered,
  markPrayerPrayedToday,
  updatePrayerRequest,
} from './churchRepository';
import { CoachingPinGate } from '../coaching/CoachingPinGate';

interface ChurchPrayerTabProps {
  uid: string;
  area: Area;
  requests: PrayerRequest[];
  people: Person[];
  settings: UserSettings;
  todayYmd: string;
  prayerUnlocked: boolean;
  onUnlockPrayer: () => void;
  onLockPrayer: () => void;
  onOpenSettings: () => void;
}

type PrayerSubTab = 'today' | 'active' | 'answered' | 'archived';

export const ChurchPrayerTab: React.FC<ChurchPrayerTabProps> = ({
  uid,
  area,
  requests,
  people,
  settings,
  todayYmd,
  prayerUnlocked,
  onUnlockPrayer,
  onLockPrayer,
  onOpenSettings,
}) => {
  const [subTab, setSubTab] = useState<PrayerSubTab>('today');
  const [categoryFilter, setCategoryFilter] = useState<PrayerCategory | 'all'>('all');
  const [search, setSearch] = useState('');

  // Add / Edit modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingRequest, setEditingRequest] = useState<PrayerRequest | null>(null);
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [personOrGroup, setPersonOrGroup] = useState('');
  const [linkedPersonId, setLinkedPersonId] = useState('');
  const [category, setCategory] = useState<PrayerCategory>('church');
  const [saving, setSaving] = useState(false);

  // Mark answered modal
  const [answeringRequest, setAnsweringRequest] = useState<PrayerRequest | null>(null);
  const [answerDate, setAnswerDate] = useState(todayYmd);
  const [answerNote, setAnswerNote] = useState('');

  const areaRequests = useMemo(
    () => requests.filter((r) => r.areaId === area.id),
    [requests, area.id]
  );

  const dailyFocus = useMemo(
    () =>
      getDailyPrayerFocus(
        areaRequests,
        todayYmd,
        settings.churchPrayerCategoryByDay
      ),
    [areaRequests, todayYmd, settings.churchPrayerCategoryByDay]
  );

  const peopleById = useMemo(() => {
    const map = new Map<string, Person>();
    for (const p of people) map.set(p.id, p);
    return map;
  }, [people]);

  const activeRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return areaRequests.filter((r) => {
      if (r.status !== 'active') return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return `${r.title} ${r.details} ${r.personOrGroup}`
        .toLowerCase()
        .includes(q);
    });
  }, [areaRequests, categoryFilter, search]);

  const answeredRequests = useMemo(
    () =>
      areaRequests
        .filter((r) => r.status === 'answered')
        .sort((a, b) =>
          (b.dateAnswered || b.dateAdded).localeCompare(
            a.dateAnswered || a.dateAdded
          )
        ),
    [areaRequests]
  );

  const archivedRequests = useMemo(
    () => areaRequests.filter((r) => r.status === 'archived'),
    [areaRequests]
  );

  const pinActive =
    settings.churchPrayerPinRequired &&
    settings.coachingPinEnabled &&
    Boolean(settings.coachingPinHash);

  const openCreateModal = () => {
    setEditingRequest(null);
    setTitle('');
    setDetails('');
    setPersonOrGroup('');
    setLinkedPersonId('');
    setCategory(dailyFocus.focusCategories[0] || 'church');
    setShowFormModal(true);
  };

  const openEditModal = (req: PrayerRequest) => {
    setEditingRequest(req);
    setTitle(req.title);
    setDetails(req.details);
    setPersonOrGroup(req.personOrGroup);
    setLinkedPersonId(req.linkedPersonId || '');
    setCategory(req.category);
    setShowFormModal(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      const linkedPerson = linkedPersonId ? peopleById.get(linkedPersonId) : null;
      const finalPerson =
        personOrGroup.trim() || (linkedPerson ? linkedPerson.name : '');
      if (editingRequest) {
        await updatePrayerRequest(editingRequest.id, {
          title: title.trim(),
          details,
          personOrGroup: finalPerson,
          linkedPersonId: linkedPersonId || null,
          category,
        });
      } else {
        await createPrayerRequest(uid, {
          areaId: area.id,
          title: title.trim(),
          details,
          personOrGroup: finalPerson,
          linkedPersonId: linkedPersonId || null,
          category,
          dateAdded: todayYmd,
        });
      }
      setShowFormModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleMarkAnswered = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answeringRequest) return;
    await markPrayerAnswered(
      answeringRequest.id,
      answerDate || todayYmd,
      answerNote
    );
    setAnsweringRequest(null);
    setAnswerNote('');
  };

  const renderRequestRow = (req: PrayerRequest, showAnswerControls = true) => {
    const prayedToday = req.lastPrayedDate === todayYmd;
    const linked = req.linkedPersonId ? peopleById.get(req.linkedPersonId) : null;

    return (
      <div
        key={req.id}
        className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {req.title}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {PRAYER_CATEGORY_LABELS[req.category]}
              {req.personOrGroup ? ` · ${req.personOrGroup}` : ''}
              {linked && linked.name !== req.personOrGroup
                ? ` · ${linked.name}`
                : ''}
              {` · Added ${formatShortDateYmd(req.dateAdded)}`}
              {req.lastPrayedDate
                ? ` · Prayed ${
                    req.lastPrayedDate === todayYmd
                      ? 'today'
                      : formatShortDateYmd(req.lastPrayedDate)
                  }`
                : ''}
            </div>
            {req.details && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap pt-0.5">
                {req.details}
              </p>
            )}
          </div>

          {req.status === 'active' && (
            <button
              type="button"
              onClick={() => void markPrayerPrayedToday(req, todayYmd)}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                prayedToday
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                  : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              {prayedToday ? 'Prayed today' : 'Mark prayed'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => openEditModal(req)}
              className="font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              Edit
            </button>
            {showAnswerControls && req.status === 'active' && (
              <button
                type="button"
                onClick={() => {
                  setAnsweringRequest(req);
                  setAnswerDate(todayYmd);
                  setAnswerNote(req.answerNote || '');
                }}
                className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                Mark answered
              </button>
            )}
            {req.status !== 'active' && (
              <button
                type="button"
                onClick={() =>
                  void updatePrayerRequest(req.id, {
                    status: 'active',
                    dateAnswered: null,
                  })
                }
                className="font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              >
                Restore to active
              </button>
            )}
            {req.status === 'active' && (
              <button
                type="button"
                onClick={() =>
                  void updatePrayerRequest(req.id, { status: 'archived' })
                }
                className="font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1"
              >
                <Archive className="w-3 h-3" />
                Archive
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => void deletePrayerRequest(req.id)}
            aria-label={`Delete ${req.title}`}
            className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <CoachingPinGate
      uid={uid}
      pinEnabled={pinActive}
      pinHash={settings.coachingPinHash}
      unlocked={prayerUnlocked}
      onUnlock={onUnlockPrayer}
      onOpenSettings={onOpenSettings}
      title="Prayer list is locked"
      description="Enter your private PIN to view your personal prayer requests and answered prayers."
      unlockLabel="Unlock Prayer"
    >
      <div className="space-y-5">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 self-start flex-wrap">
            {(
              [
                {
                  id: 'today',
                  label: `Pray Today (${dailyFocus.todaysFocus.length})`,
                },
                {
                  id: 'active',
                  label: `Active (${dailyFocus.activeCount})`,
                },
                {
                  id: 'answered',
                  label: `Answered (${answeredRequests.length})`,
                },
                {
                  id: 'archived',
                  label: `Archived (${archivedRequests.length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors tabular-nums ${
                  subTab === tab.id
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {pinActive && prayerUnlocked && (
              <button
                type="button"
                onClick={onLockPrayer}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                Lock
              </button>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add prayer request
            </button>
          </div>
        </div>

        {/* Today's Focus Sub-View */}
        {subTab === 'today' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {WEEKDAY_NAMES_FULL[dailyFocus.weekday]} focus:{' '}
                  {dailyFocus.focusCategories.length > 0
                    ? dailyFocus.focusCategories
                        .map((c) => PRAYER_CATEGORY_LABELS[c])
                        .join(', ')
                    : 'General rotation'}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {dailyFocus.prayedTodayCount} of {dailyFocus.todaysFocus.length}{' '}
                  prayed today · Private to your account (reminders only say &ldquo;Time to pray&rdquo;)
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline self-start sm:self-auto"
              >
                Edit weekday schedule
              </button>
            </div>

            {dailyFocus.todaysFocus.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-2">
                <Heart className="w-5 h-5 text-amber-600 dark:text-amber-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No active prayer requests yet.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add requests for family, church, personal, community, or world — they rotate automatically across the week.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {dailyFocus.todaysFocus.map((req) => renderRequestRow(req))}
              </div>
            )}
          </div>
        )}

        {/* Active Requests Sub-View */}
        {subTab === 'active' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search active prayer requests..."
                  className="w-full min-h-[38px] pl-9 pr-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as PrayerCategory | 'all')
                }
                aria-label="Filter by prayer category"
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                <option value="all">All categories</option>
                {PRAYER_CATEGORY_LIST.map((cat) => (
                  <option key={cat} value={cat}>
                    {PRAYER_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            {activeRequests.length === 0 ? (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No active prayer requests match this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {activeRequests.map((req) => renderRequestRow(req))}
              </div>
            )}
          </div>
        )}

        {/* Answered Chronological Log */}
        {subTab === 'answered' && (
          <div className="space-y-3">
            {answeredRequests.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-1.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No answered prayers recorded yet.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  When a prayer is answered, mark it answered to build a chronological record of gratitude.
                </p>
              </div>
            ) : (
              answeredRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {req.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        Answered{' '}
                        {req.dateAnswered
                          ? formatShortDateYmd(req.dateAnswered)
                          : formatShortDateYmd(req.dateAdded)}{' '}
                        · {PRAYER_CATEGORY_LABELS[req.category]}
                        {req.personOrGroup ? ` · ${req.personOrGroup}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void updatePrayerRequest(req.id, {
                          status: 'active',
                          dateAnswered: null,
                        })
                      }
                      className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 shrink-0"
                    >
                      Reopen
                    </button>
                  </div>
                  {req.answerNote && (
                    <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200 whitespace-pre-wrap">
                      {req.answerNote}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* Archived */}
        {subTab === 'archived' && (
          <div className="space-y-3">
            {archivedRequests.length === 0 ? (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No archived prayer requests.
              </div>
            ) : (
              archivedRequests.map((req) => renderRequestRow(req, false))
            )}
          </div>
        )}

        {/* Add / Edit Prayer Modal */}
        {showFormModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {editingRequest ? 'Edit prayer request' : 'New prayer request'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveForm} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Request title
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="What are you praying for?"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as PrayerCategory)
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {PRAYER_CATEGORY_LIST.map((cat) => (
                        <option key={cat} value={cat}>
                          {PRAYER_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Person or group
                    </label>
                    <input
                      type="text"
                      value={personOrGroup}
                      onChange={(e) => setPersonOrGroup(e.target.value)}
                      placeholder="Name or group"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                {people.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Link to Family person (optional)
                    </label>
                    <select
                      value={linkedPersonId}
                      onChange={(e) => {
                        setLinkedPersonId(e.target.value);
                        const match = peopleById.get(e.target.value);
                        if (match && !personOrGroup.trim()) {
                          setPersonOrGroup(match.name);
                        }
                      }}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None</option>
                      {people
                        .filter((p) => !p.archived)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                            {p.relationship ? ` (${p.relationship})` : ''}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Details (private)
                  </label>
                  <textarea
                    rows={3}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="Specifics, updates, or scripture..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowFormModal(false)}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!title.trim() || saving}
                    className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
                  >
                    {saving ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Mark Answered Modal */}
        {answeringRequest && (
          <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Record answered prayer
                </h2>
                <button
                  type="button"
                  onClick={() => setAnsweringRequest(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300">
                <strong>{answeringRequest.title}</strong>
              </p>

              <form onSubmit={handleMarkAnswered} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Date answered
                  </label>
                  <input
                    type="date"
                    value={answerDate}
                    onChange={(e) => setAnswerDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Answer note
                  </label>
                  <textarea
                    rows={3}
                    value={answerNote}
                    onChange={(e) => setAnswerNote(e.target.value)}
                    placeholder="How was this prayer answered?"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAnsweringRequest(null)}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                  >
                    Save answered prayer
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </CoachingPinGate>
  );
};
