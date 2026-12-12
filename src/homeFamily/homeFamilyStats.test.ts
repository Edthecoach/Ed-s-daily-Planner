import assert from 'node:assert/strict';
import {
  buildUpcomingDatesTimeline,
  calculateAgeOnDate,
  calculateNextMaintenanceDueDate,
  computeItemAnnualCosts,
  computeMaintenanceAnnualCosts,
  evaluateContactStatus,
  evaluateMaintenanceStatus,
  getNextAnnualOccurrence,
  parseMultilineListItems,
} from './homeFamilyStats';
import { FamilyDateRecord, MaintenanceItem, Person } from './types';

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

// 1. Maintenance next-due calculations including 31st-of-month clamping & leap years
runTest('Monthly interval ending on the 31st clamps properly (non-leap & leap years)', () => {
  // Jan 31 + 1 month -> Feb 28 (non-leap) and Feb 29 (leap)
  assert.equal(calculateNextMaintenanceDueDate('2026-01-31', 1, 'months'), '2026-02-28');
  assert.equal(calculateNextMaintenanceDueDate('2024-01-31', 1, 'months'), '2024-02-29');
  // Mar 31 + 1 month -> Apr 30
  assert.equal(calculateNextMaintenanceDueDate('2026-03-31', 1, 'months'), '2026-04-30');
  // Jan 31 + 3 months -> Apr 30
  assert.equal(calculateNextMaintenanceDueDate('2026-01-31', 3, 'months'), '2026-04-30');
  // Oct 31 + 1 month -> Nov 30
  assert.equal(calculateNextMaintenanceDueDate('2026-10-31', 1, 'months'), '2026-11-30');
  // Aug 31 + 6 months -> Feb 28 next year
  assert.equal(calculateNextMaintenanceDueDate('2025-08-31', 6, 'months'), '2026-02-28');
});

runTest('Days, weeks, and yearly leap-day intervals calculate accurately', () => {
  assert.equal(calculateNextMaintenanceDueDate('2026-03-28', 5, 'days'), '2026-04-02');
  assert.equal(calculateNextMaintenanceDueDate('2026-01-01', 2, 'weeks'), '2026-01-15');
  // Feb 29 + 1 year -> Feb 28 in non-leap year; + 4 years -> Feb 29 in next leap year
  assert.equal(calculateNextMaintenanceDueDate('2024-02-29', 1, 'years'), '2025-02-28');
  assert.equal(calculateNextMaintenanceDueDate('2024-02-29', 4, 'years'), '2028-02-29');
});

// 2. Maintenance status classification (date + mileage) & annual cost totals
runTest('Maintenance status groups items by date and vehicle mileage', () => {
  const mileageMap = new Map<string, number>([['veh_1', 65200]]);

  const overdueByDate = evaluateMaintenanceStatus(
    { nextDue: '2026-05-01', vehicleId: null, nextDueMileage: null },
    '2026-05-10',
    mileageMap
  );
  assert.equal(overdueByDate.group, 'overdue');
  assert.equal(overdueByDate.dueByDate, true);

  const overdueByMiles = evaluateMaintenanceStatus(
    { nextDue: '2026-09-01', vehicleId: 'veh_1', nextDueMileage: 65000 },
    '2026-05-10',
    mileageMap
  );
  assert.equal(overdueByMiles.group, 'overdue');
  assert.equal(overdueByMiles.dueByMileage, true);
  assert.equal(overdueByMiles.milesRemaining, -200);

  const dueSoonByMiles = evaluateMaintenanceStatus(
    { nextDue: '2026-11-01', vehicleId: 'veh_1', nextDueMileage: 65500 },
    '2026-05-10',
    mileageMap
  );
  assert.equal(dueSoonByMiles.group, 'due_soon');
  assert.equal(dueSoonByMiles.dueByMileage, true);

  const laterItem = evaluateMaintenanceStatus(
    { nextDue: '2026-07-15', vehicleId: null, nextDueMileage: null },
    '2026-05-10',
    mileageMap
  );
  assert.equal(laterItem.group, 'later');
});

runTest('Maintenance annual cost totals sum completions by year', () => {
  const itemA: Pick<MaintenanceItem, 'history'> = {
    history: [
      { id: '1', date: '2026-02-10', cost: 45.5, mileage: null, notes: '' },
      { id: '2', date: '2026-05-12', cost: 89.25, mileage: 60000, notes: '' },
      { id: '3', date: '2025-11-03', cost: 120, mileage: null, notes: '' },
    ],
  };
  const itemB: Pick<MaintenanceItem, 'history'> = {
    history: [
      { id: '4', date: '2026-03-01', cost: 15.25, mileage: null, notes: '' },
    ],
  };
  const single = computeItemAnnualCosts(itemA);
  assert.equal(single[0].year, 2026);
  assert.equal(single[0].total, 134.75);
  assert.equal(single[1].year, 2025);
  assert.equal(single[1].total, 120);

  const combined = computeMaintenanceAnnualCosts([itemA, itemB]);
  assert.equal(combined[0].year, 2026);
  assert.equal(combined[0].total, 150);
  assert.equal(combined[0].count, 3);
});

