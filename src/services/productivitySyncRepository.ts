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
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AssistantRoleId,
  ChatMessage,
  ChatThread,
  GeminiChatModelId,
  ProposedPlannerAction,
} from './geminiClient';

export interface FocusSessionRecord {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  durationMinutes: number;
  taskId: string | null;
  taskTitle: string;
  createdAt: Date | null;
}

export interface DailyCheckinRecord {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  wins: string;
  gratitude: string;
  tomorrowTop3TaskIds: string[];
  sweptCount: number;
  completedTodayCount: number;
  focusedMinutesToday: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}

const VALID_ROLES = new Set<AssistantRoleId>([
  'daily-planner',
  'deep-strategist',
  'interactive-coach',
  'quick-capture',
]);

const VALID_MODELS = new Set<GeminiChatModelId>([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-3.5-flash-lite',
]);

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

function sanitizeNullableId(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length >= 1 && trimmed.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function serializeMessagesForFirestore(messages: ChatMessage[]): Record<string, unknown>[] {
  return messages.slice(-60).map((m) => {
    const base: Record<string, unknown> = {
      id: String(m.id || `m-${Date.now()}`).slice(0, 80),
      role: m.role === 'user' ? 'user' : 'model',
      text: String(m.text || '').slice(0, 8000),
      createdAt: typeof m.createdAt === 'number' ? m.createdAt : Date.now(),
    };
    if (m.model && VALID_MODELS.has(m.model)) {
      base.model = m.model;
    }
    if (Array.isArray(m.proposedActions) && m.proposedActions.length > 0) {
      base.proposedActions = m.proposedActions.slice(0, 12).map((act) => ({
        id: String(act.id).slice(0, 80),
        type: act.type,
        summary: String(act.summary || '').slice(0, 300),
        status: act.status,
        payload: act.payload,
      }));
    }
    return base;
  });
}

function deserializeMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((m) => ({
      id: typeof m.id === 'string' ? m.id : `m-${Math.random().toString(36).slice(2, 8)}`,
      role: m.role === 'user' ? ('user' as const) : ('model' as const),
      text: typeof m.text === 'string' ? m.text : '',
      model:
        typeof m.model === 'string' && VALID_MODELS.has(m.model as GeminiChatModelId)
          ? (m.model as GeminiChatModelId)
          : undefined,
      createdAt: typeof m.createdAt === 'number' ? m.createdAt : Date.now(),
      proposedActions: Array.isArray(m.proposedActions)
        ? (m.proposedActions as ProposedPlannerAction[])
        : undefined,
    }));
}

// ============================================================================
// Synced Gemini Chat Threads (chatThreads collection)
// ============================================================================

const knownCloudThreadIds = new Set<string>();
const knownCloudCheckinIds = new Set<string>();

function isFirestoreCode(error: unknown, codes: string[]): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  return codes.some(
    (c) => code === c || code.endsWith(`/${c}`) || msg.toLowerCase().includes(c)
  );
}

