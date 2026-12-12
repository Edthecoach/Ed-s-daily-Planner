import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  Client,
  CLIENT_COLOR_TAGS,
  ClientStatus,
  CreateClientInput,
  UpdateClientInput,
} from './types';

interface ClientFormModalProps {
  open: boolean;
  areaId: string;
  todayStr: string;
  editingClient: Client | null;
  onClose: () => void;
  onCreateClient: (input: CreateClientInput) => Promise<string>;
  onUpdateClient: (clientId: string, input: UpdateClientInput) => Promise<void>;
}

export const ClientFormModal: React.FC<ClientFormModalProps> = ({
  open,
  areaId,
  todayStr,
  editingClient,
  onClose,
  onCreateClient,
  onUpdateClient,
}) => {
  const [name, setName] = useState('');
  const [status, setStatus] = useState<ClientStatus>('active');
  const [startDate, setStartDate] = useState(todayStr);
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [goals, setGoals] = useState('');
  const [notes, setNotes] = useState('');
  const [colorTag, setColorTag] = useState<string>(CLIENT_COLOR_TAGS[0].value);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingClient) {
      setName(editingClient.name);
      setStatus(editingClient.status);
      setStartDate(editingClient.startDate || '');
      setContactEmail(editingClient.contactEmail);
      setContactPhone(editingClient.contactPhone);
      setGoals(editingClient.goals);
      setNotes(editingClient.notes);
      setColorTag(editingClient.colorTag);
    } else {
      setName('');
      setStatus('active');
      setStartDate(todayStr);
      setContactEmail('');
      setContactPhone('');
      setGoals('');
      setNotes('');
      setColorTag(CLIENT_COLOR_TAGS[0].value);
    }
  }, [open, editingClient, todayStr]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      if (editingClient) {
        await onUpdateClient(editingClient.id, {
          name: name.trim(),
          status,
          startDate: startDate || null,
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim(),
          goals,
          notes,
          colorTag,
          archived: editingClient.archived,
        });
      } else {
        await onCreateClient({
          areaId,
          name: name.trim(),
          status,
          startDate: startDate || null,
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim(),
          goals,
          notes,
          colorTag,
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {editingClient ? 'Edit client' : 'Add client'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close client form"
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Client name
            </label>
            <input
              type="text"
              required
              autoFocus
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Jordan Rivera"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ClientStatus)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Start date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Email
              </label>
              <input
                type="email"
                maxLength={254}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Phone
              </label>
              <input
                type="tel"
                maxLength={40}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="(555) 123-4567"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Color tag
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {CLIENT_COLOR_TAGS.map((tag) => (
                <button
                  key={tag.value}
                  type="button"
                  onClick={() => setColorTag(tag.value)}
                  aria-label={tag.name}
                  className={`w-7 h-7 rounded-full transition-transform ${
                    colorTag === tag.value
                      ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100 dark:ring-offset-slate-900 scale-105'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: tag.value }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Coaching goals
            </label>
            <textarea
              rows={3}
              maxLength={4000}
              value={goals}
              onChange={(e) => setGoals(e.target.value)}
              placeholder="Primary outcomes, growth edges, or 90-day focus..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              General notes
            </label>
            <textarea
              rows={3}
              maxLength={10000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Background context, preferences, cadence notes..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || saving}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
            >
              {saving ? 'Saving...' : editingClient ? 'Save changes' : 'Add client'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
