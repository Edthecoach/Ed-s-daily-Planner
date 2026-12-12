import assert from 'node:assert/strict';
import { CalendarEvent } from '../types/calendar';
import { WorkspaceProject } from '../types/modules';
import { Area, Task } from '../types/planner';
import {
  addCalendarDays,
  computeReviewStreak,
  computeWeeklyCompletionTrend,
  getEventsAttendedInWeek,
  getLocalDateStringInTimeZone,
  getMissedTasksInWeek,
  getNextWeekDayLoad,
  getProjectStallStatusForArea,
  getTasksCompletedInWeek,
  getWeekBounds,
  getWeekBoundsFromInstant,
  groupCompletedByArea,
} from './weeklyReviewStats';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? `t_${Math.random().toString(36).slice(2, 8)}`,
    ownerId: 'u1',
    title: overrides.title ?? 'Sample task',
    notes: overrides.notes ?? '',
    areaId: overrides.areaId !== undefined ? overrides.areaId : 'a1',
    parentId: overrides.parentId !== undefined ? overrides.parentId : null,
    status: overrides.status ?? 'open',
    dueDate: overrides.dueDate !== undefined ? overrides.dueDate : '2026-03-04',
    dueTime: overrides.dueTime !== undefined ? overrides.dueTime : null,
    priority: overrides.priority ?? 'none',
    reminderAt: null,
    reminderRules: [],
    position: overrides.position ?? 0,
    recurrence: overrides.recurrence ?? null,
    seriesId: overrides.seriesId ?? null,
    completedOccurrences: 0,
    skippedDates: overrides.skippedDates ?? [],
    starredDate: null,
    createdAt: new Date('2026-03-01T12:00:00Z'),
    updatedAt: overrides.updatedAt ?? new Date('2026-03-04T12:00:00Z'),
    completedAt: overrides.completedAt !== undefined ? overrides.completedAt : null,
  };
}

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: overrides.id ?? `ev_${Math.random().toString(36).slice(2, 8)}`,
    ownerId: 'u1',
    googleEventId: 'gev_1',
    calendarId: 'primary',
    title: overrides.title ?? 'Team sync',
    description: overrides.description ?? 'Confidential details that should not leak',
    location: '',
    start: overrides.start ?? '2026-03-04T15:00:00Z',
    end: overrides.end ?? '2026-03-04T16:00:00Z',
    allDay: overrides.allDay ?? false,
    status: overrides.status ?? 'confirmed',
    htmlLink: '',
    areaId: null,
    createdAt: null,
    updatedAt: null,
  };
}

// ---------------------------------------------------------------------------
// 1. Standard Monday–Sunday week boundaries & previous-week offset
// ---------------------------------------------------------------------------
{
  // Wednesday 2026-04-15 -> Monday 2026-04-13 .. Sunday 2026-04-19
  const cur = getWeekBounds('2026-04-15', 0);
  assert.equal(cur.weekStart, '2026-04-13');
  assert.equal(cur.weekEnd, '2026-04-19');
  assert.equal(cur.nextWeekStart, '2026-04-20');
  assert.equal(cur.nextWeekEnd, '2026-04-26');
  assert.equal(cur.days.length, 7);
  assert.deepEqual(cur.days, [
    '2026-04-13',
    '2026-04-14',
    '2026-04-15',
    '2026-04-16',
    '2026-04-17',
    '2026-04-18',
    '2026-04-19',
  ]);

  // Sunday 2026-04-19 belongs to the SAME Monday–Sunday week
  const sun = getWeekBounds('2026-04-19', 0);
  assert.equal(sun.weekStart, '2026-04-13');
  assert.equal(sun.weekEnd, '2026-04-19');

  // Previous week offset
  const prev = getWeekBounds('2026-04-15', -1);
  assert.equal(prev.weekStart, '2026-04-06');
  assert.equal(prev.weekEnd, '2026-04-12');
}

// ---------------------------------------------------------------------------
// 2. DST Spring-Forward Week (America/New_York clocks jump forward on Sun 2026-03-08)
// ---------------------------------------------------------------------------
{
  const tz = 'America/New_York';
  // Sunday 2026-03-08 at 23:30 EDT = 2026-03-09T03:30:00Z (already Monday in UTC, still Sunday in NY!)
  const lateSundaySpringForward = new Date('2026-03-09T03:30:00Z');
  assert.equal(
    getLocalDateStringInTimeZone(lateSundaySpringForward, tz),
    '2026-03-08'
  );

  const springWeek = getWeekBoundsFromInstant(lateSundaySpringForward, tz, 0);
  assert.equal(springWeek.weekStart, '2026-03-02');
  assert.equal(springWeek.weekEnd, '2026-03-08');
  assert.equal(springWeek.nextWeekStart, '2026-03-09');
  assert.equal(springWeek.days.length, 7);

  // Monday 2026-03-09 at 00:15 EDT = 2026-03-09T04:15:00Z
  const earlyMondayPostDst = new Date('2026-03-09T04:15:00Z');
  const nextWeek = getWeekBoundsFromInstant(earlyMondayPostDst, tz, 0);
  assert.equal(nextWeek.weekStart, '2026-03-09');
  assert.equal(nextWeek.weekEnd, '2026-03-15');

  // Verify a task completed at 23:30 EDT on DST Sunday counts in Mar 2–8, NOT Mar 9–15
  const completedTasks = [
    makeTask({
      id: 'dst_sun_task',
      status: 'done',
      completedAt: lateSundaySpringForward,
    }),
    makeTask({
      id: 'dst_mon_task',
      status: 'done',
      completedAt: earlyMondayPostDst,
    }),
  ];
  const inSpringWeek = getTasksCompletedInWeek(
    completedTasks,
    '2026-03-02',
    '2026-03-08',
    tz
  );
  assert.deepEqual(
    inSpringWeek.map((t) => t.id),
    ['dst_sun_task']
  );
}

