import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarPlus,
  Clock,
  RefreshCw,
  X,
} from 'lucide-react';
import { Task } from '../types/planner';
import { CalendarSettings } from '../types/calendar';
import { formatReadableDate } from '../utils/plannerUtils';

export interface ConfirmTimeBlockPayload {
  task: Task;
  calendarId: string;
  title: string;
  dateYmd: string;
  startTimeHHMM: string;
  durationMinutes: number;
  updateTaskSchedule: boolean;
}

export interface ConfirmTimeBlockOutcome {
  ok: boolean;
  tokenExpired?: boolean;
  insufficientScope?: boolean;
  error?: string;
}

interface TimeBlockModalProps {
  task: Task | null;
  todayStr: string;
  calendarSettings: CalendarSettings;
  calendarTokenExpired: boolean;
  onClose: () => void;
  onReconnectCalendar: () => Promise<void>;
  onConfirmTimeBlock: (
    payload: ConfirmTimeBlockPayload
  ) => Promise<ConfirmTimeBlockOutcome>;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90];

function getDefaultStartTimeHHMM(): string {
  const now = new Date();
  const minutes = now.getMinutes();
  const nextHalfHour = minutes < 30 ? 30 : 60;
  const target = new Date(now.getTime() + (nextHalfHour - minutes) * 60_000);
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function computeEndTimeLabel(startHHMM: string, durationMinutes: number): string {
  const [hStr, mStr] = startHHMM.split(':');
  const totalMins = (Number(hStr) || 0) * 60 + (Number(mStr) || 0) + durationMinutes;
  const wrapped = ((totalMins % 1440) + 1440) % 1440;
  const endH = Math.floor(wrapped / 60);
  const endM = wrapped % 60;
  return formatTime12h(`${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`);
}

export const TimeBlockModal: React.FC<TimeBlockModalProps> = ({
  task,
  todayStr,
  calendarSettings,
  calendarTokenExpired,
  onClose,
  onReconnectCalendar,
  onConfirmTimeBlock,
}) => {
  const availableCalendars = useMemo(() => {
    const enabled = calendarSettings.calendars.filter((c) => c.enabled);
    if (enabled.length > 0) return enabled;
    if (calendarSettings.calendars.length > 0) return calendarSettings.calendars;
    return [
      {
        calendarId: 'primary',
        summary: 'Primary Calendar',
        primary: true,
        enabled: true,
        defaultAreaId: null,
        syncToken: null,
        color: '#0284c7',
      },
    ];
  }, [calendarSettings.calendars]);

  const defaultCalendarId = useMemo(() => {
    const primary = availableCalendars.find((c) => c.primary);
    return primary?.calendarId || availableCalendars[0]?.calendarId || 'primary';
  }, [availableCalendars]);

  const [title, setTitle] = useState('');
  const [dateYmd, setDateYmd] = useState(todayStr);
  const [startTimeHHMM, setStartTimeHHMM] = useState(getDefaultStartTimeHHMM);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [calendarId, setCalendarId] = useState(defaultCalendarId);
  const [updateTaskSchedule, setUpdateTaskSchedule] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDateYmd(task.dueDate || todayStr);
    setStartTimeHHMM(task.dueTime || getDefaultStartTimeHHMM());
    setDurationMinutes(30);
    setCalendarId(defaultCalendarId);
    setUpdateTaskSchedule(true);
    setErrorMessage(null);
    setNeedsReconnect(!calendarSettings.connected || calendarTokenExpired);
  }, [task, todayStr, defaultCalendarId, calendarSettings.connected, calendarTokenExpired]);

  useEffect(() => {
    if (!task) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [task, submitting, onClose]);

  if (!task) return null;

  const selectedCalendarName =
    availableCalendars.find((c) => c.calendarId === calendarId)?.summary ||
    'Primary Calendar';

  const handleReconnect = async () => {
    setReconnecting(true);
    setErrorMessage(null);
    try {
      await onReconnectCalendar();
      setNeedsReconnect(false);
    } catch {
      setErrorMessage('Could not connect Google Calendar. Please try again.');
    } finally {
      setReconnecting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const outcome = await onConfirmTimeBlock({
        task,
        calendarId,
        title: title.trim(),
        dateYmd,
        startTimeHHMM,
        durationMinutes,
        updateTaskSchedule,
      });
      if (outcome.ok) {
        onClose();
        return;
      }
      if (outcome.tokenExpired || outcome.insufficientScope) {
        setNeedsReconnect(true);
      }
      setErrorMessage(outcome.error || 'Could not create time block.');
    } finally {
      setSubmitting(false);
    }
  };

  const endTimeLabel = computeEndTimeLabel(startTimeHHMM, durationMinutes);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Block time on Google Calendar"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <CalendarPlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                Block time on Google Calendar
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review the details below before creating this calendar event.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Connection / permission notice */}
          {needsReconnect && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    {!calendarSettings.connected
                      ? 'Google Calendar is not connected'
                      : 'Google Calendar permission needed'}
                  </div>
                  <p className="mt-0.5 text-amber-800/90 dark:text-amber-300/90">
                    Connect or reconnect Google Calendar to allow creating time-block events.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleReconnect}
                disabled={reconnecting}
                className="min-h-[38px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
                {reconnecting
                  ? 'Connecting...'
                  : calendarSettings.connected
                  ? 'Reconnect'
                  : 'Connect Google Calendar'}
              </button>
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Event title */}
          <div>
            <label
              htmlFor="timeblock-title"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Event title
            </label>
            <input
              id="timeblock-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              required
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
          </div>

          {/* Date & Start time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="timeblock-date"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Date
              </label>
              <input
                id="timeblock-date"
                type="date"
                value={dateYmd}
                onChange={(e) => setDateYmd(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              />
            </div>
            <div>
              <label
                htmlFor="timeblock-start"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Start time
              </label>
              <input
                id="timeblock-start"
                type="time"
                value={startTimeHHMM}
                onChange={(e) => setStartTimeHHMM(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              />
            </div>
          </div>

          {/* Duration presets */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Duration
            </span>
            <div className="grid grid-cols-5 gap-2">
              {DURATION_PRESETS.map((mins) => {
                const active = durationMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDurationMinutes(mins)}
                    className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-white dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    {mins}m
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target calendar */}
          {availableCalendars.length > 1 && (
            <div>
              <label
                htmlFor="timeblock-calendar"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Calendar
              </label>
              <select
                id="timeblock-calendar"
                value={calendarId}
                onChange={(e) => setCalendarId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              >
                {availableCalendars.map((cal) => (
                  <option key={cal.calendarId} value={cal.calendarId}>
                    {cal.summary}
                    {cal.primary ? ' (Primary)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Sync task due date/time option */}
          <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={updateTaskSchedule}
              onChange={(e) => setUpdateTaskSchedule(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-500"
            />
            <span>Also update this task’s due date and time to match</span>
          </label>

          {/* Confirmation summary preview */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Will be created on Google Calendar
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {title.trim() || 'Untitled event'}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                {formatReadableDate(dateYmd, todayStr)}
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                {formatTime12h(startTimeHHMM)} – {endTimeLabel} ({durationMinutes}m)
              </span>
              <span className="text-slate-500 dark:text-slate-400 truncate">
                {selectedCalendarName}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || needsReconnect || !title.trim()}
              className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              {submitting ? 'Blocking time...' : 'Confirm & Block Time'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
