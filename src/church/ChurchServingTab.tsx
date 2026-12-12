import React, { useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Link2,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { CalendarEvent, CalendarMapping } from '../types/calendar';
import {
  getEventLocalStartDate,
  isEventUpcomingFromDate,
} from '../utils/calendarUtils';
import { CalendarEventRow } from '../components/CalendarEventRow';
import {
  ChurchMeeting,
  ChurchRecurringEvent,
  RecurringEventCadence,
  ServiceRole,
  ServiceScheduleMode,
  WEEKDAY_NAMES_FULL,
  WEEKDAY_NAMES_SHORT,
} from './types';
import {
  calculateAttendanceStreak,
  formatShortDateYmd,
  getUpcomingServingSchedule,
} from './churchStats';
import {
  addChurchMeetingActionAsTask,
  createChurchMeeting,
  createChurchRecurringEvent,
  createServiceRole,
  deleteChurchMeeting,
  deleteChurchRecurringEvent,
  deleteServiceRole,
  logRecurringEventAttendance,
  updateChurchMeeting,
  updateServiceRole,
} from './churchRepository';

interface ChurchServingTabProps {
  uid: string;
  area: Area;
  serviceRoles: ServiceRole[];
  recurringEvents: ChurchRecurringEvent[];
  meetings: ChurchMeeting[];
  allTasks: Task[];
  events: CalendarEvent[];
  areasMap: Map<string, Area>;
  calendarsMap: Map<string, CalendarMapping>;
  todayYmd: string;
  onToggleTask: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onMakeTaskFromEvent: (event: CalendarEvent) => Promise<void>;
}

type ServingSection = 'schedule' | 'recurring' | 'meetings' | 'calendar';

const SCHEDULE_MODE_LABELS: Record<ServiceScheduleMode, string> = {
  dates: 'Specific dates',
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly_nth: 'Monthly (nth weekday)',
  both: 'Recurring + specific dates',
};

const CADENCE_LABELS: Record<RecurringEventCadence, string> = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
};

