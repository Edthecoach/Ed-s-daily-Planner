import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  GripVertical,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Square,
  Trash2,
} from 'lucide-react';
import { Task, UserSettings } from '../types/planner';
import {
  ChurchSeries,
  PREPARATION_STATUS_LABELS,
  PREPARATION_STATUS_ORDER,
  PREPARATION_TYPE_LABELS,
  Preparation,
  PreparationReuseDecision,
  PreparationStatus,
  PreparationType,
  PrepOutlineItem,
} from './types';
import {
  buildBiblePassageUrl,
  formatDurationMmSs,
  formatShortDateYmd,
  getPrepChecklistProgress,
} from './churchStats';
import {
  createPrepChecklistForExisting,
  deletePreparation,
  reschedulePrepChecklistBackward,
  updatePreparation,
} from './churchRepository';
import { createTask } from '../services/plannerRepository';

interface ChurchPrepDetailProps {
  uid: string;
  prep: Preparation;
  seriesList: ChurchSeries[];
  allTasks: Task[];
  settings: UserSettings;
  todayYmd: string;
  onBack: () => void;
  onToggleTask: (task: Task) => void;
}

export const ChurchPrepDetail: React.FC<ChurchPrepDetailProps> = ({
  uid,
  prep,
  seriesList,
  allTasks,
  settings,
  todayYmd,
  onBack,
  onToggleTask,
}) => {
  const [title, setTitle] = useState(prep.title);
  const [type, setType] = useState<PreparationType>(prep.type);
  const [status, setStatus] = useState<PreparationStatus>(prep.status);
  const [dateDelivered, setDateDelivered] = useState(prep.dateDelivered || '');
  const [audience, setAudience] = useState(prep.audience);
  const [scripturePassages, setScripturePassages] = useState(prep.scripturePassages);
  const [theme, setTheme] = useState(prep.theme);
  const [seriesId, setSeriesId] = useState(prep.seriesId || '');
  const [targetMinutes, setTargetMinutes] = useState(
    prep.targetMinutes ? String(prep.targetMinutes) : ''
  );

  // Structured sections
  const [passageContext, setPassageContext] = useState(prep.passageContext);
  const [keyPoints, setKeyPoints] = useState(prep.keyPoints);
  const [outlineItems, setOutlineItems] = useState<PrepOutlineItem[]>(
    prep.outlineItems
  );
  const [newOutlineText, setNewOutlineText] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [illustrations, setIllustrations] = useState(prep.illustrations);
  const [application, setApplication] = useState(prep.application);
  const [closing, setClosing] = useState(prep.closing);
  const [resources, setResources] = useState(prep.resources);
  const [notes, setNotes] = useState(prep.notes);

  // Delivery history
  const [deliveryReflections, setDeliveryReflections] = useState(
    prep.deliveryReflections
  );
  const [deliveryFeedback, setDeliveryFeedback] = useState(prep.deliveryFeedback);
  const [reuseDecision, setReuseDecision] = useState<PreparationReuseDecision>(
    prep.reuseDecision
  );
  const [reuseNotes, setReuseNotes] = useState(prep.reuseNotes);

  // Rehearsal timer
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Checklist subtask quick add
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [busyChecklist, setBusyChecklist] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Keep local state synchronized if switching prep
  useEffect(() => {
    setTitle(prep.title);
    setType(prep.type);
    setStatus(prep.status);
    setDateDelivered(prep.dateDelivered || '');
    setAudience(prep.audience);
    setScripturePassages(prep.scripturePassages);
    setTheme(prep.theme);
    setSeriesId(prep.seriesId || '');
    setTargetMinutes(prep.targetMinutes ? String(prep.targetMinutes) : '');
    setPassageContext(prep.passageContext);
    setKeyPoints(prep.keyPoints);
    setOutlineItems(prep.outlineItems);
    setIllustrations(prep.illustrations);
    setApplication(prep.application);
    setClosing(prep.closing);
    setResources(prep.resources);
    setNotes(prep.notes);
    setDeliveryReflections(prep.deliveryReflections);
    setDeliveryFeedback(prep.deliveryFeedback);
    setReuseDecision(prep.reuseDecision);
    setReuseNotes(prep.reuseNotes);
    setTimerRunning(false);
    setElapsedSeconds(0);
    setConfirmDelete(false);
  }, [prep.id]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const checklist = useMemo(
    () => getPrepChecklistProgress(prep, allTasks),
    [prep, allTasks]
  );

  const bibleUrl = useMemo(
    () =>
      buildBiblePassageUrl(
        scripturePassages,
        settings.churchBibleApp,
        settings.churchBibleCustomUrlTemplate
      ),
    [
      scripturePassages,
      settings.churchBibleApp,
      settings.churchBibleCustomUrlTemplate,
    ]
  );

  const targetSec = useMemo(() => {
    const num = Number(targetMinutes);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 60) : null;
  }, [targetMinutes]);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const parsedTarget = Number(targetMinutes);
      await updatePreparation(prep.id, {
        title: title.trim() || 'Untitled preparation',
        type,
        status,
        dateDelivered: dateDelivered || null,
        audience,
        scripturePassages,
        theme,
        seriesId: seriesId || null,
        targetMinutes:
          Number.isFinite(parsedTarget) && parsedTarget >= 1
            ? Math.min(300, Math.round(parsedTarget))
            : null,
        passageContext,
        keyPoints,
        outlineItems,
        illustrations,
        application,
        closing,
        resources,
        notes,
        deliveryReflections,
        deliveryFeedback,
        reuseDecision,
        reuseNotes,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRehearsal = async () => {
    setTimerRunning(false);
    if (elapsedSeconds <= 0) return;
    await updatePreparation(prep.id, {
      lastRehearsalSeconds: elapsedSeconds,
      rehearsalCount: (prep.rehearsalCount || 0) + 1,
    });
  };

  const handleAddOutlineItem = () => {
    const clean = newOutlineText.trim();
    if (!clean) return;
    const next = [
      ...outlineItems,
      { id: `out_${Date.now().toString(36)}`, text: clean },
    ];
    setOutlineItems(next);
    setNewOutlineText('');
    void updatePreparation(prep.id, { outlineItems: next });
  };

  const handleMoveOutline = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= outlineItems.length ||
      toIdx >= outlineItems.length
    ) {
      return;
    }
    const next = [...outlineItems];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setOutlineItems(next);
    void updatePreparation(prep.id, { outlineItems: next });
  };

  const handleRemoveOutline = (id: string) => {
    const next = outlineItems.filter((item) => item.id !== id);
    setOutlineItems(next);
    void updatePreparation(prep.id, { outlineItems: next });
  };

  const handleCreateChecklist = async (scheduleBackward: boolean) => {
    if (busyChecklist) return;
    setBusyChecklist(true);
    try {
      const updatedPrep = {
        ...prep,
        title: title.trim() || prep.title,
        dateDelivered: dateDelivered || null,
      };
      if (dateDelivered !== (prep.dateDelivered || '')) {
        await updatePreparation(prep.id, {
          dateDelivered: dateDelivered || null,
        });
      }
      await createPrepChecklistForExisting(
        uid,
        updatedPrep,
        scheduleBackward,
        todayYmd
      );
    } finally {
      setBusyChecklist(false);
    }
  };

  const handleRescheduleBackward = async () => {
    if (!dateDelivered || checklist.subtasks.length === 0 || busyChecklist) return;
    setBusyChecklist(true);
    try {
      if (dateDelivered !== (prep.dateDelivered || '')) {
        await updatePreparation(prep.id, { dateDelivered });
      }
      await reschedulePrepChecklistBackward(
        prep,
        checklist.subtasks,
        dateDelivered,
        todayYmd
      );
    } finally {
      setBusyChecklist(false);
    }
  };

  const handleAddCustomSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newSubtaskTitle.trim();
    if (!clean || !prep.linkedTaskId) return;
    setNewSubtaskTitle('');
    await createTask(uid, {
      title: clean,
      areaId: prep.areaId,
      parentId: prep.linkedTaskId,
      dueDate: dateDelivered || null,
      preparationId: prep.id,
    });
  };

  const handleDelete = async () => {
    await deletePreparation(prep.id);
    onBack();
  };

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Prep
        </button>

        <div className="flex items-center gap-2">
          {savedNotice && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              Saved
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save changes'}
          </button>
          <button
            type="button"
            onClick={() =>
              void updatePreparation(prep.id, { archived: !prep.archived })
            }
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {prep.archived ? 'Unarchive' : 'Archive'}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            aria-label="Delete preparation"
            className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {confirmDelete && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-rose-800 dark:text-rose-200">
            Delete <strong>{prep.title}</strong> and its study notes? Linked tasks remain untouched unless deleted in Tasks.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="min-h-[34px] px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Header Metadata Card */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-base font-semibold text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Type
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as PreparationType)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            >
              {Object.entries(PREPARATION_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Pipeline status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as PreparationStatus)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            >
              {PREPARATION_STATUS_ORDER.map((st) => (
                <option key={st} value={st}>
                  {PREPARATION_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Date delivered
            </label>
            <input
              type="date"
              value={dateDelivered}
              onChange={(e) => setDateDelivered(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Audience or group
            </label>
            <input
              type="text"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              placeholder="Sunday morning, Youth group, Men's study..."
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Scripture passage(s)
              </label>
              {bibleUrl && (
                <a
                  href={bibleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                >
                  <BookOpen className="w-3 h-3" />
                  Open passage
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <input
              type="text"
              value={scripturePassages}
              onChange={(e) => setScripturePassages(e.target.value)}
              placeholder="e.g. Romans 8:1-17"
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Theme
            </label>
            <input
              type="text"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              placeholder="Central message or theme"
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Series (optional)
            </label>
            <select
              value={seriesId}
              onChange={(e) => setSeriesId(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="">Standalone (no series)</option>
              {seriesList
                .filter((s) => !s.archived || s.id === seriesId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Target delivery length (minutes)
            </label>
            <input
              type="number"
              min={1}
              max={300}
              value={targetMinutes}
              onChange={(e) => setTargetMinutes(e.target.value)}
              placeholder="e.g. 30"
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* Two-Column Utility Strip: Prep Checklist & Rehearsal Timer */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Prep Checklist (Subtasks) */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Prep checklist
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {checklist.total > 0
                  ? `${checklist.completed} of ${checklist.total} complete (${checklist.percent}%)`
                  : 'Track each step as subtasks in your Church task list.'}
              </p>
            </div>
            {checklist.total > 0 && dateDelivered && (
              <button
                type="button"
                onClick={() => void handleRescheduleBackward()}
                disabled={busyChecklist}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 shrink-0"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                Schedule backward
              </button>
            )}
          </div>

          {checklist.total > 0 && (
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-amber-500 transition-all"
                style={{ width: `${checklist.percent}%` }}
              />
            </div>
          )}

          {checklist.total === 0 ? (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-4 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Add the 7-step template: Read &amp; study, Research, Outline, Draft, Rehearse, Slides/handouts, and Final review.
              </p>
              <div className="flex flex-wrap gap-2">
                {dateDelivered && (
                  <button
                    type="button"
                    disabled={busyChecklist}
                    onClick={() => void handleCreateChecklist(true)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    Create &amp; schedule backward from {formatShortDateYmd(dateDelivered)}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyChecklist}
                  onClick={() => void handleCreateChecklist(false)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                >
                  Create without dates
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {checklist.subtasks.map((sub) => (
                  <div
                    key={sub.id}
                    className="py-2 flex items-center justify-between gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTask(sub)}
                      className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                    >
                      {sub.status === 'done' ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span
                        className={`text-sm truncate ${
                          sub.status === 'done'
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {sub.title}
                      </span>
                    </button>
                    {sub.dueDate && (
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {formatShortDateYmd(sub.dueDate)}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddCustomSubtask} className="flex gap-2 pt-2">
                <input
                  type="text"
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  placeholder="Add checklist step..."
                  className="flex-1 min-h-[36px] px-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={!newSubtaskTitle.trim()}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  Add
                </button>
              </form>
            </div>
          )}
        </section>

        {/* Rehearsal Timer */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Rehearsal timer
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {targetSec
                  ? `Target length: ${Math.round(targetSec / 60)} min`
                  : 'Set a target length above to compare your run-through.'}
                {prep.rehearsalCount > 0
                  ? ` · ${prep.rehearsalCount} saved`
                  : ''}
                {prep.lastRehearsalSeconds !== null
                  ? ` · Last: ${formatDurationMmSs(prep.lastRehearsalSeconds)}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="py-3 text-center rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800">
            <div
              className={`text-3xl font-bold tracking-tight tabular-nums ${
                targetSec && elapsedSeconds > targetSec
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {formatDurationMmSs(elapsedSeconds)}
            </div>
            {targetSec && (
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {elapsedSeconds <= targetSec
                  ? `${formatDurationMmSs(targetSec - elapsedSeconds)} remaining to target`
                  : `${formatDurationMmSs(elapsedSeconds - targetSec)} over target`}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {timerRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  {elapsedSeconds > 0 ? 'Resume' : 'Start rehearsal'}
                </>
              )}
            </button>

            <button
              type="button"
              disabled={elapsedSeconds === 0}
              onClick={() => void handleSaveRehearsal()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              Save run-through
            </button>

            <button
              type="button"
              disabled={elapsedSeconds === 0 && !timerRunning}
              onClick={() => {
                setTimerRunning(false);
                setElapsedSeconds(0);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </section>
      </div>

      {/* Structured Study & Message Sections */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Preparation sections
          </h3>
          <span className="text-xs text-slate-400">
            Click &ldquo;Save changes&rdquo; when finished editing text sections
          </span>
        </div>

        {/* 1. Passage and context */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Passage and context
          </label>
          <textarea
            rows={4}
            value={passageContext}
            onChange={(e) => setPassageContext(e.target.value)}
            placeholder="Historical background, literary context, structure, and personal observations on the text..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
          />
        </div>

        {/* 2. Key points */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Key points
          </label>
          <textarea
            rows={3}
            value={keyPoints}
            onChange={(e) => setKeyPoints(e.target.value)}
            placeholder="Core truths or main takeaways..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
          />
        </div>

        {/* 3. Outline (Drag to reorder) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Outline (drag to reorder)
            </label>
            <span className="text-xs text-slate-400 tabular-nums">
              {outlineItems.length} {outlineItems.length === 1 ? 'section' : 'sections'}
            </span>
          </div>

          {outlineItems.length > 0 && (
            <div className="space-y-1.5">
              {outlineItems.map((item, idx) => (
                <div
                  key={item.id}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex !== null) {
                      handleMoveOutline(dragIndex, idx);
                    }
                    setDragIndex(null);
                  }}
                  onDragEnd={() => setDragIndex(null)}
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2 bg-slate-50 dark:bg-slate-800/70 transition-colors ${
                    dragIndex === idx
                      ? 'border-amber-400 opacity-60'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span
                    className="mt-1.5 text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                    title="Drag to reorder"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <span className="mt-1.5 text-xs font-semibold text-slate-400 tabular-nums w-5 shrink-0">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={item.text}
                    onChange={(e) => {
                      const next = outlineItems.map((o) =>
                        o.id === item.id ? { ...o, text: e.target.value } : o
                      );
                      setOutlineItems(next);
                    }}
                    className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 py-1 focus:outline-none"
                  />
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveOutline(idx, idx - 1)}
                      aria-label="Move outline item up"
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === outlineItems.length - 1}
                      onClick={() => handleMoveOutline(idx, idx + 1)}
                      aria-label="Move outline item down"
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveOutline(item.id)}
                      aria-label="Remove outline item"
                      className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={newOutlineText}
              onChange={(e) => setNewOutlineText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddOutlineItem();
                }
              }}
              placeholder="Add an outline point (press Enter)..."
              className="flex-1 min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleAddOutlineItem}
              disabled={!newOutlineText.trim()}
              className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add point
            </button>
          </div>
        </div>

        {/* 4. Illustrations and stories */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Illustrations and stories
          </label>
          <textarea
            rows={3}
            value={illustrations}
            onChange={(e) => setIllustrations(e.target.value)}
            placeholder="Stories, analogies, or examples..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
          />
        </div>

        {/* 5. Application */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Application
          </label>
          <textarea
            rows={3}
            value={application}
            onChange={(e) => setApplication(e.target.value)}
            placeholder="Practical response and next steps for listeners..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
          />
        </div>

        {/* 6. Closing */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Closing
          </label>
          <textarea
            rows={2}
            value={closing}
            onChange={(e) => setClosing(e.target.value)}
            placeholder="Summary, invitation, or closing prayer focus..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
          />
        </div>

        {/* 7. Resources */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Resources
          </label>
          <textarea
            rows={2}
            value={resources}
            onChange={(e) => setResources(e.target.value)}
            placeholder="Commentaries, books, cross-references, slide deck links..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
          />
        </div>

        {/* General Notes */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            General notes
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Additional thoughts..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
          />
        </div>
      </section>

      {/* Delivery History & Reflections */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Delivery history &amp; reflections
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Capture what resonated, feedback received, and whether to use this again or revise it.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Reflections
            </label>
            <textarea
              rows={3}
              value={deliveryReflections}
              onChange={(e) => setDeliveryReflections(e.target.value)}
              placeholder="How did delivery go? Pacing, clarity, emphasis..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Feedback
            </label>
            <textarea
              rows={3}
              value={deliveryFeedback}
              onChange={(e) => setDeliveryFeedback(e.target.value)}
              placeholder="Questions or encouragement shared afterward..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300 mr-1">
              Future use:
            </span>
            {(
              [
                { value: 'use_again', label: 'Use again' },
                { value: 'revise', label: 'Revise before reusing' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() =>
                  setReuseDecision(reuseDecision === opt.value ? null : opt.value)
                }
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  reuseDecision === opt.value
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={reuseNotes}
            onChange={(e) => setReuseNotes(e.target.value)}
            placeholder="Note on what to keep or revise next time..."
            className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </section>
    </div>
  );
};
