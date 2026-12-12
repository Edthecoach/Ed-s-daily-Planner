import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ExternalLink,
  Flame,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { Area, UserSettings } from '../types/planner';
import {
  BIBLE_APP_LABELS,
  BIBLE_BOOKS,
  DevotionLog,
  DevotionPlanMode,
  DevotionReadingPlan,
} from './types';
import {
  buildBiblePassageUrl,
  calculateDevotionStreak,
  formatShortDateYmd,
  generateReadingPlanEntries,
  getTodaysReadingPlanState,
} from './churchStats';
import {
  createDevotionLog,
  createDevotionPlan,
  deleteDevotionLog,
  deleteDevotionPlan,
  setActiveDevotionPlan,
  updateDevotionLog,
} from './churchRepository';

interface ChurchDevotionsTabProps {
  uid: string;
  area: Area;
  devotionLogs: DevotionLog[];
  devotionPlans: DevotionReadingPlan[];
  settings: UserSettings;
  todayYmd: string;
  onOpenSettings: () => void;
}

export const ChurchDevotionsTab: React.FC<ChurchDevotionsTabProps> = ({
  uid,
  area,
  devotionLogs,
  devotionPlans,
  settings,
  todayYmd,
  onOpenSettings,
}) => {
  const [todayNote, setTodayNote] = useState('');
  const [savingToday, setSavingToday] = useState(false);

  // Freeform log modal / edit modal
  const [showLogModal, setShowLogModal] = useState(false);
  const [editingLog, setEditingLog] = useState<DevotionLog | null>(null);
  const [logDate, setLogDate] = useState(todayYmd);
  const [logPassage, setLogPassage] = useState('');
  const [logNotes, setLogNotes] = useState('');
  const [savingLog, setSavingLog] = useState(false);

  // Reading plan builder modal
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [planTitle, setPlanTitle] = useState('');
  const [planMode, setPlanMode] = useState<DevotionPlanMode>('book');
  const [planStartDate, setPlanStartDate] = useState(todayYmd);
  const [planBook, setPlanBook] = useState('John');
  const [planChaptersPerDay, setPlanChaptersPerDay] = useState(1);
  const [planCustomText, setPlanCustomText] = useState('');
  const [planSkipWeekends, setPlanSkipWeekends] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);

  const areaLogs = useMemo(
    () => devotionLogs.filter((l) => l.areaId === area.id),
    [devotionLogs, area.id]
  );

  const areaPlans = useMemo(
    () => devotionPlans.filter((p) => p.areaId === area.id && !p.archived),
    [devotionPlans, area.id]
  );

  const activePlan = useMemo(
    () => areaPlans.find((p) => p.active) || areaPlans[0] || null,
    [areaPlans]
  );

  const planState = useMemo(
    () =>
      activePlan ? getTodaysReadingPlanState(activePlan, areaLogs, todayYmd) : null,
    [activePlan, areaLogs, todayYmd]
  );

  const streak = useMemo(
    () =>
      calculateDevotionStreak(
        areaLogs,
        todayYmd,
        settings.churchDevotionGraceDays
      ),
    [areaLogs, todayYmd, settings.churchDevotionGraceDays]
  );

  const previewEntries = useMemo(() => {
    if (!showPlanModal) return [];
    const customPassages = planCustomText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    return generateReadingPlanEntries({
      mode: planMode,
      startDate: planStartDate,
      bookName: planBook,
      chaptersPerDay: planChaptersPerDay,
      customPassages,
      skipWeekends: planSkipWeekends,
    });
  }, [
    showPlanModal,
    planMode,
    planStartDate,
    planBook,
    planChaptersPerDay,
    planCustomText,
    planSkipWeekends,
  ]);

  const bibleAppLabel = BIBLE_APP_LABELS[settings.churchBibleApp];

  const handleMarkTodayPlanDone = async () => {
    if (!planState?.todayEntry || savingToday) return;
    setSavingToday(true);
    try {
      await createDevotionLog(uid, {
        areaId: area.id,
        date: todayYmd,
        passageRead: planState.todayEntry.passage,
        notes: todayNote,
        completed: true,
        planId: planState.plan.id,
        planDayIndex: planState.todayEntry.dayIndex,
      });
      setTodayNote('');
    } finally {
      setSavingToday(false);
    }
  };

  const handleCatchUpEntry = async () => {
    if (!planState?.nextCatchUpEntry || savingToday) return;
    setSavingToday(true);
    try {
      await createDevotionLog(uid, {
        areaId: area.id,
        date: todayYmd,
        passageRead: planState.nextCatchUpEntry.passage,
        notes: '',
        completed: true,
        planId: planState.plan.id,
        planDayIndex: planState.nextCatchUpEntry.dayIndex,
      });
    } finally {
      setSavingToday(false);
    }
  };

  const openNewLogModal = () => {
    setEditingLog(null);
    setLogDate(todayYmd);
    setLogPassage('');
    setLogNotes('');
    setShowLogModal(true);
  };

  const openEditLogModal = (log: DevotionLog) => {
    setEditingLog(log);
    setLogDate(log.date);
    setLogPassage(log.passageRead);
    setLogNotes(log.notes);
    setShowLogModal(true);
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logPassage.trim() || savingLog) return;
    setSavingLog(true);
    try {
      if (editingLog) {
        await updateDevotionLog(editingLog.id, {
          date: logDate || todayYmd,
          passageRead: logPassage.trim(),
          notes: logNotes,
        });
      } else {
        await createDevotionLog(uid, {
          areaId: area.id,
          date: logDate || todayYmd,
          passageRead: logPassage.trim(),
          notes: logNotes,
          completed: true,
        });
      }
      setShowLogModal(false);
    } finally {
      setSavingLog(false);
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewEntries.length === 0 || savingPlan) return;
    setSavingPlan(true);
    try {
      const title =
        planTitle.trim() ||
        (planMode === 'book'
          ? `${planBook} (${planChaptersPerDay} ch/day)`
          : 'Custom reading plan');
      await createDevotionPlan(uid, areaPlans, {
        areaId: area.id,
        title,
        mode: planMode,
        startDate: planStartDate,
        bookName: planMode === 'book' ? planBook : '',
        chaptersPerDay: planChaptersPerDay,
        skipWeekends: planSkipWeekends,
        entries: previewEntries,
        setActive: true,
      });
      setPlanTitle('');
      setPlanCustomText('');
      setShowPlanModal(false);
    } finally {
      setSavingPlan(false);
    }
  };

  const todayUrl = planState?.todayEntry
    ? buildBiblePassageUrl(
        planState.todayEntry.passage,
        settings.churchBibleApp,
        settings.churchBibleCustomUrlTemplate
      )
    : null;

  const catchUpUrl = planState?.nextCatchUpEntry
    ? buildBiblePassageUrl(
        planState.nextCatchUpEntry.passage,
        settings.churchBibleApp,
        settings.churchBibleCustomUrlTemplate
      )
    : null;

  return (
    <div className="space-y-5">
      {/* Streak & Consistency Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-white dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            Current streak
          </div>
          <div className="text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {streak.currentStreak} day{streak.currentStreak === 1 ? '' : 's'}
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            {settings.churchDevotionGraceDays === 0
              ? 'Strict (0 grace days)'
              : `${settings.churchDevotionGraceDays} grace day${settings.churchDevotionGraceDays === 1 ? '' : 's'} allowed`}
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-white dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Last 7 days
          </div>
          <div className="text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {streak.daysReadLast7} / 7
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            {streak.readToday ? 'Completed today' : 'Open for today'}
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-white dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Last 30 days
          </div>
          <div className="text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {streak.daysReadLast30} / 30
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            Longest: {streak.longestStreak} day{streak.longestStreak === 1 ? '' : 's'}
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-white dark:bg-slate-900 flex flex-col justify-between">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Bible link target
          </div>
          <div className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate mt-1">
            {bibleAppLabel}
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline mt-1 text-left"
          >
            <Settings className="w-3 h-3" />
            Change in Settings
          </button>
        </div>
      </div>

      {/* Today's Reading Card */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Today&apos;s reading · {formatShortDateYmd(todayYmd)}
            </div>
            {planState ? (
              <div className="mt-1">
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {planState.plan.title} · {planState.completedCount}/
                  {planState.totalCount} complete ({planState.percentComplete}%)
                </div>
                <div className="w-48 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-1.5">
                  <div
                    className="h-full bg-indigo-600 dark:bg-indigo-400 transition-all"
                    style={{ width: `${planState.percentComplete}%` }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                No active reading plan yet. Start a book plan, paste a custom passage list, or log freeform reading.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPlanModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Calendar className="w-3.5 h-3.5" />
              New reading plan
            </button>
            <button
              type="button"
              onClick={openNewLogModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              Log reading
            </button>
          </div>
        </div>

        {planState && planState.todayEntry ? (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <div>
                  <div className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {planState.todayEntry.passage}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Day {planState.todayEntry.dayIndex} of {planState.totalCount}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {todayUrl && (
                  <a
                    href={todayUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Open in {bibleAppLabel}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}

                {planState.todayCompleted ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Done today
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={savingToday}
                    onClick={handleMarkTodayPlanDone}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {savingToday ? 'Saving...' : 'Done'}
                  </button>
                )}
              </div>
            </div>

            {!planState.todayCompleted && (
              <textarea
                rows={2}
                placeholder="Optional personal reflection or takeaway from today's passage..."
                value={todayNote}
                onChange={(e) => setTodayNote(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
            )}
          </div>
        ) : planState ? (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/50 dark:bg-slate-950/40 text-xs text-slate-600 dark:text-slate-300">
            {planState.isFinished
              ? `You finished "${planState.plan.title}". Start a new reading plan whenever you're ready.`
              : `No passage scheduled specifically for ${formatShortDateYmd(todayYmd)} in "${planState.plan.title}".`}
          </div>
        ) : null}

        {/* Non-piling optional Catch Up bar */}
        {planState && planState.nextCatchUpEntry && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/30 text-xs">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <RotateCcw className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Optional catch-up:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {planState.nextCatchUpEntry.passage}
                </strong>
                {planState.missedEntries.length > 1
                  ? ` (${planState.missedEntries.length} earlier reading days unread)`
                  : ' (1 earlier reading day unread)'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {catchUpUrl && (
                <a
                  href={catchUpUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                >
                  Read
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <button
                type="button"
                disabled={savingToday}
                onClick={handleCatchUpEntry}
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Catch up
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Saved Reading Plans */}
      {areaPlans.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Reading plans ({areaPlans.length})
          </h3>
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
            {areaPlans.map((plan) => {
              const st = getTodaysReadingPlanState(plan, areaLogs, todayYmd);
              return (
                <div
                  key={plan.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {plan.title}
                      </span>
                      {plan.active && (
                        <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Started {formatShortDateYmd(plan.startDate)} · {st.completedCount}/
                      {st.totalCount} passages ({st.percentComplete}%)
                      {plan.skipWeekends ? ' · Weekdays only' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!plan.active && (
                      <button
                        type="button"
                        onClick={() => setActiveDevotionPlan(plan.id, areaPlans)}
                        className="px-2.5 py-1 rounded text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Set active
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteDevotionPlan(plan.id)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      title="Delete reading plan"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Personal Devotion Journal / Reading History */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Reading history &amp; personal notes ({areaLogs.length})
          </h3>
        </div>

        {areaLogs.length === 0 ? (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 bg-white dark:bg-slate-900 text-center text-xs text-slate-500 dark:text-slate-400">
            Your logged passage references and personal notes will appear here.
          </div>
        ) : (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
            {areaLogs.slice(0, 60).map((log) => {
              const link = buildBiblePassageUrl(
                log.passageRead,
                settings.churchBibleApp,
                settings.churchBibleCustomUrlTemplate
              );
              return (
                <div
                  key={log.id}
                  className="px-4 py-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatShortDateYmd(log.date)}
                      </span>
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {log.passageRead}
                      </span>
                      {link && (
                        <a
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          Open
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    {log.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                        {log.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditLogModal(log)}
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      title="Edit entry"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteDevotionLog(log.id)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      title="Delete entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal: Log / Edit Devotion Entry */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveLog}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingLog ? 'Edit devotion log' : 'Log reading & personal notes'}
              </h3>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Passage reference
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Psalm 23, Romans 8:1-17"
                  value={logPassage}
                  onChange={(e) => setLogPassage(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Personal notes
              </label>
              <textarea
                rows={4}
                placeholder="What stood out to you, prayers, or applications..."
                value={logNotes}
                onChange={(e) => setLogNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="px-3.5 py-2 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!logPassage.trim() || savingLog}
                className="px-4 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
              >
                {savingLog ? 'Saving...' : editingLog ? 'Save changes' : 'Save entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create Reading Plan */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePlan}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Create reading plan
              </h3>
              <button
                type="button"
                onClick={() => setShowPlanModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPlanMode('book')}
                className={`flex-1 py-2 rounded-md text-xs font-medium border ${
                  planMode === 'book'
                    ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Book of the Bible
              </button>
              <button
                type="button"
                onClick={() => setPlanMode('custom')}
                className={`flex-1 py-2 rounded-md text-xs font-medium border ${
                  planMode === 'custom'
                    ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Custom passage list
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Plan title (optional)
                </label>
                <input
                  type="text"
                  placeholder={
                    planMode === 'book'
                      ? `${planBook} (${planChaptersPerDay} ch/day)`
                      : 'e.g., Lent Reading Plan'
                  }
                  value={planTitle}
                  onChange={(e) => setPlanTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Start date
                </label>
                <input
                  type="date"
                  required
                  value={planStartDate}
                  onChange={(e) => setPlanStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {planMode === 'book' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Book
                  </label>
                  <select
                    value={planBook}
                    onChange={(e) => setPlanBook(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {BIBLE_BOOKS.map((b) => (
                      <option key={b.name} value={b.name}>
                        {b.name} ({b.chapters} ch)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Chapters per day
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={planChaptersPerDay}
                    onChange={(e) =>
                      setPlanChaptersPerDay(
                        Math.max(1, Math.min(20, Number(e.target.value) || 1))
                      )
                    }
                    className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Passage references (one per day, one per line)
                </label>
                <textarea
                  rows={6}
                  placeholder={'Psalm 1\nPsalm 23\nRomans 8:1-17\nPhilippians 4:4-9'}
                  value={planCustomText}
                  onChange={(e) => setPlanCustomText(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={planSkipWeekends}
                onChange={(e) => setPlanSkipWeekends(e.target.checked)}
                className="rounded border-slate-300"
              />
              Skip weekends (Monday through Friday only)
            </label>

            {previewEntries.length > 0 && (
              <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs text-slate-600 dark:text-slate-300 space-y-1 tabular-nums">
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  Preview: {previewEntries.length} reading day
                  {previewEntries.length === 1 ? '' : 's'} (
                  {formatShortDateYmd(previewEntries[0].date)} to{' '}
                  {formatShortDateYmd(previewEntries[previewEntries.length - 1].date)})
                </div>
                <div className="text-[11px] text-slate-500">
                  First 3:{' '}
                  {previewEntries
                    .slice(0, 3)
                    .map((e) => `${formatShortDateYmd(e.date)}: ${e.passage}`)
                    .join(' · ')}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPlanModal(false)}
                className="px-3.5 py-2 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={previewEntries.length === 0 || savingPlan}
                className="px-4 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
              >
                {savingPlan ? 'Creating...' : 'Start reading plan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
