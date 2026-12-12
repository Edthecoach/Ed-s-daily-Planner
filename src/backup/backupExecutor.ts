import {
  doc,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  BACKUP_COLLECTION_KEYS,
  BackupCollectionKey,
  BackupGenericDoc,
  CadenceBackupFile,
  planMergeImport,
} from './backupService';

const MAX_BATCH_OPS = 320;

interface PendingOp {
  kind: 'set' | 'update' | 'delete';
  collection: BackupCollectionKey;
  id: string;
  data?: Record<string, unknown>;
}

async function commitOpsInChunks(ops: PendingOp[]): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, op.collection, op.id);
      if (op.kind === 'delete') {
        batch.delete(ref);
      } else if (op.kind === 'update' && op.data) {
        batch.update(ref, op.data);
      } else if (op.kind === 'set' && op.data) {
        batch.set(ref, op.data);
      }
    }
    await batch.commit();
  }
}

function toTimestampOrNull(val: unknown): Timestamp | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val;
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    if (!Number.isNaN(ms)) return Timestamp.fromMillis(ms);
  }
  return null;
}

function prepareDocumentForCreate(
  uid: string,
  collectionName: BackupCollectionKey,
  rawDoc: BackupGenericDoc
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawDoc)) {
    if (v === undefined) continue;
    if (k === 'ownerId' || k === 'createdAt' || k === 'updatedAt') continue;
    if (k === 'completedAt') {
      out[k] = toTimestampOrNull(v);
      continue;
    }
    out[k] = v;
  }

  out.id = rawDoc.id;
  out.ownerId = uid;
  out.createdAt = serverTimestamp();
  out.updatedAt = serverTimestamp();

  // Ensure tasks always carry completedAt timestamp or null
  if (collectionName === 'tasks' && !('completedAt' in out)) {
    out.completedAt = null;
  }
  if (collectionName === 'weeklyReviews' && !('completedAt' in out)) {
    out.completedAt = null;
  }
  return out;
}

export interface BackupRestoreSummary {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  deletedCount: number;
}

/**
 * Restores a validated CadenceBackupFile into Firestore under the authenticated user's UID.
 * - 'merge': creates missing docs and updates docs where backup.updatedAt > local.updatedAt.
 * - 'replace': removes existing docs in backed-up collections first, then writes all backup docs.
 * Never modifies calendarSettings, deviceTokens, or PIN hashes.
 */
