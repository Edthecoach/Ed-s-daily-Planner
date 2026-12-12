import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ChevronRight,
  Layers,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Area, Task, UserSettings } from '../types/planner';
import {
  ChurchSeries,
  ChurchSeriesWeek,
  PREPARATION_STATUS_LABELS,
  PREPARATION_STATUS_ORDER,
  PREPARATION_TYPE_LABELS,
  Preparation,
  PreparationStatus,
  PreparationType,
} from './types';
import {
  addDaysYmd,
  formatShortDateYmd,
  getPrepChecklistProgress,
  searchPreparations,
} from './churchStats';
import {
  createChurchSeries,
  createPreparation,
  deleteChurchSeries,
  updateChurchSeries,
} from './churchRepository';
import { ChurchPrepDetail } from './ChurchPrepDetail';

interface ChurchPrepTabProps {
  uid: string;
  area: Area;
  preparations: Preparation[];
  seriesList: ChurchSeries[];
  allTasks: Task[];
  settings: UserSettings;
  todayYmd: string;
  onToggleTask: (task: Task) => void;
}

type PrepSubView = 'pipeline' | 'calendar' | 'series';

export const ChurchPrepTab: React.FC<ChurchPrepTabProps> = ({
  uid,
  area,
  preparations,
  seriesList,
  allTasks,
  settings,
  todayYmd,
  onToggleTask,
}) => {
  const [subView, setSubView] = useState<PrepSubView>('pipeline');
  const [searchQuery, setSearchQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [selectedPrepId, setSelectedPrepId] = useState<string | null>(null);

  // Create Preparation Modal
  const [showNewPrepModal, setShowNewPrepModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<PreparationType>('sermon');
  const [newDate, setNewDate] = useState('');
  const [newAudience, setNewAudience] = useState('');
  const [newPassages, setNewPassages] = useState('');
  const [newTheme, setNewTheme] = useState('');
  const [newSeriesId, setNewSeriesId] = useState('');
  const [newTargetMinutes, setNewTargetMinutes] = useState('');
  const [createChecklist, setCreateChecklist] = useState(true);
  const [scheduleBackward, setScheduleBackward] = useState(true);
  const [creatingPrep, setCreatingPrep] = useState(false);

  // Create Series Modal
  const [showNewSeriesModal, setShowNewSeriesModal] = useState(false);
  const [seriesTitle, setSeriesTitle] = useState('');
  const [seriesDesc, setSeriesDesc] = useState('');
  const [seriesStartDate, setSeriesStartDate] = useState(todayYmd);
  const [seriesWeekCount, setSeriesWeekCount] = useState('4');
  const [creatingSeries, setCreatingSeries] = useState(false);

  const areaPreps = useMemo(
    () => preparations.filter((p) => p.areaId === area.id),
    [preparations, area.id]
  );

  const areaSeries = useMemo(
    () => seriesList.filter((s) => s.areaId === area.id),
    [seriesList, area.id]
  );

  const selectedPrep = useMemo(
    () => areaPreps.find((p) => p.id === selectedPrepId) || null,
    [areaPreps, selectedPrepId]
  );

  const filteredPreps = useMemo(() => {
    const base = showArchived ? areaPreps : areaPreps.filter((p) => !p.archived);
    return searchPreparations(base, searchQuery);
  }, [areaPreps, showArchived, searchQuery]);

  const seriesNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of areaSeries) map.set(s.id, s.title);
    return map;
  }, [areaSeries]);

  const upcomingPreps = useMemo(() => {
    return filteredPreps
      .filter((p) => p.dateDelivered && p.dateDelivered >= todayYmd)
      .sort((a, b) =>
        (a.dateDelivered || '').localeCompare(b.dateDelivered || '')
      );
  }, [filteredPreps, todayYmd]);

  const pastDeliveredPreps = useMemo(() => {
    return filteredPreps
      .filter(
        (p) =>
          p.status === 'delivered' ||
          (p.dateDelivered && p.dateDelivered < todayYmd)
      )
      .sort((a, b) =>
        (b.dateDelivered || '').localeCompare(a.dateDelivered || '')
      );
  }, [filteredPreps, todayYmd]);

  if (selectedPrep) {
    return (
      <ChurchPrepDetail
        uid={uid}
        prep={selectedPrep}
        seriesList={areaSeries}
        allTasks={allTasks}
        settings={settings}
        todayYmd={todayYmd}
        onBack={() => setSelectedPrepId(null)}
        onToggleTask={onToggleTask}
      />
    );
  }

  const handleCreatePrep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || creatingPrep) return;
    setCreatingPrep(true);
    try {
      const targetNum = Number(newTargetMinutes);
      const id = await createPreparation(uid, {
        areaId: area.id,
        title: newTitle.trim(),
        type: newType,
        dateDelivered: newDate || null,
        audience: newAudience,
        scripturePassages: newPassages,
        theme: newTheme,
        status: 'idea',
        seriesId: newSeriesId || null,
        targetMinutes:
          Number.isFinite(targetNum) && targetNum >= 1 ? targetNum : null,
        createDefaultChecklist: createChecklist,
        scheduleBackward: createChecklist && scheduleBackward && Boolean(newDate),
        todayYmd,
      });
      setShowNewPrepModal(false);
      setNewTitle('');
      setNewDate('');
      setNewAudience('');
      setNewPassages('');
      setNewTheme('');
      setNewSeriesId('');
      setNewTargetMinutes('');
      setSelectedPrepId(id);
    } finally {
      setCreatingPrep(false);
    }
  };

  const handleCreateSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seriesTitle.trim() || creatingSeries) return;
    setCreatingSeries(true);
    try {
      const weeksNum = Math.max(
        1,
        Math.min(26, Math.floor(Number(seriesWeekCount) || 4))
      );
      const plannedWeeks: ChurchSeriesWeek[] = Array.from(
        { length: weeksNum },
        (_, idx) => ({
          id: `wk_${Date.now().toString(36)}_${idx + 1}`,
          weekNumber: idx + 1,
          date: seriesStartDate
            ? addDaysYmd(seriesStartDate, idx * 7)
            : null,
          title: `Week ${idx + 1}`,
          passage: '',
          preparationId: null,
        })
      );
      await createChurchSeries(uid, {
        areaId: area.id,
        title: seriesTitle.trim(),
        description: seriesDesc,
        startDate: seriesStartDate || null,
        plannedWeeks,
      });
      setShowNewSeriesModal(false);
      setSeriesTitle('');
      setSeriesDesc('');
      setSeriesWeekCount('4');
    } finally {
      setCreatingSeries(false);
    }
  };

  const handleCreatePrepFromSeriesWeek = async (
    series: ChurchSeries,
    week: ChurchSeriesWeek
  ) => {
    const prepId = await createPreparation(uid, {
      areaId: area.id,
      title: week.title || `${series.title} — Week ${week.weekNumber}`,
      type: 'sermon',
      dateDelivered: week.date,
      scripturePassages: week.passage,
      seriesId: series.id,
      seriesWeek: week.weekNumber,
      createDefaultChecklist: true,
      scheduleBackward: Boolean(week.date),
      todayYmd,
    });
    const nextWeeks = series.plannedWeeks.map((w) =>
      w.id === week.id ? { ...w, preparationId: prepId } : w
    );
    await updateChurchSeries(series.id, { plannedWeeks: nextWeeks });
    setSelectedPrepId(prepId);
  };

  const renderPrepCard = (prep: Preparation) => {
    const progress = getPrepChecklistProgress(prep, allTasks);
    const seriesName = prep.seriesId ? seriesNameById.get(prep.seriesId) : null;
    return (
      <button
        key={prep.id}
        type="button"
        onClick={() => setSelectedPrepId(prep.id)}
        className="w-full text-left rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {prep.title}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {PREPARATION_TYPE_LABELS[prep.type]}
              {prep.dateDelivered ? ` · ${formatShortDateYmd(prep.dateDelivered)}` : ''}
              {prep.scripturePassages ? ` · ${prep.scripturePassages}` : ''}
              {seriesName ? ` · ${seriesName}` : ''}
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
        </div>

        {progress.total > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                {progress.nextStepTitle
                  ? `Next: ${progress.nextStepTitle}`
                  : 'Checklist complete'}
              </span>
              <span>
                {progress.completed}/{progress.total}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-amber-500"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 self-start">
          {(
            [
              { id: 'pipeline', label: 'Pipeline', icon: BookOpen },
              { id: 'calendar', label: 'Upcoming & History', icon: Calendar },
              { id: 'series', label: 'Series', icon: Layers },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubView(item.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {subView === 'series' ? (
            <button
              type="button"
              onClick={() => setShowNewSeriesModal(true)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              New series
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowNewPrepModal(true)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              New preparation
            </button>
          )}
        </div>
      </div>

      {/* Search across past & active preparations */}
      {subView !== 'series' && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by scripture passage, title, theme, or notes..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            Show archived
          </label>
        </div>
      )}

      {/* Pipeline View */}
      {subView === 'pipeline' && (
        <div className="space-y-5">
          {filteredPreps.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {searchQuery
                  ? 'No preparations match your search.'
                  : 'No sermons, lessons, or talks yet.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create a preparation with a backward-scheduled 7-step checklist and structured study outline.
              </p>
            </div>
          ) : (
            PREPARATION_STATUS_ORDER.map((statusKey: PreparationStatus) => {
              const items = filteredPreps.filter((p) => p.status === statusKey);
              if (items.length === 0) return null;
              return (
                <div key={statusKey} className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {PREPARATION_STATUS_LABELS[statusKey]}
                    </h3>
                    <span className="text-xs text-slate-400 tabular-nums">
                      {items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {items.map(renderPrepCard)}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Calendar / Upcoming & Delivery History View */}
      {subView === 'calendar' && (
        <div className="space-y-6">
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
              Upcoming dates ({upcomingPreps.length})
            </h3>
            {upcomingPreps.length === 0 ? (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 text-xs text-slate-500 dark:text-slate-400">
                No upcoming delivery dates scheduled.
              </div>
            ) : (
              <div className="space-y-2.5">
                {upcomingPreps.map(renderPrepCard)}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
              Delivery history ({pastDeliveredPreps.length})
            </h3>
            {pastDeliveredPreps.length === 0 ? (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 text-xs text-slate-500 dark:text-slate-400">
                Delivered sermons, lessons, and talks will appear here with your reflections and reuse notes.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pastDeliveredPreps.map((prep) => (
                  <button
                    key={prep.id}
                    type="button"
                    onClick={() => setSelectedPrepId(prep.id)}
                    className="w-full text-left rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {prep.title}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {prep.dateDelivered
                          ? formatShortDateYmd(prep.dateDelivered)
                          : 'Delivered'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {PREPARATION_TYPE_LABELS[prep.type]}
                      {prep.scripturePassages ? ` · ${prep.scripturePassages}` : ''}
                      {prep.reuseDecision === 'use_again'
                        ? ' · Use again'
                        : prep.reuseDecision === 'revise'
                        ? ' · Revise before reusing'
                        : ''}
                    </div>
                    {prep.deliveryReflections && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {prep.deliveryReflections}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Series View */}
      {subView === 'series' && (
        <div className="space-y-4">
          {areaSeries.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No teaching or sermon series yet.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Group multi-week lessons or sermons under a shared title with planned weekly dates and passages.
              </p>
            </div>
          ) : (
            areaSeries.map((series) => {
              const linkedPreps = areaPreps.filter((p) => p.seriesId === series.id);
              return (
                <div
                  key={series.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {series.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {series.plannedWeeks.length} planned weeks
                        {series.startDate
                          ? ` · Starts ${formatShortDateYmd(series.startDate)}`
                          : ''}
                        {linkedPreps.length > 0
                          ? ` · ${linkedPreps.length} linked prep${linkedPreps.length === 1 ? '' : 's'}`
                          : ''}
                      </p>
                      {series.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">
                          {series.description}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteChurchSeries(series.id)}
                      aria-label={`Delete ${series.title}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                    {series.plannedWeeks.map((week) => {
                      const matchedPrep = week.preparationId
                        ? areaPreps.find((p) => p.id === week.preparationId)
                        : null;
                      return (
                        <div
                          key={week.id}
                          className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                            <span className="text-xs font-semibold text-slate-400 tabular-nums w-14 shrink-0">
                              Wk {week.weekNumber}
                            </span>
                            <input
                              type="date"
                              value={week.date || ''}
                              onChange={(e) => {
                                const nextWeeks = series.plannedWeeks.map((w) =>
                                  w.id === week.id
                                    ? { ...w, date: e.target.value || null }
                                    : w
                                );
                                void updateChurchSeries(series.id, {
                                  plannedWeeks: nextWeeks,
                                });
                              }}
                              className="min-h-[32px] px-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 tabular-nums"
                            />
                            <input
                              type="text"
                              defaultValue={week.title}
                              onBlur={(e) => {
                                if (e.target.value !== week.title) {
                                  const nextWeeks = series.plannedWeeks.map((w) =>
                                    w.id === week.id
                                      ? { ...w, title: e.target.value }
                                      : w
                                  );
                                  void updateChurchSeries(series.id, {
                                    plannedWeeks: nextWeeks,
                                  });
                                }
                              }}
                              placeholder="Topic title"
                              className="min-h-[32px] px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 flex-1 min-w-[140px]"
                            />
                            <input
                              type="text"
                              defaultValue={week.passage}
                              onBlur={(e) => {
                                if (e.target.value !== week.passage) {
                                  const nextWeeks = series.plannedWeeks.map((w) =>
                                    w.id === week.id
                                      ? { ...w, passage: e.target.value }
                                      : w
                                  );
                                  void updateChurchSeries(series.id, {
                                    plannedWeeks: nextWeeks,
                                  });
                                }
                              }}
                              placeholder="Passage"
                              className="min-h-[32px] px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 w-36"
                            />
                          </div>

                          <div className="shrink-0">
                            {matchedPrep ? (
                              <button
                                type="button"
                                onClick={() => setSelectedPrepId(matchedPrep.id)}
                                className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                Open ({PREPARATION_STATUS_LABELS[matchedPrep.status]})
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCreatePrepFromSeriesWeek(series, week)
                                }
                                className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                Start prep
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* New Preparation Modal */}
      {showNewPrepModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                New preparation
              </h2>
              <button
                type="button"
                onClick={() => setShowNewPrepModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePrep} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Life in the Spirit"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Type
                  </label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as PreparationType)}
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
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Delivery date
                  </label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Scripture passage(s)
                  </label>
                  <input
                    type="text"
                    value={newPassages}
                    onChange={(e) => setNewPassages(e.target.value)}
                    placeholder="Romans 8:1-17"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Audience / group
                  </label>
                  <input
                    type="text"
                    value={newAudience}
                    onChange={(e) => setNewAudience(e.target.value)}
                    placeholder="Sunday morning"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Series (optional)
                  </label>
                  <select
                    value={newSeriesId}
                    onChange={(e) => setNewSeriesId(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">None</option>
                    {areaSeries
                      .filter((s) => !s.archived)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Target length (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={newTargetMinutes}
                    onChange={(e) => setNewTargetMinutes(e.target.value)}
                    placeholder="30"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Theme
                </label>
                <input
                  type="text"
                  value={newTheme}
                  onChange={(e) => setNewTheme(e.target.value)}
                  placeholder="Optional central theme"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createChecklist}
                    onChange={(e) => setCreateChecklist(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700"
                  />
                  Create default 7-step prep checklist (subtasks)
                </label>
                {createChecklist && (
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pl-5">
                    <input
                      type="checkbox"
                      checked={scheduleBackward}
                      disabled={!newDate}
                      onChange={(e) => setScheduleBackward(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-700"
                    />
                    Schedule backward from delivery date (e.g., draft -5d, final review -1d)
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewPrepModal(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newTitle.trim() || creatingPrep}
                  className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
                >
                  {creatingPrep ? 'Creating...' : 'Create preparation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Series Modal */}
      {showNewSeriesModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                New series
              </h2>
              <button
                type="button"
                onClick={() => setShowNewSeriesModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSeries} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Series title
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={seriesTitle}
                  onChange={(e) => setSeriesTitle(e.target.value)}
                  placeholder="e.g. Walking Through Philippians"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Start date
                  </label>
                  <input
                    type="date"
                    value={seriesStartDate}
                    onChange={(e) => setSeriesStartDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Planned weeks
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={26}
                    value={seriesWeekCount}
                    onChange={(e) => setSeriesWeekCount(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  value={seriesDesc}
                  onChange={(e) => setSeriesDesc(e.target.value)}
                  placeholder="Overview or series goal..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewSeriesModal(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!seriesTitle.trim() || creatingSeries}
                  className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
                >
                  {creatingSeries ? 'Creating...' : 'Create series'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
