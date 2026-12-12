import React from 'react';
import {
  DailyWordPoint,
  MonthlySummaryPoint,
  formatMinutesCompact,
} from './projectStats';
import { ProjectMode } from './types';

interface StudyProgressRingProps {
  loggedMinutes: number;
  goalMinutes: number;
  size?: number;
  strokeWidth?: number;
  accentColor?: string;
}

export const StudyProgressRing: React.FC<StudyProgressRingProps> = ({
  loggedMinutes,
  goalMinutes,
  size = 64,
  strokeWidth = 6,
  accentColor = '#0284c7',
}) => {
  const safeGoal = Math.max(1, goalMinutes);
  const pct = Math.min(100, Math.round((loggedMinutes / safeGoal) * 100));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={`${pct}% of weekly study goal`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200 dark:text-slate-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={pct >= 100 ? '#059669' : accentColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-300"
        />
      </svg>
      <span className="absolute text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
        {pct}%
      </span>
    </div>
  );
};

interface Writing30DayChartProps {
  points: DailyWordPoint[];
  targetWordCount?: number;
  dailyGoal?: number;
  accentColor?: string;
}

/**
 * 30-day chart combining daily words written bars with a cumulative progress line
 * (and optional target word count horizontal reference).
 */
export const Writing30DayChart: React.FC<Writing30DayChartProps> = ({
  points,
  targetWordCount = 0,
  dailyGoal = 0,
  accentColor = '#7c3aed',
}) => {
  if (points.length === 0) return null;

  const width = 620;
  const height = 190;
  const padTop = 18;
  const padRight = 14;
  const padBottom = 26;
  const padLeft = 10;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxDaily = Math.max(
    dailyGoal || 0,
    ...points.map((p) => p.words),
    100
  );
  const maxCum = Math.max(
    targetWordCount || 0,
    ...points.map((p) => p.cumulative),
    100
  );

  const barStep = plotW / points.length;
  const barW = Math.max(4, barStep - 4);

  const cumCoords = points.map((p, i) => {
    const x = padLeft + i * barStep + barStep / 2;
    const y = padTop + plotH - (p.cumulative / maxCum) * plotH;
    return { x, y, point: p };
  });

  const linePath = cumCoords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const targetLineY =
    targetWordCount > 0
      ? padTop + plotH - Math.min(1, targetWordCount / maxCum) * plotH
      : null;

  const labelIndices = [0, 9, 19, 29].filter((i) => i < points.length);

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-xs"
              style={{ backgroundColor: accentColor, opacity: 0.35 }}
            />
            Daily words (max {maxDaily.toLocaleString()})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-0.5 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
            Cumulative ({points[points.length - 1]?.cumulative.toLocaleString() || 0})
          </span>
          {targetWordCount > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 border-t border-dashed border-emerald-500" />
              Target ({targetWordCount.toLocaleString()})
            </span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Words written per day and cumulative total for the last 30 days"
      >
        {/* Subtle horizontal grid lines */}
        {[0, 0.5, 1].map((frac) => {
          const y = padTop + plotH * frac;
          return (
            <line
              key={frac}
              x1={padLeft}
              y1={y}
              x2={width - padRight}
              y2={y}
              stroke="currentColor"
              strokeWidth={1}
              className="text-slate-200 dark:text-slate-800"
            />
          );
        })}

        {/* Target reference line */}
        {targetLineY !== null && (
          <line
            x1={padLeft}
            y1={targetLineY}
            x2={width - padRight}
            y2={targetLineY}
            stroke="#10b981"
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
        )}

        {/* Daily word bars */}
        {points.map((p, i) => {
          const barH = p.words > 0 ? Math.max(3, (p.words / maxDaily) * plotH) : 0;
          const x = padLeft + i * barStep + (barStep - barW) / 2;
          const y = padTop + plotH - barH;
          return (
            <g key={p.date}>
              <title>
                {`${p.shortLabel}: ${p.words.toLocaleString()} words (total ${p.cumulative.toLocaleString()})${p.isRestDay ? ' · Rest day' : ''}`}
              </title>
              {p.isRestDay && p.words === 0 ? (
                <rect
                  x={x}
                  y={padTop + plotH - 4}
                  width={barW}
                  height={4}
                  rx={1.5}
                  className="fill-amber-300/70 dark:fill-amber-500/40"
                />
              ) : (
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={2}
                  fill={accentColor}
                  fillOpacity={0.32}
                />
              )}
            </g>
          );
        })}

        {/* Cumulative line */}
        <path
          d={linePath}
          fill="none"
          stroke={accentColor}
          strokeWidth={2.25}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* End dot */}
        {cumCoords.length > 0 && (
          <circle
            cx={cumCoords[cumCoords.length - 1].x}
            cy={cumCoords[cumCoords.length - 1].y}
            r={3.5}
            fill={accentColor}
          />
        )}

        {/* X-axis labels */}
        {labelIndices.map((idx) => {
          const x = padLeft + idx * barStep + barStep / 2;
          return (
            <text
              key={points[idx].date}
              x={x}
              y={height - 6}
              textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
              className="fill-slate-400 dark:fill-slate-500 text-[10px]"
            >
              {points[idx].shortLabel}
            </text>
          );
        })}
      </svg>
    </div>
  );
};

interface MonthlySummaryBarChartProps {
  mode: ProjectMode;
  points: MonthlySummaryPoint[];
  accentColor?: string;
}

export const MonthlySummaryBarChart: React.FC<MonthlySummaryBarChartProps> = ({
  mode,
  points,
  accentColor = '#7c3aed',
}) => {
  const maxVal = Math.max(...points.map((p) => p.value), 1);

  return (
    <div className="grid grid-cols-6 gap-2.5 sm:gap-4 items-end h-44 pt-4">
      {points.map((p) => {
        const pct = Math.max(p.value > 0 ? 6 : 2, Math.round((p.value / maxVal) * 100));
        const formatted =
          mode === 'writing'
            ? p.value >= 1000
              ? `${(p.value / 1000).toFixed(1)}k`
              : String(p.value)
            : formatMinutesCompact(p.value);

        return (
          <div
            key={p.monthKey}
            className="flex flex-col items-center justify-end h-full gap-1.5"
          >
            <span className="text-[11px] font-medium tabular-nums text-slate-600 dark:text-slate-300">
              {p.value > 0 ? formatted : '0'}
            </span>
            <div className="w-full flex-1 flex items-end justify-center">
              <div
                className="w-full max-w-[44px] rounded-t-md transition-all duration-300"
                style={{
                  height: `${pct}%`,
                  backgroundColor: p.value > 0 ? accentColor : undefined,
                  opacity: p.value > 0 ? 0.85 : 1,
                }}
                title={`${p.label}: ${
                  mode === 'writing'
                    ? `${p.value.toLocaleString()} words`
                    : `${p.value} min`
                } across ${p.activeDays} active day${p.activeDays === 1 ? '' : 's'}`}
              >
                {p.value === 0 && (
                  <div className="w-full h-full rounded-t-md bg-slate-200 dark:bg-slate-800" />
                )}
              </div>
            </div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {p.label}
            </span>
          </div>
        );
      })}
    </div>
  );
};
