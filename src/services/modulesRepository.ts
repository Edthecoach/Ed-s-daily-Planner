import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CoachingActionItem,
  CoachingClient,
  CoachingClientStatus,
  CoachingSession,
  CreateCoachingClientInput,
  CreateCoachingSessionInput,
  CreateFitnessGoalInput,
  CreateFitnessLogInput,
  CreateProjectInput,
  FitnessCategory,
  FitnessExercise,
  FitnessGoal,
  FitnessGoalUnit,
  FitnessIntensity,
  FitnessLog,
  ProjectKind,
  ProjectMilestone,
  ProjectStage,
  SaveWeeklyReviewInput,
  UpdateCoachingClientInput,
  UpdateCoachingSessionInput,
  UpdateFitnessGoalInput,
  UpdateFitnessLogInput,
  UpdateProjectInput,
  WeeklyReview,
  WeeklyReviewAreaStat,
  WeeklyReviewPrioritySnapshot,
  WeeklyReviewReflections,
  WeeklyReviewStatsSnapshot,
  WeeklyReviewStatus,
  WeeklyReviewStepId,
  WEEKLY_REVIEW_STEP_ORDER,
  WorkspaceProject,
} from '../types/modules';

const VALID_STEPS: WeeklyReviewStepId[] = [...WEEKLY_REVIEW_STEP_ORDER];

function toDateOrNull(val: unknown): Date | null {
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

function clampString(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function isValidYMD(val: string | null | undefined): val is string {
  return typeof val === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(val);
}

function sanitizeMilestones(
  items: ProjectMilestone[] | undefined
): ProjectMilestone[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((m) => m && typeof m.title === 'string' && m.title.trim().length > 0)
    .slice(0, 30)
    .map((m, idx) => ({
      id: clampString(m.id || `ms_${Date.now()}_${idx}`, 64),
      title: clampString(m.title, 180),
      done: Boolean(m.done),
    }));
}

function sanitizeActionItems(
  items: CoachingActionItem[] | undefined
): CoachingActionItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((a) => a && typeof a.text === 'string' && a.text.trim().length > 0)
    .slice(0, 20)
    .map((a, idx) => ({
      id: clampString(a.id || `act_${Date.now()}_${idx}`, 64),
      text: clampString(a.text, 240),
      done: Boolean(a.done),
      linkedTaskId:
        typeof a.linkedTaskId === 'string' && a.linkedTaskId.trim().length > 0
          ? clampString(a.linkedTaskId, 128)
          : null,
    }));
}

function sanitizeExercises(
  items: FitnessExercise[] | undefined
): FitnessExercise[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((e) => e && typeof e.name === 'string' && e.name.trim().length > 0)
    .slice(0, 30)
    .map((e, idx) => ({
      id: clampString(e.id || `ex_${Date.now()}_${idx}`, 64),
      name: clampString(e.name, 120),
      sets: clampString(e.sets, 24),
      reps: clampString(e.reps, 24),
      weight: clampString(e.weight, 32),
    }));
}

function sanitizeAreaStats(raw: unknown): WeeklyReviewAreaStat[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .slice(0, 30)
    .map((item) => {
      const obj = item as Record<string, unknown>;
      return {
        areaId:
          typeof obj.areaId === 'string' && obj.areaId.trim()
            ? obj.areaId.trim().slice(0, 128)
            : null,
        areaName: clampString(String(obj.areaName ?? 'Unassigned'), 80) || 'Unassigned',
        color:
          typeof obj.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.color)
            ? obj.color
            : '#64748b',
        count: Math.max(0, Math.round(Number(obj.count ?? 0))),
      };
    });
}

function sanitizeStatsSnapshot(
  raw: unknown,
  legacyTasksCompleted = 0,
  legacyInboxCleared = 0
): WeeklyReviewStatsSnapshot {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    tasksCompletedTotal: Math.max(
      0,
      Math.round(Number(obj.tasksCompletedTotal ?? legacyTasksCompleted ?? 0))
    ),
    completedByArea: sanitizeAreaStats(obj.completedByArea),
    eventsAttendedCount: Math.max(
      0,
      Math.round(Number(obj.eventsAttendedCount ?? 0))
    ),
    missesCount: Math.max(0, Math.round(Number(obj.missesCount ?? 0))),
    missesClearedCount: Math.max(
      0,
      Math.round(Number(obj.missesClearedCount ?? 0))
    ),
    inboxRemainingCount: Math.max(
      0,
      Math.round(Number(obj.inboxRemainingCount ?? 0))
    ),
    inboxClearedCount: Math.max(
      0,
      Math.round(Number(obj.inboxClearedCount ?? legacyInboxCleared ?? 0))
    ),
    overloadedDaysCount: Math.max(
      0,
      Math.round(Number(obj.overloadedDaysCount ?? 0))
    ),
    stalledProjectsCount: Math.max(
      0,
      Math.round(Number(obj.stalledProjectsCount ?? 0))
    ),
  };
}

