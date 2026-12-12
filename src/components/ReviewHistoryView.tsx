import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Flame,
  History,
  Star,
  TrendingUp,
} from 'lucide-react';
import { WeeklyReview } from '../types/modules';
import { Area, Task } from '../types/planner';
import {
  computeReviewStreak,
  computeWeeklyCompletionTrend,
  formatWeekBoundsLabel,
} from '../utils/weeklyReviewStats';

interface ReviewHistoryViewProps {
  reviews: WeeklyReview[];
  tasks: Task[];
  areas: Area[];
  currentWeekStart: string;
  timeZone: string;
  onStartReviewForWeek?: (weekStart: string) => void;
}

export const ReviewHistoryView: React.FC<ReviewHistoryViewProps> = ({
  reviews,
  tasks,
  areas,
  currentWeekStart,
  timeZone,
}) => {
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null);

  const completedReviews = useMemo(
    () =>
      reviews
        .filter((r) => r.status === 'complete')
        .sort((a, b) => b.weekStart.localeCompare(a.weekStart)),
    [reviews]
  );

  const streak = useMemo(
    () => computeReviewStreak(reviews, currentWeekStart),
    [reviews, currentWeekStart]
  );

  const trend = useMemo(
    () => computeWeeklyCompletionTrend(tasks, currentWeekStart, 8, timeZone),
    [tasks, currentWeekStart, timeZone]
  );

  const maxTrendCount = useMemo(
    () => Math.max(1, ...trend.map((pt) => pt.count)),
    [trend]
  );

  const totalLast8Weeks = useMemo(
    () => trend.reduce((sum, pt) => sum + pt.count, 0),
    [trend]
  );

  const areaNameById = useMemo(() => {
    const map = new Map<string, Area>();
    for (const a of areas) map.set(a.id, a);
    return map;
  }, [areas]);

  const taskById = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  const selectedReview = useMemo(
    () => completedReviews.find((r) => r.id === selectedReviewId) ?? null,
    [completedReviews, selectedReviewId]
  );

  if (selectedReview) {
    const maxAreaCount = Math.max(
      1,
      ...selectedReview.stats.completedByArea.map((a) => a.count)
    );

    const priorityItems =
      selectedReview.prioritySnapshots.length > 0
        ? selectedReview.prioritySnapshots
        : selectedReview.priorities
            .map((id) => {
              const liveTask = taskById.get(id);
              if (!liveTask) return null;
              const area = liveTask.areaId
                ? areaNameById.get(liveTask.areaId)
                : null;
              return {
                id: liveTask.id,
                title: liveTask.title,
                areaName: area?.name ?? null,
                dueDate: liveTask.dueDate,
              };
            })
            .filter((x): x is NonNullable<typeof x> => x !== null);

    const areaNoteEntries = Object.entries(selectedReview.areaNotes).filter(
      ([, note]) => note.trim().length > 0
    );

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSelectedReviewId(null)}
            className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Review History</span>
          </button>

          <div className="text-right">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Week of {formatWeekBoundsLabel(selectedReview.weekStart)}
            </div>
            {selectedReview.completedAt && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Completed{' '}
                {selectedReview.completedAt.toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </div>
            )}
          </div>
        </div>

        {/* Snapshot metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Tasks completed
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
              {selectedReview.stats.tasksCompletedTotal}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Events attended
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
              {selectedReview.stats.eventsAttendedCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Misses cleared
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
              {selectedReview.stats.missesClearedCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Inbox cleared
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
              {selectedReview.stats.inboxClearedCount}
            </div>
          </div>
        </div>

        {/* Completed by Area breakdown */}
        {selectedReview.stats.completedByArea.length > 0 && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Completed by area
            </h3>
            <div className="space-y-2.5">
              {selectedReview.stats.completedByArea.map((row) => (
                <div key={row.areaId ?? 'unassigned'} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {row.areaName}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {row.count}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(6, Math.round((row.count / maxAreaCount) * 100))}%`,
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Chosen Priorities */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Priorities chosen for the following week
            </h3>
          </div>
          {priorityItems.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No priorities were recorded for this review.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {priorityItems.map((p, idx) => (
                <li key={p.id} className="py-2.5 flex items-baseline justify-between gap-3">
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <span className="text-xs font-semibold text-slate-400 tabular-nums">
                      {idx + 1}.
                    </span>
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {p.title}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                    {[p.areaName, p.dueDate].filter(Boolean).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Reflections */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Reflections
          </h3>
          <div className="space-y-3.5 text-sm">
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                What went well?
              </div>
              <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                {selectedReview.reflections.wentWell || '—'}
              </p>
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                What didn&apos;t?
              </div>
              <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                {selectedReview.reflections.didntGoWell || '—'}
              </p>
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                What do I want to focus on next week?
              </div>
              <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                {selectedReview.reflections.nextWeekFocus || '—'}
              </p>
            </div>
          </div>
        </section>

        {/* Area Notes */}
        {areaNoteEntries.length > 0 && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Area check-in notes
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {areaNoteEntries.map(([areaId, note]) => {
                const area = areaNameById.get(areaId);
                return (
                  <div key={areaId} className="py-2.5">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                      {area?.name ?? 'Area'}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                      {note}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top metrics row: Streak + Completed Reviews + 8-week Total */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Review streak
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
              {streak} {streak === 1 ? 'week' : 'weeks'}
            </div>
          </div>
          <Flame
            className={`w-6 h-6 ${
              streak > 0
                ? 'text-amber-500'
                : 'text-slate-300 dark:text-slate-700'
            }`}
          />
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Completed reviews
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
              {completedReviews.length}
            </div>
          </div>
          <CheckCircle2 className="w-6 h-6 text-emerald-500" />
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Tasks done (last 8 weeks)
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
              {totalLast8Weeks}
            </div>
          </div>
          <TrendingUp className="w-6 h-6 text-sky-600 dark:text-sky-400" />
        </div>
      </div>

      {/* 8-Week Completion Trend Chart */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5">
        <div className="flex items-baseline justify-between gap-3 mb-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Tasks completed per week
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Last 8 weeks (Monday–Sunday)
            </p>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Avg {Math.round((totalLast8Weeks / 8) * 10) / 10} / week
          </span>
        </div>

        <div className="grid grid-cols-8 gap-2 sm:gap-3 items-end h-40 pt-5">
          {trend.map((pt) => {
            const heightPct =
              pt.count === 0
                ? 4
                : Math.max(12, Math.round((pt.count / maxTrendCount) * 100));
            const isCurrent = pt.weekStart === currentWeekStart;

            return (
              <div
                key={pt.weekStart}
                className="flex flex-col items-center justify-end h-full gap-1.5"
              >
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                  {pt.count}
                </span>
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[36px] rounded-t-md transition-all ${
                      pt.count === 0
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : isCurrent
                        ? 'bg-sky-600 dark:bg-sky-500'
                        : 'bg-slate-800 dark:bg-slate-300'
                    }`}
                    style={{ height: `${heightPct}%` }}
                    title={`Week of ${formatWeekBoundsLabel(pt.weekStart)}: ${pt.count} tasks`}
                  />
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-full tabular-nums">
                  {pt.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Past Completed Reviews List */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Past reviews
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {completedReviews.length} saved
          </span>
        </div>

        {completedReviews.length === 0 ? (
          <div className="p-8 text-center">
            <History className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
              No completed reviews yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Complete your first Weekly Review to save a snapshot and start building your streak.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {completedReviews.map((rev) => {
              const priorityCount =
                rev.prioritySnapshots.length || rev.priorities.length;
              return (
                <button
                  key={rev.id}
                  type="button"
                  onClick={() => setSelectedReviewId(rev.id)}
                  className="w-full text-left px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Week of {formatWeekBoundsLabel(rev.weekStart)}</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {rev.stats.tasksCompletedTotal} completed ·{' '}
                      {rev.stats.eventsAttendedCount} events · {priorityCount}{' '}
                      {priorityCount === 1 ? 'priority' : 'priorities'}
                      {rev.completedAt
                        ? ` · Reviewed ${rev.completedAt.toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}`
                        : ''}
                    </div>
                    {rev.reflections.nextWeekFocus && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-xl">
                        Focus: {rev.reflections.nextWeekFocus}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