// ---------------------------------------------------------------------------
// 3. DST Fall-Back Week (America/New_York clocks fall back on Sun 2026-11-01)
// ---------------------------------------------------------------------------
{
  const tz = 'America/New_York';
  // Sunday 2026-11-01 at 23:45 EST = 2026-11-02T04:45:00Z (25-hour day)
  const lateSundayFallBack = new Date('2026-11-02T04:45:00Z');
  assert.equal(
    getLocalDateStringInTimeZone(lateSundayFallBack, tz),
    '2026-11-01'
  );
  const fallWeek = getWeekBoundsFromInstant(lateSundayFallBack, tz, 0);
  assert.equal(fallWeek.weekStart, '2026-10-26');
  assert.equal(fallWeek.weekEnd, '2026-11-01');
  assert.equal(fallWeek.nextWeekStart, '2026-11-02');
  assert.equal(addCalendarDays('2026-10-26', 7), '2026-11-02');
}

// ---------------------------------------------------------------------------
// 4. Missed tasks exclude skipped recurring occurrences and Someday tasks
// ---------------------------------------------------------------------------
{
  const tasks: Task[] = [
    makeTask({ id: 'missed_1', status: 'open', dueDate: '2026-03-03' }),
    makeTask({
      id: 'skipped_recur',
      status: 'open',
      dueDate: '2026-03-04',
      skippedDates: ['2026-03-04'],
    }),
    makeTask({ id: 'someday_1', status: 'someday', dueDate: '2026-03-05' }),
    makeTask({ id: 'done_1', status: 'done', dueDate: '2026-03-05' }),
    makeTask({ id: 'future_sat', status: 'open', dueDate: '2026-03-07' }),
  ];

  // Full week check
  const fullWeekMisses = getMissedTasksInWeek(tasks, '2026-03-02', '2026-03-08');
  assert.deepEqual(
    fullWeekMisses.map((t) => t.id),
    ['missed_1', 'future_sat']
  );

  // Mid-week check (reviewing on Friday 2026-03-06 -> Saturday task not missed yet)
  const midWeekMisses = getMissedTasksInWeek(
    tasks,
    '2026-03-02',
    '2026-03-08',
    '2026-03-06'
  );
  assert.deepEqual(
    midWeekMisses.map((t) => t.id),
    ['missed_1']
  );
}

// ---------------------------------------------------------------------------
// 5. Group completed tasks by area & events attended (without detail)
// ---------------------------------------------------------------------------
{
  const areas: Area[] = [
    {
      id: 'a1',
      ownerId: 'u1',
      name: 'Work',
      color: '#2563eb',
      icon: 'Briefcase',
      sortOrder: 0,
      type: 'list',
      archived: false,
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'a2',
      ownerId: 'u1',
      name: 'Fitness',
      color: '#059669',
      icon: 'Activity',
      sortOrder: 1,
      type: 'fitness',
      archived: false,
      createdAt: null,
      updatedAt: null,
    },
  ];
  const completed = [
    makeTask({ id: 'c1', areaId: 'a1', status: 'done' }),
    makeTask({ id: 'c2', areaId: 'a1', status: 'done' }),
    makeTask({ id: 'c3', areaId: 'a2', status: 'done' }),
    makeTask({ id: 'c4', areaId: null, status: 'done' }),
  ];
  const grouped = groupCompletedByArea(completed, areas);
  assert.equal(grouped.total, 4);
  assert.equal(grouped.byArea[0].areaName, 'Work');
  assert.equal(grouped.byArea[0].count, 2);
  assert.equal(grouped.byArea[0].barPercent, 100);
  assert.equal(grouped.byArea[1].barPercent, 50);

  const attended = getEventsAttendedInWeek(
    [
      makeEvent({
        id: 'e1',
        title: 'Design Review',
        start: '2026-03-04T15:00:00Z',
        end: '2026-03-04T16:30:00Z',
      }),
      makeEvent({
        id: 'e2',
        title: 'Cancelled Sync',
        status: 'cancelled',
        start: '2026-03-05T15:00:00Z',
        end: '2026-03-05T16:00:00Z',
      }),
    ],
    '2026-03-02',
    '2026-03-08',
    'UTC'
  );
  assert.equal(attended.length, 1);
  assert.equal(attended[0].title, 'Design Review');
  assert.equal('description' in attended[0], false);
}

