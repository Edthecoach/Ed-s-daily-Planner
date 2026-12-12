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
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Area, Task } from '../types/planner';
import { Project, WritingIdea } from '../projects/types';
import { TrashItem, TrashItemType } from '../types/trash';
import { generateSafeId, VALIDATION_LIMITS } from './plannerRepository';

export const TRASH_RETENTION_DAYS = 30;
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const MAX_PAYLOAD_JSON_LEN = 44000;

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

export function subscribeToTrash(
  uid: string,
  onChange: (items: TrashItem[]) => void
): () => void {
  const path = 'trash';
  const q = query(
    collection(db, 'trash'),
    where('ownerId', '==', uid),
    limit(300)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: TrashItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const itemType: TrashItemType =
          d.itemType === 'project' || d.itemType === 'note' ? d.itemType : 'task';
        return {
          id: docSnap.id,
          ownerId: String(d.ownerId || uid),
          itemType,
          originalId: String(d.originalId || ''),
          title: typeof d.title === 'string' ? d.title : 'Untitled',
          areaId: typeof d.areaId === 'string' ? d.areaId : null,
          payloadJson: typeof d.payloadJson === 'string' ? d.payloadJson : '{}',
          deletedAt: toDateOrNull(d.deletedAt),
          expiresAt: toDateOrNull(d.expiresAt),
        };
      });

      items.sort((a, b) => {
        const aMs = a.deletedAt ? a.deletedAt.getTime() : 0;
        const bMs = b.deletedAt ? b.deletedAt.getTime() : 0;
        return bMs - aMs;
      });
      onChange(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

async function createTrashRecord(
  uid: string,
  itemType: TrashItemType,
  originalId: string,
  title: string,
  areaId: string | null,
  payload: unknown
): Promise<TrashItem> {
  const id = generateSafeId('tr');
  const path = `trash/${id}`;
  const cleanTitle = (title || 'Untitled').trim().slice(0, 300) || 'Untitled';
  const safeOriginalId = VALIDATION_LIMITS.ID_PATTERN.test(originalId)
    ? originalId.slice(0, VALIDATION_LIMITS.ID_MAX_LEN)
    : generateSafeId('orig');
  const safeAreaId =
    areaId && VALIDATION_LIMITS.ID_PATTERN.test(areaId)
      ? areaId.slice(0, VALIDATION_LIMITS.ID_MAX_LEN)
      : null;

  let payloadJson = JSON.stringify(payload);
  if (payloadJson.length > MAX_PAYLOAD_JSON_LEN) {
    payloadJson = JSON.stringify({
      truncated: true,
      title: cleanTitle,
      areaId: safeAreaId,
    });
  }

  const expiresDate = new Date(Date.now() + TRASH_RETENTION_MS);

  try {
    await setDoc(doc(db, 'trash', id), {
      id,
      ownerId: uid,
      itemType,
      originalId: safeOriginalId,
      title: cleanTitle,
      areaId: safeAreaId,
      payloadJson,
      deletedAt: serverTimestamp(),
      expiresAt: Timestamp.fromDate(expiresDate),
    });

    return {
      id,
      ownerId: uid,
      itemType,
      originalId: safeOriginalId,
      title: cleanTitle,
      areaId: safeAreaId,
      payloadJson,
      deletedAt: new Date(),
      expiresAt: expiresDate,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function serializeTaskForTrash(task: Task): Record<string, unknown> {
  return {
    id: task.id,
    title: task.title,
    notes: task.notes ?? '',
    areaId: task.areaId ?? null,
    parentId: task.parentId ?? null,
    status: task.status,
    dueDate: task.dueDate ?? null,
    dueTime: task.dueTime ?? null,
    priority: task.priority ?? 'none',
    reminderAt: task.reminderAt ?? null,
    reminderRules: Array.isArray(task.reminderRules) ? task.reminderRules : [],
    position: typeof task.position === 'number' ? task.position : Date.now(),
    recurrence: task.recurrence ?? null,
    seriesId: task.seriesId ?? null,
    completedOccurrences: task.completedOccurrences ?? 0,
    skippedDates: Array.isArray(task.skippedDates) ? task.skippedDates : [],
    starredDate: task.starredDate ?? null,
    clientId: task.clientId ?? null,
    sessionId: task.sessionId ?? null,
    waitingOnClient: Boolean(task.waitingOnClient),
    projectId: task.projectId ?? null,
    milestoneId: task.milestoneId ?? null,
    workoutTemplateId: task.workoutTemplateId ?? null,
    fitnessWorkoutType: task.fitnessWorkoutType ?? null,
    fitnessDurationMinutes: task.fitnessDurationMinutes ?? null,
    fitnessPlanDay: task.fitnessPlanDay ?? null,
    maintenanceItemId: task.maintenanceItemId ?? null,
    personId: task.personId ?? null,
    familyDateId: task.familyDateId ?? null,
    familyPlanId: task.familyPlanId ?? null,
    preparationId: task.preparationId ?? null,
    churchMeetingId: task.churchMeetingId ?? null,
  };
}

export async function moveTaskToTrash(
  uid: string,
  task: Task,
  subtasks: Task[]
): Promise<TrashItem> {
  return createTrashRecord(uid, 'task', task.id, task.title, task.areaId, {
    task: serializeTaskForTrash(task),
    subtasks: subtasks.map(serializeTaskForTrash),
  });
}

export async function moveProjectToTrash(
  uid: string,
  project: Project
): Promise<TrashItem> {
  const { createdAt: _c, updatedAt: _u, ...rest } = project;
  void _c;
  void _u;
  return createTrashRecord(uid, 'project', project.id, project.title, project.areaId, {
    project: rest,
  });
}

export async function moveWritingIdeaToTrash(
  uid: string,
  idea: WritingIdea
): Promise<TrashItem> {
  const { createdAt: _c, updatedAt: _u, ...rest } = idea;
  void _c;
  void _u;
  return createTrashRecord(uid, 'note', idea.id, idea.title, idea.areaId, {
    idea: rest,
  });
}

export async function restoreTrashItem(
  uid: string,
  item: TrashItem,
  areas: Area[]
): Promise<void> {
  const areaIds = new Set(areas.map((a) => a.id));
  const fallbackAreaId = areas.find((a) => !a.archived)?.id ?? areas[0]?.id ?? null;

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(item.payloadJson) as Record<string, unknown>;
  } catch {
    throw new Error('This trashed item could not be parsed for restore.');
  }

  if (parsed.truncated) {
    throw new Error('This item exceeded the trash snapshot size limit and cannot be restored.');
  }

  const batch = writeBatch(db);

  if (item.itemType === 'task' && parsed.task && typeof parsed.task === 'object') {
    const t = parsed.task as Record<string, unknown>;
    const restoredTaskId =
      typeof t.id === 'string' && VALIDATION_LIMITS.ID_PATTERN.test(t.id)
        ? t.id
        : generateSafeId('tsk');
    const resolvedAreaId =
      typeof t.areaId === 'string' && areaIds.has(t.areaId) ? t.areaId : null;

    batch.set(doc(db, 'tasks', restoredTaskId), {
      id: restoredTaskId,
      ownerId: uid,
      title: String(t.title || item.title || 'Restored task').slice(0, 300),
      notes: typeof t.notes === 'string' ? t.notes.slice(0, 5000) : '',
      areaId: resolvedAreaId,
      parentId: null,
      status:
        t.status === 'done' || t.status === 'someday' ? t.status : 'open',
      dueDate:
        typeof t.dueDate === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(t.dueDate)
          ? t.dueDate
          : null,
      dueTime:
        typeof t.dueTime === 'string' && VALIDATION_LIMITS.TIME_PATTERN.test(t.dueTime)
          ? t.dueTime
          : null,
      priority:
        t.priority === 'low' || t.priority === 'medium' || t.priority === 'high'
          ? t.priority
          : 'none',
      reminderAt: typeof t.reminderAt === 'string' ? t.reminderAt.slice(0, 64) : null,
      reminderRules: Array.isArray(t.reminderRules) ? t.reminderRules.slice(0, 10) : [],
      position: typeof t.position === 'number' ? t.position : Date.now(),
      recurrence: t.recurrence ?? null,
      seriesId: typeof t.seriesId === 'string' ? t.seriesId : null,
      completedOccurrences:
        typeof t.completedOccurrences === 'number' ? t.completedOccurrences : 0,
      skippedDates: Array.isArray(t.skippedDates) ? t.skippedDates.slice(0, 50) : [],
      starredDate:
        typeof t.starredDate === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(t.starredDate)
          ? t.starredDate
          : null,
      clientId: typeof t.clientId === 'string' ? t.clientId : null,
      sessionId: typeof t.sessionId === 'string' ? t.sessionId : null,
      waitingOnClient: Boolean(t.waitingOnClient),
      projectId: typeof t.projectId === 'string' ? t.projectId : null,
      milestoneId: typeof t.milestoneId === 'string' ? t.milestoneId : null,
      workoutTemplateId:
        typeof t.workoutTemplateId === 'string' ? t.workoutTemplateId : null,
      fitnessWorkoutType:
        typeof t.fitnessWorkoutType === 'string' ? t.fitnessWorkoutType : null,
      fitnessDurationMinutes:
        typeof t.fitnessDurationMinutes === 'number' ? t.fitnessDurationMinutes : null,
      fitnessPlanDay:
        typeof t.fitnessPlanDay === 'number' ? t.fitnessPlanDay : null,
      maintenanceItemId:
        typeof t.maintenanceItemId === 'string' ? t.maintenanceItemId : null,
      personId: typeof t.personId === 'string' ? t.personId : null,
      familyDateId: typeof t.familyDateId === 'string' ? t.familyDateId : null,
      familyPlanId: typeof t.familyPlanId === 'string' ? t.familyPlanId : null,
      preparationId: typeof t.preparationId === 'string' ? t.preparationId : null,
      churchMeetingId: typeof t.churchMeetingId === 'string' ? t.churchMeetingId : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      completedAt: t.status === 'done' ? serverTimestamp() : null,
    });

    // Note: subtasks require parent task to already exist in Firestore rules on create.
    // So commit parent first, then create subtasks if any exist!
    batch.delete(doc(db, 'trash', item.id));
    await batch.commit();

    const subtasks = Array.isArray(parsed.subtasks)
      ? (parsed.subtasks as Record<string, unknown>[])
      : [];
    if (subtasks.length > 0) {
      const subBatch = writeBatch(db);
      for (const sub of subtasks.slice(0, 50)) {
        const subId =
          typeof sub.id === 'string' && VALIDATION_LIMITS.ID_PATTERN.test(sub.id)
            ? sub.id
            : generateSafeId('sub');
        subBatch.set(doc(db, 'tasks', subId), {
          id: subId,
          ownerId: uid,
          title: String(sub.title || 'Subtask').slice(0, 300),
          notes: typeof sub.notes === 'string' ? sub.notes.slice(0, 5000) : '',
          areaId: resolvedAreaId,
          parentId: restoredTaskId,
          status: sub.status === 'done' ? 'done' : 'open',
          dueDate:
            typeof sub.dueDate === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(sub.dueDate)
              ? sub.dueDate
              : null,
          dueTime:
            typeof sub.dueTime === 'string' && VALIDATION_LIMITS.TIME_PATTERN.test(sub.dueTime)
              ? sub.dueTime
              : null,
          priority:
            sub.priority === 'low' || sub.priority === 'medium' || sub.priority === 'high'
              ? sub.priority
              : 'none',
          reminderAt: null,
          reminderRules: [],
          position: typeof sub.position === 'number' ? sub.position : Date.now(),
          recurrence: null,
          seriesId: null,
          completedOccurrences: 0,
          starredDate: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          completedAt: sub.status === 'done' ? serverTimestamp() : null,
        });
      }
      await subBatch.commit();
    }
    return;
  }

  if (item.itemType === 'project' && parsed.project && typeof parsed.project === 'object') {
    const p = parsed.project as Record<string, unknown>;
    const resolvedAreaId =
      typeof p.areaId === 'string' && areaIds.has(p.areaId)
        ? p.areaId
        : fallbackAreaId;
    if (!resolvedAreaId) {
      throw new Error('Create at least one Area before restoring this project.');
    }
    const projectId =
      typeof p.id === 'string' && VALIDATION_LIMITS.ID_PATTERN.test(p.id)
        ? p.id
        : generateSafeId('prj');

    batch.set(doc(db, 'projects', projectId), {
      id: projectId,
      ownerId: uid,
      areaId: resolvedAreaId,
      kind:
        p.kind === 'writing' || p.kind === 'learning' || p.kind === 'home'
          ? p.kind
          : 'general',
      title: String(p.title || item.title).slice(0, 200),
      description: typeof p.description === 'string' ? p.description.slice(0, 3000) : '',
      status:
        p.status === 'idea' ||
        p.status === 'planning' ||
        p.status === 'active' ||
        p.status === 'paused' ||
        p.status === 'done'
          ? p.status
          : 'active',
      startDate:
        typeof p.startDate === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(p.startDate)
          ? p.startDate
          : null,
      targetDate:
        typeof p.targetDate === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(p.targetDate)
          ? p.targetDate
          : null,
      color:
        typeof p.color === 'string' && VALIDATION_LIMITS.HEX_COLOR_PATTERN.test(p.color)
          ? p.color
          : '#7c3aed',
      pinned: Boolean(p.pinned),
      archived: false,
      notes: typeof p.notes === 'string' ? p.notes.slice(0, 10000) : '',
      nextAction: typeof p.nextAction === 'string' ? p.nextAction.slice(0, 300) : '',
      milestones: Array.isArray(p.milestones) ? p.milestones.slice(0, 60) : [],
      ...(p.writingType ? { writingType: p.writingType } : {}),
      ...(typeof p.targetWordCount === 'number' ? { targetWordCount: p.targetWordCount } : {}),
      ...(typeof p.currentWordCount === 'number' ? { currentWordCount: p.currentWordCount } : {}),
      ...(typeof p.dailyWordGoal === 'number' || p.dailyWordGoal === null
        ? { dailyWordGoal: p.dailyWordGoal }
        : {}),
      ...(Array.isArray(p.chapters) ? { chapters: p.chapters.slice(0, 100) } : {}),
      ...(p.learningType ? { learningType: p.learningType } : {}),
      ...(typeof p.sourceUrl === 'string' ? { sourceUrl: p.sourceUrl.slice(0, 1000) } : {}),
      ...(p.completionMode === 'manual' || p.completionMode === 'auto'
        ? { completionMode: p.completionMode }
        : {}),
      ...(typeof p.manualCompletionPercent === 'number'
        ? { manualCompletionPercent: p.manualCompletionPercent }
        : {}),
      ...(Array.isArray(p.resources) ? { resources: p.resources.slice(0, 60) } : {}),
      ...(typeof p.budget === 'number' || p.budget === null ? { budget: p.budget } : {}),
      ...(typeof p.spent === 'number' ? { spent: p.spent } : {}),
      ...(Array.isArray(p.expenses) ? { expenses: p.expenses.slice(0, 100) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'trash', item.id));
    await batch.commit();
    return;
  }

  if (item.itemType === 'note' && parsed.idea && typeof parsed.idea === 'object') {
    const idea = parsed.idea as Record<string, unknown>;
    const resolvedAreaId =
      typeof idea.areaId === 'string' && areaIds.has(idea.areaId)
        ? idea.areaId
        : fallbackAreaId;
    if (!resolvedAreaId) {
      throw new Error('Create at least one Area before restoring this note.');
    }
    const ideaId =
      typeof idea.id === 'string' && VALIDATION_LIMITS.ID_PATTERN.test(idea.id)
        ? idea.id
        : generateSafeId('wid');

    batch.set(doc(db, 'writingIdeas', ideaId), {
      id: ideaId,
      ownerId: uid,
      areaId: resolvedAreaId,
      projectId: typeof idea.projectId === 'string' ? idea.projectId : null,
      title: String(idea.title || item.title).slice(0, 200),
      content: typeof idea.content === 'string' ? idea.content.slice(0, 5000) : '',
      kind:
        idea.kind === 'quote' || idea.kind === 'note' ? idea.kind : 'idea',
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'trash', item.id));
    await batch.commit();
    return;
  }

  throw new Error('Unknown trashed item type.');
}

export async function permanentlyDeleteTrashItem(itemId: string): Promise<void> {
  const path = `trash/${itemId}`;
  try {
    await deleteDoc(doc(db, 'trash', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function purgeExpiredTrashItems(items: TrashItem[]): Promise<number> {
  const nowMs = Date.now();
  const expired = items.filter(
    (item) => item.expiresAt && item.expiresAt.getTime() <= nowMs
  );
  if (expired.length === 0) return 0;

  const batch = writeBatch(db);
  for (const item of expired.slice(0, 400)) {
    batch.delete(doc(db, 'trash', item.id));
  }
  await batch.commit();
  return Math.min(expired.length, 400);
}
