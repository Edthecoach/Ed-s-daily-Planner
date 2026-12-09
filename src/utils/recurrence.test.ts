import {
  describeRecurrence,
  getNextOccurrence,
  shiftReminderWithOffset,
} from './recurrence';
import { RecurrenceRule } from '../types/planner';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `[Recurrence Test Failed] ${message}\n  Expected: ${String(expected)}\n  Actual:   ${String(actual)}`
    );
  }
}

export function runRecurrenceTests(): { passed: number; results: string[] } {
  const results: string[] = [];

  // 1. Skipping past dates when missing multiple weeks (fixed basis)
  {
    const weeklyRule: RecurrenceRule = {
      frequency: 'weekly',
      interval: 1,
      daysOfWeek: [2], // Tuesday
      dayOfMonth: null,
      nthWeekday: null,
      endType: 'never',
      endDate: null,
      endCount: null,
      basis: 'fixed',
    };
    // Task was due 3 weeks ago on Tuesday 2026-11-17, completed on Tuesday 2026-12-08
    const next = getNextOccurrence(
      { recurrence: weeklyRule, dueDate: '2026-11-17', completedOccurrences: 0 },
      '2026-12-08'
    );
    assertEqual(
      next,
      '2026-12-15',
      'Missed 3 weeks of a weekly Tuesday task skips past dates and lands on next future Tuesday'
    );
    results.push('PASS: Missed 3 weeks skips backlog to next future occurrence');
  }

  // 2. Basis: afterCompletion counts from completion date instead of original schedule
  {
    const afterCompletionRule: RecurrenceRule = {
      frequency: 'daily',
      interval: 4,
      daysOfWeek: null,
      dayOfMonth: null,
      nthWeekday: null,
      endType: 'never',
      endDate: null,
      endCount: null,
      basis: 'afterCompletion',
    };
    const next = getNextOccurrence(
      {
        recurrence: afterCompletionRule,
        dueDate: '2026-12-01',
        completedOccurrences: 0,
      },
      '2026-12-08'
    );
    assertEqual(
      next,
      '2026-12-12',
      'afterCompletion basis adds 4 days to completion date 2026-12-08'
    );
    results.push('PASS: afterCompletion basis counts from completion date');
  }

  // 3. Shorter months clamping (31st falls on last day of Feb/April and recovers on 31-day months)
  {
    const monthly31stRule: RecurrenceRule = {
      frequency: 'monthly',
      interval: 1,
      daysOfWeek: null,
      dayOfMonth: 31,
      nthWeekday: null,
      endType: 'never',
      endDate: null,
      endCount: null,
      basis: 'fixed',
    };
    const febNext = getNextOccurrence(
      { recurrence: monthly31stRule, dueDate: '2026-01-31', completedOccurrences: 0 },
      '2026-01-31'
    );
    assertEqual(
      febNext,
      '2026-02-28',
      'Monthly task on the 31st clamps to Feb 28 in non-leap year 2026'
    );

    const marNext = getNextOccurrence(
      { recurrence: monthly31stRule, dueDate: '2026-02-28', completedOccurrences: 1 },
      '2026-02-28'
    );
    assertEqual(
      marNext,
      '2026-03-31',
      'Monthly task with dayOfMonth=31 returns to the 31st in March after February'
    );

    const aprNext = getNextOccurrence(
      { recurrence: monthly31stRule, dueDate: '2026-03-31', completedOccurrences: 2 },
      '2026-03-31'
    );
    assertEqual(
      aprNext,
      '2026-04-30',
      'Monthly task on the 31st clamps to April 30'
    );
    results.push('PASS: Month-end clamping (31st -> Feb 28 -> Mar 31 -> Apr 30)');
  }

  // 4. Monthly nthWeekday ("first Monday")
  {
    const firstMondayRule: RecurrenceRule = {
      frequency: 'monthly',
      interval: 1,
      daysOfWeek: null,
      dayOfMonth: null,
      nthWeekday: { n: 1, weekday: 1 }, // First Monday
      endType: 'never',
      endDate: null,
      endCount: null,
      basis: 'fixed',
    };
    // Dec 2026 first Monday is 2026-12-07; Jan 2027 first Monday is 2027-01-04
    const janFirstMon = getNextOccurrence(
      { recurrence: firstMondayRule, dueDate: '2026-12-07', completedOccurrences: 0 },
      '2026-12-07'
    );
    assertEqual(
      janFirstMon,
      '2027-01-04',
      'First Monday of January 2027 is 2027-01-04'
    );
    results.push('PASS: Monthly nthWeekday rule (first Monday)');
  }

  // 5. DST boundary transition safety (March & November DST transitions)
  {
    const dailyRule: RecurrenceRule = {
      frequency: 'daily',
      interval: 1,
      daysOfWeek: null,
      dayOfMonth: null,
      nthWeekday: null,
      endType: 'never',
      endDate: null,
      endCount: null,
      basis: 'fixed',
    };
    const dstSpring = getNextOccurrence(
      { recurrence: dailyRule, dueDate: '2026-03-07', completedOccurrences: 0 },
      '2026-03-07'
    );
    assertEqual(dstSpring, '2026-03-08', 'DST spring forward has no off-by-one drift');

    const dstFall = getNextOccurrence(
      { recurrence: dailyRule, dueDate: '2026-11-01', completedOccurrences: 0 },
      '2026-11-01'
    );
    assertEqual(dstFall, '2026-11-02', 'DST fall back has no off-by-one drift');
    results.push('PASS: Daylight saving time boundary calculations');
  }

  // 6. End conditions (onDate and afterCount)
  {
    const endDateRule: RecurrenceRule = {
      frequency: 'weekly',
      interval: 1,
      daysOfWeek: [2],
      dayOfMonth: null,
      nthWeekday: null,
      endType: 'onDate',
      endDate: '2026-12-10',
      endCount: null,
      basis: 'fixed',
    };
    const pastEnd = getNextOccurrence(
      { recurrence: endDateRule, dueDate: '2026-12-08', completedOccurrences: 0 },
      '2026-12-08'
    );
    assertEqual(pastEnd, null, 'Returns null when next occurrence exceeds endDate');

    const endCountRule: RecurrenceRule = {
      frequency: 'daily',
      interval: 1,
      daysOfWeek: null,
      dayOfMonth: null,
      nthWeekday: null,
      endType: 'afterCount',
      endDate: null,
      endCount: 3,
      basis: 'fixed',
    };
    // 2 already completed; completing this 3rd occurrence reaches endCount=3
    const reachedCount = getNextOccurrence(
      { recurrence: endCountRule, dueDate: '2026-12-08', completedOccurrences: 2 },
      '2026-12-08'
    );
    assertEqual(reachedCount, null, 'Returns null when completedOccurrences + 1 reaches endCount');
    results.push('PASS: End conditions (onDate and afterCount)');
  }

  // 7. describeRecurrence plain-language summary
  {
    const tueThuRule: RecurrenceRule = {
      frequency: 'weekly',
      interval: 1,
      daysOfWeek: [2, 4],
      dayOfMonth: null,
      nthWeekday: null,
      endType: 'never',
      endDate: null,
      endCount: null,
      basis: 'fixed',
    };
    assertEqual(
      describeRecurrence(tueThuRule),
      'Every week on Tue and Thu',
      'Describes multi-day weekly recurrence in plain language'
    );
    results.push('PASS: describeRecurrence plain-language formatting');
  }

  // 8. Reminder offset shifting
  {
    const shifted = shiftReminderWithOffset(
      '2026-12-08T09:00',
      '2026-12-08',
      '2026-12-15'
    );
    assertEqual(
      shifted,
      '2026-12-15T09:00',
      'Shifts reminder datetime by the exact occurrence day delta'
    );
    results.push('PASS: Reminder offset preserved across occurrences');
  }

  return { passed: results.length, results };
}

// Allow running directly via `npx tsx src/utils/recurrence.test.ts`
const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.some((arg) => arg.includes('recurrence.test'));

if (isDirectExecution) {
  const report = runRecurrenceTests();
  console.log(`Executed ${report.passed} recurrence test suites:`);
  for (const line of report.results) {
    console.log(`  ${line}`);
  }
}