// 3. Leap-day birthdays, age & anniversary calculations
runTest('Leap-day birthdays (Feb 29) compute next occurrence and exact age accurately', () => {
  // Non-leap year 2025: observed on Feb 28
  assert.equal(getNextAnnualOccurrence('2000-02-29', '2025-02-01'), '2025-02-28');
  assert.equal(getNextAnnualOccurrence('2000-02-29', '2025-02-28'), '2025-02-28');
  assert.equal(getNextAnnualOccurrence('2000-02-29', '2025-03-01'), '2026-02-28');

  // Leap year 2028: observed on Feb 29
  assert.equal(getNextAnnualOccurrence('2000-02-29', '2028-02-01'), '2028-02-29');
  assert.equal(getNextAnnualOccurrence('2000-02-29', '2028-02-28'), '2028-02-29');
  assert.equal(getNextAnnualOccurrence('2000-02-29', '2028-02-29'), '2028-02-29');

  // Age checks around leap-day birthday
  assert.equal(calculateAgeOnDate('2000-02-29', '2025-02-27'), 24);
  assert.equal(calculateAgeOnDate('2000-02-29', '2025-02-28'), 25);
  assert.equal(calculateAgeOnDate('2000-02-29', '2024-02-28'), 23);
  assert.equal(calculateAgeOnDate('2000-02-29', '2024-02-29'), 24);
});

runTest('90-day upcoming family dates timeline merges birthdays, anniversaries, and custom dates', () => {
  const people: Person[] = [
    {
      id: 'p1',
      ownerId: 'u1',
      areaId: 'a_fam',
      name: 'Jordan',
      relationship: 'Brother',
      birthday: '1996-02-29',
      birthdayYearKnown: true,
      anniversary: '2020-03-15',
      anniversaryYearKnown: true,
      contactPhone: '',
      contactEmail: '',
      address: '',
      notes: '',
      giftIdeas: [],
      contactFrequency: 'monthly',
      lastContacted: '2026-01-20',
      contactSnoozedUntil: null,
      contactLog: [],
      remindBirthdayWeekBefore: true,
      remindBirthdayOnDay: true,
      remindAnniversaryWeekBefore: true,
      remindAnniversaryOnDay: true,
      archived: false,
      createdAt: null,
      updatedAt: null,
    },
  ];
  const customDates: FamilyDateRecord[] = [
    {
      id: 'fd1',
      ownerId: 'u1',
      areaId: 'a_fam',
      title: 'Family Reunion',
      date: '2026-04-05',
      yearKnown: false,
      repeatYearly: false,
      kind: 'tradition',
      personId: null,
      remindWeekBefore: true,
      remindOnDay: true,
      notes: '',
      createdAt: null,
      updatedAt: null,
    },
  ];

  const timeline = buildUpcomingDatesTimeline(people, customDates, '2026-02-25', 90);
  assert.equal(timeline.length, 3);
  assert.equal(timeline[0].occurrenceDate, '2026-02-28');
  assert.equal(timeline[0].turningAge, 30);
  assert.equal(timeline[0].isThisWeek, true);
  assert.equal(timeline[1].occurrenceDate, '2026-03-15');
  assert.equal(timeline[1].yearsCount, 6);
  assert.equal(timeline[2].title, 'Family Reunion');
});

// 4. Contact-overdue & snooze evaluation
runTest('Contact-overdue respects weekly/monthly/quarterly thresholds and snooze dates', () => {
  const overdueMonthly = evaluateContactStatus(
    {
      contactFrequency: 'monthly',
      lastContacted: '2026-03-01',
      contactSnoozedUntil: null,
      archived: false,
    },
    '2026-04-05'
  );
  assert.equal(overdueMonthly.isOverdue, true);
  assert.equal(overdueMonthly.daysSinceLastContact, 35);
  assert.equal(overdueMonthly.daysOverdue, 5);

  const snoozed = evaluateContactStatus(
    {
      contactFrequency: 'weekly',
      lastContacted: '2026-03-01',
      contactSnoozedUntil: '2026-04-12',
      archived: false,
    },
    '2026-04-05'
  );
  assert.equal(snoozed.isOverdue, false);
  assert.equal(snoozed.isSnoozed, true);

  const neverScheduled = evaluateContactStatus(
    {
      contactFrequency: 'none',
      lastContacted: null,
      contactSnoozedUntil: null,
      archived: false,
    },
    '2026-04-05'
  );
  assert.equal(neverScheduled.isOverdue, false);
});

// 5. Multiline paste parsing for Home Lists
runTest('Multiline paste splits newlines and strips bullets/checkboxes', () => {
  const parsed = parseMultilineListItems(
    '- Milk\n* Eggs\n1. Furnace filters\n[ ] Paper towels\n\n  Bread  '
  );
  assert.deepEqual(parsed, [
    'Milk',
    'Eggs',
    'Furnace filters',
    'Paper towels',
    'Bread',
  ]);
});

console.log('All Home & Family pure calculation tests passed!');
