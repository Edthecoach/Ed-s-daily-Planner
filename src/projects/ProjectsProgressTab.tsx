import React, { useMemo } from 'react';
import { Flame, CalendarCheck, AlertTriangle, Coffee, ChevronRight } from 'lucide-react';
import { Area, Task, UserSettings } from '../types/planner';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_ORDER,
  Project,
  ProjectMode,
  StudyLog,
  WordLog,
} from './types';
import {
  buildLast30DaysWordSeries,
  buildLast6MonthsSummary,
  calculateStreak,
  computeProjectProgress,
  formatMinutesCompact,
  getMondayOfWeekYmd,
  getMonthKey,
  getSundayOfWeekYmd,
  getWeeklyStudyGoalStatus,
  getWeeklyWritingGoalStatus,
  isProjectStalled,
} from './projectStats';
import {
  MonthlySummaryBarChart,
  StudyProgressRing,
  Writing30DayChart,
} from './ProjectCharts';

interface ProjectsProgressTabProps {
  area: Area;
  mode: ProjectMode;
  projects: Project[];
  allTasks: Task[];
  wordLogs: WordLog[];
  studyLogs: StudyLog[];
  userSettings: UserSettings;
  todayStr: string;
  onSelectProject: (project: Project) => void;
  onToggleRestDay: (dateYmd: string) => Promise<void>;
}

