import React, { useState } from 'react';
import { Heart, X } from 'lucide-react';
import { Person } from '../homeFamily/types';
import {
  PRAYER_CATEGORY_LABELS,
  PRAYER_CATEGORY_LIST,
  PrayerCategory,
} from './types';
import { createPrayerRequest } from './churchRepository';

interface QuickPrayerModalProps {
  uid: string;
  churchAreaId: string;
  people: Person[];
  todayYmd: string;
  onClose: () => void;
}

export const QuickPrayerModal: React.FC<QuickPrayerModalProps> = ({
  uid,
  churchAreaId,
  people,
  todayYmd,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PrayerCategory>('church');
  const [personOrGroup, setPersonOrGroup] = useState('');
  const [linkedPersonId, setLinkedPersonId] = useState('');
  const [details, setDetails] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      const linked = people.find((p) => p.id === linkedPersonId);
      await createPrayerRequest(uid, {
        areaId: churchAreaId,
        title: title.trim(),
        category,
        personOrGroup: personOrGroup.trim() || linked?.name || '',
        linkedPersonId: linkedPersonId || null,
        details,
        dateAdded: todayYmd,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Heart className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Quick add prayer request
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Prayer request
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Healing and peace for Sarah"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as PrayerCategory)}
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
                placeholder="Optional"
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
                  const found = people.find((p) => p.id === e.target.value);
                  if (found && !personOrGroup.trim()) {
                    setPersonOrGroup(found.name);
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
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Details (optional, private)
            </label>
            <textarea
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Private notes..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim() || saving}
              className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
            >
              {saving ? 'Saving...' : 'Save prayer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
