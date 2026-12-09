import {
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  Area,
  AreaType,
  CreateAreaInput,
  CreateTaskInput,
  RecurrenceRule,
  RecurringMutationScope,
  Task,
  TaskPriority,
  TaskStatus,
  ThemeMode,
  UpdateAreaInput,
  UpdateTaskDetailsInput,
  UserSettings,
} from '../types/planner';
import {
  getNextOccurrence,
  shiftReminderWithOffset,
  toLocalDateString,
} from '../utils/recurrence';

// Validation Constants Synchronized with firebase-blueprint.json & firestore.rules
export const VALIDATION_LIMITS = {
  ID_MAX_LEN: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  AREA_NAME_MAX_LEN: 80,
  HEX_COLOR_PATTERN: /^#[0-9a-fA-F]{6}$/,
  ICON_MAX_LEN: 40,
  TASK_TITLE_MAX_LEN: 300,
  TASK_NOTES_MAX_LEN: 5000,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  TIME_PATTERN: /^[0-9]{2}:[0-9]{2}$/,
  REMINDER_MAX_LEN: 64,
} as const;

interface StarterAreaSeed {
  slug: string;
  name: string;
  color: string;
  icon: string;
  sortOrder: number;
  type: AreaType;
}

export const STARTER_AREAS: StarterAreaSeed[] = [
  { slug: 'home', name: 'Home', color: '#0d9488', icon: 'Home', sortOrder: 0, type: 'list' },
  { slug: 'work', name: 'Work', color: '#2563eb', icon: 'Briefcase', sortOrder: 1, type: 'list' },
  { slug: 'family', name: 'Family', color: '#e11d48', icon: 'Users', sortOrder: 2, type: 'list' },
  { slug: 'church', name: 'Church', color: '#d97706', icon: 'HeartHandshake', sortOrder: 3, type: 'list' },
  { slug: 'writing', name: 'Writing Projects', color: '#7c3aed', icon: 'PenTool', sortOrder: 4, type: 'projects' },
  { slug: 'learning', name: 'Learning Projects', color: '#0284c7', icon: 'BookOpen', sortOrder: 5, type: 'projects' },
  { slug: 'coaching', name: 'Coaching', color: '#059669', icon: 'Compass', sortOrder: 6, type: 'coaching' },
  { slug: 'fitness', name: 'Fitness', color: '#ea580c', icon: 'Activity', sortOrder: 7, type: 'fitness' },
];

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).substring(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, VALIDATION_LIMITS.ID_MAX_LEN);
}

function sanitizeColor(color: string): string {
  return VALIDATION_LIMITS.HEX_COLOR_PATTERN.test(color) ? color : '#2563eb';
}

function sanitizeDate(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  return VALIDATION_LIMITS.DATE_PATTERN.test(trimmed) ? trimmed : null;
}

function sanitizeTime(timeStr: string | null | undefined): string | null {
  if (!timeStr) return null;
  const trimmed = timeStr.trim();
  return VALIDATION_LIMITS.TIME_PATTERN.test(trimmed) ? trimmed : null;
}

