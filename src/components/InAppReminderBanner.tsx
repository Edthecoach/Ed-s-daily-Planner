import React from 'react';
import { Bell, Calendar, Check, Clock, X } from 'lucide-react';
import { InAppDueReminder } from '../types/reminders';

interface InAppReminderBannerProps {
  items: InAppDueReminder[];
  onOpenTask: (item: InAppDueReminder) => void;
  onComplete: (item: InAppDueReminder) => void;
  onSnoozeOneHour: (item: InAppDueReminder) => void;
  onDismiss: (item: InAppDueReminder) => void;
}

export const InAppReminderBanner: React.FC<InAppReminderBannerProps> = ({
  items,
  onOpenTask,
  onComplete,
  onSnoozeOneHour,
  onDismiss,
}) => {
  if (items.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-[calc(3.75rem+env(safe-area-inset-top))] lg:top-4 right-3 left-3 sm:left-auto sm:right-4 sm:w-full sm:max-w-md z-50 space-y-2.5 pointer-events-none"
    >
      {items.slice(0, 3).map((item) => {
        const isCalendar = item.sourceType === 'calendar_event';
        const isWeeklyReview = item.sourceType === 'weekly_review';
        const isWritingReminder = item.sourceType === 'writing_reminder';
        const isWorkoutReminder = item.sourceType === 'workout_reminder';
        const isWeighInReminder = item.sourceType === 'weigh_in_reminder';
        const isFitnessReminder = isWorkoutReminder || isWeighInReminder;
        const isFamilyDate = item.sourceType === 'family_date';
        const isChurchServing = item.sourceType === 'church_serving';
        const isPrayerReminder = item.sourceType === 'prayer_reminder';
        const isDevotionReminder = item.sourceType === 'devotion_reminder';
        const isChurchReminder =
          isChurchServing || isPrayerReminder || isDevotionReminder;
        const isTask = item.sourceType === 'task' && Boolean(item.taskId);
        const canOpen =
          isTask ||
          isWeeklyReview ||
          isWritingReminder ||
          isFitnessReminder ||
          isFamilyDate ||
          isChurchReminder;

        return (
          <div
            key={item.id}
            role="alert"
            className="pointer-events-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-4 flex flex-col gap-3"
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  item.priority === 'high'
                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    : isCalendar ||
                      isWeeklyReview ||
                      isWritingReminder ||
                      isFitnessReminder ||
                      isFamilyDate
                    ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                }`}
              >
                {isCalendar ? (
                  <Calendar className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {isCalendar
                      ? 'Calendar Reminder'
                      : isWeeklyReview
                      ? 'Weekly Review'
                      : isWritingReminder
                      ? 'Writing Reminder'
                      : isWorkoutReminder
                      ? 'Workout Reminder'
                      : isWeighInReminder
                      ? 'Measurement Check-in'
                      : isFamilyDate
                      ? 'Family Date'
                      : isPrayerReminder
                      ? 'Prayer'
                      : isDevotionReminder
                      ? 'Devotions'
                      : isChurchServing
                      ? 'Church Serving'
                      : item.sourceType === 'digest'
                      ? 'Daily Summary'
                      : item.priority === 'high'
                      ? 'High-Priority Reminder'
                      : 'Task Reminder'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDismiss(item)}
                    aria-label="Dismiss reminder"
                    className="min-h-[40px] min-w-[40px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => canOpen && onOpenTask(item)}
                  className={`mt-0.5 text-left block w-full ${
                    canOpen ? 'hover:underline cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {isPrayerReminder ? 'Time to pray' : item.title}
                  </div>
                  {!isPrayerReminder && item.body && (
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {item.body}
                    </div>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
              {isWeeklyReview ? (
                <button
                  type="button"
                  onClick={() => onOpenTask(item)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90"
                >
                  Start Weekly Review
                </button>
              ) : isWritingReminder ? (
                <button
                  type="button"
                  onClick={() => onOpenTask(item)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90"
                >
                  Open Writing
                </button>
              ) : isFitnessReminder ? (
                <button
                  type="button"
                  onClick={() => onOpenTask(item)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90"
                >
                  Open Fitness
                </button>
              ) : isFamilyDate ? (
                <button
                  type="button"
                  onClick={() => onOpenTask(item)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90"
                >
                  Open Family
                </button>
              ) : isChurchReminder ? (
                <button
                  type="button"
                  onClick={() => onOpenTask(item)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90"
                >
                  Open Church
                </button>
              ) : (
                <>
                  {isTask && (
                    <button
                      type="button"
                      onClick={() => onOpenTask(item)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Open
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onSnoozeOneHour(item)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Snooze 1h
                  </button>

                  {isTask && (
                    <button
                      type="button"
                      onClick={() => onComplete(item)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Complete
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
