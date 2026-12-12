import assert from 'node:assert/strict';
import {
  buildSearchIndex,
  isWithinEditDistanceOne,
  querySearchIndex,
  SearchDataSource,
} from './searchEngine';
import { Area, Task } from '../types/planner';

function createBaseData(): SearchDataSource {
  const areas: Area[] = [
    {
      id: 'area_home',
      ownerId: 'u1',
      name: 'Home',
      color: '#0d9488',
      icon: 'Home',
      sortOrder: 0,
      type: 'home',
      archived: false,
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'area_coaching',
      ownerId: 'u1',
      name: 'Coaching',
      color: '#059669',
      icon: 'Compass',
      sortOrder: 1,
      type: 'coaching',
      archived: false,
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'area_church',
      ownerId: 'u1',
      name: 'Church',
      color: '#d97706',
      icon: 'HeartHandshake',
      sortOrder: 2,
      type: 'church',
      archived: false,
      createdAt: null,
      updatedAt: null,
    },
  ];

  const tasks: Task[] = [
    {
      id: 't1',
      ownerId: 'u1',
      title: 'Replace furnace filter',
      notes: 'Buy MERV 11 filters from hardware store',
      areaId: 'area_home',
      parentId: null,
      status: 'open',
      dueDate: '2026-04-15',
      dueTime: null,
      priority: 'medium',
      reminderAt: null,
      position: 1,
      recurrence: null,
      seriesId: null,
      createdAt: null,
      updatedAt: null,
      completedAt: null,
    },
    {
      id: 't2',
      ownerId: 'u1',
      title: 'Measure air return grille',
      notes: 'Subtask check',
      areaId: 'area_home',
      parentId: 't1',
      status: 'open',
      dueDate: '2026-04-14',
      dueTime: null,
      priority: 'none',
      reminderAt: null,
      position: 2,
      recurrence: null,
      seriesId: null,
      createdAt: null,
      updatedAt: null,
      completedAt: null,
    },
  ];

  return {
    areas,
    tasks,
    events: [
      {
        id: 'ev1',
        ownerId: 'u1',
        googleEventId: 'g1',
        calendarId: 'primary',
        title: 'Sunday Morning Worship',
        description: 'Sanctuary service',
        location: 'Main Building',
        start: '2026-04-19T10:00:00Z',
        end: '2026-04-19T11:30:00Z',
        allDay: false,
        status: 'confirmed',
        htmlLink: '',
        areaId: 'area_church',
        createdAt: null,
        updatedAt: null,
      },
    ],
    projects: [
      {
        id: 'p1',
        ownerId: 'u1',
        areaId: 'area_home',
        kind: 'home',
        title: 'Deck Staining Refresh',
        description: 'Power wash and seal cedar boards',
        status: 'active',
        startDate: '2026-04-01',
        targetDate: '2026-05-01',
        color: '#0d9488',
        pinned: false,
        archived: false,
        notes: 'Use transparent cedar oil',
        nextAction: 'Buy deck cleaner',
        milestones: [
          {
            id: 'm1',
            title: 'Sand railing spindles',
            targetDate: '2026-04-20',
            status: 'not_started',
            learnedNotes: '120 grit',
            order: 0,
          },
        ],
        writingType: 'other',
        targetWordCount: 0,
        currentWordCount: 0,
        dailyWordGoal: null,
        chapters: [],
        learningType: 'other',
        sourceUrl: '',
        completionMode: 'auto',
        manualCompletionPercent: 0,
        resources: [],
        budget: null,
        spent: 0,
        expenses: [],
        createdAt: null,
        updatedAt: null,
      },
    ],
    clients: [
      {
        id: 'c1',
        ownerId: 'u1',
        areaId: 'area_coaching',
        name: 'Jordan Rivera',
        status: 'active',
        startDate: '2026-01-10',
        contactEmail: 'jordan@example.com',
        contactPhone: '',
        goals: 'Executive leadership transition',
        notes: 'Confidential board prep notes',
        colorTag: '#059669',
        archived: false,
        createdAt: null,
        updatedAt: null,
      },
    ],
    sessions: [
      {
        id: 's1',
        ownerId: 'u1',
        areaId: 'area_coaching',
        clientId: 'c1',
        date: '2026-04-10',
        startTime: '14:00',
        duration: 60,
        format: 'video',
        topic: 'Quarterly delegation plan',
        notes: 'Discussed hiring a senior operations manager',
        keyTakeaways: 'Delegate weekly standup',
        commitments: [],
        nextSteps: [],
        status: 'completed',
        linkedCalendarEventId: null,
        recurrence: 'none',
        reminderPreset: 'none',
        createdAt: null,
        updatedAt: null,
      },
    ],
    writingIdeas: [
      {
        id: 'wi1',
        ownerId: 'u1',
        areaId: 'area_church',
        projectId: null,
        title: 'Essay on Sabbath Rest',
        content: 'Reflections on rhythms of work and quietness',
        kind: 'idea',
        archived: false,
        createdAt: null,
        updatedAt: null,
      },
    ],
    people: [
      {
        id: 'per1',
        ownerId: 'u1',
        areaId: 'area_home',
        name: 'Uncle Marcus',
        relationship: 'Uncle',
        birthday: '1965-06-12',
        birthdayYearKnown: true,
        anniversary: null,
        anniversaryYearKnown: false,
        contactPhone: '',
        contactEmail: '',
        address: '',
        notes: 'Loves woodworking and dark roast coffee',
        giftIdeas: [],
        contactFrequency: 'monthly',
        lastContacted: '2026-04-01',
        contactSnoozedUntil: null,
        contactLog: [],
        remindBirthdayWeekBefore: true,
        remindBirthdayOnDay: true,
        remindAnniversaryWeekBefore: false,
        remindAnniversaryOnDay: false,
        archived: false,
        createdAt: null,
        updatedAt: null,
      },
    ],
    prayerRequests: [
      {
        id: 'pr1',
        ownerId: 'u1',
        areaId: 'area_church',
        title: 'Healing for Sarah',
        details: 'Recovery after knee surgery',
        personOrGroup: 'Sarah',
        linkedPersonId: null,
        category: 'church',
        status: 'active',
        dateAdded: '2026-04-08',
        dateAnswered: null,
        answerNote: '',
        prayedDates: [],
        lastPrayedDate: null,
        createdAt: null,
        updatedAt: null,
      },
    ],
    preparations: [
      {
        id: 'prep1',
        ownerId: 'u1',
        areaId: 'area_church',
        title: 'Sermon on Romans 8',
        type: 'sermon',
        dateDelivered: '2026-04-26',
        audience: 'Sunday Congregation',
        scripturePassages: 'Romans 8:1-17',
        theme: 'No condemnation',
        status: 'outlining',
        notes: '',
        archived: false,
        seriesId: null,
        seriesWeek: null,
        passageContext: '',
        keyPoints: 'Life in the Spirit',
        outlineItems: [{ id: 'o1', text: 'Freedom from guilt' }],
        illustrations: '',
        application: '',
        closing: '',
        resources: '',
        targetMinutes: 35,
        lastRehearsalSeconds: null,
        rehearsalCount: 0,
        deliveryReflections: '',
        deliveryFeedback: '',
        reuseDecision: null,
        reuseNotes: '',
        linkedTaskId: null,
        createdAt: null,
        updatedAt: null,
      },
    ],
    maintenanceItems: [
      {
        id: 'mitem1',
        ownerId: 'u1',
        areaId: 'area_home',
        title: 'Flush water heater',
        category: 'plumbing',
        intervalValue: 1,
        intervalUnit: 'years',
        lastDone: '2025-04-15',
        nextDue: '2026-04-15',
        notes: 'Drain sediment from tank',
        cost: 0,
        vendor: '',
        vehicleId: null,
        mileageInterval: null,
        lastMileage: null,
        nextDueMileage: null,
        history: [],
        archived: false,
        createdAt: null,
        updatedAt: null,
      },
    ],
    homeLists: [
      {
        id: 'hl1',
        ownerId: 'u1',
        areaId: 'area_home',
        title: 'Groceries',
        kind: 'groceries',
        isRepeating: true,
        items: [
          {
            id: 'li1',
            text: 'Honeycrisp apples',
            quantity: '1 organic bag',
            checked: false,
            category: 'Produce',
          },
        ],
        createdAt: null,
        updatedAt: null,
      },
    ],
  };
}