export function sanitizeRecurrenceRule(
  rule: RecurrenceRule | null | undefined
): RecurrenceRule | null {
  if (!rule) return null;

  const frequency = ['daily', 'weekly', 'monthly', 'yearly'].includes(rule.frequency)
    ? rule.frequency
    : 'weekly';

  const interval = Math.min(365, Math.max(1, Math.floor(Number(rule.interval) || 1)));

  let daysOfWeek: number[] | null = null;
  if (Array.isArray(rule.daysOfWeek)) {
    const filtered = Array.from(
      new Set(
        rule.daysOfWeek
          .map((d) => Math.floor(Number(d)))
          .filter((d) => d >= 0 && d <= 6)
      )
    ).sort((a, b) => a - b);
    daysOfWeek = filtered.slice(0, 7);
  }

  let dayOfMonth: number | null = null;
  if (rule.dayOfMonth !== null && rule.dayOfMonth !== undefined) {
    const dom = Math.floor(Number(rule.dayOfMonth));
    if (dom >= 1 && dom <= 31) {
      dayOfMonth = dom;
    }
  }

  let nthWeekday: { n: number; weekday: number } | null = null;
  if (rule.nthWeekday && typeof rule.nthWeekday === 'object') {
    const nVal = Math.floor(Number(rule.nthWeekday.n));
    const wVal = Math.floor(Number(rule.nthWeekday.weekday));
    if ([1, 2, 3, 4, -1].includes(nVal) && wVal >= 0 && wVal <= 6) {
      nthWeekday = { n: nVal, weekday: wVal };
    }
  }

  const endType = ['never', 'onDate', 'afterCount'].includes(rule.endType)
    ? rule.endType
    : 'never';

  const endDate = endType === 'onDate' ? sanitizeDate(rule.endDate) : null;

  let endCount: number | null = null;
  if (endType === 'afterCount' && rule.endCount !== null && rule.endCount !== undefined) {
    const cnt = Math.floor(Number(rule.endCount));
    if (cnt >= 1 && cnt <= 10000) {
      endCount = cnt;
    }
  }

  const basis = rule.basis === 'afterCompletion' ? 'afterCompletion' : 'fixed';

  return {
    frequency,
    interval,
    daysOfWeek,
    dayOfMonth,
    nthWeekday,
    endType,
    endDate,
    endCount,
    basis,
  };
}

// ============================================================================
// Authentication Data Access
// ============================================================================

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

// ============================================================================
// User Settings & First-Sign-In Area Bootstrap
// ============================================================================

const initializedUids = new Set<string>();

