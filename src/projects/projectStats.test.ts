import assert from 'node:assert/strict';
import {
  calculateStreak,
  computeProjectProgress,
  estimateWritingFinishDate,
  getEffectiveProjectWordCount,
  getWeeklyStudyGoalStatus,
  getWeeklyWritingGoalStatus,
  isProjectStalled,
} from './projectStats';
import { Project, StudyLog, WordLog } from './types';
import { Task } from '../types/planner';

function makeWritingProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'proj_1',
    ownerId: 'u1',
    areaId: 'area_writing',
    kind: 'writing',
    title: 'Sample Book',
    description: '',
    status: 'active',
    startDate: '2026-01-01',
    targetDate: '2026-06-01',
    color: '#7c3aed',
    pinned: false,
    archived: false,
    notes: '',
    nextAction: '',
    milestones: [],
    writingType: 'book',
    targetWordCount: 10000,
    currentWordCount: 2000,
    dailyWordGoal: null,
    chapters: [],
    learningType: 'course',
    sourceUrl: '',
    completionMode: 'auto',
    manualCompletionPercent: 0,
    resources: [],
    budget: null,
    spent: 0,
    expenses: [],
    createdAt: new Date('2026-01-01T10:00:00Z'),
    updatedAt: new Date('2026-01-01T10:00:00Z'),
    ...overrides,
  };
}

function makeWordLog(date: string, words: number, projectId = 'proj_1'): WordLog {
  return {
    id: `wl_${date}_${words}`,
    ownerId: 'u1',
    areaId: 'area_writing',
    projectId,
    date,
    words,
    minutes: 30,
    notes: '',
    createdAt: null,
    updatedAt: null,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    ownerId: 'u1',
    title: 'Sample task',
    notes: '',
    areaId: 'area_writing',
    parentId: null,
    status: 'open',
    dueDate: null,
    dueTime: null,
    priority: 'none',
    reminderAt: null,
    position: 1,
    recurrence: null,
    seriesId: null,
    projectId: 'proj_1',
    milestoneId: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    completedAt: null,
    ...overrides,
  };
}

// 1. Streak across month boundary (Jan 30, Jan 31, Feb 1, Feb 2)
{
  const res = calculateStreak(
    ['2026-01-30', '2026-01-31', '2026-02-01', '2026-02-02'],
    [],
    '2026-02-02'
  );
  assert.equal(res.currentStreak, 4, 'Streak should cross Jan -> Feb seamlessly');
  assert.equal(res.bestStreak, 4);
  assert.equal(res.wroteToday, true);
}

// 2. Streak across non-leap Feb 28 -> Mar 1 and leap year Feb 29 -> Mar 1
{
  const nonLeap = calculateStreak(
    ['2026-02-27', '2026-02-28', '2026-03-01'],
    [],
    '2026-03-01'
  );
  assert.equal(nonLeap.currentStreak, 3, 'Non-leap Feb 28 -> Mar 1 should be 3');

  const leap = calculateStreak(
    ['2024-02-28', '2024-02-29', '2024-03-01'],
    [],
    '2024-03-01'
  );
  assert.equal(leap.currentStreak, 3, 'Leap year Feb 29 -> Mar 1 should be 3');
}

// 3. Streak across year boundary (Dec 30 -> Jan 2) with rest day on Dec 31
{
  const res = calculateStreak(
    ['2025-12-30', '2026-01-01', '2026-01-02'],
    ['2025-12-31'],
    '2026-01-02'
  );
  assert.equal(
    res.currentStreak,
    3,
    'Rest day on Dec 31 should preserve streak without inflating active day count'
  );
  assert.equal(res.bestStreak, 3);
}

// 4. Rest days preserve streak when today is a rest day OR when today has not been logged yet
{
  const restToday = calculateStreak(
    ['2026-05-01', '2026-05-02', '2026-05-04'],
    ['2026-05-03', '2026-05-05'],
    '2026-05-05'
  );
  assert.equal(restToday.currentStreak, 3);
  assert.equal(restToday.isRestDayToday, true);
  assert.equal(restToday.wroteToday, false);

  const graceToday = calculateStreak(
    ['2026-05-01', '2026-05-02', '2026-05-04'],
    ['2026-05-03'],
    '2026-05-05'
  );
  assert.equal(
    graceToday.currentStreak,
    3,
    'Before writing today, streak from yesterday across rest day remains intact'
  );
}