function sanitizePrioritySnapshots(raw: unknown): WeeklyReviewPrioritySnapshot[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .slice(0, 3)
    .map((item) => {
      const obj = item as Record<string, unknown>;
      return {
        id: clampString(String(obj.id ?? ''), 128),
        title: clampString(String(obj.title ?? ''), 300),
        areaName:
          typeof obj.areaName === 'string' && obj.areaName.trim()
            ? obj.areaName.trim().slice(0, 80)
            : null,
        dueDate: isValidYMD(obj.dueDate as string | null)
          ? (obj.dueDate as string)
          : null,
      };
    })
    .filter((p) => p.id.length > 0 && p.title.length > 0);
}

function sanitizeReflections(
  raw: unknown,
  legacyData?: Record<string, unknown>
): WeeklyReviewReflections {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    wentWell: clampString(
      String(obj.wentWell ?? legacyData?.wins ?? ''),
      3000
    ),
    didntGoWell: clampString(
      String(obj.didntGoWell ?? legacyData?.challenges ?? ''),
      3000
    ),
    nextWeekFocus: clampString(
      String(obj.nextWeekFocus ?? legacyData?.nextWeekFocus ?? ''),
      3000
    ),
  };
}

function sanitizeAreaNotes(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 30);
  for (const [key, value] of entries) {
    if (typeof value === 'string') {
      const cleanKey = key.trim().slice(0, 128);
      const cleanVal = value.trim().slice(0, 1500);
      if (cleanKey && cleanVal) {
        result[cleanKey] = cleanVal;
      }
    }
  }
  return result;
}

// ============================================================================
// 1. WEEKLY REVIEWS
// ============================================================================

export function subscribeToWeeklyReviews(
  uid: string,
  onChange: (reviews: WeeklyReview[]) => void
): () => void {
  const q = query(
    collection(db, 'weeklyReviews'),
    where('ownerId', '==', uid),
    limit(60)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WeeklyReview[] = snapshot.docs.map((d) => {
        const data = d.data();
        const weekStart = isValidYMD(data.weekStart)
          ? data.weekStart
          : isValidYMD(data.weekStartDate)
          ? data.weekStartDate
          : '';
        const isComplete =
          data.status === 'complete' || data.status === 'completed';
        const rawStep = Number(data.currentStep ?? (isComplete ? 7 : 0));
        const currentStep = Math.min(
          7,
          Math.max(0, Number.isFinite(rawStep) ? Math.floor(rawStep) : 0)
        );
        const priorities = Array.isArray(data.priorities)
          ? Array.from(
              new Set(
                data.priorities.filter(
                  (id: unknown): id is string =>
                    typeof id === 'string' && id.trim().length > 0
                )
              )
            ).slice(0, 3)
          : [];

        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          weekStart,
          status: (isComplete ? 'complete' : 'in-progress') as WeeklyReviewStatus,
          currentStep,
          completedSteps: Array.isArray(data.completedSteps)
            ? (data.completedSteps.filter((s: unknown) =>
                VALID_STEPS.includes(s as WeeklyReviewStepId)
              ) as WeeklyReviewStepId[])
            : [],
          stats: sanitizeStatsSnapshot(
            data.stats,
            Number(data.tasksCompletedCount ?? 0),
            Number(data.inboxClearedCount ?? 0)
          ),
          priorities,
          prioritySnapshots: sanitizePrioritySnapshots(data.prioritySnapshots),
          reflections: sanitizeReflections(data.reflections, data),
          areaNotes: sanitizeAreaNotes(data.areaNotes),
          completedAt: toDateOrNull(data.completedAt),
          createdAt: toDateOrNull(data.createdAt),
          updatedAt: toDateOrNull(data.updatedAt),
        };
      });
      list.sort((a, b) => b.weekStart.localeCompare(a.weekStart));
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'weeklyReviews')
  );
}