export async function ensureUserInitialized(uid: string): Promise<void> {
  if (initializedUids.has(uid)) return;
  initializedUids.add(uid);

  const settingsPath = `userSettings/${uid}`;
  const settingsRef = doc(db, 'userSettings', uid);

  try {
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists() && settingsSnap.data()?.seededAreas === true) {
      return;
    }

    const existingAreasQuery = query(
      collection(db, 'areas'),
      where('ownerId', '==', uid),
      limit(1)
    );
    const existingAreasSnap = await getDocs(existingAreasQuery);
    const hasAreas = !existingAreasSnap.empty;

    const batch = writeBatch(db);

    if (!hasAreas) {
      const safeUidPrefix = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
      for (const seed of STARTER_AREAS) {
        const areaId = `area_${safeUidPrefix}_${seed.slug}`;
        const areaRef = doc(db, 'areas', areaId);
        batch.set(areaRef, {
          id: areaId,
          ownerId: uid,
          name: seed.name.slice(0, VALIDATION_LIMITS.AREA_NAME_MAX_LEN),
          color: sanitizeColor(seed.color),
          icon: seed.icon.slice(0, VALIDATION_LIMITS.ICON_MAX_LEN),
          sortOrder: seed.sortOrder,
          type: seed.type,
          archived: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (!settingsSnap.exists()) {
      batch.set(settingsRef, {
        uid,
        autoCompleteParent: false,
        seededAreas: true,
        themeMode: 'system',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(settingsRef, {
        seededAreas: true,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    initializedUids.delete(uid);
    handleFirestoreError(error, OperationType.WRITE, settingsPath);
  }
}

export function subscribeToUserSettings(
  uid: string,
  onData: (settings: UserSettings) => void
): () => void {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);

  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData({
          uid,
          autoCompleteParent: false,
          seededAreas: false,
          themeMode: 'system',
          createdAt: null,
          updatedAt: null,
        });
        return;
      }
      const data = snap.data();
      onData({
        uid: data.uid,
        autoCompleteParent: Boolean(data.autoCompleteParent),
        seededAreas: Boolean(data.seededAreas),
        themeMode: (data.themeMode as ThemeMode) || 'system',
        createdAt: toDateOrNull(data.createdAt),
        updatedAt: toDateOrNull(data.updatedAt),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function updateUserSettings(
  uid: string,
  updates: Partial<Pick<UserSettings, 'autoCompleteParent' | 'themeMode' | 'seededAreas'>>
): Promise<void> {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);
  try {
    await updateDoc(ref, {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Areas Data Access
// ============================================================================

export function subscribeToAreas(
  uid: string,
  onData: (areas: Area[]) => void
): () => void {
  const path = 'areas';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Area[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          name: d.name,
          color: d.color,
          icon: d.icon,
          sortOrder: Number(d.sortOrder ?? 0),
          type: (d.type as AreaType) || 'list',
          archived: Boolean(d.archived),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createArea(uid: string, input: CreateAreaInput): Promise<string> {
  const areaId = generateSafeId('area');
  const path = `areas/${areaId}`;
  const cleanName = input.name.trim().slice(0, VALIDATION_LIMITS.AREA_NAME_MAX_LEN) || 'Untitled Area';

  try {
    await setDoc(doc(db, 'areas', areaId), {
      id: areaId,
      ownerId: uid,
      name: cleanName,
      color: sanitizeColor(input.color),
      icon: (input.icon || 'Home').slice(0, VALIDATION_LIMITS.ICON_MAX_LEN),
      sortOrder: Number(input.sortOrder),
      type: input.type,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return areaId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateArea(areaId: string, input: UpdateAreaInput): Promise<void> {
  const path = `areas/${areaId}`;
  const cleanName = input.name.trim().slice(0, VALIDATION_LIMITS.AREA_NAME_MAX_LEN) || 'Untitled Area';

  try {
    await updateDoc(doc(db, 'areas', areaId), {
      name: cleanName,
      color: sanitizeColor(input.color),
      icon: (input.icon || 'Home').slice(0, VALIDATION_LIMITS.ICON_MAX_LEN),
      type: input.type,
      sortOrder: Number(input.sortOrder),
      archived: Boolean(input.archived),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setAreaArchived(areaId: string, archived: boolean): Promise<void> {
  const path = `areas/${areaId}`;
  try {
    await updateDoc(doc(db, 'areas', areaId), {
      archived: Boolean(archived),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reorderAreas(orderedAreas: Area[]): Promise<void> {
  const path = 'areas';
  try {
    const batch = writeBatch(db);
    orderedAreas.forEach((area, index) => {
      if (area.sortOrder !== index) {
        batch.update(doc(db, 'areas', area.id), {
          sortOrder: index,
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Tasks, Subtasks & Recurrence Data Access
// ============================================================================

export function subscribeToTasks(
  uid: string,
  onData: (tasks: Task[]) => void
): () => void {
  const path = 'tasks';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Task[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          title: d.title,
          notes: d.notes ?? '',
          areaId: d.areaId ?? null,
          parentId: d.parentId ?? null,
          status: (d.status as TaskStatus) || 'open',
          dueDate: d.dueDate ?? null,
          dueTime: d.dueTime ?? null,
          priority: (d.priority as TaskPriority) || 'none',
          reminderAt: d.reminderAt ?? null,
          position: Number(d.position ?? 0),
          recurrence: sanitizeRecurrenceRule(d.recurrence),
          seriesId: d.seriesId ?? null,
          completedOccurrences: Number(d.completedOccurrences ?? 0),
          starredDate: d.starredDate ?? null,
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
          completedAt: toDateOrNull(d.completedAt),
        };
      });
      list.sort((a, b) => a.position - b.position);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createTask(uid: string, input: CreateTaskInput): Promise<string> {
  const taskId = generateSafeId('task');
  const path = `tasks/${taskId}`;
  const cleanTitle = input.title.trim().slice(0, VALIDATION_LIMITS.TASK_TITLE_MAX_LEN);
  if (!cleanTitle) {
    throw new Error('Task title cannot be empty.');
  }

  const cleanRecurrence = sanitizeRecurrenceRule(input.recurrence);
  const seriesId = cleanRecurrence
    ? input.seriesId || generateSafeId('series')
    : input.seriesId ?? null;

  try {
    await setDoc(doc(db, 'tasks', taskId), {
      id: taskId,
      ownerId: uid,
      title: cleanTitle,
      notes: (input.notes ?? '').slice(0, VALIDATION_LIMITS.TASK_NOTES_MAX_LEN),
      areaId: input.areaId ?? null,
      parentId: input.parentId ?? null,
      status: 'open',
      dueDate: sanitizeDate(input.dueDate),
      dueTime: sanitizeTime(input.dueTime),
      priority: input.priority ?? 'none',
      reminderAt: input.reminderAt
        ? input.reminderAt.slice(0, VALIDATION_LIMITS.REMINDER_MAX_LEN)
        : null,
      position: typeof input.position === 'number' ? input.position : Date.now(),
      recurrence: cleanRecurrence,
      seriesId,
      completedOccurrences: Math.max(0, Math.floor(Number(input.completedOccurrences ?? 0))),
      starredDate: sanitizeDate(input.starredDate),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      completedAt: null,
    });
    return taskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Helper that appends the next recurring occurrence and its reset subtasks into an active WriteBatch.
 */
function appendNextRecurringOccurrenceToBatch(
  batch: ReturnType<typeof writeBatch>,
  completedOrSkippedTask: Task,
  allTasks: Task[],
  nextDueDate: string,
  nextCompletedOccurrences: number
): void {
  const nextTaskId = generateSafeId('task');
  const seriesId = completedOrSkippedTask.seriesId || generateSafeId('series');
  const shiftedReminder = shiftReminderWithOffset(
    completedOrSkippedTask.reminderAt,
    completedOrSkippedTask.dueDate,
    nextDueDate
  );

  batch.set(doc(db, 'tasks', nextTaskId), {
    id: nextTaskId,
    ownerId: completedOrSkippedTask.ownerId,
    title: completedOrSkippedTask.title.slice(0, VALIDATION_LIMITS.TASK_TITLE_MAX_LEN),
    notes: (completedOrSkippedTask.notes ?? '').slice(0, VALIDATION_LIMITS.TASK_NOTES_MAX_LEN),
    areaId: completedOrSkippedTask.areaId ?? null,
    parentId: null,
    status: 'open',
    dueDate: sanitizeDate(nextDueDate),
    dueTime: sanitizeTime(completedOrSkippedTask.dueTime),
    priority: completedOrSkippedTask.priority ?? 'none',
    reminderAt: shiftedReminder
      ? shiftedReminder.slice(0, VALIDATION_LIMITS.REMINDER_MAX_LEN)
      : null,
    position: completedOrSkippedTask.position,
    recurrence: sanitizeRecurrenceRule(completedOrSkippedTask.recurrence),
    seriesId,
    completedOccurrences: nextCompletedOccurrences,
    starredDate: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: null,
  });

  // Copy all subtasks of the completed task, reset to open
  const subtasks = allTasks
    .filter((t) => t.parentId === completedOrSkippedTask.id)
    .sort((a, b) => a.position - b.position);

  for (const sub of subtasks) {
    const newSubId = generateSafeId('task');
    const shiftedSubDueDate =
      sub.dueDate && completedOrSkippedTask.dueDate
        ? shiftReminderWithOffset(
            sub.dueDate,
            completedOrSkippedTask.dueDate,
            nextDueDate
          )
        : sub.dueDate;

    batch.set(doc(db, 'tasks', newSubId), {
      id: newSubId,
      ownerId: completedOrSkippedTask.ownerId,
      title: sub.title.slice(0, VALIDATION_LIMITS.TASK_TITLE_MAX_LEN),
      notes: (sub.notes ?? '').slice(0, VALIDATION_LIMITS.TASK_NOTES_MAX_LEN),
      areaId: sub.areaId ?? completedOrSkippedTask.areaId ?? null,
      parentId: nextTaskId,
      status: 'open',
      dueDate: sanitizeDate(shiftedSubDueDate),
      dueTime: sanitizeTime(sub.dueTime),
      priority: sub.priority ?? 'none',
      reminderAt: null,
      position: sub.position,
      recurrence: null,
      seriesId: null,
      completedOccurrences: 0,
      starredDate: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      completedAt: null,
    });
  }
}

export async function toggleTaskStatus(
  task: Task,
  allTasks: Task[],
  autoCompleteParent: boolean
): Promise<void> {
  const nextStatus: TaskStatus = task.status === 'open' ? 'done' : 'open';
  const path = `tasks/${task.id}`;
  const todayStr = toLocalDateString(new Date());

  try {
    const batch = writeBatch(db);
    const taskRef = doc(db, 'tasks', task.id);

    const isRecurringTopLevel =
      task.parentId === null && Boolean(task.recurrence);

    const nextCompletedOccurrences =
      nextStatus === 'done'
        ? (task.completedOccurrences ?? 0) + 1
        : Math.max(0, (task.completedOccurrences ?? 1) - 1);

    if (isRecurringTopLevel) {
      batch.update(taskRef, {
        status: nextStatus,
        completedAt: nextStatus === 'done' ? serverTimestamp() : null,
        completedOccurrences: nextCompletedOccurrences,
        updatedAt: serverTimestamp(),
      });

      // When a recurring task is completed, create the next open occurrence in the same series
      if (nextStatus === 'done' && task.recurrence) {
        const nextDueDate = getNextOccurrence(task, todayStr);
        if (nextDueDate) {
          appendNextRecurringOccurrenceToBatch(
            batch,
            task,
            allTasks,
            nextDueDate,
            nextCompletedOccurrences
          );
        }
      }
    } else {
      batch.update(taskRef, {
        status: nextStatus,
        completedAt: nextStatus === 'done' ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
    }

    // If checking a subtask and autoCompleteParent setting is enabled,
    // check whether this was the last open subtask of its parent.
    if (nextStatus === 'done' && task.parentId && autoCompleteParent) {
      const parentTask = allTasks.find((t) => t.id === task.parentId);
      if (parentTask && parentTask.status === 'open') {
        const siblings = allTasks.filter((t) => t.parentId === task.parentId);
        const allSiblingsDone =
          siblings.length > 0 &&
          siblings.every((s) => (s.id === task.id ? true : s.status === 'done'));

        if (allSiblingsDone) {
          const parentIsRecurring = Boolean(parentTask.recurrence);
          const parentNextCount = (parentTask.completedOccurrences ?? 0) + 1;

          if (parentIsRecurring) {
            batch.update(doc(db, 'tasks', parentTask.id), {
              status: 'done',
              completedAt: serverTimestamp(),
              completedOccurrences: parentNextCount,
              updatedAt: serverTimestamp(),
            });
            const nextParentDue = getNextOccurrence(parentTask, todayStr);
            if (nextParentDue) {
              appendNextRecurringOccurrenceToBatch(
                batch,
                parentTask,
                allTasks,
                nextParentDue,
                parentNextCount
              );
            }
          } else {
            batch.update(doc(db, 'tasks', parentTask.id), {
              status: 'done',
              completedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Skips the current occurrence of a recurring task without marking it completed,
 * advancing the open occurrence to the next scheduled future date and resetting its subtasks.
 */
export async function skipRecurringOccurrence(
  task: Task,
  allTasks: Task[]
): Promise<void> {
  if (!task.recurrence) return;
  const path = `tasks/${task.id}`;
  const todayStr = toLocalDateString(new Date());

  try {
    const nextDueDate = getNextOccurrence(task, todayStr);
    const batch = writeBatch(db);

    if (!nextDueDate) {
      // No future occurrences remain after skipping this one
      const subtasks = allTasks.filter((t) => t.parentId === task.id);
      for (const sub of subtasks) {
        batch.delete(doc(db, 'tasks', sub.id));
      }
      batch.delete(doc(db, 'tasks', task.id));
    } else {
      const shiftedReminder = shiftReminderWithOffset(
        task.reminderAt,
        task.dueDate,
        nextDueDate
      );
      batch.update(doc(db, 'tasks', task.id), {
        title: task.title,
        notes: task.notes,
        areaId: task.areaId,
        status: 'open',
        dueDate: sanitizeDate(nextDueDate),
        dueTime: sanitizeTime(task.dueTime),
        priority: task.priority,
        reminderAt: shiftedReminder
          ? shiftedReminder.slice(0, VALIDATION_LIMITS.REMINDER_MAX_LEN)
          : null,
        position: task.position,
        recurrence: sanitizeRecurrenceRule(task.recurrence),
        seriesId: task.seriesId || generateSafeId('series'),
        completedOccurrences: task.completedOccurrences ?? 0,
        starredDate: null,
        completedAt: null,
        updatedAt: serverTimestamp(),
      });

      // Reset all subtasks of this recurring occurrence back to open
      const subtasks = allTasks.filter((t) => t.parentId === task.id);
      for (const sub of subtasks) {
        if (sub.status !== 'open') {
          batch.update(doc(db, 'tasks', sub.id), {
            status: 'open',
            completedAt: null,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function quickAssignTask(
  taskId: string,
  areaId: string | null,
  dueDate: string | null
): Promise<void> {
  const path = `tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'tasks', taskId), {
      areaId: areaId ?? null,
      dueDate: sanitizeDate(dueDate),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleTaskStarForToday(
  task: Task,
  todayStr: string,
  allTasks: Task[]
): Promise<{ success: boolean; reason?: string }> {
  const isStarredToday = task.starredDate === todayStr;
  if (!isStarredToday) {
    const currentlyStarredCount = allTasks.filter(
      (t) => t.status === 'open' && t.starredDate === todayStr
    ).length;
    if (currentlyStarredCount >= 3) {
      return {
        success: false,
        reason: 'You can star up to 3 tasks for Top 3 Today.',
      };
    }
  }

  const path = `tasks/${task.id}`;
  try {
    await updateDoc(doc(db, 'tasks', task.id), {
      starredDate: isStarredToday ? null : sanitizeDate(todayStr),
      updatedAt: serverTimestamp(),
    });
    return { success: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTaskDetails(
  task: Task,
  input: UpdateTaskDetailsInput,
  allTasks: Task[] = [],
  scope: RecurringMutationScope = 'this_and_future'
): Promise<void> {
  const path = `tasks/${task.id}`;
  const cleanTitle =
    input.title.trim().slice(0, VALIDATION_LIMITS.TASK_TITLE_MAX_LEN) ||
    'Untitled task';
  const statusChanged = task.status !== input.status;
  const cleanRecurrence = sanitizeRecurrenceRule(input.recurrence);

  // If scope is 'this_only' on an existing series, detach this task from the series or apply only to this occurrence
  const effectiveSeriesId =
    scope === 'this_only'
      ? cleanRecurrence
        ? generateSafeId('series')
        : null
      : cleanRecurrence
      ? input.seriesId || task.seriesId || generateSafeId('series')
      : null;

  try {
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = {
      title: cleanTitle,
      notes: (input.notes ?? '').slice(0, VALIDATION_LIMITS.TASK_NOTES_MAX_LEN),
      areaId: input.areaId ?? null,
      status: input.status,
      dueDate: sanitizeDate(input.dueDate),
      dueTime: sanitizeTime(input.dueTime),
      priority: input.priority,
      reminderAt: input.reminderAt
        ? input.reminderAt.slice(0, VALIDATION_LIMITS.REMINDER_MAX_LEN)
        : null,
      position: Number(input.position),
      recurrence: cleanRecurrence,
      seriesId: effectiveSeriesId,
      completedOccurrences: task.completedOccurrences ?? 0,
      starredDate: task.starredDate ?? null,
      updatedAt: serverTimestamp(),
    };

    if (statusChanged) {
      payload.completedAt = input.status === 'done' ? serverTimestamp() : null;
    } else {
      payload.completedAt = task.completedAt;
    }

    batch.update(doc(db, 'tasks', task.id), payload);

    // If editing "this_and_future", also propagate template fields to any other open tasks in the same series
    if (scope === 'this_and_future' && task.seriesId) {
      const siblingOpenSeriesTasks = allTasks.filter(
        (t) =>
          t.id !== task.id &&
          t.seriesId === task.seriesId &&
          t.status === 'open'
      );
      for (const sib of siblingOpenSeriesTasks) {
        batch.update(doc(db, 'tasks', sib.id), {
          title: cleanTitle,
          notes: (input.notes ?? '').slice(0, VALIDATION_LIMITS.TASK_NOTES_MAX_LEN),
          areaId: input.areaId ?? null,
          dueTime: sanitizeTime(input.dueTime),
          priority: input.priority,
          recurrence: cleanRecurrence,
          seriesId: effectiveSeriesId,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reorderTasks(orderedTasks: Task[]): Promise<void> {
  const path = 'tasks';
  try {
    const batch = writeBatch(db);
    orderedTasks.forEach((task, idx) => {
      const nextPos = (idx + 1) * 1000;
      if (task.position !== nextPos) {
        batch.update(doc(db, 'tasks', task.id), {
          position: nextPos,
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTaskWithSubtasks(
  taskId: string,
  allTasks: Task[],
  scope: RecurringMutationScope = 'this_and_future'
): Promise<void> {
  const path = `tasks/${taskId}`;
  const targetTask = allTasks.find((t) => t.id === taskId);
  if (!targetTask) return;

  try {
    const batch = writeBatch(db);
    const todayStr = toLocalDateString(new Date());

    // Delete target task and its subtasks
    const subtasks = allTasks.filter((t) => t.parentId === taskId);
    for (const sub of subtasks) {
      batch.delete(doc(db, 'tasks', sub.id));
    }
    batch.delete(doc(db, 'tasks', taskId));

    if (targetTask.recurrence && targetTask.parentId === null) {
      if (scope === 'this_only' && targetTask.status === 'open') {
        // When deleting "This task only" on an open recurring task, spawn the next future occurrence
        const otherOpenInSeries = targetTask.seriesId
          ? allTasks.some(
              (t) =>
                t.id !== targetTask.id &&
                t.seriesId === targetTask.seriesId &&
                t.status === 'open'
            )
          : false;

        if (!otherOpenInSeries) {
          const nextDueDate = getNextOccurrence(targetTask, todayStr);
          if (nextDueDate) {
            appendNextRecurringOccurrenceToBatch(
              batch,
              targetTask,
              allTasks,
              nextDueDate,
              targetTask.completedOccurrences ?? 0
            );
          }
        }
      } else if (scope === 'this_and_future' && targetTask.seriesId) {
        // Delete any other open future tasks in the series and their subtasks
        const futureOpenInSeries = allTasks.filter(
          (t) =>
            t.id !== targetTask.id &&
            t.seriesId === targetTask.seriesId &&
            t.status === 'open'
        );
        for (const fut of futureOpenInSeries) {
          const futSubs = allTasks.filter((s) => s.parentId === fut.id);
          for (const fs of futSubs) {
            batch.delete(doc(db, 'tasks', fs.id));
          }
          batch.delete(doc(db, 'tasks', fut.id));
        }
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