export async function executeBackupRestore(
  uid: string,
  backup: CadenceBackupFile,
  mode: 'merge' | 'replace',
  existingByCollection: Partial<Record<BackupCollectionKey, { id: string; parentId?: string | null; updatedAt?: unknown }[]>>
): Promise<BackupRestoreSummary> {
  if (mode === 'replace') {
    // 1. Delete existing documents in reverse dependency order (subtasks -> tasks -> modules -> areas)
    const deleteOps: PendingOp[] = [];
    const existingTasks = existingByCollection.tasks ?? [];
    for (const t of existingTasks) {
      if (t.parentId) {
        deleteOps.push({ kind: 'delete', collection: 'tasks', id: t.id });
      }
    }
    for (const t of existingTasks) {
      if (!t.parentId) {
        deleteOps.push({ kind: 'delete', collection: 'tasks', id: t.id });
      }
    }
    for (const key of BACKUP_COLLECTION_KEYS) {
      if (key === 'tasks' || key === 'areas') continue;
      for (const item of existingByCollection[key] ?? []) {
        deleteOps.push({ kind: 'delete', collection: key, id: item.id });
      }
    }
    for (const area of existingByCollection.areas ?? []) {
      deleteOps.push({ kind: 'delete', collection: 'areas', id: area.id });
    }
    if (deleteOps.length > 0) {
      await commitOpsInChunks(deleteOps);
    }

    // 2. Recreate Areas first so foreign-key rules pass for every child collection
    const areaOps: PendingOp[] = (backup.collections.areas ?? []).map((docData) => ({
      kind: 'set',
      collection: 'areas',
      id: docData.id,
      data: prepareDocumentForCreate(uid, 'areas', docData),
    }));
    if (areaOps.length > 0) {
      await commitOpsInChunks(areaOps);
    }

    // 3. Create top-level tasks before subtasks so parentId rule check passes
    const allIncomingTasks = backup.collections.tasks ?? [];
    const parentTaskOps: PendingOp[] = allIncomingTasks
      .filter((t) => !t.parentId)
      .map((docData) => ({
        kind: 'set',
        collection: 'tasks',
        id: docData.id,
        data: prepareDocumentForCreate(uid, 'tasks', docData),
      }));
    if (parentTaskOps.length > 0) {
      await commitOpsInChunks(parentTaskOps);
    }

    const subTaskOps: PendingOp[] = allIncomingTasks
      .filter((t) => Boolean(t.parentId))
      .map((docData) => ({
        kind: 'set',
        collection: 'tasks',
        id: docData.id,
        data: prepareDocumentForCreate(uid, 'tasks', docData),
      }));
    if (subTaskOps.length > 0) {
      await commitOpsInChunks(subTaskOps);
    }

    // 4. Create all remaining collections
    const otherOps: PendingOp[] = [];
    for (const key of BACKUP_COLLECTION_KEYS) {
      if (key === 'areas' || key === 'tasks') continue;
      for (const docData of backup.collections[key] ?? []) {
        otherOps.push({
          kind: 'set',
          collection: key,
          id: docData.id,
          data: prepareDocumentForCreate(uid, key, docData),
        });
      }
    }
    if (otherOps.length > 0) {
      await commitOpsInChunks(otherOps);
    }

    const createdCount =
      areaOps.length + parentTaskOps.length + subTaskOps.length + otherOps.length;

    return {
      createdCount,
      updatedCount: 0,
      skippedCount: 0,
      deletedCount: deleteOps.length,
    };
  }

  // MERGE MODE: never overwrite newer local records
  const plan = planMergeImport(existingByCollection, backup.collections);

  // 1. Areas first (create missing, update outdated via allowed fields so area docs stay intact)
  const areaPlan = plan.byCollection.areas;
  const areaOps: PendingOp[] = [
    ...areaPlan.toCreate.map((d) => ({
      kind: 'set' as const,
      collection: 'areas' as const,
      id: d.id,
      data: prepareDocumentForCreate(uid, 'areas', d),
    })),
    ...areaPlan.toUpdate.map((d) => ({
      kind: 'update' as const,
      collection: 'areas' as const,
      id: d.id,
      data: {
        name: String(d.name || 'Area').slice(0, 80),
        color: typeof d.color === 'string' ? d.color : '#2563eb',
        icon: typeof d.icon === 'string' ? d.icon : 'FolderKanban',
        type: typeof d.type === 'string' ? d.type : 'list',
        sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 0,
        archived: Boolean(d.archived),
        updatedAt: serverTimestamp(),
      },
    })),
  ];
  if (areaOps.length > 0) {
    await commitOpsInChunks(areaOps);
  }

  // 2. For outdated non-area docs where incoming is strictly newer, replace cleanly
  // (delete outdated -> create with fresh timestamps) so every collection satisfies strict rules
  const replaceOutdatedDeletes: PendingOp[] = [];
  for (const key of BACKUP_COLLECTION_KEYS) {
    if (key === 'areas') continue;
    for (const d of plan.byCollection[key].toUpdate) {
      replaceOutdatedDeletes.push({ kind: 'delete', collection: key, id: d.id });
    }
  }
  if (replaceOutdatedDeletes.length > 0) {
    await commitOpsInChunks(replaceOutdatedDeletes);
  }

  // 3. Write top-level tasks first, then subtasks
  const taskWrites = [
    ...plan.byCollection.tasks.toCreate,
    ...plan.byCollection.tasks.toUpdate,
  ];
  const parentTaskWrites: PendingOp[] = taskWrites
    .filter((t) => !t.parentId)
    .map((d) => ({
      kind: 'set',
      collection: 'tasks',
      id: d.id,
      data: prepareDocumentForCreate(uid, 'tasks', d),
    }));
  if (parentTaskWrites.length > 0) {
    await commitOpsInChunks(parentTaskWrites);
  }

  const subTaskWrites: PendingOp[] = taskWrites
    .filter((t) => Boolean(t.parentId))
    .map((d) => ({
      kind: 'set',
      collection: 'tasks',
      id: d.id,
      data: prepareDocumentForCreate(uid, 'tasks', d),
    }));
  if (subTaskWrites.length > 0) {
    await commitOpsInChunks(subTaskWrites);
  }

  // 4. Write all other module collections
  const otherWrites: PendingOp[] = [];
  for (const key of BACKUP_COLLECTION_KEYS) {
    if (key === 'areas' || key === 'tasks') continue;
    for (const d of [
      ...plan.byCollection[key].toCreate,
      ...plan.byCollection[key].toUpdate,
    ]) {
      otherWrites.push({
        kind: 'set',
        collection: key,
        id: d.id,
        data: prepareDocumentForCreate(uid, key, d),
      });
    }
  }
  if (otherWrites.length > 0) {
    await commitOpsInChunks(otherWrites);
  }

  return {
    createdCount: plan.totalCreate,
    updatedCount: plan.totalUpdate,
    skippedCount: plan.totalSkippedOlder,
    deletedCount: 0,
  };
}