export async function saveWeeklyReview(
  uid: string,
  input: SaveWeeklyReviewInput
): Promise<string> {
  const reviewId = `rev_${uid.slice(0, 12)}_${input.weekStart}`;
  const path = `weeklyReviews/${reviewId}`;
  const ref = doc(db, 'weeklyReviews', reviewId);

  const sanitizedSteps = Array.from(
    new Set(input.completedSteps.filter((s) => VALID_STEPS.includes(s)))
  ).slice(0, 10);

  const status: WeeklyReviewStatus = input.markComplete
    ? 'complete'
    : input.status;

  const currentStep = Math.min(7, Math.max(0, Math.floor(input.currentStep)));
  const cleanPriorities = Array.from(
    new Set(
      input.priorities
        .filter((id) => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim().slice(0, 128))
    )
  ).slice(0, 3);
  const cleanPrioritySnapshots = sanitizePrioritySnapshots(input.prioritySnapshots);
  const cleanStats = sanitizeStatsSnapshot(input.stats);
  const cleanReflections = sanitizeReflections(input.reflections);
  const cleanAreaNotes = sanitizeAreaNotes(input.areaNotes);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      const nextCompletedAt =
        status === 'complete'
          ? existingData.completedAt ?? serverTimestamp()
          : null;

      await setDoc(ref, {
        id: reviewId,
        ownerId: uid,
        weekStart: input.weekStart,
        status,
        currentStep,
        completedSteps: sanitizedSteps,
        stats: cleanStats,
        priorities: cleanPriorities,
        prioritySnapshots: cleanPrioritySnapshots,
        reflections: cleanReflections,
        areaNotes: cleanAreaNotes,
        completedAt: nextCompletedAt,
        createdAt: existingData.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: reviewId,
        ownerId: uid,
        weekStart: input.weekStart,
        status,
        currentStep,
        completedSteps: sanitizedSteps,
        stats: cleanStats,
        priorities: cleanPriorities,
        prioritySnapshots: cleanPrioritySnapshots,
        reflections: cleanReflections,
        areaNotes: cleanAreaNotes,
        completedAt: status === 'complete' ? serverTimestamp() : null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return reviewId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

// ============================================================================
// 2. WRITING & LEARNING PROJECTS
// ============================================================================

export function subscribeToProjects(
  uid: string,
  onChange: (projects: WorkspaceProject[]) => void
): () => void {
  const q = query(
    collection(db, 'projects'),
    where('ownerId', '==', uid),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WorkspaceProject[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          areaId: String(data.areaId ?? ''),
          kind: (['writing', 'learning', 'general'].includes(data.kind)
            ? data.kind
            : 'general') as ProjectKind,
          title: String(data.title ?? ''),
          summary: String(data.summary ?? ''),
          stage: (['idea', 'outline', 'drafting', 'editing', 'completed', 'paused'].includes(
            data.stage
          )
            ? data.stage
            : 'idea') as ProjectStage,
          targetDate: isValidYMD(data.targetDate) ? data.targetDate : null,
          metricLabel: String(data.metricLabel ?? 'Units'),
          metricCurrent: Number(data.metricCurrent ?? 0),
          metricTarget: Number(data.metricTarget ?? 0),
          milestones: Array.isArray(data.milestones)
            ? sanitizeMilestones(data.milestones as ProjectMilestone[])
            : [],
          notes: String(data.notes ?? ''),
          archived: Boolean(data.archived),
          createdAt: toDateOrNull(data.createdAt),
          updatedAt: toDateOrNull(data.updatedAt),
        };
      });
      list.sort((a, b) => {
        if (a.archived !== b.archived) return a.archived ? 1 : -1;
        const aTime = a.updatedAt?.getTime() ?? 0;
        const bTime = b.updatedAt?.getTime() ?? 0;
        return bTime - aTime;
      });
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
  );
}

export async function createProject(
  uid: string,
  input: CreateProjectInput
): Promise<string> {
  const id = generateId('proj');
  const ref = doc(db, 'projects', id);
  const title = clampString(input.title, 200);
  if (!title) throw new Error('Project title is required.');

  const defaultMetricLabel =
    input.kind === 'writing'
      ? 'Words'
      : input.kind === 'learning'
      ? 'Lessons'
      : 'Steps';

  try {
    await setDoc(ref, {
      id,
      ownerId: uid,
      areaId: input.areaId,
      kind: input.kind,
      title,
      summary: clampString(input.summary, 2000),
      stage: input.stage ?? 'idea',
      targetDate: isValidYMD(input.targetDate) ? input.targetDate : null,
      metricLabel: clampString(input.metricLabel || defaultMetricLabel, 40) || defaultMetricLabel,
      metricCurrent: Math.max(0, Number(input.metricCurrent ?? 0)),
      metricTarget: Math.max(0, Number(input.metricTarget ?? 0)),
      milestones: sanitizeMilestones(input.milestones),
      notes: clampString(input.notes, 5000),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${id}`);
    throw err;
  }
}

export async function updateProject(
  projectId: string,
  input: UpdateProjectInput
): Promise<void> {
  const ref = doc(db, 'projects', projectId);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (input.kind !== undefined) payload.kind = input.kind;
  if (input.title !== undefined) {
    const clean = clampString(input.title, 200);
    if (clean) payload.title = clean;
  }
  if (input.summary !== undefined) payload.summary = clampString(input.summary, 2000);
  if (input.stage !== undefined) payload.stage = input.stage;
  if (input.targetDate !== undefined) {
    payload.targetDate = isValidYMD(input.targetDate) ? input.targetDate : null;
  }
  if (input.metricLabel !== undefined) {
    const cleanLabel = clampString(input.metricLabel, 40);
    if (cleanLabel) payload.metricLabel = cleanLabel;
  }
  if (input.metricCurrent !== undefined) {
    payload.metricCurrent = Math.max(0, Number(input.metricCurrent) || 0);
  }
  if (input.metricTarget !== undefined) {
    payload.metricTarget = Math.max(0, Number(input.metricTarget) || 0);
  }
  if (input.milestones !== undefined) {
    payload.milestones = sanitizeMilestones(input.milestones);
  }
  if (input.notes !== undefined) payload.notes = clampString(input.notes, 5000);
  if (input.archived !== undefined) payload.archived = Boolean(input.archived);

  try {
    await updateDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
    throw err;
  }
}

export async function deleteProject(projectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}`);
    throw err;
  }
}

// ============================================================================
// 3. COACHING CLIENTS & SESSIONS
// ============================================================================

export function subscribeToCoachingClients(
  uid: string,
  onChange: (clients: CoachingClient[]) => void
): () => void {
  const q = query(
    collection(db, 'coachingClients'),
    where('ownerId', '==', uid),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CoachingClient[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          areaId: String(data.areaId ?? ''),
          name: String(data.name ?? ''),
          roleOrFocus: String(data.roleOrFocus ?? ''),
          status: (['active', 'paused', 'completed'].includes(data.status)
            ? data.status
            : 'active') as CoachingClientStatus,
          cadence: String(data.cadence ?? ''),
          nextSessionDate: isValidYMD(data.nextSessionDate)
            ? data.nextSessionDate
            : null,
          goals: String(data.goals ?? ''),
          notes: String(data.notes ?? ''),
          createdAt: toDateOrNull(data.createdAt),
          updatedAt: toDateOrNull(data.updatedAt),
        };
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'coachingClients')
  );
}

export async function createCoachingClient(
  uid: string,
  input: CreateCoachingClientInput
): Promise<string> {
  const id = generateId('cli');
  const name = clampString(input.name, 120);
  if (!name) throw new Error('Client name is required.');

  try {
    await setDoc(doc(db, 'coachingClients', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      name,
      roleOrFocus: clampString(input.roleOrFocus, 200),
      status: input.status ?? 'active',
      cadence: clampString(input.cadence, 80),
      nextSessionDate: isValidYMD(input.nextSessionDate)
        ? input.nextSessionDate
        : null,
      goals: clampString(input.goals, 2000),
      notes: clampString(input.notes, 5000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `coachingClients/${id}`);
    throw err;
  }
}

export async function updateCoachingClient(
  clientId: string,
  input: UpdateCoachingClientInput
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (input.name !== undefined) {
    const clean = clampString(input.name, 120);
    if (clean) payload.name = clean;
  }
  if (input.roleOrFocus !== undefined) {
    payload.roleOrFocus = clampString(input.roleOrFocus, 200);
  }
  if (input.status !== undefined) payload.status = input.status;
  if (input.cadence !== undefined) payload.cadence = clampString(input.cadence, 80);
  if (input.nextSessionDate !== undefined) {
    payload.nextSessionDate = isValidYMD(input.nextSessionDate)
      ? input.nextSessionDate
      : null;
  }
  if (input.goals !== undefined) payload.goals = clampString(input.goals, 2000);
  if (input.notes !== undefined) payload.notes = clampString(input.notes, 5000);

  try {
    await updateDoc(doc(db, 'coachingClients', clientId), payload);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `coachingClients/${clientId}`
    );
    throw err;
  }
}

export async function deleteCoachingClientWithSessions(
  clientId: string,
  sessions: CoachingSession[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'coachingClients', clientId));
    for (const session of sessions) {
      if (session.clientId === clientId) {
        batch.delete(doc(db, 'coachingSessions', session.id));
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `coachingClients/${clientId}`
    );
    throw err;
  }
}

export function subscribeToCoachingSessions(
  uid: string,
  onChange: (sessions: CoachingSession[]) => void
): () => void {
  const q = query(
    collection(db, 'coachingSessions'),
    where('ownerId', '==', uid),
    limit(300)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CoachingSession[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          areaId: String(data.areaId ?? ''),
          clientId: String(data.clientId ?? ''),
          sessionDate: String(data.sessionDate ?? ''),
          summary: String(data.summary ?? ''),
          wins: String(data.wins ?? ''),
          actionItems: Array.isArray(data.actionItems)
            ? sanitizeActionItems(data.actionItems as CoachingActionItem[])
            : [],
          createdAt: toDateOrNull(data.createdAt),
          updatedAt: toDateOrNull(data.updatedAt),
        };
      });
      list.sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'coachingSessions')
  );
}

