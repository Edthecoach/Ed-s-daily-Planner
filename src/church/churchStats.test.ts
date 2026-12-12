import assert from 'node:assert/strict';
import {
  buildBiblePassageUrl,
  calculateAttendanceStreak,
  calculateDevotionStreak,
  expandServiceRoleDates,
  generateBackwardPrepSchedule,
  generateReadingPlanEntries,
  getDailyPrayerFocus,
  getTodaysReadingPlanState,
  searchPreparations,
} from './churchStats';
import {
  ChurchRecurringEvent,
  DEFAULT_CHURCH_PRAYER_CATEGORY_BY_DAY,
  DevotionLog,
  DevotionReadingPlan,
  PrayerRequest,
  Preparation,
  ServiceRole,
} from './types';

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

// 1. Backward scheduling from delivery date
test('generateBackwardPrepSchedule calculates exact backward dates from delivery date', () => {
  const schedule = generateBackwardPrepSchedule('2026-04-19');
  assert.equal(schedule.length, 7);
  const byTitle = new Map(schedule.map((s) => [s.title, s.dueDate]));
  assert.equal(byTitle.get('Final review'), '2026-04-18'); // -1 day
  assert.equal(byTitle.get('Prepare slides or handouts'), '2026-04-17'); // -2 days
  assert.equal(byTitle.get('Rehearse'), '2026-04-16'); // -3 days
  assert.equal(byTitle.get('Draft'), '2026-04-14'); // -5 days
  assert.equal(byTitle.get('Outline'), '2026-04-11'); // -8 days
  assert.equal(byTitle.get('Research'), '2026-04-08'); // -11 days
  assert.equal(byTitle.get('Read and study the passage'), '2026-04-05'); // -14 days
});

test('generateBackwardPrepSchedule clamps past dates when clampToMinDateYmd is given', () => {
  const schedule = generateBackwardPrepSchedule('2026-04-19', undefined, '2026-04-15');
  const byTitle = new Map(schedule.map((s) => [s.title, s.dueDate]));
  assert.equal(byTitle.get('Read and study the passage'), '2026-04-15');
  assert.equal(byTitle.get('Draft'), '2026-04-15');
  assert.equal(byTitle.get('Rehearse'), '2026-04-16');
  assert.equal(byTitle.get('Final review'), '2026-04-18');
});

// 2. Weekday prayer rotation
test('getDailyPrayerFocus selects matching weekday categories and sorts unprayed first', () => {
  const base: Omit<PrayerRequest, 'id' | 'title' | 'category' | 'lastPrayedDate'> = {
    ownerId: 'u1',
    areaId: 'church',
    details: '',
    personOrGroup: '',
    linkedPersonId: null,
    status: 'active',
    dateAdded: '2026-04-01',
    dateAnswered: null,
    answerNote: '',
    prayedDates: [],
    createdAt: null,
    updatedAt: null,
  };

  const requests: PrayerRequest[] = [
    { ...base, id: 'p1', title: 'Mom health', category: 'family', lastPrayedDate: '2026-04-13' },
    { ...base, id: 'p2', title: 'Kids school', category: 'family', lastPrayedDate: null },
    { ...base, id: 'p3', title: 'Youth retreat', category: 'church', lastPrayedDate: null },
    { ...base, id: 'p4', title: 'Global peace', category: 'world', lastPrayedDate: null },
  ];

  // 2026-04-13 is Monday ('1' -> ['family'])
  const mon = getDailyPrayerFocus(requests, '2026-04-13', DEFAULT_CHURCH_PRAYER_CATEGORY_BY_DAY);
  assert.equal(mon.weekday, 1);
  assert.equal(mon.usedFallbackRotation, false);
  assert.equal(mon.todaysFocus.length, 2);
  // Unprayed today (p2) comes before already prayed today (p1)
  assert.equal(mon.todaysFocus[0].id, 'p2');
  assert.equal(mon.todaysFocus[1].id, 'p1');
  assert.equal(mon.prayedTodayCount, 1);

  // 2026-04-18 is Saturday ('6' -> ['world'])
  const sat = getDailyPrayerFocus(requests, '2026-04-18', DEFAULT_CHURCH_PRAYER_CATEGORY_BY_DAY);
  assert.equal(sat.todaysFocus.length, 1);
  assert.equal(sat.todaysFocus[0].id, 'p4');
});

