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
  Task,
  TaskPriority,
  TaskStatus,
  ThemeMode,
  UpdateAreaInput,
  UpdateTaskDetailsInput,
  UserSettings,
} from '../types/planner';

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

function generateSafeId(prefix: string): string {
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

    // Check if the user already has any area documents to prevent duplicate seeding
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
// Tasks & Subtasks Data Access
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      completedAt: null,
    });
    return taskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleTaskStatus(
  task: Task,
  allTasks: Task[],
  autoCompleteParent: boolean
): Promise<void> {
  const nextStatus: TaskStatus = task.status === 'open' ? 'done' : 'open';
  const path = `tasks/${task.id}`;

  try {
    const batch = writeBatch(db);
    const taskRef = doc(db, 'tasks', task.id);

    batch.update(taskRef, {
      status: nextStatus,
      completedAt: nextStatus === 'done' ? serverTimestamp() : null,
      updatedAt: serverTimestamp(),
    });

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
          batch.update(doc(db, 'tasks', parentTask.id), {
            status: 'done',
            completedAt: serverTimestamp(),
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

export async function updateTaskDetails(
  taskId: string,
  currentStatus: TaskStatus,
  input: UpdateTaskDetailsInput
): Promise<void> {
  const path = `tasks/${taskId}`;
  const cleanTitle = input.title.trim().slice(0, VALIDATION_LIMITS.TASK_TITLE_MAX_LEN) || 'Untitled task';
  const statusChanged = currentStatus !== input.status;

  try {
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
      updatedAt: serverTimestamp(),
    };

    if (statusChanged) {
      payload.completedAt = input.status === 'done' ? serverTimestamp() : null;
    }

    await updateDoc(doc(db, 'tasks', taskId), payload);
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
  allTasks: Task[]
): Promise<void> {
  const path = `tasks/${taskId}`;
  try {
    const subtasks = allTasks.filter((t) => t.parentId === taskId);
    if (subtasks.length === 0) {
      await deleteDoc(doc(db, 'tasks', taskId));
      return;
    }

    const batch = writeBatch(db);
    for (const sub of subtasks) {
      batch.delete(doc(db, 'tasks', sub.id));
    }
    batch.delete(doc(db, 'tasks', taskId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
