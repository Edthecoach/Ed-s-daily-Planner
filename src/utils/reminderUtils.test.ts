import assert from 'node:assert/strict';
import {
  applyQuietHours,
  computeCalendarEventReminderUtcDate,
  computeTaskReminderUtcDate,
  isTimeInQuietHours,
  shiftTaskReminderRulesForNextOccurrence,
} from './reminderUtils';
import { DEFAULT_NOTIFICATION_PREFERENCES, TaskReminderRule } from '../types/reminders';

// 1. Default reminder time fallback when dueTime is null
{
  const rule: TaskReminderRule = { id: 'r1', preset: 'at_time', customIso: null };
  const dt = computeTaskReminderUtcDate('2026-05-15', null, '08:00', rule);
  assert.ok(dt, 'Should compute date for dated task without dueTime');
  assert.equal(dt.getFullYear(), 2026);
  assert.equal(dt.getMonth(), 4); // May
  assert.equal(dt.getDate(), 15);
  assert.equal(dt.getHours(), 8);
  assert.equal(dt.getMinutes(), 0);
}

// 2. Offset presets (10m, 30m, 1h, 1d before)
{
  const r10 = computeTaskReminderUtcDate('2026-05-15', '14:00', '08:00', {
    id: 'r10',
    preset: '10m_before',
  });
  assert.ok(r10);
  assert.equal(r10.getHours(), 13);
  assert.equal(r10.getMinutes(), 50);

  const r30 = computeTaskReminderUtcDate('2026-05-15', '14:00', '08:00', {
    id: 'r30',
    preset: '30m_before',
  });
  assert.ok(r30);
  assert.equal(r30.getHours(), 13);
  assert.equal(r30.getMinutes(), 30);

  const r1h = computeTaskReminderUtcDate('2026-05-15', '14:00', '08:00', {
    id: 'r1h',
    preset: '1h_before',
  });
  assert.ok(r1h);
  assert.equal(r1h.getHours(), 13);
  assert.equal(r1h.getMinutes(), 0);

  // 1d_before keeps exact local wall-clock time across DST boundaries
  const r1d = computeTaskReminderUtcDate('2026-03-09', '08:30', '08:00', {
    id: 'r1d',
    preset: '1d_before',
  });
  assert.ok(r1d);
  assert.equal(r1d.getMonth(), 2); // March
  assert.equal(r1d.getDate(), 8);
  assert.equal(r1d.getHours(), 8);
  assert.equal(r1d.getMinutes(), 30);
}

// 3. Quiet hours detection & overnight deferral (22:00 - 06:30)
{
  const lateNight = new Date(2026, 4, 15, 22, 45, 0, 0);
  assert.equal(isTimeInQuietHours(lateNight, '22:00', '06:30'), true);

  const earlyMorning = new Date(2026, 4, 16, 5, 15, 0, 0);
  assert.equal(isTimeInQuietHours(earlyMorning, '22:00', '06:30'), true);

  const daytime = new Date(2026, 4, 16, 10, 0, 0, 0);
  assert.equal(isTimeInQuietHours(daytime, '22:00', '06:30'), false);

  const deferredLate = applyQuietHours(
    lateNight,
    {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '06:30',
      quietHoursAllowHighPriority: true,
    },
    'medium'
  );
  assert.equal(deferredLate.deferredByQuietHours, true);
  assert.equal(deferredLate.effectiveDate.getDate(), 16);
  assert.equal(deferredLate.effectiveDate.getHours(), 6);
  assert.equal(deferredLate.effectiveDate.getMinutes(), 30);

  // High-priority breakthrough
  const highPriority = applyQuietHours(
    lateNight,
    {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '06:30',
      quietHoursAllowHighPriority: true,
    },
    'high'
  );
  assert.equal(highPriority.deferredByQuietHours, false);
  assert.equal(highPriority.effectiveDate.getTime(), lateNight.getTime());
}

// 4. Calendar event reminders skip all-day & cancelled events
{
  const allDayRes = computeCalendarEventReminderUtcDate(
    { allDay: true, status: 'confirmed', start: '2026-05-15' },
    30,
    DEFAULT_NOTIFICATION_PREFERENCES
  );
  assert.equal(allDayRes, null);

  const cancelledRes = computeCalendarEventReminderUtcDate(
    { allDay: false, status: 'cancelled', start: '2026-05-15T15:00:00Z' },
    30,
    DEFAULT_NOTIFICATION_PREFERENCES
  );
  assert.equal(cancelledRes, null);

  const timedRes = computeCalendarEventReminderUtcDate(
    { allDay: false, status: 'confirmed', start: '2026-05-15T15:00:00Z' },
    30,
    { ...DEFAULT_NOTIFICATION_PREFERENCES, quietHoursEnabled: false }
  );
  assert.ok(timedRes);
  assert.equal(
    timedRes.toISOString(),
    new Date('2026-05-15T14:30:00Z').toISOString()
  );
}

// 5. Recurring reminder rule shifting
{
  const shifted = shiftTaskReminderRulesForNextOccurrence(
    [
      { id: 'a', preset: '10m_before' },
      { id: 'b', preset: 'custom', customIso: '2026-05-15T09:15' },
    ],
    '2026-05-15',
    '2026-05-22'
  );
  assert.equal(shifted.length, 2);
  assert.equal(shifted[0].preset, '10m_before');
  assert.equal(shifted[1].customIso, '2026-05-22T09:15');
}

console.log('All reminder utility tests passed.');