export async function createCoachingSession(
  uid: string,
  input: CreateCoachingSessionInput
): Promise<string> {
  const id = generateId('ses');
  try {
    await setDoc(doc(db, 'coachingSessions', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      clientId: input.clientId,
      sessionDate: input.sessionDate,
      summary: clampString(input.summary, 3000),
      wins: clampString(input.wins, 2000),
      actionItems: sanitizeActionItems(input.actionItems),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `coachingSessions/${id}`);
    throw err;
  }
}

export async function updateCoachingSession(
  sessionId: string,
  input: UpdateCoachingSessionInput
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (input.sessionDate !== undefined && isValidYMD(input.sessionDate)) {
    payload.sessionDate = input.sessionDate;
  }
  if (input.summary !== undefined) {
    payload.summary = clampString(input.summary, 3000);
  }
  if (input.wins !== undefined) {
    payload.wins = clampString(input.wins, 2000);
  }
  if (input.actionItems !== undefined) {
    payload.actionItems = sanitizeActionItems(input.actionItems);
  }

  try {
    await updateDoc(doc(db, 'coachingSessions', sessionId), payload);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `coachingSessions/${sessionId}`
    );
    throw err;
  }
}

export async function deleteCoachingSession(sessionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coachingSessions', sessionId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `coachingSessions/${sessionId}`
    );
    throw err;
  }
}

