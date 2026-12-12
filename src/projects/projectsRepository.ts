import {
  collection,
  deleteDoc,
  doc,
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
import { createTask, generateSafeId, VALIDATION_LIMITS } from '../services/plannerRepository';
import {
  ChapterStatus,
  CreateProjectInput,
  CreateStudyLogInput,
  CreateWordLogInput,
  CreateWritingIdeaInput,
  LearningCompletionMode,
  LearningProjectType,
  LearningResourceType,
  MilestoneStatus,
  Project,
  ProjectChapter,
  ProjectExpense,
  ProjectMilestone,
  ProjectMode,
  ProjectResource,
  ProjectStatus,
  ProjectTemplateSpec,
  StudyLog,
  UpdateProjectInput,
  WordLog,
  WritingIdea,
  WritingIdeaKind,
  WritingProjectType,
} from './types';

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

function sanitizeDate(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return VALIDATION_LIMITS.DATE_PATTERN.test(trimmed) ? trimmed : null;
}

function sanitizeHexColor(val: string | undefined, fallback = '#7c3aed'): string {
  if (!val) return fallback;
  return VALIDATION_LIMITS.HEX_COLOR_PATTERN.test(val) ? val : fallback;
}

function mapLegacyStageToStatus(stage: unknown): ProjectStatus {
  switch (stage) {
    case 'idea':
      return 'idea';
    case 'outline':
      return 'planning';
    case 'drafting':
    case 'editing':
      return 'active';
    case 'paused':
      return 'paused';
    case 'completed':
      return 'done';
    default:
      return 'active';
  }
}

function sanitizeMilestones(raw: unknown): ProjectMilestone[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 60)
    .map((m, idx) => {
      let status: MilestoneStatus = 'not_started';
      if (
        m.status === 'not_started' ||
        m.status === 'in_progress' ||
        m.status === 'done'
      ) {
        status = m.status;
      } else if (m.done === true) {
        status = 'done';
      }
      return {
        id:
          typeof m.id === 'string' && m.id.trim()
            ? m.id.trim().slice(0, 80)
            : generateSafeId('ms'),
        title:
          typeof m.title === 'string' && m.title.trim()
            ? m.title.trim().slice(0, 200)
            : 'Milestone',
        targetDate: sanitizeDate(typeof m.targetDate === 'string' ? m.targetDate : null),
        status,
        learnedNotes:
          typeof m.learnedNotes === 'string' ? m.learnedNotes.slice(0, 3000) : '',
        order: typeof m.order === 'number' ? m.order : idx,
      };
    });
}

function sanitizeChapters(raw: unknown): ProjectChapter[] {
  if (!Array.isArray(raw)) return [];
  const validStatuses: ChapterStatus[] = [
    'not_started',
    'drafting',
    'revising',
    'done',
  ];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 100)
    .map((c, idx) => ({
      id:
        typeof c.id === 'string' && c.id.trim()
          ? c.id.trim().slice(0, 80)
          : generateSafeId('ch'),
      title:
        typeof c.title === 'string' && c.title.trim()
          ? c.title.trim().slice(0, 200)
          : `Chapter ${idx + 1}`,
      status: validStatuses.includes(c.status as ChapterStatus)
        ? (c.status as ChapterStatus)
        : 'not_started',
      wordCount: Math.max(0, Math.min(10000000, Math.floor(Number(c.wordCount) || 0))),
      order: typeof c.order === 'number' ? c.order : idx,
    }));
}

function sanitizeResources(raw: unknown): ProjectResource[] {
  if (!Array.isArray(raw)) return [];
  const validTypes: LearningResourceType[] = ['link', 'book', 'video', 'other'];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 60)
    .map((r) => ({
      id:
        typeof r.id === 'string' && r.id.trim()
          ? r.id.trim().slice(0, 80)
          : generateSafeId('res'),
      title:
        typeof r.title === 'string' && r.title.trim()
          ? r.title.trim().slice(0, 200)
          : 'Resource',
      type: validTypes.includes(r.type as LearningResourceType)
        ? (r.type as LearningResourceType)
        : 'link',
      url: typeof r.url === 'string' ? r.url.trim().slice(0, 1000) : '',
      done: Boolean(r.done),
    }));
}

