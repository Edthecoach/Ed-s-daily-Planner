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
import { createTask, VALIDATION_LIMITS } from '../services/plannerRepository';
import { Task } from '../types/planner';
import {
  AttendanceLogEntry,
  AttendanceStatus,
  ChurchMeeting,
  ChurchMeetingActionItem,
  ChurchRecurringEvent,
  ChurchSeries,
  ChurchSeriesWeek,
  DevotionLog,
  DevotionPlanEntry,
  DevotionPlanMode,
  DevotionReadingPlan,
  PRAYER_CATEGORY_LIST,
  PrayerCategory,
  PrayerRequest,
  PrayerStatus,
  PREPARATION_STATUS_ORDER,
  Preparation,
  PreparationReuseDecision,
  PreparationStatus,
  PreparationType,
  PrepOutlineItem,
  RecurringEventCadence,
  ServiceRole,
  ServiceScheduleMode,
} from './types';
import { generateBackwardPrepSchedule } from './churchStats';

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

function generateSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function sanitizeYmd(val: string | null | undefined): string | null {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  return VALIDATION_LIMITS.DATE_PATTERN.test(trimmed) ? trimmed : null;
}

function sanitizeTime(val: string | null | undefined): string | null {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  return VALIDATION_LIMITS.TIME_PATTERN.test(trimmed) ? trimmed : null;
}

function sanitizePrepType(val: unknown): PreparationType {
  if (
    val === 'sermon' ||
    val === 'bible_study' ||
    val === 'sunday_school' ||
    val === 'talk' ||
    val === 'other'
  ) {
    return val;
  }
  return 'sermon';
}

function sanitizePrepStatus(val: unknown): PreparationStatus {
  if (
    typeof val === 'string' &&
    (PREPARATION_STATUS_ORDER as string[]).includes(val)
  ) {
    return val as PreparationStatus;
  }
  return 'idea';
}

function sanitizePrayerCategory(val: unknown): PrayerCategory {
  if (
    typeof val === 'string' &&
    (PRAYER_CATEGORY_LIST as string[]).includes(val)
  ) {
    return val as PrayerCategory;
  }
  return 'personal';
}

function sanitizePrayerStatus(val: unknown): PrayerStatus {
  if (val === 'active' || val === 'answered' || val === 'archived') {
    return val;
  }
  return 'active';
}

function sanitizeScheduleMode(val: unknown): ServiceScheduleMode {
  if (
    val === 'dates' ||
    val === 'weekly' ||
    val === 'biweekly' ||
    val === 'monthly_nth' ||
    val === 'both'
  ) {
    return val;
  }
  return 'dates';
}

function sanitizeOutlineItems(raw: unknown): PrepOutlineItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
    .slice(0, 100)
    .map((item, idx) => ({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `out_${idx}`,
      text: typeof item.text === 'string' ? item.text.slice(0, 1000) : '',
    }))
    .filter((i) => i.text.trim().length > 0);
}

function sanitizeSeriesWeeks(raw: unknown): ChurchSeriesWeek[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
    .slice(0, 52)
    .map((w, idx) => ({
      id:
        typeof w.id === 'string' && w.id.trim()
          ? w.id.trim().slice(0, 64)
          : `wk_${idx + 1}`,
      weekNumber:
        typeof w.weekNumber === 'number' && Number.isInteger(w.weekNumber) && w.weekNumber >= 1
          ? w.weekNumber
          : idx + 1,
      date: sanitizeYmd(typeof w.date === 'string' ? w.date : null),
      title: typeof w.title === 'string' ? w.title.slice(0, 200) : '',
      passage: typeof w.passage === 'string' ? w.passage.slice(0, 200) : '',
      preparationId:
        typeof w.preparationId === 'string' && w.preparationId.trim()
          ? w.preparationId.trim().slice(0, 128)
          : null,
    }));
}

function sanitizeAttendanceLog(raw: unknown): AttendanceLogEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
    .map((e) => ({
      date: sanitizeYmd(typeof e.date === 'string' ? e.date : null) || '',
      status: (e.status === 'missed' ? 'missed' : 'attended') as AttendanceStatus,
      note: typeof e.note === 'string' ? e.note.slice(0, 300) : '',
    }))
    .filter((e) => e.date.length === 10)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 120);
}

function sanitizeMeetingActionItems(raw: unknown): ChurchMeetingActionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .slice(0, 50)
    .map((a, idx) => ({
      id:
        typeof a.id === 'string' && a.id.trim()
          ? a.id.trim().slice(0, 64)
          : `act_${idx}`,
      title: typeof a.title === 'string' ? a.title.slice(0, 240) : '',
      dueDate: sanitizeYmd(typeof a.dueDate === 'string' ? a.dueDate : null),
      linkedTaskId:
        typeof a.linkedTaskId === 'string' && a.linkedTaskId.trim()
          ? a.linkedTaskId.trim().slice(0, 128)
          : null,
      done: Boolean(a.done),
    }))
    .filter((a) => a.title.trim().length > 0);
}

function sanitizeDevotionPlanEntries(raw: unknown): DevotionPlanEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
    .slice(0, 400)
    .map((e, idx) => ({
      dayIndex:
        typeof e.dayIndex === 'number' && Number.isInteger(e.dayIndex) && e.dayIndex >= 1
          ? e.dayIndex
          : idx + 1,
      date: sanitizeYmd(typeof e.date === 'string' ? e.date : null) || '',
      passage: typeof e.passage === 'string' ? e.passage.slice(0, 200) : '',
    }))
    .filter((e) => e.date.length === 10 && e.passage.trim().length > 0);
}

