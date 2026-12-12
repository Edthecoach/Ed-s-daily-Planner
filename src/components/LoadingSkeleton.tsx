import React from 'react';

interface LoadingSkeletonProps {
  variant?: 'page' | 'module' | 'compact';
  label?: string;
}

export const LoadingSkeleton: React.FC<LoadingSkeletonProps> = ({
  variant = 'module',
  label = 'Loading…',
}) => {
  if (variant === 'compact') {
    return (
      <div
        role="status"
        aria-label={label}
        className="space-y-2.5 py-4 animate-pulse"
      >
        <div className="h-4 w-40 rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="h-12 w-full rounded-xl bg-slate-100 dark:bg-slate-800/70" />
        <div className="h-12 w-full rounded-xl bg-slate-100 dark:bg-slate-800/70" />
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label={label}
      className="space-y-6 pb-12 animate-pulse"
    >
      {/* Header skeleton */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-200 dark:bg-slate-800 shrink-0" />
          <div className="space-y-2">
            <div className="h-6 w-44 rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="h-3.5 w-32 rounded bg-slate-100 dark:bg-slate-800/70" />
          </div>
        </div>
        <div className="h-10 w-28 rounded-xl bg-slate-100 dark:bg-slate-800/70 hidden sm:block" />
      </div>

      {/* Cards skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
          <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-6 w-16 rounded bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
          <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-6 w-16 rounded bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
          <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-6 w-16 rounded bg-slate-200 dark:bg-slate-800" />
        </div>
      </div>

      {/* List skeleton */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: variant === 'page' ? 5 : 4 }).map((_, idx) => (
          <div key={idx} className="px-4 py-4 flex items-center gap-3">
            <div className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-3/5 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-2/5 rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
};