test('getDailyPrayerFocus falls back smoothly when no active requests match today category', () => {
  const requests: PrayerRequest[] = [
    {
      id: 'p1',
      ownerId: 'u1',
      areaId: 'church',
      title: 'Elder wisdom',
      details: '',
      personOrGroup: '',
      linkedPersonId: null,
      category: 'church',
      status: 'active',
      dateAdded: '2026-04-01',
      dateAnswered: null,
      answerNote: '',
      prayedDates: [],
      lastPrayedDate: null,
      createdAt: null,
      updatedAt: null,
    },
  ];
  // 2026-04-18 is Saturday ('6' -> ['world']), no 'world' request exists
  const sat = getDailyPrayerFocus(requests, '2026-04-18', DEFAULT_CHURCH_PRAYER_CATEGORY_BY_DAY);
  assert.equal(sat.usedFallbackRotation, true);
  assert.equal(sat.todaysFocus.length, 1);
  assert.equal(sat.todaysFocus[0].id, 'p1');
});

// 3. Reading plan generation (mid-week start, chapters per day, skip weekends)
test('generateReadingPlanEntries handles mid-week book start and chapter chunking', () => {
  // 2026-04-15 is a Wednesday; Philippians has 4 chapters
  const entries = generateReadingPlanEntries({
    mode: 'book',
    startDate: '2026-04-15',
    bookName: 'Philippians',
    chaptersPerDay: 2,
    skipWeekends: false,
  });
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0], { dayIndex: 1, date: '2026-04-15', passage: 'Philippians 1-2' });
  assert.deepEqual(entries[1], { dayIndex: 2, date: '2026-04-16', passage: 'Philippians 3-4' });
});

test('generateReadingPlanEntries skips weekends cleanly from mid-week start', () => {
  // 2026-04-16 is Thursday; Jonah has 4 chapters, 1/day, skip weekends
  const entries = generateReadingPlanEntries({
    mode: 'book',
    startDate: '2026-04-16',
    bookName: 'Jonah',
    chaptersPerDay: 1,
    skipWeekends: true,
  });
  assert.equal(entries.length, 4);
  assert.equal(entries[0].date, '2026-04-16'); // Thu
  assert.equal(entries[1].date, '2026-04-17'); // Fri
  assert.equal(entries[2].date, '2026-04-20'); // Mon (skipped Sat/Sun)
  assert.equal(entries[3].date, '2026-04-21'); // Tue
});

test('getTodaysReadingPlanState does not pile up missed days and exposes Catch up option', () => {
  const entries = generateReadingPlanEntries({
    mode: 'custom',
    startDate: '2026-04-13',
    customPassages: ['Psalm 1', 'Psalm 2', 'Psalm 3', 'Psalm 4'],
  });
  const plan: DevotionReadingPlan = {
    id: 'plan1',
    ownerId: 'u1',
    areaId: 'church',
    title: 'Psalms',
    mode: 'custom',
    startDate: '2026-04-13',
    bookName: '',
    chaptersPerDay: 1,
    skipWeekends: false,
    entries,
    active: true,
    archived: false,
    createdAt: null,
    updatedAt: null,
  };
  const logs: DevotionLog[] = [
    {
      id: 'd1',
      ownerId: 'u1',
      areaId: 'church',
      date: '2026-04-13',
      passageRead: 'Psalm 1',
      notes: '',
      completed: true,
      planId: 'plan1',
      planDayIndex: 1,
      createdAt: null,
      updatedAt: null,
    },
  ];
  // On 2026-04-16 (day 4), days 2 and 3 were missed
  const state = getTodaysReadingPlanState(plan, logs, '2026-04-16');
  assert.equal(state.todayEntry?.passage, 'Psalm 4');
  assert.equal(state.todayCompleted, false);
  assert.equal(state.missedEntries.length, 2);
  assert.equal(state.nextCatchUpEntry?.passage, 'Psalm 2');
});

