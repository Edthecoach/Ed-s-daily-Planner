import React, { useState } from 'react';
import {
  ExerciseHistoryPoint,
  formatPace,
  formatShortDateLabel,
  HeatMapDayCell,
  MeasurementTrendPoint,
  RunWalkPacePoint,
  RunWalkWeeklyDistance,
  WeeklyWorkoutSummary,
} from './fitnessStats';
import { FitnessDistanceUnit, FitnessWeightUnit } from './types';

// ============================================================================
// Progress Ring (Weekly Goals)
// ============================================================================

export const FitnessProgressRing: React.FC<{
  value: number;
  target: number;
  label: string;
  valueLabel: string;
  targetLabel: string;
  color: string;
  size?: number;
}> = ({
  value,
  target,
  label,
  valueLabel,
  targetLabel,
  color,
  size = 84,
}) => {
  const strokeWidth = 7;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = target > 0 ? Math.min(1, Math.max(0, value / target)) : 0;
  const dashOffset = circumference * (1 - ratio);

  return (
    <div className="flex items-center gap-3.5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-slate-100 dark:text-slate-800"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {Math.round(ratio * 100)}%
          </span>
        </div>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {label}
        </p>
        <p className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-tight mt-0.5">
          {valueLabel}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
          Goal: {targetLabel}
        </p>
      </div>
    </div>
  );
};

// ============================================================================
// 3-Month Workout Calendar Heat Map (13 Mon-Sun Weeks)
// ============================================================================

const HEAT_CELL_CLASSES: Record<0 | 1 | 2 | 3, string> = {
  0: 'bg-slate-100 dark:bg-slate-800/80',
  1: 'bg-orange-200 dark:bg-orange-900/60',
  2: 'bg-orange-400 dark:bg-orange-600/80',
  3: 'bg-orange-600 dark:bg-orange-500',
};