function formatTime12h(hhmm: string | null): string {
  if (!hhmm) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${mStr || '00'} ${suffix}`;
}

export const ChurchServingTab: React.FC<ChurchServingTabProps> = ({
  uid,
  area,
  serviceRoles,
  recurringEvents,
  meetings,
  allTasks,
  events,
  areasMap,
  calendarsMap,
  todayYmd,
  onToggleTask,
  onSelectTask,
  onMakeTaskFromEvent,
}) => {
  const [section, setSection] = useState<ServingSection>('schedule');
  const [showArchivedRoles, setShowArchivedRoles] = useState(false);

  // Role modal state
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState<ServiceRole | null>(null);
  const [roleTitle, setRoleTitle] = useState('');
  const [roleMinistry, setRoleMinistry] = useState('');
  const [roleMode, setRoleMode] = useState<ServiceScheduleMode>('monthly_nth');
  const [roleSpecificDates, setRoleSpecificDates] = useState<string[]>([]);
  const [roleNewDate, setRoleNewDate] = useState(todayYmd);
  const [roleWeekday, setRoleWeekday] = useState<number>(0);
  const [roleNthWeeks, setRoleNthWeeks] = useState<number[]>([1, 3]);
  const [roleStartDate, setRoleStartDate] = useState(todayYmd);
  const [roleStartTime, setRoleStartTime] = useState('09:30');
  const [roleContact, setRoleContact] = useState('');
  const [roleNotes, setRoleNotes] = useState('');
  const [savingRole, setSavingRole] = useState(false);

  // Recurring event modal state
  const [showRecurringModal, setShowRecurringModal] = useState(false);
  const [recTitle, setRecTitle] = useState('');
  const [recCadence, setRecCadence] = useState<RecurringEventCadence>('weekly');
  const [recWeekday, setRecWeekday] = useState<number>(0);
  const [recStartTime, setRecStartTime] = useState('10:00');
  const [savingRec, setSavingRec] = useState(false);
  const [attendanceDateByEvent, setAttendanceDateByEvent] = useState<Record<string, string>>({});

  // Meeting modal state
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<ChurchMeeting | null>(null);
  const [meetTitle, setMeetTitle] = useState('');
  const [meetGroup, setMeetGroup] = useState('');
  const [meetDate, setMeetDate] = useState(todayYmd);
  const [meetTime, setMeetTime] = useState('18:30');
  const [meetAgenda, setMeetAgenda] = useState('');
  const [meetNotes, setMeetNotes] = useState('');
  const [savingMeeting, setSavingMeeting] = useState(false);

  // Meeting detail expand + inline action item form
  const [expandedMeetingId, setExpandedMeetingId] = useState<string | null>(null);
  const [actionTitleByMeeting, setActionTitleByMeeting] = useState<Record<string, string>>({});
  const [actionDueByMeeting, setActionDueByMeeting] = useState<Record<string, string>>({});
  const [addingActionFor, setAddingActionFor] = useState<string | null>(null);

  const areaRoles = useMemo(
    () => serviceRoles.filter((r) => r.areaId === area.id),
    [serviceRoles, area.id]
  );

  const activeRoles = useMemo(
    () => areaRoles.filter((r) => !r.archived),
    [areaRoles]
  );

  const archivedRoles = useMemo(
    () => areaRoles.filter((r) => r.archived),
    [areaRoles]
  );

  const upcoming8Weeks = useMemo(
    () => getUpcomingServingSchedule(activeRoles, todayYmd, 56),
    [activeRoles, todayYmd]
  );

  const areaRecurring = useMemo(
    () => recurringEvents.filter((e) => e.areaId === area.id && !e.archived),
    [recurringEvents, area.id]
  );

  const areaMeetings = useMemo(
    () => meetings.filter((m) => m.areaId === area.id),
    [meetings, area.id]
  );

  const tasksById = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of allTasks) map.set(t.id, t);
    return map;
  }, [allTasks]);

  const churchCalendarEvents = useMemo(
    () =>
      events
        .filter(
          (e) =>
            e.areaId === area.id &&
            e.status !== 'cancelled' &&
            isEventUpcomingFromDate(e, todayYmd)
        )
        .sort((a, b) => {
          const aDate = getEventLocalStartDate(a);
          const bDate = getEventLocalStartDate(b);
          if (aDate !== bDate) return aDate.localeCompare(bDate);
          return a.start.localeCompare(b.start);
        }),
    [events, area.id, todayYmd]
  );

  const openNewRoleModal = () => {
    setEditingRole(null);
    setRoleTitle('');
    setRoleMinistry('');
    setRoleMode('monthly_nth');
    setRoleSpecificDates([]);
    setRoleNewDate(todayYmd);
    setRoleWeekday(0);
    setRoleNthWeeks([1, 3]);
    setRoleStartDate(todayYmd);
    setRoleStartTime('09:30');
    setRoleContact('');
    setRoleNotes('');
    setShowRoleModal(true);
  };

  const openEditRoleModal = (role: ServiceRole) => {
    setEditingRole(role);
    setRoleTitle(role.title);
    setRoleMinistry(role.ministry);
    setRoleMode(role.scheduleMode);
    setRoleSpecificDates(role.specificDates);
    setRoleNewDate(todayYmd);
    setRoleWeekday(role.weekday ?? 0);
    setRoleNthWeeks(role.nthWeeks.length > 0 ? role.nthWeeks : [1]);
    setRoleStartDate(role.startDate || todayYmd);
    setRoleStartTime(role.startTime || '');
    setRoleContact(role.contact);
    setRoleNotes(role.notes);
    setShowRoleModal(true);
  };

  const handleToggleNthWeek = (n: number) => {
    setRoleNthWeeks((prev) =>
      prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n].sort()
    );
  };

  const handleAddSpecificDate = () => {
    if (!roleNewDate) return;
    setRoleSpecificDates((prev) =>
      Array.from(new Set([...prev, roleNewDate])).sort()
    );
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleTitle.trim() || savingRole) return;
    setSavingRole(true);
    try {
      const payload = {
        title: roleTitle.trim(),
        ministry: roleMinistry.trim(),
        scheduleMode: roleMode,
        specificDates:
          roleMode === 'dates' || roleMode === 'both' ? roleSpecificDates : [],
        weekday: roleMode === 'dates' ? null : roleWeekday,
        nthWeeks:
          roleMode === 'monthly_nth' || roleMode === 'both' ? roleNthWeeks : [],
        startDate: roleMode === 'biweekly' ? roleStartDate || todayYmd : null,
        startTime: roleStartTime || null,
        contact: roleContact.trim(),
        notes: roleNotes,
      };
      if (editingRole) {
        await updateServiceRole(editingRole.id, payload);
      } else {
        await createServiceRole(uid, { areaId: area.id, ...payload });
      }
      setShowRoleModal(false);
    } finally {
      setSavingRole(false);
    }
  };

  const handleSaveRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recTitle.trim() || savingRec) return;
    setSavingRec(true);
    try {
      await createChurchRecurringEvent(uid, {
        areaId: area.id,
        title: recTitle.trim(),
        cadence: recCadence,
        weekday: recWeekday,
        startTime: recStartTime || null,
      });
      setRecTitle('');
      setShowRecurringModal(false);
    } finally {
      setSavingRec(false);
    }
  };

  const openNewMeetingModal = () => {
    setEditingMeeting(null);
    setMeetTitle('');
    setMeetGroup('');
    setMeetDate(todayYmd);
    setMeetTime('18:30');
    setMeetAgenda('');
    setMeetNotes('');
    setShowMeetingModal(true);
  };

  const openEditMeetingModal = (m: ChurchMeeting) => {
    setEditingMeeting(m);
    setMeetTitle(m.title);
    setMeetGroup(m.groupName);
    setMeetDate(m.date);
    setMeetTime(m.startTime || '');
    setMeetAgenda(m.agenda);
    setMeetNotes(m.notes);
    setShowMeetingModal(true);
  };

  const handleSaveMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetTitle.trim() || savingMeeting) return;
    setSavingMeeting(true);
    try {
      if (editingMeeting) {
        await updateChurchMeeting(editingMeeting.id, {
          title: meetTitle.trim(),
          groupName: meetGroup.trim(),
          date: meetDate || todayYmd,
          startTime: meetTime || null,
          agenda: meetAgenda,
          notes: meetNotes,
        });
      } else {
        const newId = await createChurchMeeting(uid, {
          areaId: area.id,
          title: meetTitle.trim(),
          groupName: meetGroup.trim(),
          date: meetDate || todayYmd,
          startTime: meetTime || null,
          agenda: meetAgenda,
          notes: meetNotes,
        });
        setExpandedMeetingId(newId);
      }
      setShowMeetingModal(false);
    } finally {
      setSavingMeeting(false);
    }
  };

  const handleAddMeetingAction = async (meeting: ChurchMeeting) => {
    const title = (actionTitleByMeeting[meeting.id] || '').trim();
    if (!title || addingActionFor === meeting.id) return;
    const due = actionDueByMeeting[meeting.id] || null;
    setAddingActionFor(meeting.id);
    try {
      await addChurchMeetingActionAsTask(uid, meeting, title, due);
      setActionTitleByMeeting((prev) => ({ ...prev, [meeting.id]: '' }));
      setActionDueByMeeting((prev) => ({ ...prev, [meeting.id]: '' }));
    } finally {
      setAddingActionFor(null);
    }
  };

  const handleLinkEventToRole = async (eventId: string, nextRoleId: string) => {
    // Unlink from any role that currently has this eventId
    for (const role of activeRoles) {
      const hasLink = role.linkedCalendarEventIds.includes(eventId);
      if (hasLink && role.id !== nextRoleId) {
        await updateServiceRole(role.id, {
          linkedCalendarEventIds: role.linkedCalendarEventIds.filter(
            (id) => id !== eventId
          ),
        });
      } else if (!hasLink && role.id === nextRoleId) {
        await updateServiceRole(role.id, {
          linkedCalendarEventIds: [...role.linkedCalendarEventIds, eventId],
        });
      }
    }
  };

  const getLinkedRoleForEvent = (eventId: string): ServiceRole | undefined =>
    activeRoles.find((r) => r.linkedCalendarEventIds.includes(eventId));

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-800 rounded-md p-0.5 bg-white dark:bg-slate-900">
          {(
            [
              { id: 'schedule', label: 'Roles & 8-Week Schedule', count: upcoming8Weeks.length },
              { id: 'recurring', label: 'Recurring Services', count: areaRecurring.length },
              { id: 'meetings', label: 'Meetings', count: areaMeetings.length },
              { id: 'calendar', label: 'Calendar Events', count: churchCalendarEvents.length },
            ] as Array<{ id: ServingSection; label: string; count: number }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors ${
                section === item.id
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
              {item.count > 0 && (
                <span className="ml-1.5 tabular-nums opacity-75">{item.count}</span>
              )}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {section === 'schedule' && (
            <button
              type="button"
              onClick={openNewRoleModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              Add serving role
            </button>
          )}
          {section === 'recurring' && (
            <button
              type="button"
              onClick={() => setShowRecurringModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              Add recurring event
            </button>
          )}
          {section === 'meetings' && (
            <button
              type="button"
              onClick={openNewMeetingModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              New meeting
            </button>
          )}
        </div>
      </div>

      {/* SECTION 1: 8-Week Upcoming Serving Schedule + Roles */}
      {section === 'schedule' && (
        <div className="space-y-5">
          {/* Upcoming 8 weeks */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Upcoming serving schedule (next 8 weeks)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                  <Bell className="w-3 h-3 shrink-0" />
                  Automatic day-before (6:00 PM) and morning-of reminders are scheduled for upcoming serving dates.
                </p>
              </div>
            </div>

            {upcoming8Weeks.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No serving dates scheduled in the next 8 weeks. Add a serving role to populate your schedule.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {upcoming8Weeks.map((occ) => {
                  const isToday = occ.date === todayYmd;
                  return (
                    <div
                      key={`${occ.roleId}_${occ.date}`}
                      className="px-4 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-semibold tabular-nums ${
                              isToday
                                ? 'text-indigo-600 dark:text-indigo-400'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {isToday ? 'Today' : formatShortDateYmd(occ.date)}
                          </span>
                          {occ.startTime && (
                            <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                              · {formatTime12h(occ.startTime)}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {occ.roleTitle}
                        </p>
                      </div>
                      <div className="text-right text-xs text-slate-500 dark:text-slate-400 shrink-0">
                        {occ.ministry && <div>{occ.ministry}</div>}
                        {occ.contact && (
                          <div className="text-[11px] text-slate-400 dark:text-slate-500">
                            {occ.contact}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Service Roles Directory */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Your serving roles ({activeRoles.length})
              </h3>
              {archivedRoles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchivedRoles((v) => !v)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {showArchivedRoles ? 'Hide archived' : `Show archived (${archivedRoles.length})`}
                </button>
              )}
            </div>

            {activeRoles.length === 0 ? (
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 bg-white dark:bg-slate-900 text-center text-xs text-slate-500 dark:text-slate-400">
                Add roles like Usher, Nursery, Worship Team, Greeter, or Tech Booth with specific dates or a rotation pattern.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {activeRoles.map((role) => {
                  const nextOcc = upcoming8Weeks.find((u) => u.roleId === role.id);
                  return (
                    <div
                      key={role.id}
                      className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {role.title}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {[
                              role.ministry,
                              SCHEDULE_MODE_LABELS[role.scheduleMode],
                              role.weekday !== null && role.scheduleMode !== 'dates'
                                ? WEEKDAY_NAMES_FULL[role.weekday]
                                : '',
                              role.startTime ? formatTime12h(role.startTime) : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditRoleModal(role)}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            title="Edit role"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateServiceRole(role.id, { archived: true })}
                            className="p-1 text-slate-400 hover:text-amber-600"
                            title="Archive role"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteServiceRole(role.id)}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="Delete role"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {nextOcc && (
                        <p className="text-xs text-indigo-600 dark:text-indigo-400 font-medium tabular-nums">
                          Next: {formatShortDateYmd(nextOcc.date)}
                        </p>
                      )}
                      {role.contact && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Contact: {role.contact}
                        </p>
                      )}
                      {role.notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {role.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {showArchivedRoles && archivedRoles.length > 0 && (
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900 opacity-80">
                {archivedRoles.map((role) => (
                  <div
                    key={role.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-slate-600 dark:text-slate-300">
                      {role.title} {role.ministry ? `· ${role.ministry}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateServiceRole(role.id, { archived: false })}
                      className="text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: Recurring Church Events & Attendance Log */}
      {section === 'recurring' && (
        <div className="space-y-3">
          {areaRecurring.length === 0 ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-8 bg-white dark:bg-slate-900 text-center space-y-2">
              <Repeat className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Track recurring services and gatherings
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add Sunday worship, small group, or choir rehearsal and log attended or missed dates.
              </p>
            </div>
          ) : (
            areaRecurring.map((ev) => {
              const stats = calculateAttendanceStreak(ev);
              const selectedDate = attendanceDateByEvent[ev.id] || todayYmd;
              const existingOnDate = ev.attendanceLog.find(
                (entry) => entry.date === selectedDate
              );
              return (
                <div
                  key={ev.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ev.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {CADENCE_LABELS[ev.cadence]} · {WEEKDAY_NAMES_FULL[ev.weekday]}
                        {ev.startTime ? ` · ${formatTime12h(ev.startTime)}` : ''}
                        {' · '}
                        Streak: {stats.currentStreak}
                        {stats.totalLogged > 0
                          ? ` · ${stats.attendedCount}/${stats.totalLogged} attended`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteChurchRecurringEvent(ev.id)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      title="Delete recurring event"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Quick Attendance Log Row */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) =>
                        setAttendanceDateByEvent((prev) => ({
                          ...prev,
                          [ev.id]: e.target.value,
                        }))
                      }
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        logRecurringEventAttendance(ev, selectedDate, 'attended')
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border ${
                        existingOnDate?.status === 'attended'
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Attended
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        logRecurringEventAttendance(ev, selectedDate, 'missed')
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border ${
                        existingOnDate?.status === 'missed'
                          ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                      Missed
                    </button>
                  </div>

                  {ev.attendanceLog.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>Recent:</span>
                      {ev.attendanceLog.slice(0, 8).map((entry) => (
                        <span
                          key={entry.date}
                          className={
                            entry.status === 'attended'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400 line-through'
                          }
                        >
                          {formatShortDateYmd(entry.date)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SECTION 3: Committee & Group Meetings */}
      {section === 'meetings' && (
        <div className="space-y-3">
          {areaMeetings.length === 0 ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-8 bg-white dark:bg-slate-900 text-center space-y-2">
              <Users className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Committee &amp; ministry meetings
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Keep agendas, notes, and turn action items directly into Church tasks.
              </p>
            </div>
          ) : (
            areaMeetings.map((meeting) => {
              const isOpen = expandedMeetingId === meeting.id;
              return (
                <div
                  key={meeting.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900"
                >
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedMeetingId(isOpen ? null : meeting.id)
                      }
                      className="flex items-center gap-2 text-left min-w-0 flex-1"
                    >
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {meeting.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {[
                            formatShortDateYmd(meeting.date),
                            meeting.startTime ? formatTime12h(meeting.startTime) : '',
                            meeting.groupName,
                            meeting.actionItems.length > 0
                              ? `${meeting.actionItems.length} action item${meeting.actionItems.length === 1 ? '' : 's'}`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditMeetingModal(meeting)}
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        title="Edit meeting"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteChurchMeeting(meeting.id)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                        title="Delete meeting"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-4">
                      {meeting.agenda && (
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            Agenda
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                            {meeting.agenda}
                          </p>
                        </div>
                      )}

                      {meeting.notes && (
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            Notes
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                            {meeting.notes}
                          </p>
                        </div>
                      )}

                      {/* Action items synced to Church tasks */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                          <ClipboardList className="w-3.5 h-3.5" />
                          Action items (saved as Church tasks)
                        </div>

                        {meeting.actionItems.length > 0 && (
                          <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800">
                            {meeting.actionItems.map((item) => {
                              const linkedTask = item.linkedTaskId
                                ? tasksById.get(item.linkedTaskId)
                                : undefined;
                              const isDone = linkedTask
                                ? linkedTask.status === 'done'
                                : item.done;
                              return (
                                <div
                                  key={item.id}
                                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (linkedTask) {
                                          onToggleTask(linkedTask);
                                        }
                                      }}
                                      disabled={!linkedTask}
                                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                        isDone
                                          ? 'border-emerald-500 bg-emerald-500 text-white'
                                          : 'border-slate-300 dark:border-slate-600'
                                      }`}
                                    >
                                      {isDone && <Check className="w-2.5 h-2.5" />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (linkedTask) onSelectTask(linkedTask);
                                      }}
                                      className={`text-left truncate ${
                                        isDone
                                          ? 'line-through text-slate-400'
                                          : 'text-slate-800 dark:text-slate-200 hover:underline'
                                      }`}
                                    >
                                      {linkedTask ? linkedTask.title : item.title}
                                    </button>
                                  </div>
                                  {(linkedTask?.dueDate || item.dueDate) && (
                                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                                      {formatShortDateYmd(
                                        (linkedTask?.dueDate || item.dueDate) as string
                                      )}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            placeholder="Add action item as Church task..."
                            value={actionTitleByMeeting[meeting.id] || ''}
                            onChange={(e) =>
                              setActionTitleByMeeting((prev) => ({
                                ...prev,
                                [meeting.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddMeetingAction(meeting);
                              }
                            }}
                            className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="date"
                            value={actionDueByMeeting[meeting.id] || ''}
                            onChange={(e) =>
                              setActionDueByMeeting((prev) => ({
                                ...prev,
                                [meeting.id]: e.target.value,
                              }))
                            }
                            className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-300"
                          />
                          <button
                            type="button"
                            disabled={
                              !(actionTitleByMeeting[meeting.id] || '').trim() ||
                              addingActionFor === meeting.id
                            }
                            onClick={() => handleAddMeetingAction(meeting)}
                            className="px-3 py-1.5 rounded text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
                          >
                            Add task
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SECTION 4: Synced Church Google Calendar Events */}
      {section === 'calendar' && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upcoming Google Calendar events mapped to the Church area. Link any event to one of your serving roles or create a follow-up task.
          </p>
          {churchCalendarEvents.length === 0 ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-8 bg-white dark:bg-slate-900 text-center space-y-1.5">
              <Calendar className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No upcoming Church calendar events
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Connect a Google Calendar in Settings and assign it to the Church area to see events here.
              </p>
            </div>
          ) : (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
              {churchCalendarEvents.slice(0, 40).map((ev) => {
                const linkedRole = getLinkedRoleForEvent(ev.id);
                return (
                  <div key={ev.id} className="p-2.5 space-y-1.5">
                    <CalendarEventRow
                      event={ev}
                      areasMap={areasMap}
                      calendarsMap={calendarsMap}
                      todayStr={todayYmd}
                      showDate
                      onMakeTaskFromEvent={onMakeTaskFromEvent}
                    />
                    {activeRoles.length > 0 && (
                      <div className="pl-2 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <Link2 className="w-3 h-3 shrink-0" />
                        <span>Serving role link:</span>
                        <select
                          value={linkedRole?.id || ''}
                          onChange={(e) => handleLinkEventToRole(ev.id, e.target.value)}
                          className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200"
                        >
                          <option value="">Not linked</option>
                          {activeRoles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.title}
                            </option>
                          ))}
                        </select>
                        {linkedRole && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            Linked
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: Add / Edit Service Role */}
      {showRoleModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRole}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingRole ? 'Edit serving role' : 'New serving role'}
              </h3>
              <button
                type="button"
                onClick={() => setShowRoleModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Role title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Welcome Team, Sound Desk"
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Ministry / team
                </label>
                <input
                  type="text"
                  placeholder="e.g., Hospitality, Kids, Worship"
                  value={roleMinistry}
                  onChange={(e) => setRoleMinistry(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Schedule pattern
                </label>
                <select
                  value={roleMode}
                  onChange={(e) => setRoleMode(e.target.value as ServiceScheduleMode)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(SCHEDULE_MODE_LABELS) as ServiceScheduleMode[]).map(
                    (m) => (
                      <option key={m} value={m}>
                        {SCHEDULE_MODE_LABELS[m]}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Start time (optional)
                </label>
                <div className="relative">
                  <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="time"
                    value={roleStartTime}
                    onChange={(e) => setRoleStartTime(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            {roleMode !== 'dates' && (
              <div className="space-y-3 p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Day of week
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_NAMES_SHORT.map((name, idx) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setRoleWeekday(idx)}
                        className={`px-2.5 py-1 rounded text-xs font-medium border ${
                          roleWeekday === idx
                            ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>

                {(roleMode === 'monthly_nth' || roleMode === 'both') && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Which weeks of the month?
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => handleToggleNthWeek(n)}
                          className={`px-2.5 py-1 rounded text-xs font-medium border ${
                            roleNthWeeks.includes(n)
                              ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {n === 1
                            ? '1st'
                            : n === 2
                              ? '2nd'
                              : n === 3
                                ? '3rd'
                                : `${n}th`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {roleMode === 'biweekly' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Starting on date
                    </label>
                    <input
                      type="date"
                      value={roleStartDate}
                      onChange={(e) => setRoleStartDate(e.target.value)}
                      className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>
            )}

            {(roleMode === 'dates' || roleMode === 'both') && (
              <div className="space-y-2 p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Specific serving dates
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={roleNewDate}
                    onChange={(e) => setRoleNewDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAddSpecificDate}
                    className="px-3 py-1.5 rounded text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                  >
                    Add date
                  </button>
                </div>
                {roleSpecificDates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {roleSpecificDates.map((d) => (
                      <span
                        key={d}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 tabular-nums"
                      >
                        {formatShortDateYmd(d)}
                        <button
                          type="button"
                          onClick={() =>
                            setRoleSpecificDates((prev) => prev.filter((x) => x !== d))
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Coordinator / contact (optional)
              </label>
              <input
                type="text"
                placeholder="Name, phone, or email"
                value={roleContact}
                onChange={(e) => setRoleContact(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Notes (arrival time, setup checklist, etc.)
              </label>
              <textarea
                rows={2}
                value={roleNotes}
                onChange={(e) => setRoleNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRoleModal(false)}
                className="px-3.5 py-2 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!roleTitle.trim() || savingRole}
                className="px-4 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
              >
                {savingRole ? 'Saving...' : editingRole ? 'Save changes' : 'Create role'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add Recurring Event */}
      {showRecurringModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRecurring}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Add recurring church event
              </h3>
              <button
                type="button"
                onClick={() => setShowRecurringModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Event title
              </label>
              <input
                type="text"
                required
                placeholder="e.g., Sunday Worship, Wednesday Small Group"
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Cadence
                </label>
                <select
                  value={recCadence}
                  onChange={(e) => setRecCadence(e.target.value as RecurringEventCadence)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Day
                </label>
                <select
                  value={recWeekday}
                  onChange={(e) => setRecWeekday(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                >
                  {WEEKDAY_NAMES_FULL.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Time (optional)
              </label>
              <input
                type="time"
                value={recStartTime}
                onChange={(e) => setRecStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRecurringModal(false)}
                className="px-3.5 py-2 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!recTitle.trim() || savingRec}
                className="px-4 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
              >
                {savingRec ? 'Adding...' : 'Add event'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add / Edit Committee Meeting */}
      {showMeetingModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMeeting}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingMeeting ? 'Edit meeting' : 'New committee or group meeting'}
              </h3>
              <button
                type="button"
                onClick={() => setShowMeetingModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Meeting title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Elders monthly meeting"
                  value={meetTitle}
                  onChange={(e) => setMeetTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Committee / group
                </label>
                <input
                  type="text"
                  placeholder="e.g., Missions, Finance, Deacons"
                  value={meetGroup}
                  onChange={(e) => setMeetGroup(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={meetDate}
                  onChange={(e) => setMeetDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Time (optional)
                </label>
                <input
                  type="time"
                  value={meetTime}
                  onChange={(e) => setMeetTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Agenda
              </label>
              <textarea
                rows={3}
                placeholder="Topics to cover..."
                value={meetAgenda}
                onChange={(e) => setMeetAgenda(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Meeting notes
              </label>
              <textarea
                rows={4}
                placeholder="Decisions, prayer points, follow-ups..."
                value={meetNotes}
                onChange={(e) => setMeetNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowMeetingModal(false)}
                className="px-3.5 py-2 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!meetTitle.trim() || savingMeeting}
                className="px-4 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
              >
                {savingMeeting
                  ? 'Saving...'
                  : editingMeeting
                    ? 'Save changes'
                    : 'Create meeting'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