// 4. Devotion streak with grace days
test('calculateDevotionStreak respects grace days (0, 1, 2)', () => {
  const mkLog = (date: string): DevotionLog => ({
    id: `l_${date}`,
    ownerId: 'u1',
    areaId: 'church',
    date,
    passageRead: 'Psalm 23',
    notes: '',
    completed: true,
    planId: null,
    planDayIndex: null,
    createdAt: null,
    updatedAt: null,
  });

  // Read Apr 10, missed Apr 11 (1 day), read Apr 12, read Apr 13 (today)
  const logs = [mkLog('2026-04-10'), mkLog('2026-04-12'), mkLog('2026-04-13')];

  const strict = calculateDevotionStreak(logs, '2026-04-13', 0);
  assert.equal(strict.currentStreak, 2); // Apr 12 + Apr 13 only

  const oneGrace = calculateDevotionStreak(logs, '2026-04-13', 1);
  assert.equal(oneGrace.currentStreak, 3); // Apr 10, 12, 13 connected through 1 missed day

  // Check gap at the end (today Apr 15, last read Apr 13 -> 1 full missed day Apr 14)
  const endStrict = calculateDevotionStreak(logs, '2026-04-15', 0);
  assert.equal(endStrict.currentStreak, 0);

  const endOneGrace = calculateDevotionStreak(logs, '2026-04-15', 1);
  assert.equal(endOneGrace.currentStreak, 3);
  assert.equal(endOneGrace.graceDaysUsedInCurrentGap, 1);

  // Two full missed days (today Apr 16, last read Apr 13 -> missed Apr 14 & Apr 15)
  const endTwoMissedOneGrace = calculateDevotionStreak(logs, '2026-04-16', 1);
  assert.equal(endTwoMissedOneGrace.currentStreak, 0);

  const endTwoMissedTwoGrace = calculateDevotionStreak(logs, '2026-04-16', 2);
  assert.equal(endTwoMissedTwoGrace.currentStreak, 3);
});

// 5. Serving schedule expansion + attendance streak + Bible URL + Prep search
test('expandServiceRoleDates expands monthly nth-weekday roles across 8 weeks', () => {
  const role: ServiceRole = {
    id: 'r1',
    ownerId: 'u1',
    areaId: 'church',
    title: 'Usher',
    ministry: 'Hospitality',
    scheduleMode: 'monthly_nth',
    specificDates: [],
    weekday: 0, // Sunday
    nthWeeks: [1, 3],
    startDate: '2026-04-01',
    startTime: '09:30',
    contact: 'Mark',
    notes: '',
    linkedCalendarEventIds: [],
    archived: false,
    createdAt: null,
    updatedAt: null,
  };
  const dates = expandServiceRoleDates(role, '2026-04-01', 56);
  // April 2026 Sundays: 5 (1st), 12 (2nd), 19 (3rd), 26 (4th)
  // May 2026 Sundays: 3 (1st), 10 (2nd), 17 (3rd), 24 (4th)
  assert.deepEqual(
    dates.map((d) => d.date),
    ['2026-04-05', '2026-04-19', '2026-05-03', '2026-05-17']
  );
});

test('calculateAttendanceStreak, buildBiblePassageUrl, and searchPreparations work', () => {
  const ev: ChurchRecurringEvent = {
    id: 'ev1',
    ownerId: 'u1',
    areaId: 'church',
    title: 'Sunday Worship',
    cadence: 'weekly',
    weekday: 0,
    startTime: '10:00',
    attendanceLog: [
      { date: '2026-04-05', status: 'attended', note: '' },
      { date: '2026-03-29', status: 'attended', note: '' },
      { date: '2026-03-22', status: 'missed', note: 'Travel' },
      { date: '2026-03-15', status: 'attended', note: '' },
    ],
    archived: false,
    createdAt: null,
    updatedAt: null,
  };
  assert.equal(calculateAttendanceStreak(ev).currentStreak, 2);

  assert.equal(
    buildBiblePassageUrl('Romans 8:1-11', 'biblegateway'),
    'https://www.biblegateway.com/passage/?search=Romans%208%3A1-11'
  );
  assert.equal(
    buildBiblePassageUrl('John 1', 'custom', 'https://mybible.example/read?ref={passage}'),
    'https://mybible.example/read?ref=John%201'
  );

  const prep: Preparation = {
    id: 'pr1',
    ownerId: 'u1',
    areaId: 'church',
    title: 'No Condemnation',
    type: 'sermon',
    dateDelivered: '2026-04-19',
    audience: 'Sunday morning',
    scripturePassages: 'Romans 8:1-17',
    theme: 'Grace and adoption',
    status: 'drafting',
    notes: '',
    archived: false,
    seriesId: null,
    seriesWeek: null,
    passageContext: 'Follows Pauls struggle in chapter 7',
    keyPoints: '',
    outlineItems: [{ id: 'o1', text: 'Freedom in Christ' }],
    illustrations: '',
    application: '',
    closing: '',
    resources: '',
    targetMinutes: 30,
    lastRehearsalSeconds: null,
    rehearsalCount: 0,
    deliveryReflections: '',
    deliveryFeedback: '',
    reuseDecision: null,
    reuseNotes: '',
    linkedTaskId: null,
    createdAt: null,
    updatedAt: null,
  };
  assert.equal(searchPreparations([prep], 'romans 8').length, 1);
  assert.equal(searchPreparations([prep], 'freedom christ').length, 1);
  assert.equal(searchPreparations([prep], 'genesis 1').length, 0);
});

console.log('All Church pure logic tests passed!');