const DAY_ROW_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const WorkoutHeatMap: React.FC<{
  weeks: HeatMapDayCell[][];
}> = ({ weeks }) => {
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex gap-1.5 min-w-max">
          <div className="grid grid-rows-7 gap-1.5 pr-1 text-[10px] font-medium text-slate-400 dark:text-slate-500">
            {DAY_ROW_LABELS.map((d, idx) => (
              <div
                key={idx}
                className="h-4 flex items-center justify-end tabular-nums"
              >
                {idx % 2 === 0 ? d : ''}
              </div>
            ))}
          </div>

          {weeks.map((week, wIdx) => (
            <div key={week[0]?.date || wIdx} className="grid grid-rows-7 gap-1.5">
              {week.map((cell) => {
                const tooltip = cell.count
                  ? `${formatShortDateLabel(cell.date)}: ${cell.count} workout${cell.count === 1 ? '' : 's'} · ${cell.minutes} min`
                  : `${formatShortDateLabel(cell.date)}: Rest / no workout logged`;
                return (
                  <div
                    key={cell.date}
                    title={tooltip}
                    className={`w-4 h-4 rounded-[3px] transition-colors ${
                      cell.isFuture
                        ? 'bg-slate-50 dark:bg-slate-900/40 border border-dashed border-slate-200 dark:border-slate-800'
                        : HEAT_CELL_CLASSES[cell.level]
                    } ${
                      cell.isToday
                        ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 ring-offset-white dark:ring-offset-slate-900'
                        : ''
                    }`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>Last 13 weeks (Mon–Sun)</span>
        <div className="flex items-center gap-1.5">
          <span>Less</span>
          {([0, 1, 2, 3] as const).map((lvl) => (
            <span
              key={lvl}
              className={`w-3 h-3 rounded-[2px] ${HEAT_CELL_CLASSES[lvl]}`}
            />
          ))}
          <span>More</span>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 12-Week Workouts & Active Minutes Bar Chart
// ============================================================================

export const WeeklyVolumeBarChart: React.FC<{
  summaries: WeeklyWorkoutSummary[];
  weeklyWorkoutsGoal: number;
  weeklyMinutesGoal: number;
}> = ({ summaries, weeklyWorkoutsGoal, weeklyMinutesGoal }) => {
  const [metric, setMetric] = useState<'workouts' | 'minutes'>('workouts');

  const values = summaries.map((s) =>
    metric === 'workouts' ? s.workoutCount : s.activeMinutes
  );
  const goal = metric === 'workouts' ? weeklyWorkoutsGoal : weeklyMinutesGoal;
  const maxVal = Math.max(goal * 1.15, ...values, 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            12-Week Volume
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Weekly {metric === 'workouts' ? 'workouts completed' : 'active minutes'} vs goal ({goal}
            {metric === 'minutes' ? ' min' : ''})
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60">
          <button
            type="button"
            onClick={() => setMetric('workouts')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
              metric === 'workouts'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Workouts
          </button>
          <button
            type="button"
            onClick={() => setMetric('minutes')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
              metric === 'minutes'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Minutes
          </button>
        </div>
      </div>

      <div className="relative pt-4">
        {/* Goal reference line */}
        <div
          className="absolute left-0 right-0 border-t border-dashed border-slate-300 dark:border-slate-600 pointer-events-none z-10"
          style={{
            bottom: `${28 + Math.min(100, (goal / maxVal) * 100) * 1.2}px`,
          }}
        />

        <div className="grid grid-cols-12 gap-1.5 items-end h-[148px]">
          {summaries.map((week) => {
            const val =
              metric === 'workouts' ? week.workoutCount : week.activeMinutes;
            const heightPx = val > 0 ? Math.max(6, Math.round((val / maxVal) * 120)) : 2;
            const met = val >= goal;
            return (
              <div
                key={week.weekStart}
                className="flex flex-col items-center justify-end h-full gap-1.5"
                title={`Week of ${week.label}: ${week.workoutCount} workouts · ${week.activeMinutes} min`}
              >
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {val > 0 ? val : ''}
                </span>
                <div
                  className={`w-full rounded-t transition-all ${
                    val === 0
                      ? 'bg-slate-100 dark:bg-slate-800'
                      : met
                      ? 'bg-emerald-500 dark:bg-emerald-500/90'
                      : 'bg-orange-500/80 dark:bg-orange-500/75'
                  }`}
                  style={{ height: `${heightPx}px` }}
                />
                <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums truncate w-full text-center">
                  {week.label.replace(/\s+\d+$/, (m) => m)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// Body Measurement Trend Chart (with 7-entry moving average & target line)
// ============================================================================

export const MeasurementTrendChart: React.FC<{
  title: string;
  unitLabel: string;
  points: MeasurementTrendPoint[];
  targetValue?: number | null;
  showMovingAverage?: boolean;
  isBloodPressure?: boolean;
  accentColor?: string;
}> = ({
  title,
  unitLabel,
  points,
  targetValue = null,
  showMovingAverage = false,
  isBloodPressure = false,
  accentColor = '#ea580c',
}) => {
  if (points.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </h4>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
          No entries logged yet.
        </p>
      </div>
    );
  }

  const latest = points[points.length - 1];
  const width = 460;
  const height = 150;
  const padX = 36;
  const padY = 16;

  const allValues: number[] = [];
  for (const p of points) {
    allValues.push(p.value);
    if (typeof p.movingAverage === 'number') allValues.push(p.movingAverage);
    if (typeof p.secondaryValue === 'number') allValues.push(p.secondaryValue);
  }
  if (typeof targetValue === 'number' && targetValue > 0) {
    allValues.push(targetValue);
  }

  const minRaw = Math.min(...allValues);
  const maxRaw = Math.max(...allValues);
  const spread = Math.max(2, maxRaw - minRaw);
  const minVal = minRaw - spread * 0.12;
  const maxVal = maxRaw + spread * 0.12;

  const getX = (idx: number) =>
    points.length === 1
      ? width / 2
      : padX + (idx / (points.length - 1)) * (width - padX * 2);

  const getY = (val: number) =>
    height - padY - ((val - minVal) / (maxVal - minVal)) * (height - padY * 2);

  const primaryLine = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(p.value).toFixed(1)}`)
    .join(' ');

  const maLine =
    showMovingAverage && points.length >= 2
      ? points
          .map(
            (p, idx) =>
              `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(
                p.movingAverage ?? p.value
              ).toFixed(1)}`
          )
          .join(' ')
      : null;

  const secondaryLine =
    isBloodPressure && points.length >= 1
      ? points
          .map(
            (p, idx) =>
              `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(
                p.secondaryValue ?? p.value
              ).toFixed(1)}`
          )
          .join(' ')
      : null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Latest ({formatShortDateLabel(latest.date)}):{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {isBloodPressure
                ? `${latest.value}/${latest.secondaryValue} ${unitLabel}`
                : `${latest.value} ${unitLabel}`}
            </span>
            {showMovingAverage && typeof latest.movingAverage === 'number' && (
              <span className="ml-2 text-slate-500 dark:text-slate-400 tabular-nums">
                · 7-entry avg: {latest.movingAverage} {unitLabel}
              </span>
            )}
          </p>
        </div>
        {typeof targetValue === 'number' && targetValue > 0 && (
          <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
            Target: {targetValue} {unitLabel}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[150px] overflow-visible"
        role="img"
        aria-label={`${title} trend chart`}
      >
        {/* Horizontal guide lines */}
        {[0, 0.5, 1].map((frac) => {
          const val = maxVal - frac * (maxVal - minVal);
          const y = getY(val);
          return (
            <g key={frac}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.1}
                className="text-slate-400"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] tabular-nums"
              >
                {Math.round(val * 10) / 10}
              </text>
            </g>
          );
        })}

        {/* Optional target line */}
        {typeof targetValue === 'number' && targetValue > 0 && (
          <line
            x1={padX}
            x2={width - padX}
            y1={getY(targetValue)}
            y2={getY(targetValue)}
            stroke="#10b981"
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
        )}

        {/* Primary line */}
        {points.length >= 2 && (
          <path
            d={primaryLine}
            fill="none"
            stroke={accentColor}
            strokeWidth={showMovingAverage ? 1.5 : 2}
            strokeOpacity={showMovingAverage ? 0.45 : 1}
          />
        )}

        {/* Secondary line for BP diastolic */}
        {secondaryLine && points.length >= 2 && (
          <path
            d={secondaryLine}
            fill="none"
            stroke="#0284c7"
            strokeWidth={2}
          />
        )}

        {/* 7-entry moving average */}
        {maLine && (
          <path
            d={maLine}
            fill="none"
            stroke={accentColor}
            strokeWidth={2.5}
          />
        )}

        {/* Data dots */}
        {points.map((p, idx) => (
          <g key={p.id}>
            <circle
              cx={getX(idx)}
              cy={getY(p.value)}
              r={points.length > 24 ? 2.5 : 3.5}
              fill={accentColor}
            >
              <title>
                {formatShortDateLabel(p.date)}:{' '}
                {isBloodPressure
                  ? `${p.value}/${p.secondaryValue}`
                  : p.value}{' '}
                {unitLabel}
              </title>
            </circle>
            {isBloodPressure && typeof p.secondaryValue === 'number' && (
              <circle
                cx={getX(idx)}
                cy={getY(p.secondaryValue)}
                r={points.length > 24 ? 2.5 : 3.5}
                fill="#0284c7"
              />
            )}
          </g>
        ))}
      </svg>

      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>{formatShortDateLabel(points[0].date)}</span>
        <div className="flex items-center gap-3">
          {showMovingAverage && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-0.5 rounded-full"
                style={{ backgroundColor: accentColor }}
              />
              7-entry avg
            </span>
          )}
          {isBloodPressure && (
            <>
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: accentColor }}
                />
                Systolic
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-sky-600" />
                Diastolic
              </span>
            </>
          )}
        </div>
        <span>{formatShortDateLabel(latest.date)}</span>
      </div>
    </div>
  );
};

// ============================================================================
// Running & Walking Pace + Weekly Distance Charts
// ============================================================================

export const RunWalkTrendCharts: React.FC<{
  pacePoints: RunWalkPacePoint[];
  weeklyDistance: RunWalkWeeklyDistance[];
  distanceUnit: FitnessDistanceUnit;
  weeklyDistanceGoal: number;
}> = ({ pacePoints, weeklyDistance, distanceUnit, weeklyDistanceGoal }) => {
  const [paceFilter, setPaceFilter] = useState<'all' | 'run' | 'walk'>('all');

  const filteredPace = pacePoints.filter((p) =>
    paceFilter === 'all' ? true : p.type === paceFilter
  );

  const maxDist = Math.max(
    weeklyDistanceGoal * 1.15,
    ...weeklyDistance.map((w) => w.totalDistance),
    1
  );

  const width = 460;
  const height = 140;
  const padX = 44;
  const padY = 16;

  const paceValues = filteredPace.map((p) => p.paceMinPerUnit);
  const minPace = paceValues.length ? Math.max(1, Math.min(...paceValues) - 0.5) : 6;
  const maxPace = paceValues.length ? Math.max(...paceValues) + 0.5 : 18;

  const getPaceX = (idx: number) =>
    filteredPace.length <= 1
      ? width / 2
      : padX + (idx / (filteredPace.length - 1)) * (width - padX * 2);

  // Lower pace (faster) renders higher on the chart
  const getPaceY = (val: number) =>
    padY + ((val - minPace) / Math.max(0.5, maxPace - minPace)) * (height - padY * 2);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Pace Trend */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pace Trend
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Faster pace appears higher (min/{distanceUnit})
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60">
            {(['all', 'run', 'walk'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPaceFilter(tab)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded capitalize ${
                  paceFilter === tab
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filteredPace.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
            Log a run or walk with distance to view pace trends.
          </p>
        ) : (
          <>
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[140px]">
              {[minPace, (minPace + maxPace) / 2, maxPace].map((val, idx) => {
                const y = getPaceY(val);
                return (
                  <g key={idx}>
                    <line
                      x1={padX}
                      x2={width - padX}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity={0.1}
                      className="text-slate-400"
                    />
                    <text
                      x={padX - 6}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] tabular-nums"
                    >
                      {formatPace(val, distanceUnit).replace(` /${distanceUnit}`, '')}
                    </text>
                  </g>
                );
              })}

              {filteredPace.length >= 2 && (
                <path
                  d={filteredPace
                    .map(
                      (p, i) =>
                        `${i === 0 ? 'M' : 'L'} ${getPaceX(i).toFixed(1)} ${getPaceY(
                          p.paceMinPerUnit
                        ).toFixed(1)}`
                    )
                    .join(' ')}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth={2}
                />
              )}

              {filteredPace.map((p, i) => (
                <circle
                  key={p.workoutId}
                  cx={getPaceX(i)}
                  cy={getPaceY(p.paceMinPerUnit)}
                  r={3.5}
                  fill={p.type === 'run' ? '#0284c7' : '#059669'}
                >
                  <title>
                    {formatShortDateLabel(p.date)} · {p.title}:{' '}
                    {formatPace(p.paceMinPerUnit, distanceUnit)} ({p.distance}{' '}
                    {distanceUnit})
                  </title>
                </circle>
              ))}
            </svg>
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>{formatShortDateLabel(filteredPace[0].date)}</span>
              <span>
                Latest:{' '}
                <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatPace(
                    filteredPace[filteredPace.length - 1].paceMinPerUnit,
                    distanceUnit
                  )}
                </strong>
              </span>
            </div>
          </>
        )}
      </div>

      {/* Weekly Distance */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Weekly Run & Walk Distance
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Last 12 weeks ({distanceUnit})
            {weeklyDistanceGoal > 0
              ? ` · Goal: ${weeklyDistanceGoal} ${distanceUnit}/wk`
              : ''}
          </p>
        </div>

        <div className="grid grid-cols-12 gap-1.5 items-end h-[140px] pt-2">
          {weeklyDistance.map((wk) => {
            const totalH =
              wk.totalDistance > 0
                ? Math.max(5, Math.round((wk.totalDistance / maxDist) * 105))
                : 2;
            const runH =
              wk.totalDistance > 0
                ? Math.round((wk.runDistance / wk.totalDistance) * totalH)
                : 0;
            const walkH = Math.max(0, totalH - runH);

            return (
              <div
                key={wk.weekStart}
                className="flex flex-col items-center justify-end h-full gap-1"
                title={`Week of ${wk.label}: ${wk.totalDistance} ${distanceUnit} (Run ${wk.runDistance}, Walk ${wk.walkDistance})`}
              >
                <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {wk.totalDistance > 0 ? wk.totalDistance : ''}
                </span>
                <div className="w-full flex flex-col justify-end overflow-hidden rounded-t">
                  {walkH > 0 && (
                    <div
                      className="w-full bg-emerald-500/80"
                      style={{ height: `${walkH}px` }}
                    />
                  )}
                  {runH > 0 && (
                    <div
                      className="w-full bg-sky-500"
                      style={{ height: `${runH}px` }}
                    />
                  )}
                  {wk.totalDistance === 0 && (
                    <div className="w-full h-[2px] bg-slate-100 dark:bg-slate-800" />
                  )}
                </div>
                <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums truncate w-full text-center">
                  {wk.label.split(' ')[1] || wk.label}
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-sky-500" />
            Run
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/80" />
            Walk
          </span>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// Exercise Detail History Chart (Weight / Est. 1RM / Max Reps)
// ============================================================================

export const ExerciseHistoryChart: React.FC<{
  points: ExerciseHistoryPoint[];
  weightUnit: FitnessWeightUnit;
}> = ({ points, weightUnit }) => {
  const [metric, setMetric] = useState<'weight' | 'e1rm' | 'reps'>('weight');

  const getVal = (p: ExerciseHistoryPoint) =>
    metric === 'weight'
      ? p.maxWeight
      : metric === 'e1rm'
      ? p.best1RM
      : p.maxReps;

  const unitLabel = metric === 'reps' ? 'reps' : weightUnit;

  if (points.length === 0) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
        No history recorded for this exercise yet.
      </p>
    );
  }

  const width = 560;
  const height = 180;
  const padX = 44;
  const padY = 18;
  const vals = points.map(getVal);
  const minRaw = Math.min(...vals);
  const maxRaw = Math.max(...vals);
  const spread = Math.max(5, maxRaw - minRaw);
  const minVal = Math.max(0, minRaw - spread * 0.15);
  const maxVal = maxRaw + spread * 0.15;

  const getX = (idx: number) =>
    points.length === 1
      ? width / 2
      : padX + (idx / (points.length - 1)) * (width - padX * 2);

  const getY = (val: number) =>
    height - padY - ((val - minVal) / (maxVal - minVal)) * (height - padY * 2);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Progression Over Time
        </h3>
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60">
          {(
            [
              { id: 'weight', label: `Max Weight (${weightUnit})` },
              { id: 'e1rm', label: 'Est. 1RM' },
              { id: 'reps', label: 'Max Reps' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMetric(item.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                metric === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[180px]">
        {[0, 0.5, 1].map((frac) => {
          const val = maxVal - frac * (maxVal - minVal);
          const y = getY(val);
          return (
            <g key={frac}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.1}
                className="text-slate-400"
              />
              <text
                x={padX - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] tabular-nums"
              >
                {Math.round(val)}
              </text>
            </g>
          );
        })}

        {points.length >= 2 && (
          <path
            d={points
              .map(
                (p, i) =>
                  `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(
                    getVal(p)
                  ).toFixed(1)}`
              )
              .join(' ')}
            fill="none"
            stroke="#ea580c"
            strokeWidth={2.5}
          />
        )}

        {points.map((p, i) => (
          <circle
            key={`${p.workoutId}_${i}`}
            cx={getX(i)}
            cy={getY(getVal(p))}
            r={4}
            fill="#ea580c"
          >
            <title>
              {formatShortDateLabel(p.date)}: {getVal(p)} {unitLabel} ({p.workoutTitle})
            </title>
          </circle>
        ))}
      </svg>

      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        <span>{formatShortDateLabel(points[0].date)}</span>
        <span>{formatShortDateLabel(points[points.length - 1].date)}</span>
      </div>
    </div>
  );
};
