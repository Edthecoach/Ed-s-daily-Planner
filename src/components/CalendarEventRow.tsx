import React, { useState } from 'react';
import {
  ExternalLink,
  ListPlus,
  MapPin,
  AlertTriangle,
  Check,
  UserPlus,
} from 'lucide-react';
import { Area } from '../types/planner';
import { CalendarEvent, CalendarMapping } from '../types/calendar';
import {
  formatEventTimeRange,
  getEventLocalStartDate,
  resolveEventDisplayColor,
} from '../utils/calendarUtils';
import { formatReadableDate } from '../utils/plannerUtils';

interface CalendarEventRowProps {
  event: CalendarEvent;
  areasMap: Map<string, Area>;
  calendarsMap: Map<string, CalendarMapping>;
  todayStr: string;
  isOverlapping?: boolean;
  showDate?: boolean;
  unknownCoachingCandidate?: { guessedName: string } | null;
  onMakeTaskFromEvent: (event: CalendarEvent) => Promise<void>;
  onCreateCoachingFromEvent?: (
    event: CalendarEvent,
    guessedName: string
  ) => void;
}

export const CalendarEventRow: React.FC<CalendarEventRowProps> = ({
  event,
  areasMap,
  calendarsMap,
  todayStr,
  isOverlapping = false,
  showDate = false,
  unknownCoachingCandidate = null,
  onMakeTaskFromEvent,
  onCreateCoachingFromEvent,
}) => {
  const [creatingTask, setCreatingTask] = useState(false);
  const [createdFeedback, setCreatedFeedback] = useState(false);

  const area = event.areaId ? areasMap.get(event.areaId) : null;
  const displayColor = resolveEventDisplayColor(event, areasMap, calendarsMap);
  const timeRange = formatEventTimeRange(event);
  const startDateStr = getEventLocalStartDate(event);

  const handleMakeTask = async () => {
    if (creatingTask) return;
    setCreatingTask(true);
    try {
      await onMakeTaskFromEvent(event);
      setCreatedFeedback(true);
      setTimeout(() => setCreatedFeedback(false), 2500);
    } finally {
      setCreatingTask(false);
    }
  };

  return (
    <div
      className={`px-4 py-3 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0 transition-colors ${
        isOverlapping
          ? 'bg-amber-50/60 dark:bg-amber-950/25'
          : 'bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          {/* Area Color Dot */}
          <span
            className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
            style={{ backgroundColor: displayColor }}
            aria-hidden="true"
          />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-base sm:text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                {event.title || '(No title)'}
              </span>

              {isOverlapping && (
                <span className="inline-flex items-center gap-1 text-xs sm:text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                  Overlaps
                </span>
              )}
            </div>

            {/* Clean unboxed metadata line */}
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {showDate && (
                <>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {formatReadableDate(startDateStr, todayStr)}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}

              <span className="font-medium text-slate-700 dark:text-slate-300">
                {timeRange}
              </span>

              {area && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{area.name}</span>
                </>
              )}

              {event.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 max-w-[220px] truncate">
                    <MapPin className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                    <span className="truncate">{event.location}</span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Read-only actions: Create client/session, Make task, Open in Google Calendar */}
        <div className="flex items-center gap-1 shrink-0">
          {unknownCoachingCandidate && onCreateCoachingFromEvent && (
            <button
              type="button"
              onClick={() =>
                onCreateCoachingFromEvent(
                  event,
                  unknownCoachingCandidate.guessedName
                )
              }
              title="Create client or session from this event"
              className="min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <UserPlus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden md:inline">Create client or session</span>
              <span className="md:hidden">Coaching</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleMakeTask}
            disabled={creatingTask}
            title="Make task from event"
            className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-0 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            {createdFeedback ? (
              <>
                <Check className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-600 dark:text-emerald-400">Added</span>
              </>
            ) : (
              <>
                <ListPlus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">Make task</span>
              </>
            )}
          </button>

          {event.htmlLink && (
            <a
              href={event.htmlLink}
              target="_blank"
              rel="noopener noreferrer"
              title="Open in Google Calendar"
              aria-label={`Open ${event.title} in Google Calendar`}
              className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] px-2 py-1.5 rounded-xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            >
              <ExternalLink className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