export const ProjectsProgressTab: React.FC<ProjectsProgressTabProps> = ({
  area,
  mode,
  projects,
  allTasks,
  wordLogs,
  studyLogs,
  userSettings,
  todayStr,
  onSelectProject,
  onToggleRestDay,
}) => {
  const isWriting = mode === 'writing';
  const areaProjects = useMemo(
    () => projects.filter((p) => !p.archived && p.areaId === area.id),
    [projects, area.id]
  );

  const areaWordLogs = useMemo(
    () => wordLogs.filter((l) => l.areaId === area.id),
    [wordLogs, area.id]
  );
  const areaStudyLogs = useMemo(
    () => studyLogs.filter((l) => l.areaId === area.id),
    [studyLogs, area.id]
  );

  const weekStart = getMondayOfWeekYmd(todayStr);
  const weekEnd = getSundayOfWeekYmd(weekStart);
  const currentMonthKey = getMonthKey(todayStr);

  const weeklyWriting = useMemo(
    () =>
      getWeeklyWritingGoalStatus(
        areaWordLogs,
        userSettings.writingDailyWordGoal,
        userSettings.writingRestDays,
        weekStart,
        weekEnd,
        area.id
      ),
    [
      areaWordLogs,
      userSettings.writingDailyWordGoal,
      userSettings.writingRestDays,
      weekStart,
      weekEnd,
      area.id,
    ]
  );

  const weeklyStudy = useMemo(
    () =>
      getWeeklyStudyGoalStatus(
        areaStudyLogs,
        userSettings.learningWeeklyStudyGoalMinutes,
        weekStart,
        weekEnd,
        area.id
      ),
    [
      areaStudyLogs,
      userSettings.learningWeeklyStudyGoalMinutes,
      weekStart,
      weekEnd,
      area.id,
    ]
  );

  const monthStats = useMemo(() => {
    if (isWriting) {
      const mLogs = areaWordLogs.filter(
        (l) => getMonthKey(l.date) === currentMonthKey
      );
      return {
        total: mLogs.reduce((sum, l) => sum + l.words, 0),
        activeDays: new Set(mLogs.filter((l) => l.words > 0).map((l) => l.date))
          .size,
      };
    }
    const mLogs = areaStudyLogs.filter(
      (l) => getMonthKey(l.date) === currentMonthKey
    );
    return {
      total: mLogs.reduce((sum, l) => sum + l.minutes, 0),
      activeDays: new Set(mLogs.filter((l) => l.minutes > 0).map((l) => l.date))
        .size,
    };
  }, [isWriting, areaWordLogs, areaStudyLogs, currentMonthKey]);

  const streak = useMemo(() => {
    const activeDates = isWriting
      ? areaWordLogs.filter((l) => l.words > 0).map((l) => l.date)
      : areaStudyLogs.filter((l) => l.minutes > 0).map((l) => l.date);
    return calculateStreak(
      activeDates,
      isWriting ? userSettings.writingRestDays : [],
      todayStr
    );
  }, [
    isWriting,
    areaWordLogs,
    areaStudyLogs,
    userSettings.writingRestDays,
    todayStr,
  ]);

  const word30DayPoints = useMemo(
    () =>
      isWriting
        ? buildLast30DaysWordSeries(
            areaWordLogs,
            todayStr,
            userSettings.writingRestDays,
            { areaId: area.id }
          )
        : [],
    [isWriting, areaWordLogs, todayStr, userSettings.writingRestDays, area.id]
  );

  const monthly6Points = useMemo(
    () =>
      buildLast6MonthsSummary(
        mode,
        areaWordLogs,
        areaStudyLogs,
        area.id,
        todayStr
      ),
    [mode, areaWordLogs, areaStudyLogs, area.id, todayStr]
  );

  const stalledProjects = useMemo(
    () =>
      areaProjects.filter((p) =>
        isProjectStalled(p, allTasks, todayStr, userSettings.projectStallDays)
      ),
    [areaProjects, allTasks, todayStr, userSettings.projectStallDays]
  );

  const statusCounts = useMemo(() => {
    return PROJECT_STATUS_ORDER.map((st) => ({
      status: st,
      label: PROJECT_STATUS_LABELS[st],
      items: areaProjects.filter((p) => p.status === st),
    }));
  }, [areaProjects]);

  return (
    <div className="space-y-6">
      {/* Top KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* This Week */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              This Week
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {isWriting
                ? `${weeklyWriting.logged.toLocaleString()} words`
                : formatMinutesCompact(weeklyStudy.logged)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {isWriting
                ? `${weeklyWriting.activeDays} active days · Goal ${weeklyWriting.goal.toLocaleString()}`
                : `${weeklyStudy.activeDays} active days · Goal ${formatMinutesCompact(weeklyStudy.goal)}`}
            </p>
          </div>
          {!isWriting && (
            <StudyProgressRing
              loggedMinutes={weeklyStudy.logged}
              goalMinutes={weeklyStudy.goal}
              size={60}
              accentColor={area.color}
            />
          )}
        </div>

        {/* This Month */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            This Month
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {isWriting
              ? `${monthStats.total.toLocaleString()} words`
              : formatMinutesCompact(monthStats.total)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums inline-flex items-center gap-1">
            <CalendarCheck className="w-3.5 h-3.5" />
            {monthStats.activeDays} active day
            {monthStats.activeDays === 1 ? '' : 's'}
          </p>
        </div>

        {/* Streak + Rest Day Toggle */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isWriting ? 'Writing Streak' : 'Study Streak'}
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                <Flame className="w-5 h-5 text-amber-500" />
                {streak.currentStreak}d
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                Best {streak.bestStreak}d
              </span>
            </div>
          </div>

          {isWriting && (
            <button
              type="button"
              onClick={() => onToggleRestDay(todayStr)}
              className={`mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium transition-colors self-start ${
                streak.isRestDayToday
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Coffee className="w-3.5 h-3.5" />
              {streak.isRestDayToday
                ? 'Today marked as rest day (undo)'
                : 'Mark today as a rest day'}
            </button>
          )}
        </div>
      </div>

      {/* Writing 30-day trend chart */}
      {isWriting && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Words Written — Last 30 Days
          </h2>
          <Writing30DayChart
            points={word30DayPoints}
            dailyGoal={userSettings.writingDailyWordGoal}
            accentColor={area.color}
          />
        </div>
      )}

      {/* 6-Month Summary Bar Chart */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isWriting
              ? 'Words Written — Last 6 Months'
              : 'Study Time — Last 6 Months'}
          </h2>
          <span className="text-xs text-slate-400">Monthly totals</span>
        </div>
        <MonthlySummaryBarChart
          mode={mode}
          points={monthly6Points}
          accentColor={area.color}
        />
      </div>

      {/* Stalled Projects */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Stalled Projects
            </h2>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            Threshold: {userSettings.projectStallDays} days
          </span>
        </div>

        {stalledProjects.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No stalled projects right now — every active project has recent momentum.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {stalledProjects.map((p) => {
              const prog = computeProjectProgress(p, allTasks);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProject(p)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {p.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {prog.percent}% · {prog.label}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Projects by Status */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Projects by Status
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {statusCounts.map((group) => (
            <div
              key={group.status}
              className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {group.label}
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {group.items.length}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