// 1. Typo tolerance unit check
assert.equal(isWithinEditDistanceOne('sermon', 'seromn'), true, 'transposition');
assert.equal(isWithinEditDistanceOne('furnace', 'furnce'), true, 'deletion');
assert.equal(isWithinEditDistanceOne('apple', 'applle'), true, 'insertion');
assert.equal(isWithinEditDistanceOne('prayer', 'prayar'), true, 'substitution');
assert.equal(isWithinEditDistanceOne('sermon', 'potato'), false, 'unrelated');

// 2. Cross-collection case-insensitive + typo search
const baseData = createBaseData();
const index = buildSearchIndex(baseData);

const furnaceRes = querySearchIndex(index, 'FURNCE filter');
assert.equal(furnaceRes.hits.length, 2);
assert.equal(furnaceRes.hits[0].doc.id, 't1');
assert.equal(furnaceRes.hits[1].doc.id, 't2');
assert.equal(furnaceRes.hits[0].doc.areaColor, '#0d9488');

const sermonRes = querySearchIndex(index, 'seromn romans');
assert.equal(sermonRes.hits.length, 1);
assert.equal(sermonRes.hits[0].doc.type, 'preparation');

const milestoneRes = querySearchIndex(index, 'spindles');
assert.equal(milestoneRes.hits.length, 2);
assert.equal(milestoneRes.hits[0].doc.secondaryId, 'p1');

