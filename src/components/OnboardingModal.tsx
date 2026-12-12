import React, { useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Moon,
  X,
} from 'lucide-react';
import { Area, UserSettings } from '../types/planner';
import { AreaIcon } from './AreaIcon';

interface OnboardingModalProps {
  open: boolean;
  areas: Area[];
  settings: UserSettings;
  calendarConnected: boolean;
  calendarEmail: string | null;
  notificationsRegistered: boolean;
  onConnectCalendar: () => Promise<void>;
  onEnableNotifications: () => Promise<void>;
  onSaveQuietHours: (
    enabled: boolean,
    start: string,
    end: string
  ) => Promise<void>;
  onToggleAreaArchived: (areaId: string, archived: boolean) => Promise<void>;
  onFinish: () => Promise<void>;
}

const STEPS = [
  { id: 'areas', label: 'Your areas', icon: Compass },
  { id: 'calendar', label: 'Google Calendar', icon: Calendar },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'quiet', label: 'Quiet hours', icon: Moon },
] as const;

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  areas,
  settings,
  calendarConnected,
  calendarEmail,
  notificationsRegistered,
  onConnectCalendar,
  onEnableNotifications,
  onSaveQuietHours,
  onToggleAreaArchived,
  onFinish,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [quietEnabled, setQuietEnabled] = useState(settings.quietHoursEnabled);
  const [quietStart, setQuietStart] = useState(settings.quietHoursStart);
  const [quietEnd, setQuietEnd] = useState(settings.quietHoursEnd);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!open) return null;

  const isLastStep = stepIndex === STEPS.length - 1;

  const handleFinish = async () => {
    setBusy(true);
    try {
      await onSaveQuietHours(quietEnabled, quietStart, quietEnd);
      await onFinish();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Quick setup"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              Quick setup · Step {stepIndex + 1} of {STEPS.length}
            </p>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              Welcome to Cadence
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void onFinish()}
            aria-label="Skip setup"
            className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
          >
            Skip
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-1 bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full bg-sky-600 dark:bg-sky-400 transition-all duration-200"
            style={{ width: `${((stepIndex + 1) / STEPS.length) * 100}%` }}
          />
        </div>

        {/* Step Content */}
        <div className="p-5 space-y-4">
          {stepIndex === 0 && (
            <>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Confirm your life areas
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Toggle off any area you do not use right now. You can add, rename, or restore areas anytime in Settings.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {areas.map((area) => {
                  const active = !area.archived;
                  return (
                    <button
                      key={area.id}
                      type="button"
                      onClick={() => void onToggleAreaArchived(area.id, active)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-colors ${
                        active
                          ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                          : 'border-slate-200/70 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: area.color }}
                        >
                          <AreaIcon name={area.icon} className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                          {area.name}
                        </span>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-sky-600 text-white'
                            : 'border border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {active && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {stepIndex === 1 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Connect Google Calendar (read-only)
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  See your meetings alongside tasks in Today, Upcoming, and Weekly Review. Cadence never edits or deletes Google Calendar events.
                </p>
              </div>
              {calendarConnected ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>
                    Connected{calendarEmail ? ` as ${calendarEmail}` : ''}.
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setStatusMessage(null);
                    try {
                      await onConnectCalendar();
                      setStatusMessage('Google Calendar connected.');
                    } catch (err) {
                      setStatusMessage(
                        err instanceof Error
                          ? err.message
                          : 'Could not connect right now — you can connect later in Settings.'
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  <Calendar className="w-4 h-4" />
                  {busy ? 'Connecting…' : 'Connect Google Calendar'}
                </button>
              )}
              {statusMessage && (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {statusMessage}
                </p>
              )}
            </div>
          )}

          {stepIndex === 2 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Enable reminders on this device
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Get gentle alerts for due tasks, meetings, and your weekly review. Private prayer and hidden client details are never included in notifications.
                </p>
              </div>
              {notificationsRegistered ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Notifications are enabled on this device.</span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setStatusMessage(null);
                    try {
                      await onEnableNotifications();
                      setStatusMessage('Notifications enabled.');
                    } catch (err) {
                      setStatusMessage(
                        err instanceof Error
                          ? err.message
                          : 'Notifications were not enabled — you can turn them on anytime in Settings.'
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  <Bell className="w-4 h-4" />
                  {busy ? 'Enabling…' : 'Enable push notifications'}
                </button>
              )}
              {statusMessage && (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {statusMessage}
                </p>
              )}
            </div>
          )}

          {stepIndex === 3 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Set your quiet hours
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Non-urgent reminders wait silently until quiet hours end.
                </p>
              </div>

              <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  Enable quiet hours
                </span>
                <input
                  type="checkbox"
                  checked={quietEnabled}
                  onChange={(e) => setQuietEnabled(e.target.checked)}
                  className="w-4 h-4 accent-sky-600"
                />
              </label>

              {quietEnabled && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Starts at
                    </label>
                    <input
                      type="time"
                      value={quietStart}
                      onChange={(e) => setQuietStart(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Ends at
                    </label>
                    <input
                      type="time"
                      value={quietEnd}
                      onChange={(e) => setQuietEnd(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Nav */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <button
            type="button"
            disabled={stepIndex === 0 || busy}
            onClick={() => {
              setStatusMessage(null);
              setStepIndex((i) => Math.max(0, i - 1));
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1"
          >
            <ChevronLeft className="w-4 h-4" />
            Back
          </button>

          {isLastStep ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleFinish()}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              {busy ? 'Saving…' : 'Finish setup'}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setStatusMessage(null);
                setStepIndex((i) => Math.min(STEPS.length - 1, i + 1));
              }}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