// ============================================================================
// 1. Preparations (Sermons, Lessons, Talks)
// ============================================================================

export function subscribeToPreparations(
  uid: string,
  onData: (items: Preparation[]) => void
): () => void {
  const path = 'preparations';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(300)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Preparation[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: d.title || '',
          type: sanitizePrepType(d.type),
          dateDelivered: sanitizeYmd(d.dateDelivered),
          audience: typeof d.audience === 'string' ? d.audience : '',
          scripturePassages:
            typeof d.scripturePassages === 'string' ? d.scripturePassages : '',
          theme: typeof d.theme === 'string' ? d.theme : '',
          status: sanitizePrepStatus(d.status),
          notes: typeof d.notes === 'string' ? d.notes : '',
          archived: Boolean(d.archived),
          seriesId: typeof d.seriesId === 'string' ? d.seriesId : null,
          seriesWeek:
            typeof d.seriesWeek === 'number' && Number.isInteger(d.seriesWeek)
              ? d.seriesWeek
              : null,
          passageContext:
            typeof d.passageContext === 'string' ? d.passageContext : '',
          keyPoints: typeof d.keyPoints === 'string' ? d.keyPoints : '',
          outlineItems: sanitizeOutlineItems(d.outlineItems),
          illustrations:
            typeof d.illustrations === 'string' ? d.illustrations : '',
          application: typeof d.application === 'string' ? d.application : '',
          closing: typeof d.closing === 'string' ? d.closing : '',
          resources: typeof d.resources === 'string' ? d.resources : '',
          targetMinutes:
            typeof d.targetMinutes === 'number' ? d.targetMinutes : null,
          lastRehearsalSeconds:
            typeof d.lastRehearsalSeconds === 'number'
              ? d.lastRehearsalSeconds
              : null,
          rehearsalCount: Number(d.rehearsalCount ?? 0),
          deliveryReflections:
            typeof d.deliveryReflections === 'string'
              ? d.deliveryReflections
              : '',
          deliveryFeedback:
            typeof d.deliveryFeedback === 'string' ? d.deliveryFeedback : '',
          reuseDecision: (d.reuseDecision === 'use_again' ||
          d.reuseDecision === 'revise'
            ? d.reuseDecision
            : null) as PreparationReuseDecision,
          reuseNotes: typeof d.reuseNotes === 'string' ? d.reuseNotes : '',
          linkedTaskId: typeof d.linkedTaskId === 'string' ? d.linkedTaskId : null,
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => {
        if (a.dateDelivered && b.dateDelivered) {
          return a.dateDelivered.localeCompare(b.dateDelivered);
        }
        if (a.dateDelivered) return -1;
        if (b.dateDelivered) return 1;
        return (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0);
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export interface CreatePreparationInput {
  areaId: string;
  title: string;
  type: PreparationType;
  dateDelivered?: string | null;
  audience?: string;
  scripturePassages?: string;
  theme?: string;
  status?: PreparationStatus;
  notes?: string;
  seriesId?: string | null;
  seriesWeek?: number | null;
  targetMinutes?: number | null;
  createDefaultChecklist?: boolean;
  scheduleBackward?: boolean;
  todayYmd?: string;
}

export async function createPreparation(
  uid: string,
  input: CreatePreparationInput
): Promise<string> {
  const prepId = generateSafeId('prep');
  const path = `preparations/${prepId}`;
  const cleanTitle = input.title.trim().slice(0, 240) || 'Untitled preparation';
  const cleanDate = sanitizeYmd(input.dateDelivered);

  let linkedTaskId: string | null = null;
  if (input.createDefaultChecklist) {
    linkedTaskId = await createPrepChecklistTasksInternal(
      uid,
      input.areaId,
      prepId,
      cleanTitle,
      cleanDate,
      Boolean(input.scheduleBackward),
      input.todayYmd
    );
  }

  try {
    await setDoc(doc(db, 'preparations', prepId), {
      id: prepId,
      ownerId: uid,
      areaId: input.areaId,
      title: cleanTitle,
      type: sanitizePrepType(input.type),
      dateDelivered: cleanDate,
      audience: (input.audience || '').trim().slice(0, 160),
      scripturePassages: (input.scripturePassages || '').trim().slice(0, 400),
      theme: (input.theme || '').trim().slice(0, 240),
      status: sanitizePrepStatus(input.status || 'idea'),
      notes: (input.notes || '').slice(0, 10000),
      archived: false,
      seriesId: input.seriesId || null,
      seriesWeek:
        typeof input.seriesWeek === 'number' &&
        Number.isInteger(input.seriesWeek) &&
        input.seriesWeek >= 1 &&
        input.seriesWeek <= 104
          ? input.seriesWeek
          : null,
      passageContext: '',
      keyPoints: '',
      outlineItems: [],
      illustrations: '',
      application: '',
      closing: '',
      resources: '',
      targetMinutes:
        typeof input.targetMinutes === 'number' &&
        input.targetMinutes >= 1 &&
        input.targetMinutes <= 300
          ? Math.round(input.targetMinutes)
          : null,
      lastRehearsalSeconds: null,
      rehearsalCount: 0,
      deliveryReflections: '',
      deliveryFeedback: '',
      reuseDecision: null,
      reuseNotes: '',
      linkedTaskId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return prepId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function createPrepChecklistTasksInternal(
  uid: string,
  areaId: string,
  prepId: string,
  prepTitle: string,
  deliveryDate: string | null,
  scheduleBackward: boolean,
  clampToTodayYmd?: string
): Promise<string> {
  const parentTaskId = await createTask(uid, {
    title: `Prep: ${prepTitle}`.slice(0, 300),
    areaId,
    dueDate: deliveryDate,
    preparationId: prepId,
  });

  const steps = generateBackwardPrepSchedule(
    scheduleBackward ? deliveryDate : null,
    undefined,
    clampToTodayYmd
  );

  const basePos = Date.now();
  for (let i = 0; i < steps.length; i++) {
    await createTask(uid, {
      title: steps[i].title,
      areaId,
      parentId: parentTaskId,
      dueDate: steps[i].dueDate,
      position: basePos + i * 100,
      preparationId: prepId,
    });
  }

  return parentTaskId;
}

export async function createPrepChecklistForExisting(
  uid: string,
  prep: Preparation,
  scheduleBackward: boolean,
  clampToTodayYmd?: string
): Promise<string> {
  const linkedTaskId = await createPrepChecklistTasksInternal(
    uid,
    prep.areaId,
    prep.id,
    prep.title,
    prep.dateDelivered,
    scheduleBackward,
    clampToTodayYmd
  );
  await updatePreparation(prep.id, { linkedTaskId });
  return linkedTaskId;
}

export async function reschedulePrepChecklistBackward(
  prep: Preparation,
  existingSubtasks: Task[],
  deliveryDateYmd: string,
  clampToTodayYmd?: string
): Promise<void> {
  const cleanDelivery = sanitizeYmd(deliveryDateYmd);
  if (!cleanDelivery || existingSubtasks.length === 0) return;

  const defaultSteps = generateBackwardPrepSchedule(
    cleanDelivery,
    undefined,
    clampToTodayYmd
  );
  const byLowerTitle = new Map(
    defaultSteps.map((s) => [s.title.toLowerCase(), s.dueDate])
  );

  const batch = writeBatch(db);
  if (prep.linkedTaskId) {
    batch.update(doc(db, 'tasks', prep.linkedTaskId), {
      areaId: prep.areaId,
      dueDate: cleanDelivery,
      updatedAt: serverTimestamp(),
    });
  }
  existingSubtasks.forEach((sub, idx) => {
    const matched = byLowerTitle.get(sub.title.trim().toLowerCase());
    const fallback =
      defaultSteps[Math.min(idx, defaultSteps.length - 1)]?.dueDate ?? cleanDelivery;
    const dueDate = matched ?? fallback;
    batch.update(doc(db, 'tasks', sub.id), {
      areaId: sub.areaId ?? prep.areaId,
      dueDate,
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'tasks');
  }
}

export async function updatePreparation(
  prepId: string,
  updates: Partial<
    Omit<Preparation, 'id' | 'ownerId' | 'areaId' | 'createdAt' | 'updatedAt'>
  >
): Promise<void> {
  const path = `preparations/${prepId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 240) || 'Untitled preparation';
  }
  if (updates.type !== undefined) payload.type = sanitizePrepType(updates.type);
  if (updates.dateDelivered !== undefined) {
    payload.dateDelivered = sanitizeYmd(updates.dateDelivered);
  }
  if (updates.audience !== undefined) {
    payload.audience = updates.audience.trim().slice(0, 160);
  }
  if (updates.scripturePassages !== undefined) {
    payload.scripturePassages = updates.scripturePassages.trim().slice(0, 400);
  }
  if (updates.theme !== undefined) {
    payload.theme = updates.theme.trim().slice(0, 240);
  }
  if (updates.status !== undefined) {
    payload.status = sanitizePrepStatus(updates.status);
  }
  if (updates.notes !== undefined) payload.notes = updates.notes.slice(0, 10000);
  if (updates.archived !== undefined) payload.archived = Boolean(updates.archived);
  if (updates.seriesId !== undefined) payload.seriesId = updates.seriesId || null;
  if (updates.seriesWeek !== undefined) {
    payload.seriesWeek =
      typeof updates.seriesWeek === 'number' &&
      Number.isInteger(updates.seriesWeek) &&
      updates.seriesWeek >= 1 &&
      updates.seriesWeek <= 104
        ? updates.seriesWeek
        : null;
  }
  if (updates.passageContext !== undefined) {
    payload.passageContext = updates.passageContext.slice(0, 15000);
  }
  if (updates.keyPoints !== undefined) {
    payload.keyPoints = updates.keyPoints.slice(0, 15000);
  }
  if (updates.outlineItems !== undefined) {
    payload.outlineItems = sanitizeOutlineItems(updates.outlineItems);
  }
  if (updates.illustrations !== undefined) {
    payload.illustrations = updates.illustrations.slice(0, 15000);
  }
  if (updates.application !== undefined) {
    payload.application = updates.application.slice(0, 15000);
  }
  if (updates.closing !== undefined) {
    payload.closing = updates.closing.slice(0, 10000);
  }
  if (updates.resources !== undefined) {
    payload.resources = updates.resources.slice(0, 10000);
  }
  if (updates.targetMinutes !== undefined) {
    payload.targetMinutes =
      typeof updates.targetMinutes === 'number' &&
      updates.targetMinutes >= 1 &&
      updates.targetMinutes <= 300
        ? Math.round(updates.targetMinutes)
        : null;
  }
  if (updates.lastRehearsalSeconds !== undefined) {
    payload.lastRehearsalSeconds =
      typeof updates.lastRehearsalSeconds === 'number' &&
      updates.lastRehearsalSeconds >= 0
        ? Math.min(36000, Math.round(updates.lastRehearsalSeconds))
        : null;
  }
  if (updates.rehearsalCount !== undefined) {
    payload.rehearsalCount = Math.min(
      1000,
      Math.max(0, Math.floor(Number(updates.rehearsalCount) || 0))
    );
  }
  if (updates.deliveryReflections !== undefined) {
    payload.deliveryReflections = updates.deliveryReflections.slice(0, 10000);
  }
  if (updates.deliveryFeedback !== undefined) {
    payload.deliveryFeedback = updates.deliveryFeedback.slice(0, 10000);
  }
  if (updates.reuseDecision !== undefined) {
    payload.reuseDecision =
      updates.reuseDecision === 'use_again' || updates.reuseDecision === 'revise'
        ? updates.reuseDecision
        : null;
  }
  if (updates.reuseNotes !== undefined) {
    payload.reuseNotes = updates.reuseNotes.slice(0, 4000);
  }
  if (updates.linkedTaskId !== undefined) {
    payload.linkedTaskId = updates.linkedTaskId || null;
  }

  try {
    await updateDoc(doc(db, 'preparations', prepId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePreparation(prepId: string): Promise<void> {
  const path = `preparations/${prepId}`;
  try {
    await deleteDoc(doc(db, 'preparations', prepId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// 2. Church Series
// ============================================================================

export function subscribeToChurchSeries(
  uid: string,
  onData: (items: ChurchSeries[]) => void
): () => void {
  const path = 'churchSeries';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChurchSeries[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: d.title || '',
          description: typeof d.description === 'string' ? d.description : '',
          startDate: sanitizeYmd(d.startDate),
          plannedWeeks: sanitizeSeriesWeeks(d.plannedWeeks),
          archived: Boolean(d.archived),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort(
        (a, b) =>
          (b.startDate || '').localeCompare(a.startDate || '') ||
          a.title.localeCompare(b.title)
      );
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createChurchSeries(
  uid: string,
  input: {
    areaId: string;
    title: string;
    description?: string;
    startDate?: string | null;
    plannedWeeks?: ChurchSeriesWeek[];
  }
): Promise<string> {
  const seriesId = generateSafeId('cseries');
  const path = `churchSeries/${seriesId}`;
  try {
    await setDoc(doc(db, 'churchSeries', seriesId), {
      id: seriesId,
      ownerId: uid,
      areaId: input.areaId,
      title: input.title.trim().slice(0, 200) || 'Untitled series',
      description: (input.description || '').slice(0, 3000),
      startDate: sanitizeYmd(input.startDate),
      plannedWeeks: sanitizeSeriesWeeks(input.plannedWeeks || []),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return seriesId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChurchSeries(
  seriesId: string,
  updates: Partial<
    Pick<ChurchSeries, 'title' | 'description' | 'startDate' | 'plannedWeeks' | 'archived'>
  >
): Promise<void> {
  const path = `churchSeries/${seriesId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 200) || 'Untitled series';
  }
  if (updates.description !== undefined) {
    payload.description = updates.description.slice(0, 3000);
  }
  if (updates.startDate !== undefined) {
    payload.startDate = sanitizeYmd(updates.startDate);
  }
  if (updates.plannedWeeks !== undefined) {
    payload.plannedWeeks = sanitizeSeriesWeeks(updates.plannedWeeks);
  }
  if (updates.archived !== undefined) {
    payload.archived = Boolean(updates.archived);
  }
  try {
    await updateDoc(doc(db, 'churchSeries', seriesId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteChurchSeries(seriesId: string): Promise<void> {
  const path = `churchSeries/${seriesId}`;
  try {
    await deleteDoc(doc(db, 'churchSeries', seriesId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// 3. Private Prayer Requests (Owner-Only)
// ============================================================================

export function subscribeToPrayerRequests(
  uid: string,
  onData: (items: PrayerRequest[]) => void
): () => void {
  const path = 'prayerRequests';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(400)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PrayerRequest[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const prayedDates = Array.isArray(d.prayedDates)
          ? Array.from(
              new Set(
                d.prayedDates.filter(
                  (v: unknown): v is string =>
                    typeof v === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(v)
                )
              )
            )
              .sort()
              .slice(-90)
          : [];
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: d.title || '',
          details: typeof d.details === 'string' ? d.details : '',
          personOrGroup:
            typeof d.personOrGroup === 'string' ? d.personOrGroup : '',
          linkedPersonId:
            typeof d.linkedPersonId === 'string' ? d.linkedPersonId : null,
          category: sanitizePrayerCategory(d.category),
          status: sanitizePrayerStatus(d.status),
          dateAdded: sanitizeYmd(d.dateAdded) || new Date().toISOString().slice(0, 10),
          dateAnswered: sanitizeYmd(d.dateAnswered),
          answerNote: typeof d.answerNote === 'string' ? d.answerNote : '',
          prayedDates,
          lastPrayedDate: sanitizeYmd(d.lastPrayedDate),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort(
        (a, b) =>
          b.dateAdded.localeCompare(a.dateAdded) ||
          a.title.localeCompare(b.title)
      );
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createPrayerRequest(
  uid: string,
  input: {
    areaId: string;
    title: string;
    details?: string;
    personOrGroup?: string;
    linkedPersonId?: string | null;
    category: PrayerCategory;
    dateAdded: string;
  }
): Promise<string> {
  const prayerId = generateSafeId('pray');
  const path = `prayerRequests/${prayerId}`;
  try {
    await setDoc(doc(db, 'prayerRequests', prayerId), {
      id: prayerId,
      ownerId: uid,
      areaId: input.areaId,
      title: input.title.trim().slice(0, 240) || 'Prayer request',
      details: (input.details || '').slice(0, 6000),
      personOrGroup: (input.personOrGroup || '').trim().slice(0, 160),
      linkedPersonId: input.linkedPersonId || null,
      category: sanitizePrayerCategory(input.category),
      status: 'active',
      dateAdded: sanitizeYmd(input.dateAdded) || new Date().toISOString().slice(0, 10),
      dateAnswered: null,
      answerNote: '',
      prayedDates: [],
      lastPrayedDate: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return prayerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePrayerRequest(
  prayerId: string,
  updates: Partial<
    Omit<PrayerRequest, 'id' | 'ownerId' | 'areaId' | 'createdAt' | 'updatedAt'>
  >
): Promise<void> {
  const path = `prayerRequests/${prayerId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 240) || 'Prayer request';
  }
  if (updates.details !== undefined) {
    payload.details = updates.details.slice(0, 6000);
  }
  if (updates.personOrGroup !== undefined) {
    payload.personOrGroup = updates.personOrGroup.trim().slice(0, 160);
  }
  if (updates.linkedPersonId !== undefined) {
    payload.linkedPersonId = updates.linkedPersonId || null;
  }
  if (updates.category !== undefined) {
    payload.category = sanitizePrayerCategory(updates.category);
  }
  if (updates.status !== undefined) {
    payload.status = sanitizePrayerStatus(updates.status);
  }
  if (updates.dateAdded !== undefined) {
    const clean = sanitizeYmd(updates.dateAdded);
    if (clean) payload.dateAdded = clean;
  }
  if (updates.dateAnswered !== undefined) {
    payload.dateAnswered = sanitizeYmd(updates.dateAnswered);
  }
  if (updates.answerNote !== undefined) {
    payload.answerNote = updates.answerNote.slice(0, 4000);
  }
  if (updates.prayedDates !== undefined) {
    payload.prayedDates = Array.from(
      new Set(
        updates.prayedDates.filter((d) => VALIDATION_LIMITS.DATE_PATTERN.test(d))
      )
    )
      .sort()
      .slice(-90);
  }
  if (updates.lastPrayedDate !== undefined) {
    payload.lastPrayedDate = sanitizeYmd(updates.lastPrayedDate);
  }

  try {
    await updateDoc(doc(db, 'prayerRequests', prayerId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markPrayerPrayedToday(
  request: PrayerRequest,
  todayYmd: string
): Promise<void> {
  const cleanToday = sanitizeYmd(todayYmd);
  if (!cleanToday) return;
  const nextDates = Array.from(new Set([...request.prayedDates, cleanToday]))
    .sort()
    .slice(-90);
  await updatePrayerRequest(request.id, {
    prayedDates: nextDates,
    lastPrayedDate: nextDates[nextDates.length - 1] || cleanToday,
  });
}

export async function markPrayerAnswered(
  prayerId: string,
  dateAnswered: string,
  answerNote: string
): Promise<void> {
  await updatePrayerRequest(prayerId, {
    status: 'answered',
    dateAnswered: sanitizeYmd(dateAnswered) || new Date().toISOString().slice(0, 10),
    answerNote: answerNote.slice(0, 4000),
  });
}

export async function deletePrayerRequest(prayerId: string): Promise<void> {
  const path = `prayerRequests/${prayerId}`;
  try {
    await deleteDoc(doc(db, 'prayerRequests', prayerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// 4. Service Roles, Recurring Events, and Meetings
// ============================================================================

export function subscribeToServiceRoles(
  uid: string,
  onData: (roles: ServiceRole[]) => void
): () => void {
  const path = 'serviceRoles';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ServiceRole[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: d.title || '',
          ministry: typeof d.ministry === 'string' ? d.ministry : '',
          scheduleMode: sanitizeScheduleMode(d.scheduleMode),
          specificDates: Array.isArray(d.specificDates)
            ? Array.from(
                new Set(
                  d.specificDates.filter(
                    (v: unknown): v is string =>
                      typeof v === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(v)
                  )
                )
              )
                .sort()
                .slice(0, 60)
            : [],
          weekday:
            typeof d.weekday === 'number' &&
            Number.isInteger(d.weekday) &&
            d.weekday >= 0 &&
            d.weekday <= 6
              ? d.weekday
              : null,
          nthWeeks: Array.isArray(d.nthWeeks)
            ? Array.from(
                new Set(
                  d.nthWeeks.filter(
                    (n: unknown): n is number =>
                      typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5
                  )
                )
              ).slice(0, 5)
            : [],
          startDate: sanitizeYmd(d.startDate),
          startTime: sanitizeTime(d.startTime),
          contact: typeof d.contact === 'string' ? d.contact : '',
          notes: typeof d.notes === 'string' ? d.notes : '',
          linkedCalendarEventIds: Array.isArray(d.linkedCalendarEventIds)
            ? d.linkedCalendarEventIds
                .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
                .slice(0, 50)
            : [],
          archived: Boolean(d.archived),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => a.title.localeCompare(b.title));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createServiceRole(
  uid: string,
  input: {
    areaId: string;
    title: string;
    ministry?: string;
    scheduleMode: ServiceScheduleMode;
    specificDates?: string[];
    weekday?: number | null;
    nthWeeks?: number[];
    startDate?: string | null;
    startTime?: string | null;
    contact?: string;
    notes?: string;
  }
): Promise<string> {
  const roleId = generateSafeId('srole');
  const path = `serviceRoles/${roleId}`;
  try {
    await setDoc(doc(db, 'serviceRoles', roleId), {
      id: roleId,
      ownerId: uid,
      areaId: input.areaId,
      title: input.title.trim().slice(0, 160) || 'Serving role',
      ministry: (input.ministry || '').trim().slice(0, 160),
      scheduleMode: sanitizeScheduleMode(input.scheduleMode),
      specificDates: Array.from(
        new Set(
          (input.specificDates || []).filter((d) =>
            VALIDATION_LIMITS.DATE_PATTERN.test(d)
          )
        )
      )
        .sort()
        .slice(0, 60),
      weekday:
        typeof input.weekday === 'number' &&
        input.weekday >= 0 &&
        input.weekday <= 6
          ? Math.floor(input.weekday)
          : null,
      nthWeeks: Array.from(
        new Set(
          (input.nthWeeks || []).filter(
            (n) => Number.isInteger(n) && n >= 1 && n <= 5
          )
        )
      ).slice(0, 5),
      startDate: sanitizeYmd(input.startDate),
      startTime: sanitizeTime(input.startTime),
      contact: (input.contact || '').trim().slice(0, 200),
      notes: (input.notes || '').slice(0, 4000),
      linkedCalendarEventIds: [],
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return roleId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateServiceRole(
  roleId: string,
  updates: Partial<
    Omit<ServiceRole, 'id' | 'ownerId' | 'areaId' | 'createdAt' | 'updatedAt'>
  >
): Promise<void> {
  const path = `serviceRoles/${roleId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 160) || 'Serving role';
  }
  if (updates.ministry !== undefined) {
    payload.ministry = updates.ministry.trim().slice(0, 160);
  }
  if (updates.scheduleMode !== undefined) {
    payload.scheduleMode = sanitizeScheduleMode(updates.scheduleMode);
  }
  if (updates.specificDates !== undefined) {
    payload.specificDates = Array.from(
      new Set(
        updates.specificDates.filter((d) =>
          VALIDATION_LIMITS.DATE_PATTERN.test(d)
        )
      )
    )
      .sort()
      .slice(0, 60);
  }
  if (updates.weekday !== undefined) {
    payload.weekday =
      typeof updates.weekday === 'number' &&
      updates.weekday >= 0 &&
      updates.weekday <= 6
        ? Math.floor(updates.weekday)
        : null;
  }
  if (updates.nthWeeks !== undefined) {
    payload.nthWeeks = Array.from(
      new Set(
        updates.nthWeeks.filter((n) => Number.isInteger(n) && n >= 1 && n <= 5)
      )
    ).slice(0, 5);
  }
  if (updates.startDate !== undefined) {
    payload.startDate = sanitizeYmd(updates.startDate);
  }
  if (updates.startTime !== undefined) {
    payload.startTime = sanitizeTime(updates.startTime);
  }
  if (updates.contact !== undefined) {
    payload.contact = updates.contact.trim().slice(0, 200);
  }
  if (updates.notes !== undefined) {
    payload.notes = updates.notes.slice(0, 4000);
  }
  if (updates.linkedCalendarEventIds !== undefined) {
    payload.linkedCalendarEventIds = Array.from(
      new Set(
        updates.linkedCalendarEventIds.filter(
          (id) => typeof id === 'string' && VALIDATION_LIMITS.ID_PATTERN.test(id)
        )
      )
    ).slice(0, 50);
  }
  if (updates.archived !== undefined) {
    payload.archived = Boolean(updates.archived);
  }

  try {
    await updateDoc(doc(db, 'serviceRoles', roleId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteServiceRole(roleId: string): Promise<void> {
  const path = `serviceRoles/${roleId}`;
  try {
    await deleteDoc(doc(db, 'serviceRoles', roleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToChurchRecurringEvents(
  uid: string,
  onData: (events: ChurchRecurringEvent[]) => void
): () => void {
  const path = 'churchRecurringEvents';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChurchRecurringEvent[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: d.title || '',
          cadence: (d.cadence === 'biweekly' || d.cadence === 'monthly'
            ? d.cadence
            : 'weekly') as RecurringEventCadence,
          weekday:
            typeof d.weekday === 'number' &&
            d.weekday >= 0 &&
            d.weekday <= 6
              ? Math.floor(d.weekday)
              : 0,
          startTime: sanitizeTime(d.startTime),
          attendanceLog: sanitizeAttendanceLog(d.attendanceLog),
          archived: Boolean(d.archived),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => a.weekday - b.weekday || a.title.localeCompare(b.title));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createChurchRecurringEvent(
  uid: string,
  input: {
    areaId: string;
    title: string;
    cadence: RecurringEventCadence;
    weekday: number;
    startTime?: string | null;
  }
): Promise<string> {
  const eventId = generateSafeId('crec');
  const path = `churchRecurringEvents/${eventId}`;
  try {
    await setDoc(doc(db, 'churchRecurringEvents', eventId), {
      id: eventId,
      ownerId: uid,
      areaId: input.areaId,
      title: input.title.trim().slice(0, 160) || 'Church service',
      cadence: input.cadence,
      weekday: Math.min(6, Math.max(0, Math.floor(input.weekday))),
      startTime: sanitizeTime(input.startTime),
      attendanceLog: [],
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return eventId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function logRecurringEventAttendance(
  event: ChurchRecurringEvent,
  dateYmd: string,
  status: AttendanceStatus,
  note = ''
): Promise<void> {
  const cleanDate = sanitizeYmd(dateYmd);
  if (!cleanDate) return;
  const filtered = event.attendanceLog.filter((e) => e.date !== cleanDate);
  const nextLog = sanitizeAttendanceLog([
    { date: cleanDate, status, note: note.slice(0, 300) },
    ...filtered,
  ]);
  const path = `churchRecurringEvents/${event.id}`;
  try {
    await updateDoc(doc(db, 'churchRecurringEvents', event.id), {
      attendanceLog: nextLog,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteChurchRecurringEvent(eventId: string): Promise<void> {
  const path = `churchRecurringEvents/${eventId}`;
  try {
    await deleteDoc(doc(db, 'churchRecurringEvents', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToChurchMeetings(
  uid: string,
  onData: (meetings: ChurchMeeting[]) => void
): () => void {
  const path = 'churchMeetings';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChurchMeeting[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: d.title || '',
          groupName: typeof d.groupName === 'string' ? d.groupName : '',
          date: sanitizeYmd(d.date) || new Date().toISOString().slice(0, 10),
          startTime: sanitizeTime(d.startTime),
          agenda: typeof d.agenda === 'string' ? d.agenda : '',
          notes: typeof d.notes === 'string' ? d.notes : '',
          actionItems: sanitizeMeetingActionItems(d.actionItems),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort(
        (a, b) =>
          b.date.localeCompare(a.date) || a.title.localeCompare(b.title)
      );
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createChurchMeeting(
  uid: string,
  input: {
    areaId: string;
    title: string;
    groupName?: string;
    date: string;
    startTime?: string | null;
    agenda?: string;
    notes?: string;
  }
): Promise<string> {
  const meetingId = generateSafeId('cmeet');
  const path = `churchMeetings/${meetingId}`;
  try {
    await setDoc(doc(db, 'churchMeetings', meetingId), {
      id: meetingId,
      ownerId: uid,
      areaId: input.areaId,
      title: input.title.trim().slice(0, 200) || 'Committee meeting',
      groupName: (input.groupName || '').trim().slice(0, 160),
      date: sanitizeYmd(input.date) || new Date().toISOString().slice(0, 10),
      startTime: sanitizeTime(input.startTime),
      agenda: (input.agenda || '').slice(0, 6000),
      notes: (input.notes || '').slice(0, 10000),
      actionItems: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return meetingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChurchMeeting(
  meetingId: string,
  updates: Partial<
    Omit<ChurchMeeting, 'id' | 'ownerId' | 'areaId' | 'createdAt' | 'updatedAt'>
  >
): Promise<void> {
  const path = `churchMeetings/${meetingId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 200) || 'Committee meeting';
  }
  if (updates.groupName !== undefined) {
    payload.groupName = updates.groupName.trim().slice(0, 160);
  }
  if (updates.date !== undefined) {
    const clean = sanitizeYmd(updates.date);
    if (clean) payload.date = clean;
  }
  if (updates.startTime !== undefined) {
    payload.startTime = sanitizeTime(updates.startTime);
  }
  if (updates.agenda !== undefined) {
    payload.agenda = updates.agenda.slice(0, 6000);
  }
  if (updates.notes !== undefined) {
    payload.notes = updates.notes.slice(0, 10000);
  }
  if (updates.actionItems !== undefined) {
    payload.actionItems = sanitizeMeetingActionItems(updates.actionItems);
  }
  try {
    await updateDoc(doc(db, 'churchMeetings', meetingId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addChurchMeetingActionAsTask(
  uid: string,
  meeting: ChurchMeeting,
  actionTitle: string,
  dueDate: string | null
): Promise<string> {
  const cleanTitle = actionTitle.trim().slice(0, 240);
  const taskId = await createTask(uid, {
    title: cleanTitle,
    areaId: meeting.areaId,
    dueDate: sanitizeYmd(dueDate),
    notes: `From meeting: ${meeting.title}${meeting.groupName ? ` (${meeting.groupName})` : ''}`,
    churchMeetingId: meeting.id,
  });

  const nextItems: ChurchMeetingActionItem[] = [
    ...meeting.actionItems,
    {
      id: generateSafeId('act'),
      title: cleanTitle,
      dueDate: sanitizeYmd(dueDate),
      linkedTaskId: taskId,
      done: false,
    },
  ];
  await updateChurchMeeting(meeting.id, { actionItems: nextItems });
  return taskId;
}

export async function deleteChurchMeeting(meetingId: string): Promise<void> {
  const path = `churchMeetings/${meetingId}`;
  try {
    await deleteDoc(doc(db, 'churchMeetings', meetingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// 5. Devotion Logs & Reading Plans (Passage References + Personal Notes Only)
// ============================================================================

export function subscribeToDevotionLogs(
  uid: string,
  onData: (logs: DevotionLog[]) => void
): () => void {
  const path = 'devotionLogs';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(400)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: DevotionLog[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          date: sanitizeYmd(d.date) || new Date().toISOString().slice(0, 10),
          passageRead: typeof d.passageRead === 'string' ? d.passageRead : '',
          notes: typeof d.notes === 'string' ? d.notes : '',
          completed: Boolean(d.completed),
          planId: typeof d.planId === 'string' ? d.planId : null,
          planDayIndex:
            typeof d.planDayIndex === 'number' && Number.isInteger(d.planDayIndex)
              ? d.planDayIndex
              : null,
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0)
      );
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createDevotionLog(
  uid: string,
  input: {
    areaId: string;
    date: string;
    passageRead: string;
    notes?: string;
    completed?: boolean;
    planId?: string | null;
    planDayIndex?: number | null;
  }
): Promise<string> {
  const logId = generateSafeId('dlog');
  const path = `devotionLogs/${logId}`;
  try {
    await setDoc(doc(db, 'devotionLogs', logId), {
      id: logId,
      ownerId: uid,
      areaId: input.areaId,
      date: sanitizeYmd(input.date) || new Date().toISOString().slice(0, 10),
      passageRead: input.passageRead.trim().slice(0, 300),
      notes: (input.notes || '').slice(0, 10000),
      completed: input.completed !== false,
      planId: input.planId || null,
      planDayIndex:
        typeof input.planDayIndex === 'number' &&
        Number.isInteger(input.planDayIndex) &&
        input.planDayIndex >= 1 &&
        input.planDayIndex <= 400
          ? input.planDayIndex
          : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return logId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDevotionLog(
  logId: string,
  updates: Partial<
    Pick<DevotionLog, 'date' | 'passageRead' | 'notes' | 'completed' | 'planId' | 'planDayIndex'>
  >
): Promise<void> {
  const path = `devotionLogs/${logId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.date !== undefined) {
    const clean = sanitizeYmd(updates.date);
    if (clean) payload.date = clean;
  }
  if (updates.passageRead !== undefined) {
    payload.passageRead = updates.passageRead.trim().slice(0, 300);
  }
  if (updates.notes !== undefined) {
    payload.notes = updates.notes.slice(0, 10000);
  }
  if (updates.completed !== undefined) {
    payload.completed = Boolean(updates.completed);
  }
  if (updates.planId !== undefined) {
    payload.planId = updates.planId || null;
  }
  if (updates.planDayIndex !== undefined) {
    payload.planDayIndex =
      typeof updates.planDayIndex === 'number' &&
      Number.isInteger(updates.planDayIndex) &&
      updates.planDayIndex >= 1 &&
      updates.planDayIndex <= 400
        ? updates.planDayIndex
        : null;
  }
  try {
    await updateDoc(doc(db, 'devotionLogs', logId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDevotionLog(logId: string): Promise<void> {
  const path = `devotionLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'devotionLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToDevotionPlans(
  uid: string,
  onData: (plans: DevotionReadingPlan[]) => void
): () => void {
  const path = 'devotionPlans';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: DevotionReadingPlan[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: d.title || '',
          mode: (d.mode === 'custom' ? 'custom' : 'book') as DevotionPlanMode,
          startDate: sanitizeYmd(d.startDate) || new Date().toISOString().slice(0, 10),
          bookName: typeof d.bookName === 'string' ? d.bookName : '',
          chaptersPerDay: Math.max(1, Math.min(20, Number(d.chaptersPerDay ?? 1))),
          skipWeekends: Boolean(d.skipWeekends),
          entries: sanitizeDevotionPlanEntries(d.entries),
          active: Boolean(d.active),
          archived: Boolean(d.archived),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort(
        (a, b) =>
          Number(b.active) - Number(a.active) ||
          b.startDate.localeCompare(a.startDate)
      );
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createDevotionPlan(
  uid: string,
  existingPlans: DevotionReadingPlan[],
  input: {
    areaId: string;
    title: string;
    mode: DevotionPlanMode;
    startDate: string;
    bookName: string;
    chaptersPerDay: number;
    skipWeekends: boolean;
    entries: DevotionPlanEntry[];
    setActive?: boolean;
  }
): Promise<string> {
  const planId = generateSafeId('dplan');
  const path = `devotionPlans/${planId}`;
  const shouldActivate = input.setActive !== false;

  try {
    const batch = writeBatch(db);
    if (shouldActivate) {
      for (const existing of existingPlans) {
        if (existing.active) {
          batch.update(doc(db, 'devotionPlans', existing.id), {
            active: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
    batch.set(doc(db, 'devotionPlans', planId), {
      id: planId,
      ownerId: uid,
      areaId: input.areaId,
      title: input.title.trim().slice(0, 200) || 'Reading plan',
      mode: input.mode === 'custom' ? 'custom' : 'book',
      startDate: sanitizeYmd(input.startDate) || new Date().toISOString().slice(0, 10),
      bookName: input.bookName.trim().slice(0, 80),
      chaptersPerDay: Math.max(1, Math.min(20, Math.floor(input.chaptersPerDay || 1))),
      skipWeekends: Boolean(input.skipWeekends),
      entries: sanitizeDevotionPlanEntries(input.entries),
      active: shouldActivate,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return planId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function setActiveDevotionPlan(
  planId: string,
  allPlans: DevotionReadingPlan[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const plan of allPlans) {
      const nextActive = plan.id === planId;
      if (plan.active !== nextActive) {
        batch.update(doc(db, 'devotionPlans', plan.id), {
          active: nextActive,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'devotionPlans');
  }
}

export async function deleteDevotionPlan(planId: string): Promise<void> {
  const path = `devotionPlans/${planId}`;
  try {
    await deleteDoc(doc(db, 'devotionPlans', planId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