export function subscribeToChatThreads(
  uid: string,
  onData: (threads: ChatThread[]) => void
): () => void {
  const path = 'chatThreads';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));

  return onSnapshot(
    q,
    (snapshot) => {
      knownCloudThreadIds.clear();
      const list: ChatThread[] = snapshot.docs
        .map((docSnap) => {
          knownCloudThreadIds.add(docSnap.id);
          const d = docSnap.data();
          const updatedAtDate = toDateOrNull(d.updatedAt);
          const roleId = VALID_ROLES.has(d.roleId)
            ? (d.roleId as AssistantRoleId)
            : 'interactive-coach';
          const model = VALID_MODELS.has(d.model)
            ? (d.model as GeminiChatModelId)
            : 'gemini-4-neon';
          return {
            id: typeof d.id === 'string' ? d.id : docSnap.id,
            title: typeof d.title === 'string' && d.title.trim() ? d.title : 'Conversation',
            roleId,
            model,
            customSystemInstruction:
              typeof d.customSystemInstruction === 'string' &&
              d.customSystemInstruction.trim().length > 0
                ? d.customSystemInstruction
                : undefined,
            messages: deserializeMessages(d.messages),
            updatedAt: updatedAtDate ? updatedAtDate.getTime() : Date.now(),
          };
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveChatThreadToCloud(
  uid: string,
  thread: ChatThread
): Promise<void> {
  const safeId = sanitizeId(thread.id, 'thread');
  const path = `chatThreads/${safeId}`;
  const ref = doc(db, 'chatThreads', safeId);

  const safeTitle = (thread.title || 'New conversation').trim().slice(0, 120) || 'New conversation';
  const safeRole: AssistantRoleId = VALID_ROLES.has(thread.roleId)
    ? thread.roleId
    : 'interactive-coach';
  const safeModel: GeminiChatModelId = VALID_MODELS.has(thread.model)
    ? thread.model
    : 'gemini-4-neon';
  const safeCustom =
    thread.customSystemInstruction && thread.customSystemInstruction.trim().length > 0
      ? thread.customSystemInstruction.trim().slice(0, 2500)
      : null;
  const serializedMessages = serializeMessagesForFirestore(thread.messages);

  const updatePayload = {
    title: safeTitle,
    roleId: safeRole,
    model: safeModel,
    customSystemInstruction: safeCustom,
    messages: serializedMessages,
    updatedAt: serverTimestamp(),
  };

  const createPayload = {
    id: safeId,
    ownerId: uid,
    ...updatePayload,
    createdAt: serverTimestamp(),
  };

  try {
    if (knownCloudThreadIds.has(safeId)) {
      try {
        await updateDoc(ref, updatePayload);
      } catch (err) {
        if (isFirestoreCode(err, ['not-found'])) {
          await setDoc(ref, createPayload);
        } else {
          throw err;
        }
      }
    } else {
      try {
        await setDoc(ref, createPayload);
      } catch (err) {
        // Handle multi-tab race where doc already existed on server before snapshot arrived
        if (isFirestoreCode(err, ['permission-denied', 'already-exists'])) {
          await updateDoc(ref, updatePayload);
        } else {
          throw err;
        }
      }
    }
    knownCloudThreadIds.add(safeId);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteChatThreadFromCloud(threadId: string): Promise<void> {
  const safeId = sanitizeNullableId(threadId);
  if (!safeId || !knownCloudThreadIds.has(safeId)) return;
  const path = `chatThreads/${safeId}`;
  try {
    await deleteDoc(doc(db, 'chatThreads', safeId));
    knownCloudThreadIds.delete(safeId);
  } catch (error) {
    // Ignore not-found errors if the thread was already deleted on another device
    if (isFirestoreCode(error, ['not-found'])) {
      knownCloudThreadIds.delete(safeId);
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Synced Pomodoro Focus Sessions (focusSessions collection)
// ============================================================================

export function subscribeToFocusSessions(
  uid: string,
  onData: (sessions: FocusSessionRecord[]) => void
): () => void {
  const path = 'focusSessions';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(300));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: FocusSessionRecord[] = snapshot.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: typeof d.id === 'string' ? d.id : docSnap.id,
            ownerId: String(d.ownerId || uid),
            date: String(d.date || ''),
            durationMinutes:
              typeof d.durationMinutes === 'number' ? Math.round(d.durationMinutes) : 25,
            taskId: typeof d.taskId === 'string' ? d.taskId : null,
            taskTitle: typeof d.taskTitle === 'string' ? d.taskTitle : '',
            createdAt: toDateOrNull(d.createdAt),
          };
        })
        .sort(
          (a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)
        );
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function logFocusSessionToCloud(
  uid: string,
  input: {
    date: string;
    durationMinutes: number;
    taskId?: string | null;
    taskTitle?: string | null;
  }
): Promise<string> {
  const id = `fs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `focusSessions/${id}`;
  const durationMinutes = Math.max(1, Math.min(180, Math.round(input.durationMinutes)));
  const taskId = sanitizeNullableId(input.taskId);
  const taskTitle = String(input.taskTitle || '').trim().slice(0, 300);

  try {
    await setDoc(doc(db, 'focusSessions', id), {
      id,
      ownerId: uid,
      date: input.date,
      durationMinutes,
      taskId,
      taskTitle,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ============================================================================
// Synced Daily Evening Shutdown Check-ins (dailyCheckins collection)
// ============================================================================

export function subscribeToDailyCheckins(
  uid: string,
  onData: (checkins: DailyCheckinRecord[]) => void
): () => void {
  const path = 'dailyCheckins';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(90));

  return onSnapshot(
    q,
    (snapshot) => {
      knownCloudCheckinIds.clear();
      const list: DailyCheckinRecord[] = snapshot.docs
        .map((docSnap) => {
          knownCloudCheckinIds.add(docSnap.id);
          const d = docSnap.data();
          return {
            id: typeof d.id === 'string' ? d.id : docSnap.id,
            ownerId: String(d.ownerId || uid),
            date: String(d.date || ''),
            wins: typeof d.wins === 'string' ? d.wins : '',
            gratitude: typeof d.gratitude === 'string' ? d.gratitude : '',
            tomorrowTop3TaskIds: Array.isArray(d.tomorrowTop3TaskIds)
              ? d.tomorrowTop3TaskIds.filter((x): x is string => typeof x === 'string').slice(0, 3)
              : [],
            sweptCount: typeof d.sweptCount === 'number' ? Math.round(d.sweptCount) : 0,
            completedTodayCount:
              typeof d.completedTodayCount === 'number' ? Math.round(d.completedTodayCount) : 0,
            focusedMinutesToday:
              typeof d.focusedMinutesToday === 'number' ? Math.round(d.focusedMinutesToday) : 0,
            createdAt: toDateOrNull(d.createdAt),
            updatedAt: toDateOrNull(d.updatedAt),
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveDailyCheckinToCloud(
  uid: string,
  input: {
    date: string;
    wins: string;
    gratitude: string;
    tomorrowTop3TaskIds: string[];
    sweptCount: number;
    completedTodayCount: number;
    focusedMinutesToday: number;
  }
): Promise<string> {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  const safeDateKey = input.date.replace(/[^0-9]/g, '');
  const id = `chk_${safeUid}_${safeDateKey}`.slice(0, 128);
  const path = `dailyCheckins/${id}`;
  const ref = doc(db, 'dailyCheckins', id);

  const sanitizedTop3 = input.tomorrowTop3TaskIds
    .map((taskId) => sanitizeNullableId(taskId))
    .filter((x): x is string => x !== null)
    .slice(0, 3);

  const payload = {
    wins: input.wins.trim().slice(0, 2000),
    gratitude: input.gratitude.trim().slice(0, 2000),
    tomorrowTop3TaskIds: sanitizedTop3,
    sweptCount: Math.max(0, Math.min(500, Math.round(input.sweptCount))),
    completedTodayCount: Math.max(0, Math.min(500, Math.round(input.completedTodayCount))),
    focusedMinutesToday: Math.max(0, Math.min(1440, Math.round(input.focusedMinutesToday))),
    updatedAt: serverTimestamp(),
  };

  const createPayload = {
    id,
    ownerId: uid,
    date: input.date,
    ...payload,
    createdAt: serverTimestamp(),
  };

  try {
    if (knownCloudCheckinIds.has(id)) {
      try {
        await updateDoc(ref, payload);
      } catch (err) {
        if (isFirestoreCode(err, ['not-found'])) {
          await setDoc(ref, createPayload);
        } else {
          throw err;
        }
      }
    } else {
      try {
        await setDoc(ref, createPayload);
      } catch (err) {
        if (isFirestoreCode(err, ['permission-denied', 'already-exists'])) {
          await updateDoc(ref, payload);
        } else {
          throw err;
        }
      }
    }
    knownCloudCheckinIds.add(id);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