const listItemRes = querySearchIndex(index, 'honeycrisp');
assert.equal(listItemRes.hits.length, 1);
assert.equal(listItemRes.hits[0].doc.type, 'list_item');

// 3. Privacy exclusions & PIN lock gating
const excludedPrayer = querySearchIndex(index, 'Sarah', {
  excludePrayer: true,
});
assert.equal(excludedPrayer.hits.length, 0);
assert.equal(excludedPrayer.hiddenByPrayerPin, 0);

const lockedCoaching = querySearchIndex(index, 'Jordan', {
  coachingPinLocked: true,
});
assert.equal(lockedCoaching.hits.length, 0);
assert.equal(lockedCoaching.hiddenByCoachingPin, 2); // client + session

const unlockedCoaching = querySearchIndex(index, 'Jordan', {
  coachingPinLocked: false,
});
assert.equal(unlockedCoaching.hits.length, 2);

const lockedPrayer = querySearchIndex(index, 'surgery', {
  prayerPinLocked: true,
});
assert.equal(lockedPrayer.hits.length, 0);
assert.equal(lockedPrayer.hiddenByPrayerPin, 1);

// 4. Filters (type, area, date range)
const dateFiltered = querySearchIndex(index, '', {
  dateFrom: '2026-04-14',
  dateTo: '2026-04-16',
});
assert.ok(dateFiltered.hits.every((h) => h.doc.dateYmd && h.doc.dateYmd >= '2026-04-14' && h.doc.dateYmd <= '2026-04-16'));

const typeFiltered = querySearchIndex(index, 'water', {
  types: ['maintenance'],
});
assert.equal(typeFiltered.hits.length, 1);
assert.equal(typeFiltered.hits[0].doc.id, 'mitem1');

// 5. Performance check across 3,000 items
const bigTasks: Task[] = [];
for (let i = 0; i < 3000; i++) {
  bigTasks.push({
    id: `bt_${i}`,
    ownerId: 'u1',
    title: i === 2500 ? 'Quarterly financial stewardship review' : `Routine chore number ${i}`,
    notes: `Details for item ${i}`,
    areaId: 'area_home',
    parentId: null,
    status: 'open',
    dueDate: '2026-04-20',
    dueTime: null,
    priority: 'none',
    reminderAt: null,
    position: i,
    recurrence: null,
    seriesId: null,
    createdAt: null,
    updatedAt: null,
    completedAt: null,
  });
}
const bigIndex = buildSearchIndex({ ...baseData, tasks: bigTasks });
const t0 = performance.now();
const bigResult = querySearchIndex(bigIndex, 'stewardshp review');
const elapsedMs = performance.now() - t0;
assert.equal(bigResult.hits.length, 1);
assert.equal(bigResult.hits[0].doc.id, 'bt_2500');
assert.ok(elapsedMs < 100, `Expected < 100ms query on 3,000 items, took ${elapsedMs.toFixed(1)}ms`);

console.log(`searchEngine.test.ts PASS (3,000-item typo query: ${elapsedMs.toFixed(1)}ms)`);