// ============================================================================
// 4. FITNESS LOGS & GOALS
// ============================================================================

export function subscribeToFitnessLogs(
  uid: string,
  onChange: (logs: FitnessLog[]) => void
): () => void {
  const q = query(
    collection(db, 'fitnessLogs'),
    where('ownerId', '==', uid),
    limit(300)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FitnessLog[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          areaId: String(data.areaId ?? ''),
          logDate: String(data.logDate ?? ''),
          category: (['strength', 'cardio', 'mobility', 'sport', 'walk', 'other'].includes(
            data.category
          )
            ? data.category
            : 'other') as FitnessCategory,
          title: String(data.title ?? ''),
          durationMinutes: Number(data.durationMinutes ?? 0),
          intensity: (['easy', 'moderate', 'hard'].includes(data.intensity)
            ? data.intensity
            : 'moderate') as FitnessIntensity,
          exercises: Array.isArray(data.exercises)
            ? sanitizeExercises(data.exercises as FitnessExercise[])
            : [],
          notes: String(data.notes ?? ''),
          createdAt: toDateOrNull(data.createdAt),
          updatedAt: toDateOrNull(data.updatedAt),
        };
      });
      list.sort((a, b) => {
        const dateCmp = b.logDate.localeCompare(a.logDate);
        if (dateCmp !== 0) return dateCmp;
        return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
      });
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'fitnessLogs')
  );
}

