import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Task } from '../types/planner';
import { FocusSessionRecord } from '../services/productivitySyncRepository';

export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak';

export interface PomodoroSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  soundEnabled: boolean;
}

interface PersistedTimerState {
  phase: PomodoroPhase;
  isRunning: boolean;
  endAtMs: number | null;
  remainingSeconds: number;
  cycleCount: number; // 0 .. sessionsBeforeLongBreak - 1
  todayDate: string;
  completedSessionsToday: number;
  focusedMinutesToday: number;
  activeTaskId: string | null;
  collapsed: boolean;
}

const SETTINGS_STORAGE_KEY = 'cadence_pomodoro_settings_v1';
const STATE_STORAGE_KEY = 'cadence_pomodoro_state_v1';

const DEFAULT_SETTINGS: PomodoroSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  soundEnabled: true,
};

const PRESETS: Array<{
  id: string;
  label: string;
  summary: string;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
}> = [
  {
    id: 'classic',
    label: 'Classic',
    summary: '25 / 5 / 15m',
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
  },
  {
    id: 'deep',
    label: 'Deep Work',
    summary: '50 / 10 / 20m',
    focusMinutes: 50,
    shortBreakMinutes: 10,
    longBreakMinutes: 20,
  },
  {
    id: 'sprint',
    label: 'Sprint',
    summary: '15 / 3 / 10m',
    focusMinutes: 15,
    shortBreakMinutes: 3,
    longBreakMinutes: 10,
  },
];

function clampInt(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, Math.round(val)));
}

function getPhaseDurationSeconds(
  phase: PomodoroPhase,
  settings: PomodoroSettings
): number {
  if (phase === 'focus') return settings.focusMinutes * 60;
  if (phase === 'shortBreak') return settings.shortBreakMinutes * 60;
  return settings.longBreakMinutes * 60;
}

function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function loadSettings(): PomodoroSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PomodoroSettings>;
    return {
      focusMinutes: clampInt(parsed.focusMinutes ?? 25, 1, 120, 25),
      shortBreakMinutes: clampInt(parsed.shortBreakMinutes ?? 5, 1, 60, 5),
      longBreakMinutes: clampInt(parsed.longBreakMinutes ?? 15, 1, 90, 15),
      sessionsBeforeLongBreak: clampInt(
        parsed.sessionsBeforeLongBreak ?? 4,
        2,
        8,
        4
      ),
      autoStartBreaks: Boolean(parsed.autoStartBreaks),
      autoStartFocus: Boolean(parsed.autoStartFocus),
      soundEnabled: parsed.soundEnabled !== false,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadTimerState(
  todayStr: string,
  settings: PomodoroSettings
): PersistedTimerState {
  const fallback: PersistedTimerState = {
    phase: 'focus',
    isRunning: false,
    endAtMs: null,
    remainingSeconds: settings.focusMinutes * 60,
    cycleCount: 0,
    todayDate: todayStr,
    completedSessionsToday: 0,
    focusedMinutesToday: 0,
    activeTaskId: null,
    collapsed: false,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STATE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    const phase: PomodoroPhase =
      parsed.phase === 'shortBreak' || parsed.phase === 'longBreak'
        ? parsed.phase
        : 'focus';
    const isSameDay = parsed.todayDate === todayStr;

    let isRunning = Boolean(parsed.isRunning);
    let endAtMs = typeof parsed.endAtMs === 'number' ? parsed.endAtMs : null;
    let remainingSeconds =
      typeof parsed.remainingSeconds === 'number' && parsed.remainingSeconds > 0
        ? Math.round(parsed.remainingSeconds)
        : getPhaseDurationSeconds(phase, settings);

    if (isRunning && endAtMs !== null) {
      const diffSec = Math.ceil((endAtMs - Date.now()) / 1000);
      if (diffSec <= 0) {
        // Timer expired while user was away
        isRunning = false;
        endAtMs = null;
        remainingSeconds = getPhaseDurationSeconds(phase, settings);
      } else {
        remainingSeconds = diffSec;
      }
    } else {
      isRunning = false;
      endAtMs = null;
    }

    return {
      phase,
      isRunning,
      endAtMs,
      remainingSeconds,
      cycleCount: isSameDay
        ? clampInt(parsed.cycleCount ?? 0, 0, settings.sessionsBeforeLongBreak - 1, 0)
        : 0,
      todayDate: todayStr,
      completedSessionsToday: isSameDay
        ? Math.max(0, Math.round(parsed.completedSessionsToday ?? 0))
        : 0,
      focusedMinutesToday: isSameDay
        ? Math.max(0, Math.round(parsed.focusedMinutesToday ?? 0))
        : 0,
      activeTaskId:
        typeof parsed.activeTaskId === 'string' ? parsed.activeTaskId : null,
      collapsed: Boolean(parsed.collapsed),
    };
  } catch {
    return fallback;
  }
}

/**
 * Plays a gentle two-tone acoustic chime using the Web Audio API (no external files).
 */
function playCompletionChime(completedPhase: PomodoroPhase): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes =
      completedPhase === 'focus' ? [523.25, 659.25, 783.99] : [659.25, 523.25];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.48);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // Ignore autoplay / audio context restrictions
  }
}