// 5. Missing a non-rest day breaks current streak, while bestStreak retains historical max
{
  const broken = calculateStreak(
    ['2026-04-01', '2026-04-02', '2026-04-03', '2026-04-04', '2026-04-08'],
    ['2026-04-05'], // Apr 6 & Apr 7 missed without rest day
    '2026-04-08'
  );
  assert.equal(broken.currentStreak, 1);
  assert.equal(broken.bestStreak, 4);
}

// 6. Book-type chapters automatically sum to project word count
{
  const book = makeWritingProject({
    writingType: 'book',
    currentWordCount: 500, // stale value overridden by chapters sum
    targetWordCount: 10000,
    chapters: [
      { id: 'c1', title: 'Ch 1', status: 'done', wordCount: 2500, order: 0 },
      { id: 'c2', title: 'Ch 2', status: 'drafting', wordCount: 1500, order: 1 },
    ],
  });
  assert.equal(getEffectiveProjectWordCount(book), 4000);
  const progress = computeProjectProgress(book, []);
  assert.equal(progress.percent, 40);
  assert.equal(progress.currentWords, 4000);
}

// 7. Finish-date estimation & unreachable target date warning
{
  const proj = makeWritingProject({
    currentWordCount: 3000,
    targetWordCount: 10000,
    targetDate: '2026-05-15', // only 5 days away from 2026-05-10
  });
  // Logged 1400 words over last 14 days => 100 words/day average => 70 days remaining => 2026-07-19
  const logs: WordLog[] = [
    makeWordLog('2026-05-01', 700),
    makeWordLog('2026-05-08', 700),
  ];
  const est = estimateWritingFinishDate(proj, logs, '2026-05-10');
  assert.equal(est.recentDailyAvg, 100);
  assert.equal(est.estimatedDaysRemaining, 70);
  assert.equal(est.estimatedFinishDate, '2026-07-19');
  assert.equal(est.isUnreachable, true);
  assert.ok(est.note && est.note.includes('words/day'));

  // Reachable target date far in the future
  const reachableProj = makeWritingProject({
    currentWordCount: 3000,
    targetWordCount: 10000,
    targetDate: '2026-09-01',
  });
  const reachableEst = estimateWritingFinishDate(reachableProj, logs, '2026-05-10');
  assert.equal(reachableEst.isUnreachable, false);
}

// 8. Stall detection honors configurable threshold
{
  const proj = makeWritingProject({ status: 'active' });
  const recentDoneTask = makeTask({
    status: 'done',
    completedAt: new Date(2026, 4, 1, 12, 0, 0), // 2026-05-01 local
  });
  assert.equal(isProjectStalled(proj, [recentDoneTask], '2026-05-10', 14), false);
  assert.equal(isProjectStalled(proj, [recentDoneTask], '2026-05-15', 14), true);
  assert.equal(isProjectStalled(proj, [recentDoneTask], '2026-05-10', 7), true);
}

// 9. Weekly writing & study goals
{
  const logs: WordLog[] = [
    makeWordLog('2026-05-04', 600),
    makeWordLog('2026-05-05', 600),
    makeWordLog('2026-05-06', 800),
    makeWordLog('2026-05-08', 1000),
  ];
  // Daily goal 500, 1 rest day => target 6 * 500 = 3000 words
  const writingWeek = getWeeklyWritingGoalStatus(
    logs,
    500,
    ['2026-05-07'],
    '2026-05-04',
    '2026-05-10',
    'area_writing'
  );
  assert.equal(writingWeek.goal, 3000);
  assert.equal(writingWeek.logged, 3000);
  assert.equal(writingWeek.met, true);

  const studyLogs: StudyLog[] = [
    {
      id: 's1',
      ownerId: 'u1',
      areaId: 'area_learning',
      projectId: 'lp1',
      date: '2026-05-05',
      minutes: 90,
      notes: 'Module 1',
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 's2',
      ownerId: 'u1',
      areaId: 'area_learning',
      projectId: 'lp1',
      date: '2026-05-08',
      minutes: 120,
      notes: 'Module 2',
      createdAt: null,
      updatedAt: null,
    },
  ];
  const studyWeek = getWeeklyStudyGoalStatus(
    studyLogs,
    300,
    '2026-05-04',
    '2026-05-10',
    'area_learning'
  );
  assert.equal(studyWeek.logged, 210);
  assert.equal(studyWeek.percent, 70);
  assert.equal(studyWeek.met, false);
}

console.log('All projectStats unit tests passed!');