export async function createFitnessLog(
  uid: string,
  input: CreateFitnessLogInput
): Promise<string> {
  const id = generateId('fit');
  const title = clampString(input.title, 200);
  if (!title) throw new Error('Workout title is required.');

  try {
    await setDoc(doc(db, 'fitnessLogs', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      logDate: input.logDate,
      category: input.category,
      title,
      durationMinutes: Math.min(1440, Math.max(0, Number(input.durationMinutes) || 0)),
      intensity: input.intensity,
      exercises: sanitizeExercises(input.exercises),
      notes: clampString(input.notes, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `fitnessLogs/${id}`);
    throw err;
  }
}

export async function updateFitnessLog(
  logId: string,
  input: UpdateFitnessLogInput
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (input.logDate !== undefined && isValidYMD(input.logDate)) {
    payload.logDate = input.logDate;
  }
  if (input.category !== undefined) payload.category = input.category;
  if (input.title !== undefined) {
    const clean = clampString(input.title, 200);
    if (clean) payload.title = clean;
  }
  if (input.durationMinutes !== undefined) {
    payload.durationMinutes = Math.min(
      1440,
      Math.max(0, Number(input.durationMinutes) || 0)
    );
  }
  if (input.intensity !== undefined) payload.intensity = input.intensity;
  if (input.exercises !== undefined) {
    payload.exercises = sanitizeExercises(input.exercises);
  }
  if (input.notes !== undefined) payload.notes = clampString(input.notes, 2000);

  try {
    await updateDoc(doc(db, 'fitnessLogs', logId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `fitnessLogs/${logId}`);
    throw err;
  }
}

export async function deleteFitnessLog(logId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'fitnessLogs', logId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `fitnessLogs/${logId}`);
    throw err;
  }
}

export function subscribeToFitnessGoals(
  uid: string,
  onChange: (goals: FitnessGoal[]) => void
): () => void {
  const q = query(
    collection(db, 'fitnessGoals'),
    where('ownerId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FitnessGoal[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          areaId: String(data.areaId ?? ''),
          title: String(data.title ?? ''),
          targetPerWeek: Math.max(1, Number(data.targetPerWeek ?? 1)),
          unit: (['workouts', 'minutes', 'sessions'].includes(data.unit)
            ? data.unit
            : 'workouts') as FitnessGoalUnit,
          active: Boolean(data.active),
          createdAt: toDateOrNull(data.createdAt),
          updatedAt: toDateOrNull(data.updatedAt),
        };
      });
      list.sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0);
      });
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'fitnessGoals')
  );
}

export async function createFitnessGoal(
  uid: string,
  input: CreateFitnessGoalInput
): Promise<string> {
  const id = generateId('fgl');
  const title = clampString(input.title, 160);
  if (!title) throw new Error('Goal title is required.');

  try {
    await setDoc(doc(db, 'fitnessGoals', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      title,
      targetPerWeek: Math.min(10000, Math.max(1, Number(input.targetPerWeek) || 1)),
      unit: input.unit,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `fitnessGoals/${id}`);
    throw err;
  }
}

export async function updateFitnessGoal(
  goalId: string,
  input: UpdateFitnessGoalInput
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (input.title !== undefined) {
    const clean = clampString(input.title, 160);
    if (clean) payload.title = clean;
  }
  if (input.targetPerWeek !== undefined) {
    payload.targetPerWeek = Math.min(
      10000,
      Math.max(1, Number(input.targetPerWeek) || 1)
    );
  }
  if (input.unit !== undefined) payload.unit = input.unit;
  if (input.active !== undefined) payload.active = Boolean(input.active);

  try {
    await updateDoc(doc(db, 'fitnessGoals', goalId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `fitnessGoals/${goalId}`);
    throw err;
  }
}

export async function deleteFitnessGoal(goalId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'fitnessGoals', goalId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `fitnessGoals/${goalId}`);
    throw err;
  }
}
