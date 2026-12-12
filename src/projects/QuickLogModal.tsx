import React, { useState } from 'react';
import { X, PenTool, BookOpen } from 'lucide-react';
import { Project, ProjectMode } from './types';
import { toLocalDateString } from '../utils/recurrence';

interface QuickLogModalProps {
  mode: ProjectMode;
  areaId: string;
  projects: Project[];
  defaultProjectId?: string | null;
  onClose: () => void;
  onLogWords?: (input: {
    areaId: string;
    projectId: string | null;
    date: string;
    words: number;
    minutes: number | null;
    notes: string;
  }) => Promise<void>;
  onLogStudy?: (input: {
    areaId: string;
    projectId: string | null;
    date: string;
    minutes: number;
    notes: string;
  }) => Promise<void>;
}

export const QuickLogModal: React.FC<QuickLogModalProps> = ({
  mode,
  areaId,
  projects,
  defaultProjectId = null,
  onClose,
  onLogWords,
  onLogStudy,
}) => {
  const activeProjects = projects.filter(
    (p) => !p.archived && p.kind === mode && p.areaId === areaId
  );

  const [projectId, setProjectId] = useState<string>(
    defaultProjectId ?? activeProjects[0]?.id ?? ''
  );
  const [date, setDate] = useState(toLocalDateString(new Date()));
  const [words, setWords] = useState('');
  const [minutes, setMinutes] = useState(mode === 'learning' ? '30' : '');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (mode === 'writing') {
      const parsedWords = Math.floor(Number(words));
      if (!Number.isFinite(parsedWords) || parsedWords <= 0) return;
      const parsedMin =
        minutes.trim() !== '' && Number(minutes) >= 0
          ? Math.round(Number(minutes))
          : null;
      setSaving(true);
      try {
        await onLogWords?.({
          areaId,
          projectId: projectId || null,
          date,
          words: parsedWords,
          minutes: parsedMin,
          notes: notes.trim(),
        });
        onClose();
      } finally {
        setSaving(false);
      }
    } else {
      const parsedMin = Math.round(Number(minutes));
      if (!Number.isFinite(parsedMin) || parsedMin < 1) return;
      setSaving(true);
      try {
        await onLogStudy?.({
          areaId,
          projectId: projectId || null,
          date,
          minutes: parsedMin,
          notes: notes.trim(),
        });
        onClose();
      } finally {
        setSaving(false);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {mode === 'writing' ? (
              <PenTool className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            ) : (
              <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            )}
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {mode === 'writing' ? 'Add Words' : 'Log Study Session'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            {mode === 'writing' ? (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Words Written
                </label>
                <input
                  type="number"
                  required
                  autoFocus
                  min={1}
                  max={500000}
                  placeholder="e.g., 550"
                  value={words}
                  onChange={(e) => setWords(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Minutes Studied
                </label>
                <input
                  type="number"
                  required
                  autoFocus
                  min={1}
                  max={1440}
                  placeholder="e.g., 45"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>

          {mode === 'writing' && (
            <div className="flex flex-wrap gap-1.5">
              {[250, 500, 750, 1000, 1500].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setWords(String(preset))}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  +{preset}
                </button>
              ))}
            </div>
          )}

          {mode === 'learning' && (
            <div className="flex flex-wrap gap-1.5">
              {[15, 30, 45, 60, 90].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMinutes(String(preset))}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  {preset}m
                </button>
              ))}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Project
            </label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="">
                {mode === 'writing'
                  ? 'General writing (no specific project)'
                  : 'General study (no specific project)'}
              </option>
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          {mode === 'writing' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Minutes Spent (optional)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                placeholder="e.g., 40"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {mode === 'writing'
                ? 'Session Note (optional)'
                : 'What I Learned (optional)'}
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                mode === 'writing'
                  ? 'Scene or section drafted...'
                  : 'Key concept, takeaway, or question...'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving
                ? 'Saving...'
                : mode === 'writing'
                ? 'Save Words'
                : 'Save Study Log'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