function sanitizeExpenses(raw: unknown): ProjectExpense[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 100)
    .map((e) => ({
      id:
        typeof e.id === 'string' && e.id.trim()
          ? e.id.trim().slice(0, 80)
          : generateSafeId('exp'),
      date:
        typeof e.date === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(e.date.trim())
          ? e.date.trim()
          : new Date().toISOString().slice(0, 10),
      description:
        typeof e.description === 'string' && e.description.trim()
          ? e.description.trim().slice(0, 200)
          : 'Expense',
      amount: Math.max(0, Math.min(10000000, Math.round((Number(e.amount) || 0) * 100) / 100)),
      vendor: typeof e.vendor === 'string' ? e.vendor.trim().slice(0, 160) : '',
    }));
}

// ============================================================================
// Projects Collection (/projects)
// ============================================================================

export function subscribeToProjectsV2(
  uid: string,
  onData: (projects: Project[]) => void
): () => void {
  const path = 'projects';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Project[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const kind: ProjectMode =
          d.kind === 'learning'
            ? 'learning'
            : d.kind === 'home'
            ? 'home'
            : 'writing';
        const status: ProjectStatus =
          d.status === 'idea' ||
          d.status === 'planning' ||
          d.status === 'active' ||
          d.status === 'paused' ||
          d.status === 'done'
            ? d.status
            : mapLegacyStageToStatus(d.stage);

        const chapters = sanitizeChapters(d.chapters);
        const rawCurrentWords =
          d.currentWordCount !== undefined
            ? Number(d.currentWordCount)
            : Number(d.metricCurrent ?? 0);
        const rawTargetWords =
          d.targetWordCount !== undefined
            ? Number(d.targetWordCount)
            : Number(d.metricTarget ?? 0);
        const writingType: WritingProjectType =
          d.writingType === 'book' ||
          d.writingType === 'article' ||
          d.writingType === 'blog' ||
          d.writingType === 'sermon_talk' ||
          d.writingType === 'devotional' ||
          d.writingType === 'other'
            ? d.writingType
            : 'article';

        const effectiveCurrentWords =
          kind === 'writing' && writingType === 'book' && chapters.length > 0
            ? chapters.reduce((sum, ch) => sum + ch.wordCount, 0)
            : Math.max(0, Math.floor(rawCurrentWords || 0));

        const learningType: LearningProjectType =
          d.learningType === 'course' ||
          d.learningType === 'book' ||
          d.learningType === 'skill' ||
          d.learningType === 'certification' ||
          d.learningType === 'other'
            ? d.learningType
            : 'course';

        const completionMode: LearningCompletionMode =
          d.completionMode === 'manual' ? 'manual' : 'auto';

        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          kind,
          title: typeof d.title === 'string' ? d.title : 'Untitled Project',
          description:
            typeof d.description === 'string'
              ? d.description
              : typeof d.summary === 'string'
              ? d.summary
              : '',
          status,
          startDate: sanitizeDate(d.startDate),
          targetDate: sanitizeDate(d.targetDate),
          color: sanitizeHexColor(
            d.color,
            kind === 'learning' ? '#0284c7' : '#7c3aed'
          ),
          pinned: Boolean(d.pinned),
          archived: Boolean(d.archived),
          notes: typeof d.notes === 'string' ? d.notes : '',
          nextAction: typeof d.nextAction === 'string' ? d.nextAction : '',
          milestones: sanitizeMilestones(d.milestones),
          writingType,
          targetWordCount: Math.max(0, Math.floor(rawTargetWords || 0)),
          currentWordCount: effectiveCurrentWords,
          dailyWordGoal:
            typeof d.dailyWordGoal === 'number' && d.dailyWordGoal >= 10
              ? Math.floor(d.dailyWordGoal)
              : null,
          chapters,
          learningType,
          sourceUrl: typeof d.sourceUrl === 'string' ? d.sourceUrl : '',
          completionMode,
          manualCompletionPercent: Math.min(
            100,
            Math.max(0, Math.round(Number(d.manualCompletionPercent ?? 0)))
          ),
          resources: sanitizeResources(d.resources),
          budget:
            typeof d.budget === 'number' && Number.isFinite(d.budget) && d.budget >= 0
              ? Math.round(d.budget * 100) / 100
              : null,
          spent: (() => {
            const cleanExp = sanitizeExpenses(d.expenses);
            if (cleanExp.length > 0) {
              return Math.round(cleanExp.reduce((s, e) => s + e.amount, 0) * 100) / 100;
            }
            return typeof d.spent === 'number' && Number.isFinite(d.spent) && d.spent >= 0
              ? Math.round(d.spent * 100) / 100
              : 0;
          })(),
          expenses: sanitizeExpenses(d.expenses),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });

      list.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0);
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createProjectV2(
  uid: string,
  input: CreateProjectInput
): Promise<string> {
  const id = generateSafeId('proj');
  const path = `projects/${id}`;
  const cleanTitle = input.title.trim().slice(0, 200) || 'Untitled Project';
  const chapters = sanitizeChapters(input.chapters ?? []);
  const writingType = input.writingType ?? 'article';
  const currentWordCount =
    input.kind === 'writing' && writingType === 'book' && chapters.length > 0
      ? chapters.reduce((sum, ch) => sum + ch.wordCount, 0)
      : Math.max(0, Math.floor(Number(input.currentWordCount ?? 0)));

  try {
    await setDoc(doc(db, 'projects', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      kind: input.kind,
      title: cleanTitle,
      description: (input.description ?? '').trim().slice(0, 3000),
      status: input.status ?? 'active',
      startDate: sanitizeDate(input.startDate),
      targetDate: sanitizeDate(input.targetDate),
      color: sanitizeHexColor(
        input.color,
        input.kind === 'learning' ? '#0284c7' : '#7c3aed'
      ),
      pinned: Boolean(input.pinned),
      archived: false,
      notes: (input.notes ?? '').slice(0, 10000),
      nextAction: (input.nextAction ?? '').trim().slice(0, 300),
      milestones: sanitizeMilestones(input.milestones ?? []),
      writingType,
      targetWordCount: Math.max(0, Math.floor(Number(input.targetWordCount ?? 0))),
      currentWordCount,
      dailyWordGoal:
        input.dailyWordGoal !== undefined &&
        input.dailyWordGoal !== null &&
        Number(input.dailyWordGoal) >= 10
          ? Math.min(50000, Math.floor(Number(input.dailyWordGoal)))
          : null,
      chapters,
      learningType: input.learningType ?? 'course',
      sourceUrl: (input.sourceUrl ?? '').trim().slice(0, 1000),
      completionMode: input.completionMode ?? 'auto',
      manualCompletionPercent: Math.min(
        100,
        Math.max(0, Math.round(Number(input.manualCompletionPercent ?? 0)))
      ),
      resources: sanitizeResources(input.resources ?? []),
      budget:
        input.budget !== undefined && input.budget !== null && Number.isFinite(Number(input.budget))
          ? Math.max(0, Math.min(100000000, Math.round(Number(input.budget) * 100) / 100))
          : null,
      spent: (() => {
        const cleanExp = sanitizeExpenses(input.expenses ?? []);
        if (cleanExp.length > 0) {
          return Math.round(cleanExp.reduce((s, e) => s + e.amount, 0) * 100) / 100;
        }
        return Math.max(0, Math.min(100000000, Math.round((Number(input.spent) || 0) * 100) / 100));
      })(),
      expenses: sanitizeExpenses(input.expenses ?? []),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProjectV2(
  projectId: string,
  updates: UpdateProjectInput
): Promise<void> {
  const path = `projects/${projectId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.kind !== undefined) payload.kind = updates.kind;
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 200) || 'Untitled Project';
  }
  if (updates.description !== undefined) {
    payload.description = updates.description.trim().slice(0, 3000);
  }
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.startDate !== undefined) {
    payload.startDate = sanitizeDate(updates.startDate);
  }
  if (updates.targetDate !== undefined) {
    payload.targetDate = sanitizeDate(updates.targetDate);
  }
  if (updates.color !== undefined) {
    payload.color = sanitizeHexColor(updates.color);
  }
  if (updates.pinned !== undefined) payload.pinned = Boolean(updates.pinned);
  if (updates.archived !== undefined) payload.archived = Boolean(updates.archived);
  if (updates.notes !== undefined) {
    payload.notes = updates.notes.slice(0, 10000);
  }
  if (updates.nextAction !== undefined) {
    payload.nextAction = updates.nextAction.trim().slice(0, 300);
  }
  if (updates.milestones !== undefined) {
    payload.milestones = sanitizeMilestones(updates.milestones);
  }
  if (updates.writingType !== undefined) payload.writingType = updates.writingType;
  if (updates.targetWordCount !== undefined) {
    payload.targetWordCount = Math.max(
      0,
      Math.floor(Number(updates.targetWordCount) || 0)
    );
  }
  if (updates.chapters !== undefined) {
    const cleanChapters = sanitizeChapters(updates.chapters);
    payload.chapters = cleanChapters;
    if (cleanChapters.length > 0) {
      payload.currentWordCount = cleanChapters.reduce(
        (sum, ch) => sum + ch.wordCount,
        0
      );
    }
  }
  if (updates.currentWordCount !== undefined && payload.currentWordCount === undefined) {
    payload.currentWordCount = Math.max(
      0,
      Math.floor(Number(updates.currentWordCount) || 0)
    );
  }
  if (updates.dailyWordGoal !== undefined) {
    payload.dailyWordGoal =
      updates.dailyWordGoal !== null && Number(updates.dailyWordGoal) >= 10
        ? Math.min(50000, Math.floor(Number(updates.dailyWordGoal)))
        : null;
  }
  if (updates.learningType !== undefined) {
    payload.learningType = updates.learningType;
  }
  if (updates.sourceUrl !== undefined) {
    payload.sourceUrl = updates.sourceUrl.trim().slice(0, 1000);
  }
  if (updates.completionMode !== undefined) {
    payload.completionMode = updates.completionMode;
  }
  if (updates.manualCompletionPercent !== undefined) {
    payload.manualCompletionPercent = Math.min(
      100,
      Math.max(0, Math.round(Number(updates.manualCompletionPercent) || 0))
    );
  }
  if (updates.resources !== undefined) {
    payload.resources = sanitizeResources(updates.resources);
  }
  if (updates.budget !== undefined) {
    payload.budget =
      updates.budget !== null && Number.isFinite(Number(updates.budget))
        ? Math.max(0, Math.min(100000000, Math.round(Number(updates.budget) * 100) / 100))
        : null;
  }
  if (updates.expenses !== undefined) {
    const cleanExp = sanitizeExpenses(updates.expenses);
    payload.expenses = cleanExp;
    payload.spent = Math.round(cleanExp.reduce((s, e) => s + e.amount, 0) * 100) / 100;
  } else if (updates.spent !== undefined) {
    payload.spent = Math.max(
      0,
      Math.min(100000000, Math.round((Number(updates.spent) || 0) * 100) / 100)
    );
  }

  try {
    await updateDoc(doc(db, 'projects', projectId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProjectV2(
  projectId: string,
  relatedWordLogIds: string[] = [],
  relatedStudyLogIds: string[] = [],
  relatedIdeaIds: string[] = []
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'projects', projectId));
    for (const id of relatedWordLogIds.slice(0, 100)) {
      batch.delete(doc(db, 'wordLogs', id));
    }
    for (const id of relatedStudyLogIds.slice(0, 100)) {
      batch.delete(doc(db, 'studyLogs', id));
    }
    for (const id of relatedIdeaIds.slice(0, 100)) {
      batch.delete(doc(db, 'writingIdeas', id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Applies a starter project template: creates editable milestones and starter linked tasks.
 */
export async function applyProjectTemplate(
  uid: string,
  projectId: string,
  areaId: string,
  template: ProjectTemplateSpec,
  existingMilestones: ProjectMilestone[] = [],
  existingChapters: ProjectChapter[] = []
): Promise<{ milestones: ProjectMilestone[]; createdTaskCount: number }> {
  const baseOrder = existingMilestones.length;
  const newMilestones: ProjectMilestone[] = template.milestones.map((m, idx) => ({
    id: generateSafeId('ms'),
    title: m.title,
    targetDate: null,
    status: 'not_started',
    learnedNotes: '',
    order: baseOrder + idx,
  }));

  const mergedMilestones = [...existingMilestones, ...newMilestones].slice(0, 60);
  const updatePatch: UpdateProjectInput = {
    milestones: mergedMilestones,
  };

  if (
    template.defaultChapters &&
    template.defaultChapters.length > 0 &&
    existingChapters.length === 0
  ) {
    updatePatch.chapters = template.defaultChapters.map((title, idx) => ({
      id: generateSafeId('ch'),
      title,
      status: 'not_started',
      wordCount: 0,
      order: idx,
    }));
  }

  let firstTaskTitle = '';
  let createdTaskCount = 0;

  for (let i = 0; i < template.milestones.length; i++) {
    const spec = template.milestones[i];
    const ms = newMilestones[i];
    for (const taskTitle of spec.starterTasks) {
      if (!firstTaskTitle) firstTaskTitle = taskTitle;
      await createTask(uid, {
        title: taskTitle,
        areaId,
        projectId,
        milestoneId: ms.id,
        position: Date.now() + createdTaskCount * 10,
      });
      createdTaskCount += 1;
    }
  }

  if (firstTaskTitle) {
    updatePatch.nextAction = firstTaskTitle;
  }

  await updateProjectV2(projectId, updatePatch);
  return { milestones: mergedMilestones, createdTaskCount };
}

// ============================================================================
// Word Logs Collection (/wordLogs)
// ============================================================================

export function subscribeToWordLogs(
  uid: string,
  onData: (logs: WordLog[]) => void
): () => void {
  const path = 'wordLogs';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: WordLog[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          projectId: d.projectId ?? null,
          date: d.date,
          words: Math.max(0, Math.floor(Number(d.words ?? 0))),
          minutes:
            d.minutes !== null && d.minutes !== undefined
              ? Math.max(0, Math.round(Number(d.minutes)))
              : null,
          notes: typeof d.notes === 'string' ? d.notes : '',
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)
      );
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createWordLog(
  uid: string,
  input: CreateWordLogInput,
  linkedProject?: Project | null
): Promise<string> {
  const id = generateSafeId('wlog');
  const path = `wordLogs/${id}`;
  const cleanWords = Math.max(0, Math.min(500000, Math.floor(Number(input.words) || 0)));
  const cleanMinutes =
    input.minutes !== undefined &&
    input.minutes !== null &&
    String(input.minutes).trim() !== ''
      ? Math.max(0, Math.min(1440, Math.round(Number(input.minutes))))
      : null;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'wordLogs', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      projectId: input.projectId ?? null,
      date: sanitizeDate(input.date) || new Date().toISOString().slice(0, 10),
      words: cleanWords,
      minutes: cleanMinutes,
      notes: (input.notes ?? '').trim().slice(0, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // If linked to a non-book writing project (or book with no chapters yet), also increment currentWordCount
    if (
      linkedProject &&
      linkedProject.kind === 'writing' &&
      !(linkedProject.writingType === 'book' && linkedProject.chapters.length > 0) &&
      cleanWords > 0
    ) {
      batch.update(doc(db, 'projects', linkedProject.id), {
        currentWordCount: Math.max(0, linkedProject.currentWordCount + cleanWords),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteWordLog(logId: string): Promise<void> {
  const path = `wordLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'wordLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Study Logs Collection (/studyLogs)
// ============================================================================

export function subscribeToStudyLogs(
  uid: string,
  onData: (logs: StudyLog[]) => void
): () => void {
  const path = 'studyLogs';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: StudyLog[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          projectId: d.projectId ?? null,
          date: d.date,
          minutes: Math.max(1, Math.round(Number(d.minutes ?? 15))),
          notes: typeof d.notes === 'string' ? d.notes : '',
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)
      );
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createStudyLog(
  uid: string,
  input: CreateStudyLogInput
): Promise<string> {
  const id = generateSafeId('slog');
  const path = `studyLogs/${id}`;
  const cleanMinutes = Math.max(1, Math.min(1440, Math.round(Number(input.minutes) || 15)));

  try {
    await setDoc(doc(db, 'studyLogs', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      projectId: input.projectId ?? null,
      date: sanitizeDate(input.date) || new Date().toISOString().slice(0, 10),
      minutes: cleanMinutes,
      notes: (input.notes ?? '').trim().slice(0, 3000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteStudyLog(logId: string): Promise<void> {
  const path = `studyLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'studyLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Writing Ideas Collection (/writingIdeas)
// ============================================================================

export function subscribeToWritingIdeas(
  uid: string,
  onData: (ideas: WritingIdea[]) => void
): () => void {
  const path = 'writingIdeas';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(300)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: WritingIdea[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const kind: WritingIdeaKind =
          d.kind === 'quote' || d.kind === 'note' ? d.kind : 'idea';
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          projectId: d.projectId ?? null,
          title: typeof d.title === 'string' ? d.title : 'Untitled note',
          content: typeof d.content === 'string' ? d.content : '',
          kind,
          archived: Boolean(d.archived),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort(
        (a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)
      );
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createWritingIdea(
  uid: string,
  input: CreateWritingIdeaInput
): Promise<string> {
  const id = generateSafeId('idea');
  const path = `writingIdeas/${id}`;
  const cleanTitle = input.title.trim().slice(0, 200) || 'Untitled idea';

  try {
    await setDoc(doc(db, 'writingIdeas', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      projectId: input.projectId ?? null,
      title: cleanTitle,
      content: (input.content ?? '').trim().slice(0, 5000),
      kind: input.kind ?? 'idea',
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWritingIdea(
  ideaId: string,
  updates: Partial<{
    projectId: string | null;
    title: string;
    content: string;
    kind: WritingIdeaKind;
    archived: boolean;
  }>
): Promise<void> {
  const path = `writingIdeas/${ideaId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.projectId !== undefined) payload.projectId = updates.projectId;
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 200) || 'Untitled idea';
  }
  if (updates.content !== undefined) {
    payload.content = updates.content.trim().slice(0, 5000);
  }
  if (updates.kind !== undefined) payload.kind = updates.kind;
  if (updates.archived !== undefined) payload.archived = Boolean(updates.archived);

  try {
    await updateDoc(doc(db, 'writingIdeas', ideaId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWritingIdea(ideaId: string): Promise<void> {
  const path = `writingIdeas/${ideaId}`;
  try {
    await deleteDoc(doc(db, 'writingIdeas', ideaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
