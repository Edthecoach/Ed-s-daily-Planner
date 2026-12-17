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

export type AuthorizationStatus = 'active' | 'renewed';

export interface AuthorizationRecord {
  id: string;
  ownerId: string;
  title: string;
  authNumber: string;
  startDate: string; // YYYY-MM-DD
  expirationDate: string; // YYYY-MM-DD
  status: AuthorizationStatus;
  notes: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateAuthorizationInput {
  title: string;
  authNumber?: string;
  startDate: string; // YYYY-MM-DD
  expirationDate: string; // YYYY-MM-DD
  notes?: string;
}

export interface UpdateAuthorizationInput {
  title: string;
  authNumber: string;
  startDate: string; // YYYY-MM-DD
  expirationDate: string; // YYYY-MM-DD
  status: AuthorizationStatus;
  notes: string;
}

const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

function sanitizeYmd(raw: string): string {
  const trimmed = raw.trim();
  if (DATE_YMD_RE.test(trimmed)) return trimmed;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function subscribeToAuthorizations(
  uid: string,
  onData: (items: AuthorizationRecord[]) => void
): () => void {
  const path = 'authorizations';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: AuthorizationRecord[] = snapshot.docs
        .map((docSnap) => {
          const d = docSnap.data();
          const status: AuthorizationStatus =
            d.status === 'renewed' ? 'renewed' : 'active';
          return {
            id: typeof d.id === 'string' ? d.id : docSnap.id,
            ownerId: String(d.ownerId || uid),
            title: typeof d.title === 'string' ? d.title : 'Authorization',
            authNumber: typeof d.authNumber === 'string' ? d.authNumber : '',
            startDate: typeof d.startDate === 'string' ? d.startDate : '',
            expirationDate:
              typeof d.expirationDate === 'string' ? d.expirationDate : '',
            status,
            notes: typeof d.notes === 'string' ? d.notes : '',
            createdAt: toDateOrNull(d.createdAt),
            updatedAt: toDateOrNull(d.updatedAt),
          };
        })
        .sort((a, b) => {
          if (a.status !== b.status) {
            return a.status === 'active' ? -1 : 1;
          }
          if (a.expirationDate !== b.expirationDate) {
            return a.expirationDate.localeCompare(b.expirationDate);
          }
          return a.title.localeCompare(b.title);
        });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createAuthorization(
  uid: string,
  input: CreateAuthorizationInput
): Promise<string> {
  const id = `auth_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
  const path = `authorizations/${id}`;
  const title = input.title.trim().slice(0, 200);
  if (!title) {
    throw new Error('Authorization title is required.');
  }

  try {
    await setDoc(doc(db, 'authorizations', id), {
      id,
      ownerId: uid,
      title,
      authNumber: (input.authNumber || '').trim().slice(0, 80),
      startDate: sanitizeYmd(input.startDate),
      expirationDate: sanitizeYmd(input.expirationDate),
      status: 'active',
      notes: (input.notes || '').trim().slice(0, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAuthorization(
  authId: string,
  input: UpdateAuthorizationInput
): Promise<void> {
  const path = `authorizations/${authId}`;
  const title = input.title.trim().slice(0, 200);
  if (!title) {
    throw new Error('Authorization title is required.');
  }

  try {
    await updateDoc(doc(db, 'authorizations', authId), {
      title,
      authNumber: input.authNumber.trim().slice(0, 80),
      startDate: sanitizeYmd(input.startDate),
      expirationDate: sanitizeYmd(input.expirationDate),
      status: input.status === 'renewed' ? 'renewed' : 'active',
      notes: input.notes.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAuthorization(authId: string): Promise<void> {
  const path = `authorizations/${authId}`;
  try {
    await deleteDoc(doc(db, 'authorizations', authId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