// ---------------------------------------------------------------------------
// 6. Overloaded day detection (> 6 tasks OR > 5 hours of events)
// ---------------------------------------------------------------------------
{
  const nextWeekTasks: Task[] = [
    // Monday: exactly 6 tasks -> NOT overloaded
    ...Array.from({ length: 6 }, (_, i) =>
      makeTask({ id: `mon_${i}`, dueDate: '2026-03-09' })
    ),
    // Tuesday: 7 tasks -> OVERLOADED
    ...Array.from({ length: 7 }, (_, i) =>
      makeTask({ id: `tue_${i}`, dueDate: '2026-03-10' })
    ),
  ];

  const nextWeekEvents: CalendarEvent[] = [
    // Wednesday: exactly 5.0h -> NOT overloaded
    makeEvent({
      id: 'wed_ev',
      start: '2026-03-11T09:00:00Z',
      end: '2026-03-11T14:00:00Z',
    }),
    // Thursday: 5.5h -> OVERLOADED
    makeEvent({
      id: 'thu_ev',
      start: '2026-03-12T09:00:00Z',
      end: '2026-03-12T14:30:00Z',
    }),
  ];

  const load = getNextWeekDayLoad(
    nextWeekTasks,
    nextWeekEvents,
    '2026-03-09',
    'UTC'
  );
  assert.equal(load.length, 7);
  assert.equal(load[0].isOverloaded, false); // Mon: 6 tasks
  assert.equal(load[1].isOverloaded, true); // Tue: 7 tasks
  assert.equal(load[2].isOverloaded, false); // Wed: 5.0h
  assert.equal(load[3].isOverloaded, true); // Thu: 5.5h
}

// ---------------------------------------------------------------------------
// 7. Stalled project detection
// ---------------------------------------------------------------------------
{
  const projects: WorkspaceProject[] = [
    {
      id: 'p1',
      ownerId: 'u1',
      areaId: 'a_proj',
      kind: 'writing',
      title: 'Substack Essay',
      summary: '',
      stage: 'drafting',
      targetDate: null,
      metricLabel: 'Words',
      metricCurrent: 500,
      metricTarget: 2000,
      milestones: [],
      notes: '',
      archived: false,
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'p2',
      ownerId: 'u1',
      areaId: 'a_proj',
      kind: 'learning',
      title: 'Rust Book',
      summary: '',
      stage: 'outline',
      targetDate: null,
      metricLabel: 'Chapters',
      metricCurrent: 2,
      metricTarget: 20,
      milestones: [],
      notes: '',
      archived: false,
      createdAt: null,
      updatedAt: null,
    },
  ];
  const tasks = [
    makeTask({
      id: 'pt1',
      areaId: 'a_proj',
      title: 'Substack Essay: finish outline',
      status: 'open',
    }),
  ];

  const statuses = getProjectStallStatusForArea('a_proj', projects, tasks);
  assert.equal(statuses[0].isStalled, false);
  assert.equal(statuses[1].isStalled, true);
}

// ---------------------------------------------------------------------------
// 8. Consecutive review streak & 8-week trend
// ---------------------------------------------------------------------------
{
  const streak = computeReviewStreak(
    [
      { weekStart: '2026-03-02', status: 'in-progress' },
      { weekStart: '2026-02-23', status: 'complete' },
      { weekStart: '2026-02-16', status: 'complete' },
      { weekStart: '2026-02-09', status: 'complete' },
      { weekStart: '2026-01-26', status: 'complete' }, // gap at 2026-02-02
    ],
    '2026-03-02'
  );
  assert.equal(streak, 3);

  const trend = computeWeeklyCompletionTrend(
    [
      makeTask({
        id: 'tr1',
        status: 'done',
        completedAt: new Date('2026-03-04T15:00:00Z'),
      }),
      makeTask({
        id: 'tr2',
        status: 'done',
        completedAt: new Date('2026-03-05T15:00:00Z'),
      }),
      makeTask({
        id: 'tr3',
        status: 'done',
        completedAt: new Date('2026-02-24T15:00:00Z'),
      }),
    ],
    '2026-03-02',
    8,
    'UTC'
  );
  assert.equal(trend.length, 8);
  assert.equal(trend[7].weekStart, '2026-03-02');
  assert.equal(trend[7].count, 2);
  assert.equal(trend[6].weekStart, '2026-02-23');
  assert.equal(trend[6].count, 1);
  assert.equal(trend[0].count, 0);
}

console.log('All weeklyReviewStats tests passed!');
