import assert from 'node:assert/strict';
import {
  buildFullBackupPayload,
  buildTasksCsv,
  buildWordLogsCsv,
  buildWorkoutsCsv,
  planMergeImport,
  sanitizeCsvCell,
  validateBackupFile,
} from './backupService';
import { Area, Task, UserSettings } from '../types/planner';
import { Project, WordLog } from '../projects/types';
import { Workout } from '../fitness/types';

// 1. Export strips sensitive fields (deviceTokens, coachingPinHash, ownerId)
const sampleSettings: Partial<UserSettings> = {
  uid: 'user_123',
  themeMode: 'dark',
  coachingPinHash: 'deadbeef_secret_hash',
  deviceTokens: [
    {
      id: 'dev1',
      token: 'fcm_secret_token',
      label: 'Mac',
      platform: 'macos-web',
      lastSeenAt: '2026-04-10T00:00:00Z',
    },
  ],
  writingDailyWordGoal: 750,
};

const sampleTask: Task = {
  id: 'tsk_1',
  ownerId: 'user_123',
  title: 'Finish quarterly plan',
  notes: 'Review milestones',
  areaId: 'area_work',
  parentId: null,
  status: 'open',
  dueDate: '2026-04-20',
  dueTime: '09:00',
  priority: 'high',
  reminderAt: null,
  position: 100,
  recurrence: null,
  seriesId: null,
  createdAt: new Date('2026-04-01T10:00:00Z'),
  updatedAt: new Date('2026-04-10T10:00:00Z'),
  completedAt: null,
};

const exported = buildFullBackupPayload(
  { tasks: [sampleTask] },
  sampleSettings,
  '2026-04-12T12:00:00.000Z'
);

assert.equal(exported.schemaVersion, 1);
assert.equal(exported.exportedAt, '2026-04-12T12:00:00.000Z');
assert.equal('deviceTokens' in exported.userPreferences, false);
assert.equal('coachingPinHash' in exported.userPreferences, false);
assert.equal('uid' in exported.userPreferences, false);
assert.equal(exported.userPreferences.writingDailyWordGoal, 750);
assert.equal('ownerId' in exported.collections.tasks[0], false);

// 2. Validate valid & invalid JSON backups
const jsonStr = JSON.stringify(exported);
const validCheck = validateBackupFile(jsonStr);
assert.equal(validCheck.valid, true);
assert.equal(validCheck.totalItems, 1);
assert.equal(validCheck.counts.tasks, 1);

const badJson = validateBackupFile('{ not valid json');
assert.equal(badJson.valid, false);
assert.ok(badJson.errors[0].includes('Invalid JSON'));

const futureSchema = validateBackupFile(
  JSON.stringify({ ...exported, schemaVersion: 99 })
);
assert.equal(futureSchema.valid, false);

const badIdCheck = validateBackupFile(
  JSON.stringify({
    ...exported,
    collections: { ...exported.collections, tasks: [{ id: 'bad id with spaces!' }] },
  })
);
assert.equal(badIdCheck.valid, false);

// 3. Merge conflict resolution preserves newer local items
const mergePlan = planMergeImport(
  {
    tasks: [
      { id: 'tsk_local_newer', updatedAt: new Date('2026-04-15T12:00:00Z') },
      { id: 'tsk_local_older', updatedAt: new Date('2026-04-01T12:00:00Z') },
    ],
  },
  {
    ...exported.collections,
    tasks: [
      { id: 'tsk_local_newer', title: 'Older backup version', updatedAt: '2026-04-10T12:00:00Z' },
      { id: 'tsk_local_older', title: 'Newer backup version', updatedAt: '2026-04-14T12:00:00Z' },
      { id: 'tsk_brand_new', title: 'Missing locally', updatedAt: '2026-04-12T12:00:00Z' },
    ],
  }
);

assert.equal(mergePlan.byCollection.tasks.toCreate.length, 1);
assert.equal(mergePlan.byCollection.tasks.toCreate[0].id, 'tsk_brand_new');
assert.equal(mergePlan.byCollection.tasks.toUpdate.length, 1);
assert.equal(mergePlan.byCollection.tasks.toUpdate[0].id, 'tsk_local_older');
assert.equal(mergePlan.byCollection.tasks.skippedOlder, 1);

// 4. CSV exports & formula-injection neutralization
assert.equal(sanitizeCsvCell('=CMD()'), "'=CMD()");
assert.equal(sanitizeCsvCell('+1234'), "'+1234");
assert.equal(sanitizeCsvCell('Hello, "world"'), '"Hello, ""world"""');

const sampleAreas: Area[] = [
  {
    id: 'area_work',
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
];
const tasksCsv = buildTasksCsv([sampleTask], sampleAreas);
assert.ok(tasksCsv.includes('Finish quarterly plan'));
assert.ok(tasksCsv.includes('Work'));

const sampleProjects: Project[] = [
  {
    id: 'p1',
    ownerId: 'u1',
    areaId: 'area_work',
    kind: 'writing',
    title: 'Book Draft',
    description: '',
    status: 'active',
    startDate: null,
    targetDate: null,
    color: '#7c3aed',
    pinned: false,
    archived: false,
    notes: '',
    nextAction: '',
    milestones: [],
    writingType: 'book',
    targetWordCount: 50000,
    currentWordCount: 12000,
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
];
const sampleWordLogs: WordLog[] = [
  {
    id: 'wl1',
    ownerId: 'u1',
    areaId: 'area_work',
    projectId: 'p1',
    date: '2026-04-11',
    words: 850,
    minutes: 45,
    notes: 'Chapter 3',
    createdAt: null,
    updatedAt: null,
  },
];
const wordCsv = buildWordLogsCsv(sampleWordLogs, sampleProjects, sampleAreas);
assert.ok(wordCsv.includes('Book Draft'));
assert.ok(wordCsv.includes('850'));

const sampleWorkouts: Workout[] = [
  {
    id: 'wo1',
    ownerId: 'u1',
    areaId: 'area_work',
    date: '2026-04-11',
    type: 'strength',
    title: 'Upper Body',
    duration: 45,
    intensity: 'moderate',
    feeling: 4,
    notes: 'Felt strong',
    distance: null,
    distanceUnit: 'mi',
    calories: 320,
    avgHeartRate: 132,
    exercises: [{ id: 'e1', name: 'Bench Press', sets: [{ id: 's1', reps: 8, weight: 155, note: '' }] }],
    templateId: null,
    plannedTaskId: null,
    createdAt: null,
    updatedAt: null,
  },
];
const workoutCsv = buildWorkoutsCsv(sampleWorkouts, 'mi', 'lb');
assert.ok(workoutCsv.includes('Upper Body'));
assert.ok(workoutCsv.includes('Bench Press: 8x155lb'));

console.log('backupService.test.ts PASS');