interface PomodoroTimerWidgetProps {
  todayStr: string;
  focusCandidateTasks: Task[];
  todayCloudSessions?: FocusSessionRecord[];
  onCompleteFocusSession?: (info: {
    durationMinutes: number;
    taskId: string | null;
    taskTitle: string;
  }) => Promise<void> | void;
  onToggleTaskStatus: (task: Task) => void;
  onSelectTask: (task: Task) => void;
}

export const PomodoroTimerWidget: React.FC<PomodoroTimerWidgetProps> = ({
  todayStr,
  focusCandidateTasks,
  todayCloudSessions,
  onCompleteFocusSession,
  onToggleTaskStatus,
  onSelectTask,
}) => {
  const [settings, setSettings] = useState<PomodoroSettings>(() => loadSettings());
  const [timer, setTimer] = useState<PersistedTimerState>(() =>
    loadTimerState(todayStr, loadSettings())
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const timerRef = useRef(timer);
  timerRef.current = timer;
  const onCompleteFocusSessionRef = useRef(onCompleteFocusSession);
  onCompleteFocusSessionRef.current = onCompleteFocusSession;
  const focusCandidateTasksRef = useRef(focusCandidateTasks);
  focusCandidateTasksRef.current = focusCandidateTasks;
  const lastNaturalCompletionMsRef = useRef(0);

  // Reset daily counters smoothly if the calendar day rolls over
  useEffect(() => {
    setTimer((prev) => {
      if (prev.todayDate === todayStr) return prev;
      return {
        ...prev,
        todayDate: todayStr,
        cycleCount: 0,
        completedSessionsToday: 0,
        focusedMinutesToday: 0,
      };
    });
  }, [todayStr]);

  // Persist settings
  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  // Persist timer state
  useEffect(() => {
    try {
      window.localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(timer));
    } catch {
      // Ignore storage quota errors
    }
  }, [timer]);

  const activeTask = useMemo(
    () =>
      timer.activeTaskId
        ? focusCandidateTasks.find((t) => t.id === timer.activeTaskId) ?? null
        : null,
    [timer.activeTaskId, focusCandidateTasks]
  );

  // Clear activeTaskId if that task was completed or removed from open list
  useEffect(() => {
    if (timer.activeTaskId && !activeTask && focusCandidateTasks.length > 0) {
      // Keep selection cleared only if task is no longer open
      setTimer((prev) =>
        prev.activeTaskId === timer.activeTaskId
          ? { ...prev, activeTaskId: null }
          : prev
      );
    }
  }, [activeTask, focusCandidateTasks.length, timer.activeTaskId]);

  const completeCurrentPhase = useCallback(
    (source: 'natural' | 'skip') => {
      const nowMs = Date.now();
      if (
        source === 'natural' &&
        nowMs - lastNaturalCompletionMsRef.current < 1500
      ) {
        return;
      }
      if (source === 'natural') {
        lastNaturalCompletionMsRef.current = nowMs;
      }

      const cfg = settingsRef.current;
      const prev = timerRef.current;
      const finishedPhase = prev.phase;

      if (source === 'natural' && finishedPhase === 'focus') {
        const linkedTask = prev.activeTaskId
          ? focusCandidateTasksRef.current.find(
              (t) => t.id === prev.activeTaskId
            ) ?? null
          : null;
        void onCompleteFocusSessionRef.current?.({
          durationMinutes: cfg.focusMinutes,
          taskId: linkedTask?.id ?? null,
          taskTitle: linkedTask?.title ?? '',
        });
      }

      let nextPhase: PomodoroPhase = 'focus';
      let nextCycleCount = prev.cycleCount;
      let nextCompleted = prev.completedSessionsToday;
      let nextFocusedMinutes = prev.focusedMinutesToday;

      if (finishedPhase === 'focus') {
        if (source === 'natural') {
          nextCompleted += 1;
          nextFocusedMinutes += cfg.focusMinutes;
        }
        const reachedLongBreak =
          prev.cycleCount + 1 >= cfg.sessionsBeforeLongBreak;
        nextPhase = reachedLongBreak ? 'longBreak' : 'shortBreak';
        nextCycleCount = reachedLongBreak ? 0 : prev.cycleCount + 1;
      } else {
        nextPhase = 'focus';
      }

      const nextDurationSec = getPhaseDurationSeconds(nextPhase, cfg);
      const shouldAutoStart =
        source === 'natural' &&
        (nextPhase === 'focus' ? cfg.autoStartFocus : cfg.autoStartBreaks);

      if (source === 'natural') {
        if (cfg.soundEnabled) {
          playCompletionChime(finishedPhase);
        }
        if (finishedPhase === 'focus') {
          setCompletionBanner(
            nextPhase === 'longBreak'
              ? `Focus complete — time for a ${cfg.longBreakMinutes}m long break.`
              : `Focus complete — take a ${cfg.shortBreakMinutes}m short break.`
          );
        } else {
          setCompletionBanner('Break finished — ready for your next focus session.');
        }
      } else {
        setCompletionBanner(null);
      }

      setTimer((current) => ({
        ...current,
        phase: nextPhase,
        isRunning: shouldAutoStart,
        endAtMs: shouldAutoStart ? Date.now() + nextDurationSec * 1000 : null,
        remainingSeconds: nextDurationSec,
        cycleCount: nextCycleCount,
        completedSessionsToday: nextCompleted,
        focusedMinutesToday: nextFocusedMinutes,
      }));
    },
    []
  );

  // Wall-clock tick loop (accurate even if mobile browser throttles background timers)
  useEffect(() => {
    if (!timer.isRunning || timer.endAtMs === null) return;

    const tick = () => {
      const diffMs = (timer.endAtMs ?? 0) - Date.now();
      if (diffMs <= 0) {
        completeCurrentPhase('natural');
      } else {
        const nextRemaining = Math.ceil(diffMs / 1000);
        setTimer((prev) =>
          prev.remainingSeconds === nextRemaining
            ? prev
            : { ...prev, remainingSeconds: nextRemaining }
        );
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 250);
    return () => window.clearInterval(intervalId);
  }, [timer.isRunning, timer.endAtMs, completeCurrentPhase]);

  // Show live countdown in document title while running
  useEffect(() => {
    const defaultTitle = 'Cadence Personal Planner';
    if (timer.isRunning) {
      const phaseWord =
        timer.phase === 'focus'
          ? 'Focus'
          : timer.phase === 'shortBreak'
          ? 'Short Break'
          : 'Long Break';
      document.title = `${formatTimerClock(timer.remainingSeconds)} · ${phaseWord} — Cadence`;
    } else {
      document.title = defaultTitle;
    }
    return () => {
      document.title = defaultTitle;
    };
  }, [timer.isRunning, timer.remainingSeconds, timer.phase]);

  const handleToggleRun = () => {
    setCompletionBanner(null);
    setTimer((prev) => {
      if (prev.isRunning) {
        const rem =
          prev.endAtMs !== null
            ? Math.max(1, Math.ceil((prev.endAtMs - Date.now()) / 1000))
            : prev.remainingSeconds;
        return {
          ...prev,
          isRunning: false,
          endAtMs: null,
          remainingSeconds: rem,
        };
      }
      const rem =
        prev.remainingSeconds > 0
          ? prev.remainingSeconds
          : getPhaseDurationSeconds(prev.phase, settings);
      return {
        ...prev,
        isRunning: true,
        endAtMs: Date.now() + rem * 1000,
        remainingSeconds: rem,
      };
    });
  };

  const handleReset = () => {
    setCompletionBanner(null);
    const fullSec = getPhaseDurationSeconds(timer.phase, settings);
    setTimer((prev) => ({
      ...prev,
      isRunning: false,
      endAtMs: null,
      remainingSeconds: fullSec,
    }));
  };

  const handleSwitchPhase = (nextPhase: PomodoroPhase) => {
    setCompletionBanner(null);
    const fullSec = getPhaseDurationSeconds(nextPhase, settings);
    setTimer((prev) => ({
      ...prev,
      phase: nextPhase,
      isRunning: false,
      endAtMs: null,
      remainingSeconds: fullSec,
    }));
  };

  const updateSettingsPatch = (patch: Partial<PomodoroSettings>) => {
    const nextSettings: PomodoroSettings = {
      ...settings,
      ...patch,
      focusMinutes: clampInt(
        patch.focusMinutes ?? settings.focusMinutes,
        1,
        120,
        settings.focusMinutes
      ),
      shortBreakMinutes: clampInt(
        patch.shortBreakMinutes ?? settings.shortBreakMinutes,
        1,
        60,
        settings.shortBreakMinutes
      ),
      longBreakMinutes: clampInt(
        patch.longBreakMinutes ?? settings.longBreakMinutes,
        1,
        90,
        settings.longBreakMinutes
      ),
      sessionsBeforeLongBreak: clampInt(
        patch.sessionsBeforeLongBreak ?? settings.sessionsBeforeLongBreak,
        2,
        8,
        settings.sessionsBeforeLongBreak
      ),
    };
    setSettings(nextSettings);

    // If timer is paused, immediately reflect updated interval duration for current phase
    setTimer((prev) => {
      if (prev.isRunning) {
        return {
          ...prev,
          cycleCount: Math.min(
            prev.cycleCount,
            nextSettings.sessionsBeforeLongBreak - 1
          ),
        };
      }
      return {
        ...prev,
        remainingSeconds: getPhaseDurationSeconds(prev.phase, nextSettings),
        cycleCount: Math.min(
          prev.cycleCount,
          nextSettings.sessionsBeforeLongBreak - 1
        ),
      };
    });
  };

  const totalPhaseSeconds = Math.max(
    1,
    getPhaseDurationSeconds(timer.phase, settings)
  );
  const progressRatio = Math.min(
    1,
    Math.max(0, 1 - timer.remainingSeconds / totalPhaseSeconds)
  );

  // SVG progress ring math
  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressRatio);

  const phaseMeta =
    timer.phase === 'focus'
      ? {
          label: 'Focus session',
          shortLabel: 'Focus',
          strokeClass: 'stroke-sky-600 dark:stroke-sky-400',
          barClass: 'bg-sky-600 dark:bg-sky-400',
          accentText: 'text-sky-700 dark:text-sky-300',
          primaryBtn:
            'bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950',
        }
      : timer.phase === 'shortBreak'
      ? {
          label: 'Short break',
          shortLabel: 'Short break',
          strokeClass: 'stroke-emerald-600 dark:stroke-emerald-400',
          barClass: 'bg-emerald-600 dark:bg-emerald-400',
          accentText: 'text-emerald-700 dark:text-emerald-300',
          primaryBtn:
            'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950',
        }
      : {
          label: 'Long break',
          shortLabel: 'Long break',
          strokeClass: 'stroke-indigo-600 dark:stroke-indigo-400',
          barClass: 'bg-indigo-600 dark:bg-indigo-400',
          accentText: 'text-indigo-700 dark:text-indigo-300',
          primaryBtn:
            'bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white dark:text-slate-950',
        };

  const activePresetId =
    PRESETS.find(
      (p) =>
        p.focusMinutes === settings.focusMinutes &&
        p.shortBreakMinutes === settings.shortBreakMinutes &&
        p.longBreakMinutes === settings.longBreakMinutes
    )?.id ?? null;

  const formattedClock = formatTimerClock(timer.remainingSeconds);

  const cloudSessionsCountToday = todayCloudSessions?.length ?? 0;
  const cloudFocusedMinutesToday = useMemo(
    () =>
      (todayCloudSessions ?? []).reduce(
        (sum, s) => sum + (s.durationMinutes || 0),
        0
      ),
    [todayCloudSessions]
  );
  const displayedSessionsToday = Math.max(
    timer.completedSessionsToday,
    cloudSessionsCountToday
  );
  const displayedFocusedMinutesToday = Math.max(
    timer.focusedMinutesToday,
    cloudFocusedMinutesToday
  );

  return (
    <section
      aria-label="Pomodoro focus timer"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
    >
      {/* Top Bar: Title, compact metrics, and collapse / settings controls */}
      <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Timer className={`w-4.5 h-4.5 shrink-0 ${phaseMeta.accentText}`} />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                Focus Timer
              </h2>
              <span className="text-xs text-slate-400 dark:text-slate-500" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {timer.collapsed
                  ? `${phaseMeta.shortLabel} · ${formattedClock}`
                  : `${displayedSessionsToday} ${
                      displayedSessionsToday === 1 ? 'session' : 'sessions'
                    } today · ${displayedFocusedMinutesToday}m focused`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {timer.collapsed && (
            <button
              type="button"
              onClick={handleToggleRun}
              aria-label={timer.isRunning ? 'Pause timer' : 'Start timer'}
              className={`min-h-[40px] sm:min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${phaseMeta.primaryBtn}`}
            >
              {timer.isRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Start</span>
                </>
              )}
            </button>
          )}

          {!timer.collapsed && (
            <>
              <button
                type="button"
                onClick={() =>
                  updateSettingsPatch({ soundEnabled: !settings.soundEnabled })
                }
                aria-label={
                  settings.soundEnabled
                    ? 'Mute completion chime'
                    : 'Enable completion chime'
                }
                title={
                  settings.soundEnabled
                    ? 'Completion chime on'
                    : 'Completion chime muted'
                }
                className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                {settings.soundEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                aria-expanded={settingsOpen}
                aria-label="Customize work and break intervals"
                title="Customize intervals"
                className={`min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg flex items-center justify-center transition-colors ${
                  settingsOpen
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() =>
              setTimer((prev) => ({ ...prev, collapsed: !prev.collapsed }))
            }
            aria-expanded={!timer.collapsed}
            aria-label={
              timer.collapsed ? 'Expand focus timer' : 'Collapse focus timer'
            }
            className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
          >
            {timer.collapsed ? (
              <ChevronDown className="w-4.5 h-4.5" />
            ) : (
              <ChevronUp className="w-4.5 h-4.5" />
            )}
          </button>
        </div>
      </div>

      {/* Slim Progress Hairline when collapsed and active */}
      {timer.collapsed && (timer.isRunning || progressRatio > 0) && (
        <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full transition-all duration-300 ${phaseMeta.barClass}`}
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>
      )}

      {/* Expanded Body */}
      {!timer.collapsed && (
        <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-1 border-t border-slate-100 dark:border-slate-800/80 space-y-4">
          {/* Phase Segmented Switcher */}
          <div className="pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Pomodoro interval type"
              className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90"
            >
              {(
                [
                  {
                    id: 'focus',
                    label: `Focus (${settings.focusMinutes}m)`,
                  },
                  {
                    id: 'shortBreak',
                    label: `Short (${settings.shortBreakMinutes}m)`,
                  },
                  {
                    id: 'longBreak',
                    label: `Long (${settings.longBreakMinutes}m)`,
                  },
                ] as const
              ).map((tab) => {
                const active = timer.phase === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSwitchPhase(tab.id)}
                    className={`min-h-[40px] sm:min-h-[32px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums text-center ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Cycle step indicator (quiet unboxed text + slim step bars) */}
            <div className="flex items-center justify-between sm:justify-end gap-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                Cycle {Math.min(timer.cycleCount + 1, settings.sessionsBeforeLongBreak)} of{' '}
                {settings.sessionsBeforeLongBreak}
              </span>
              <div
                className="flex items-center gap-1"
                aria-label={`${timer.cycleCount} of ${settings.sessionsBeforeLongBreak} focus sessions completed in current cycle`}
              >
                {Array.from({ length: settings.sessionsBeforeLongBreak }).map(
                  (_, idx) => {
                    const done = idx < timer.cycleCount;
                    const current = idx === timer.cycleCount && timer.phase === 'focus';
                    return (
                      <span
                        key={idx}
                        className={`h-1.5 w-4 rounded-full transition-colors ${
                          done
                            ? 'bg-sky-600 dark:bg-sky-400'
                            : current
                            ? 'bg-sky-300 dark:bg-sky-700'
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    );
                  }
                )}
              </div>
            </div>
          </div>

          {/* Main Timer Row: Ring + Readout + Controls + Optional Focus Task */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
            <div className="flex items-center gap-4">
              {/* Progress Ring */}
              <div className="relative w-24 h-24 sm:w-22 sm:h-22 shrink-0 flex items-center justify-center">
                <svg
                  className="w-full h-full -rotate-90"
                  viewBox="0 0 96 96"
                  aria-hidden="true"
                >
                  <circle
                    cx="48"
                    cy="48"
                    r={ringRadius}
                    fill="none"
                    strokeWidth="5"
                    className="stroke-slate-100 dark:stroke-slate-800"
                  />
                  <circle
                    cx="48"
                    cy="48"
                    r={ringRadius}
                    fill="none"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className={`transition-[stroke-dashoffset] duration-300 ${phaseMeta.strokeClass}`}
                  />
                </svg>
                <span className="absolute font-mono tabular-nums text-xl sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {formattedClock}
                </span>
              </div>

              {/* Phase label + primary/secondary controls */}
              <div className="min-w-0 space-y-2.5">
                <div>
                  <div className={`text-sm font-semibold ${phaseMeta.accentText}`}>
                    {phaseMeta.label}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {timer.isRunning
                      ? 'Timer running'
                      : progressRatio > 0
                      ? 'Paused'
                      : 'Ready to begin'}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleRun}
                    className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl text-sm sm:text-xs font-semibold inline-flex items-center gap-2 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0 ${phaseMeta.primaryBtn}`}
                  >
                    {timer.isRunning ? (
                      <>
                        <Pause className="w-4 h-4" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        <span>{progressRatio > 0 ? 'Resume' : 'Start'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleReset}
                    aria-label="Reset current interval"
                    title="Reset timer"
                    className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => completeCurrentPhase('skip')}
                    aria-label="Skip to next interval"
                    title="Skip to next interval"
                    className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Active Focus Task Binding */}
            <div className="md:w-72 lg:w-80 space-y-1.5 border-t md:border-t-0 md:border-l border-slate-100 dark:border-slate-800 pt-3 md:pt-0 md:pl-5">
              <label
                htmlFor="pomodoro-task-select"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Focusing on
              </label>
              {focusCandidateTasks.length > 0 ? (
                <div className="space-y-2">
                  <select
                    id="pomodoro-task-select"
                    value={activeTask?.id ?? ''}
                    onChange={(e) =>
                      setTimer((prev) => ({
                        ...prev,
                        activeTaskId: e.target.value || null,
                      }))
                    }
                    className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="">Open focus (no task linked)</option>
                    {focusCandidateTasks.slice(0, 30).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>

                  {activeTask && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectTask(activeTask)}
                        className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2 truncate text-left"
                      >
                        Open task details
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleTaskStatus(activeTask)}
                        className="min-h-[36px] sm:min-h-[30px] px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark done</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  All tasks clear — use open focus for deep work or planning.
                </p>
              )}
            </div>
          </div>

          {/* Inline Completion Notice */}
          {completionBanner && (
            <div
              role="status"
              className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
            >
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {completionBanner}
              </span>
              <button
                type="button"
                onClick={() => setCompletionBanner(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Expandable Interval Customization Panel */}
          {settingsOpen && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Interval presets & custom durations
                </span>
                <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                  {PRESETS.map((preset) => {
                    const isSelected = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          updateSettingsPatch({
                            focusMinutes: preset.focusMinutes,
                            shortBreakMinutes: preset.shortBreakMinutes,
                            longBreakMinutes: preset.longBreakMinutes,
                          })
                        }
                        className={`min-h-[38px] sm:min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 text-center ${
                          isSelected
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor="pomodoro-focus-mins"
                    className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Focus (min)
                  </label>
                  <input
                    id="pomodoro-focus-mins"
                    type="number"
                    min={1}
                    max={120}
                    value={settings.focusMinutes}
                    onChange={(e) =>
                      updateSettingsPatch({
                        focusMinutes: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pomodoro-short-mins"
                    className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Short break (min)
                  </label>
                  <input
                    id="pomodoro-short-mins"
                    type="number"
                    min={1}
                    max={60}
                    value={settings.shortBreakMinutes}
                    onChange={(e) =>
                      updateSettingsPatch({
                        shortBreakMinutes: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pomodoro-long-mins"
                    className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Long break (min)
                  </label>
                  <input
                    id="pomodoro-long-mins"
                    type="number"
                    min={1}
                    max={90}
                    value={settings.longBreakMinutes}
                    onChange={(e) =>
                      updateSettingsPatch({
                        longBreakMinutes: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pomodoro-cycle-len"
                    className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Long break every
                  </label>
                  <input
                    id="pomodoro-cycle-len"
                    type="number"
                    min={2}
                    max={8}
                    value={settings.sessionsBeforeLongBreak}
                    onChange={(e) =>
                      updateSettingsPatch({
                        sessionsBeforeLongBreak: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                  <label className="inline-flex items-center gap-2 cursor-pointer min-h-[36px]">
                    <input
                      type="checkbox"
                      checked={settings.autoStartBreaks}
                      onChange={(e) =>
                        updateSettingsPatch({ autoStartBreaks: e.target.checked })
                      }
                      className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span>Auto-start breaks</span>
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer min-h-[36px]">
                    <input
                      type="checkbox"
                      checked={settings.autoStartFocus}
                      onChange={(e) =>
                        updateSettingsPatch({ autoStartFocus: e.target.checked })
                      }
                      className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span>Auto-start next focus</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
