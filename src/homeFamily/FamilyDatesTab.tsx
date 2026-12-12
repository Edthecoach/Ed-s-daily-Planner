import React, { useMemo, useState } from 'react';
import {
  Bell,
  Cake,
  CalendarHeart,
  Edit2,
  Gift,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Area } from '../types/planner';
import { formatReadableDate } from '../utils/plannerUtils';
import { FamilyDateKind, FamilyDateRecord, Person } from './types';
import { buildUpcomingDatesTimeline } from './homeFamilyStats';
import {
  createFamilyDate,
  createGiftOrCardTask,
  deleteFamilyDate,
  updateFamilyDate,
} from './homeFamilyRepository';

interface FamilyDatesTabProps {
  uid: string;
  area: Area;
  todayStr: string;
  people: Person[];
  familyDates: FamilyDateRecord[];
  onStatusMessage: (msg: string) => void;
}

const DATE_KIND_LABELS: Record<FamilyDateKind, string> = {
  birthday: 'Birthday',
  anniversary: 'Anniversary',
  milestone: 'Milestone',
  memorial: 'Memorial',
  tradition: 'Tradition',
  other: 'Other',
};

export const FamilyDatesTab: React.FC<FamilyDatesTabProps> = ({
  uid,
  area,
  todayStr,
  people,
  familyDates,
  onStatusMessage,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDate, setEditingDate] = useState<FamilyDateRecord | null>(null);
  const [dTitle, setDTitle] = useState('');
  const [dDate, setDDate] = useState(todayStr);
  const [dKind, setDKind] = useState<FamilyDateKind>('tradition');
  const [dYearKnown, setDYearKnown] = useState(true);
  const [dRepeatYearly, setDRepeatYearly] = useState(true);
  const [dPersonId, setDPersonId] = useState('');
  const [dRemindWeek, setDRemindWeek] = useState(true);
  const [dRemindDay, setDRemindDay] = useState(true);
  const [dNotes, setDNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const areaPeople = useMemo(
    () => people.filter((p) => p.areaId === area.id && !p.archived),
    [people, area.id]
  );

  const areaDates = useMemo(
    () => familyDates.filter((d) => d.areaId === area.id),
    [familyDates, area.id]
  );

  const timeline = useMemo(
    () => buildUpcomingDatesTimeline(areaPeople, areaDates, todayStr, 90),
    [areaPeople, areaDates, todayStr]
  );

  const openNewDateModal = () => {
    setEditingDate(null);
    setDTitle('');
    setDDate(todayStr);
    setDKind('tradition');
    setDYearKnown(true);
    setDRepeatYearly(true);
    setDPersonId('');
    setDRemindWeek(true);
    setDRemindDay(true);
    setDNotes('');
    setModalOpen(true);
  };

  const openEditDateModal = (record: FamilyDateRecord) => {
    setEditingDate(record);
    setDTitle(record.title);
    setDDate(record.date);
    setDKind(record.kind);
    setDYearKnown(record.yearKnown);
    setDRepeatYearly(record.repeatYearly);
    setDPersonId(record.personId || '');
    setDRemindWeek(record.remindWeekBefore);
    setDRemindDay(record.remindOnDay);
    setDNotes(record.notes);
    setModalOpen(true);
  };

  const handleSaveDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dTitle.trim() || !dDate) return;
    setSaving(true);
    try {
      if (editingDate) {
        await updateFamilyDate(editingDate.id, {
          title: dTitle.trim(),
          date: dDate,
          kind: dKind,
          yearKnown: dYearKnown,
          repeatYearly: dRepeatYearly,
          personId: dPersonId || null,
          remindWeekBefore: dRemindWeek,
          remindOnDay: dRemindDay,
          notes: dNotes.trim(),
        });
        onStatusMessage('Date updated.');
      } else {
        await createFamilyDate(uid, {
          areaId: area.id,
          title: dTitle.trim(),
          date: dDate,
          kind: dKind,
          yearKnown: dYearKnown,
          repeatYearly: dRepeatYearly,
          personId: dPersonId || null,
          remindWeekBefore: dRemindWeek,
          remindOnDay: dRemindDay,
          notes: dNotes.trim(),
        });
        onStatusMessage('Date added.');
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Next 90 Days
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Birthdays, anniversaries, and family traditions with automatic 1-week & day-of reminders.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewDateModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add custom date
        </button>
      </div>

      {timeline.length === 0 ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 bg-white dark:bg-slate-900 text-center space-y-2.5">
          <CalendarHeart className="w-7 h-7 mx-auto text-rose-600 dark:text-rose-400" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No dates in the next 90 days
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Add birthdays and anniversaries on the People tab, or add custom milestones, graduations, memorials, and family traditions here.
            </p>
          </div>
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
          {timeline.map((item) => {
            const customRec = item.familyDateId
              ? areaDates.find((d) => d.id === item.familyDateId)
              : null;
            return (
              <div
                key={item.key}
                className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      item.isToday
                        ? 'bg-rose-600 text-white'
                        : item.isThisWeek
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.kind === 'birthday' ? (
                      <Cake className="w-4 h-4" />
                    ) : (
                      <CalendarHeart className="w-4 h-4" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </span>
                      {item.isToday && (
                        <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                          Today
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{formatReadableDate(item.occurrenceDate, todayStr)}</span>
                      <span>·</span>
                      <span>
                        {item.daysUntil === 0
                          ? 'Today'
                          : item.daysUntil === 1
                          ? 'Tomorrow'
                          : `In ${item.daysUntil} days`}
                      </span>
                      {item.subtitle && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {item.subtitle}
                          </span>
                        </>
                      )}
                      {(item.remindWeekBefore || item.remindOnDay) && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Bell className="w-3 h-3" />
                            {[
                              item.remindWeekBefore ? '1 wk' : '',
                              item.remindOnDay ? 'day of' : '',
                            ]
                              .filter(Boolean)
                              .join(' & ')}
                          </span>
                        </>
                      )}
                    </div>
                    {item.notes && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {item.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await createGiftOrCardTask(uid, area.id, {
                        title: item.title,
                        occurrenceDate: item.occurrenceDate,
                        todayYMD: todayStr,
                        personId: item.personId,
                        familyDateId: item.familyDateId,
                      });
                      onStatusMessage(`Added "Plan gift or card: ${item.title}" to tasks.`);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Gift className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    Plan a gift or card
                  </button>

                  {customRec && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditDateModal(customRec)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        title="Edit custom date"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === customRec.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteFamilyDate(customRec.id);
                              setConfirmDeleteId(null);
                              onStatusMessage('Date removed.');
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
                          onClick={() => setConfirmDeleteId(customRec.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600"
                          title="Delete custom date"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Custom Dates beyond 90 days */}
      {areaDates.length > 0 && (
        <section className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            All Custom Dates ({areaDates.length})
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
            {areaDates.map((d) => (
              <div
                key={d.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {d.title}
                  </span>
                  <span className="ml-2 text-slate-500 dark:text-slate-400 tabular-nums">
                    {d.date} · {DATE_KIND_LABELS[d.kind]}
                    {d.repeatYearly ? ' · Repeats yearly' : ' · One-time'}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditDateModal(d)}
                    className="p-1 text-slate-400 hover:text-slate-700"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteFamilyDate(d.id);
                      onStatusMessage('Date removed.');
                    }}
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add/Edit Custom Date Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDate}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingDate ? 'Edit Custom Date' : 'Add Custom Family Date'}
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
                  placeholder="e.g. Graduation, Family cabin weekend, Grandpa’s memorial"
                  value={dTitle}
                  onChange={(e) => setDTitle(e.target.value)}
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
                    value={dDate}
                    onChange={(e) => setDDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Type
                  </label>
                  <select
                    value={dKind}
                    onChange={(e) => setDKind(e.target.value as FamilyDateKind)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {(Object.keys(DATE_KIND_LABELS) as FamilyDateKind[]).map((k) => (
                      <option key={k} value={k}>
                        {DATE_KIND_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {areaPeople.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Link to person (optional)
                  </label>
                  <select
                    value={dPersonId}
                    onChange={(e) => setDPersonId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="">None</option>
                    {areaPeople.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300 pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dRepeatYearly}
                    onChange={(e) => setDRepeatYearly(e.target.checked)}
                    className="rounded border-slate-300 text-rose-600"
                  />
                  Repeat yearly
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dYearKnown}
                    onChange={(e) => setDYearKnown(e.target.checked)}
                    className="rounded border-slate-300 text-rose-600"
                  />
                  Show years elapsed
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dRemindWeek}
                    onChange={(e) => setDRemindWeek(e.target.checked)}
                    className="rounded border-slate-300 text-rose-600"
                  />
                  Remind 1 week before
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dRemindDay}
                    onChange={(e) => setDRemindDay(e.target.checked)}
                    className="rounded border-slate-300 text-rose-600"
                  />
                  Remind on the day
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={dNotes}
                  onChange={(e) => setDNotes(e.target.value)}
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
                disabled={saving || !dTitle.trim()}
                className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
              >
                {saving ? 'Saving...' : editingDate ? 'Save' : 'Add date'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
