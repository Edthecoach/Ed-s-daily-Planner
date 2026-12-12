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
import {
  createTask,
  generateSafeId,
  VALIDATION_LIMITS,
} from '../services/plannerRepository';
import { Task } from '../types/planner';
import { NotificationPreferences, ReminderRecord } from '../types/reminders';
import { syncRemindersForTask } from '../services/reminderRepository';
import {
  ContactFrequency,
  ContactLogEntry,
  CreateFamilyDateInput,
  CreateFamilyPlanInput,
  CreateHomeListInput,
  CreateMaintenanceItemInput,
  CreatePersonInput,
  CreateVehicleInput,
  FamilyDateKind,
  FamilyDateRecord,
  FamilyPlan,
  GiftIdea,
  HomeList,
  HomeListItem,
  MaintenanceCategory,
  MaintenanceCompletionEntry,
  MaintenanceIntervalUnit,
  MaintenanceItem,
  Person,
  StarterMaintenanceSpec,
  UpdateFamilyDateInput,
  UpdateFamilyPlanInput,
  UpdateHomeListInput,
  UpdateMaintenanceItemInput,
  UpdatePersonInput,
  UpdateVehicleInput,
  Vehicle,
  VehicleServiceEntry,
  WEEKLY_FAMILY_CHECKIN_SUBTASKS,
} from './types';
import {
  addDaysYMD,
  calculateNextMaintenanceDueDate,
  getNextSeasonalDate,
} from './homeFamilyStats';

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

function sanitizeCost(val: number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.min(1000000, Math.round(num * 100) / 100);
}

function sanitizeMileage(val: number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.min(2500000, Math.round(num));
}

function sanitizeMaintenanceHistory(raw: unknown): MaintenanceCompletionEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
    .slice(0, 100)
    .map((e) => ({
      id:
        typeof e.id === 'string' && e.id.trim()
          ? e.id.trim().slice(0, 80)
          : generateSafeId('mh'),
      date:
        typeof e.date === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(e.date.trim())
          ? e.date.trim()
          : new Date().toISOString().slice(0, 10),
      cost: sanitizeCost(typeof e.cost === 'number' ? e.cost : null),
      mileage: sanitizeMileage(typeof e.mileage === 'number' ? e.mileage : null),
      notes: typeof e.notes === 'string' ? e.notes.slice(0, 1000) : '',
    }));
}

function sanitizeVehicleHistory(raw: unknown): VehicleServiceEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
    .slice(0, 100)
    .map((e) => ({
      id:
        typeof e.id === 'string' && e.id.trim()
          ? e.id.trim().slice(0, 80)
          : generateSafeId('vs'),
      date:
        typeof e.date === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(e.date.trim())
          ? e.date.trim()
          : new Date().toISOString().slice(0, 10),
      title:
        typeof e.title === 'string' && e.title.trim()
          ? e.title.trim().slice(0, 200)
          : 'Service',
      mileage: sanitizeMileage(typeof e.mileage === 'number' ? e.mileage : null),
      cost: sanitizeCost(typeof e.cost === 'number' ? e.cost : null),
      vendor: typeof e.vendor === 'string' ? e.vendor.trim().slice(0, 160) : '',
      notes: typeof e.notes === 'string' ? e.notes.slice(0, 1000) : '',
    }));
}

function sanitizeHomeListItems(raw: unknown): HomeListItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
    .slice(0, 250)
    .map((i) => ({
      id:
        typeof i.id === 'string' && i.id.trim()
          ? i.id.trim().slice(0, 80)
          : generateSafeId('li'),
      text:
        typeof i.text === 'string' && i.text.trim()
          ? i.text.trim().slice(0, 240)
          : 'Item',
      quantity: typeof i.quantity === 'string' ? i.quantity.trim().slice(0, 40) : '',
      checked: Boolean(i.checked),
      category: typeof i.category === 'string' ? i.category.trim().slice(0, 60) : '',
    }));
}

function sanitizeGiftIdeas(raw: unknown): GiftIdea[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object'))
    .slice(0, 100)
    .map((g) => ({
      id:
        typeof g.id === 'string' && g.id.trim()
          ? g.id.trim().slice(0, 80)
          : generateSafeId('gift'),
      text:
        typeof g.text === 'string' && g.text.trim()
          ? g.text.trim().slice(0, 240)
          : 'Gift idea',
      purchased: Boolean(g.purchased),
    }));
}

function sanitizeContactLog(raw: unknown): ContactLogEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .slice(0, 100)
    .map((c) => ({
      id:
        typeof c.id === 'string' && c.id.trim()
          ? c.id.trim().slice(0, 80)
          : generateSafeId('clog'),
      date:
        typeof c.date === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(c.date.trim())
          ? c.date.trim()
          : new Date().toISOString().slice(0, 10),
      method: typeof c.method === 'string' ? c.method.trim().slice(0, 40) : 'call',
      notes: typeof c.notes === 'string' ? c.notes.slice(0, 1000) : '',
    }));
}

// ============================================================================
// 1. Maintenance Items Collection (/maintenanceItems)
// ============================================================================

export function subscribeToMaintenanceItems(
  uid: string,
  onData: (items: MaintenanceItem[]) => void
): () => void {
  const path = 'maintenanceItems';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(300)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: MaintenanceItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: typeof d.title === 'string' ? d.title : 'Maintenance',
          category: (d.category as MaintenanceCategory) || 'other',
          intervalValue: Math.max(1, Math.floor(Number(d.intervalValue) || 1)),
          intervalUnit: (d.intervalUnit as MaintenanceIntervalUnit) || 'months',
          lastDone: sanitizeDate(d.lastDone),
          nextDue: sanitizeDate(d.nextDue),
          notes: typeof d.notes === 'string' ? d.notes : '',
          cost: sanitizeCost(typeof d.cost === 'number' ? d.cost : null),
          vendor: typeof d.vendor === 'string' ? d.vendor : '',
          vehicleId: typeof d.vehicleId === 'string' ? d.vehicleId : null,
          mileageInterval:
            typeof d.mileageInterval === 'number' && d.mileageInterval >= 100
              ? Math.round(d.mileageInterval)
              : null,
          lastMileage: sanitizeMileage(typeof d.lastMileage === 'number' ? d.lastMileage : null),
          nextDueMileage: sanitizeMileage(
            typeof d.nextDueMileage === 'number' ? d.nextDueMileage : null
          ),
          history: sanitizeMaintenanceHistory(d.history),
          archived: Boolean(d.archived),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => {
        if (a.nextDue && b.nextDue) return a.nextDue.localeCompare(b.nextDue);
        if (a.nextDue) return -1;
        if (b.nextDue) return 1;
        return a.title.localeCompare(b.title);
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createMaintenanceItem(
  uid: string,
  input: CreateMaintenanceItemInput
): Promise<string> {
  const id = generateSafeId('maint');
  const path = `maintenanceItems/${id}`;
  const cleanTitle = input.title.trim().slice(0, 200) || 'Maintenance item';
  const intervalValue = Math.max(1, Math.min(3650, Math.floor(Number(input.intervalValue) || 1)));
  const lastDone = sanitizeDate(input.lastDone);
  const nextDue =
    sanitizeDate(input.nextDue) ||
    (lastDone
      ? calculateNextMaintenanceDueDate(lastDone, intervalValue, input.intervalUnit)
      : null);
  const mileageInterval =
    input.mileageInterval !== undefined && input.mileageInterval !== null && Number(input.mileageInterval) >= 100
      ? Math.min(500000, Math.round(Number(input.mileageInterval)))
      : null;
  const lastMileage = sanitizeMileage(input.lastMileage);
  const nextDueMileage =
    sanitizeMileage(input.nextDueMileage) ??
    (mileageInterval !== null && lastMileage !== null
      ? lastMileage + mileageInterval
      : null);

  try {
    await setDoc(doc(db, 'maintenanceItems', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      title: cleanTitle,
      category: input.category,
      intervalValue,
      intervalUnit: input.intervalUnit,
      lastDone,
      nextDue,
      notes: (input.notes ?? '').trim().slice(0, 4000),
      cost: sanitizeCost(input.cost),
      vendor: (input.vendor ?? '').trim().slice(0, 200),
      vehicleId: input.vehicleId ?? null,
      mileageInterval,
      lastMileage,
      nextDueMileage,
      history: [],
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMaintenanceItem(
  itemId: string,
  updates: UpdateMaintenanceItemInput
): Promise<void> {
  const path = `maintenanceItems/${itemId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 200) || 'Maintenance item';
  }
  if (updates.category !== undefined) payload.category = updates.category;
  if (updates.intervalValue !== undefined) {
    payload.intervalValue = Math.max(
      1,
      Math.min(3650, Math.floor(Number(updates.intervalValue) || 1))
    );
  }
  if (updates.intervalUnit !== undefined) payload.intervalUnit = updates.intervalUnit;
  if (updates.lastDone !== undefined) payload.lastDone = sanitizeDate(updates.lastDone);
  if (updates.nextDue !== undefined) payload.nextDue = sanitizeDate(updates.nextDue);
  if (updates.notes !== undefined) payload.notes = updates.notes.trim().slice(0, 4000);
  if (updates.cost !== undefined) payload.cost = sanitizeCost(updates.cost);
  if (updates.vendor !== undefined) payload.vendor = updates.vendor.trim().slice(0, 200);
  if (updates.vehicleId !== undefined) payload.vehicleId = updates.vehicleId ?? null;
  if (updates.mileageInterval !== undefined) {
    payload.mileageInterval =
      updates.mileageInterval !== null && Number(updates.mileageInterval) >= 100
        ? Math.min(500000, Math.round(Number(updates.mileageInterval)))
        : null;
  }
  if (updates.lastMileage !== undefined) {
    payload.lastMileage = sanitizeMileage(updates.lastMileage);
  }
  if (updates.nextDueMileage !== undefined) {
    payload.nextDueMileage = sanitizeMileage(updates.nextDueMileage);
  }
  if (updates.history !== undefined) {
    payload.history = sanitizeMaintenanceHistory(updates.history);
  }
  if (updates.archived !== undefined) payload.archived = Boolean(updates.archived);

  try {
    await updateDoc(doc(db, 'maintenanceItems', itemId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMaintenanceItem(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'maintenanceItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `maintenanceItems/${itemId}`);
  }
}

/**
 * Marks a maintenance item done, appends to history, calculates next due date & next mileage,
 * and if linked to a vehicle, updates the vehicle's mileage & service history in the same batch.
 */
export async function completeMaintenanceItem(
  item: MaintenanceItem,
  completion: {
    date: string;
    cost: number | null;
    mileage: number | null;
    notes: string;
  },
  linkedVehicle?: Vehicle | null
): Promise<{ nextDue: string; nextDueMileage: number | null }> {
  const cleanDate = sanitizeDate(completion.date) || new Date().toISOString().slice(0, 10);
  const cleanCost = sanitizeCost(completion.cost);
  const cleanMileage = sanitizeMileage(completion.mileage);
  const cleanNotes = completion.notes.trim().slice(0, 1000);

  const nextDue = calculateNextMaintenanceDueDate(
    cleanDate,
    item.intervalValue,
    item.intervalUnit
  );

  const effectiveMileage =
    cleanMileage ?? (linkedVehicle ? linkedVehicle.mileage : item.lastMileage);
  const nextDueMileage =
    item.mileageInterval !== null && effectiveMileage !== null
      ? effectiveMileage + item.mileageInterval
      : item.nextDueMileage;

  const historyEntry: MaintenanceCompletionEntry = {
    id: generateSafeId('mh'),
    date: cleanDate,
    cost: cleanCost,
    mileage: effectiveMileage ?? null,
    notes: cleanNotes,
  };

  const nextHistory = [historyEntry, ...item.history].slice(0, 100);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'maintenanceItems', item.id), {
      lastDone: cleanDate,
      nextDue,
      cost: cleanCost !== null ? cleanCost : item.cost,
      lastMileage: effectiveMileage ?? item.lastMileage,
      nextDueMileage,
      history: nextHistory,
      updatedAt: serverTimestamp(),
    });

    if (linkedVehicle) {
      const nextVehicleMileage =
        effectiveMileage !== null && effectiveMileage > linkedVehicle.mileage
          ? effectiveMileage
          : linkedVehicle.mileage;
      const serviceEntry: VehicleServiceEntry = {
        id: generateSafeId('vs'),
        date: cleanDate,
        title: item.title,
        mileage: effectiveMileage ?? linkedVehicle.mileage,
        cost: cleanCost,
        vendor: item.vendor,
        notes: cleanNotes,
      };
      batch.update(doc(db, 'vehicles', linkedVehicle.id), {
        mileage: nextVehicleMileage,
        serviceHistory: [serviceEntry, ...linkedVehicle.serviceHistory].slice(0, 100),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { nextDue, nextDueMileage };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `maintenanceItems/${item.id}`);
  }
}

export async function seedStarterMaintenanceItems(
  uid: string,
  areaId: string,
  selected: Array<StarterMaintenanceSpec & { nextDue?: string }>,
  todayYMD: string,
  defaultVehicleId?: string | null
): Promise<void> {
  if (selected.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const spec of selected) {
      const id = generateSafeId('maint');
      const nextDue =
        sanitizeDate(spec.nextDue) ||
        (spec.seasonalMonthDay
          ? getNextSeasonalDate(spec.seasonalMonthDay, todayYMD)
          : addDaysYMD(todayYMD, 14));
      const isVehicle = spec.category === 'vehicle';
      batch.set(doc(db, 'maintenanceItems', id), {
        id,
        ownerId: uid,
        areaId,
        title: spec.title.trim().slice(0, 200),
        category: spec.category,
        intervalValue: Math.max(1, Math.floor(spec.intervalValue)),
        intervalUnit: spec.intervalUnit,
        lastDone: null,
        nextDue,
        notes: spec.notes.trim().slice(0, 4000),
        cost: null,
        vendor: '',
        vehicleId: isVehicle && defaultVehicleId ? defaultVehicleId : null,
        mileageInterval: spec.mileageInterval ?? null,
        lastMileage: null,
        nextDueMileage: null,
        history: [],
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'maintenanceItems');
  }
}

/**
 * Ensures a due maintenance item has an open linked task in the Home area (visible in Today view)
 * with a push reminder configured through the existing reminder system.
 */
export async function ensureDueMaintenanceTask(
  uid: string,
  item: MaintenanceItem,
  dueDateYMD: string,
  existingTasks: Task[],
  existingReminders: ReminderRecord[],
  prefs: NotificationPreferences,
  reasonNote?: string
): Promise<string | null> {
  const existingOpen = existingTasks.find(
    (t) => t.status === 'open' && t.maintenanceItemId === item.id
  );
  if (existingOpen) {
    return existingOpen.id;
  }

  const ruleId = `maint_${item.id.slice(-8)}`;
  const reminderRules = [{ id: ruleId, preset: 'at_time' as const }];
  const title = `Maintenance: ${item.title}`;
  const notes = [reasonNote, item.vendor ? `Vendor: ${item.vendor}` : '', item.notes]
    .filter(Boolean)
    .join('\n');

  const taskId = await createTask(uid, {
    title,
    notes,
    areaId: item.areaId,
    dueDate: dueDateYMD,
    priority: 'medium',
    reminderRules,
    maintenanceItemId: item.id,
  });

  const syntheticTask: Task = {
    id: taskId,
    ownerId: uid,
    title,
    notes,
    areaId: item.areaId,
    parentId: null,
    status: 'open',
    dueDate: dueDateYMD,
    dueTime: null,
    priority: 'medium',
    reminderAt: null,
    reminderRules,
    position: Date.now(),
    recurrence: null,
    seriesId: null,
    maintenanceItemId: item.id,
    createdAt: new Date(),
    updatedAt: new Date(),
    completedAt: null,
  };
  await syncRemindersForTask(uid, syntheticTask, existingReminders, prefs);
  return taskId;
}

// ============================================================================
// 2. Vehicles Collection (/vehicles)
// ============================================================================

export function subscribeToVehicles(
  uid: string,
  onData: (vehicles: Vehicle[]) => void
): () => void {
  const path = 'vehicles';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list: Vehicle[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          name: typeof d.name === 'string' ? d.name : 'Vehicle',
          year: typeof d.year === 'number' ? Math.floor(d.year) : null,
          mileage: Math.max(0, Math.round(Number(d.mileage) || 0)),
          notes: typeof d.notes === 'string' ? d.notes : '',
          serviceHistory: sanitizeVehicleHistory(d.serviceHistory),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createVehicle(
  uid: string,
  input: CreateVehicleInput
): Promise<string> {
  const id = generateSafeId('veh');
  const path = `vehicles/${id}`;
  const cleanYear =
    input.year !== undefined && input.year !== null && Number(input.year) >= 1900 && Number(input.year) <= 2100
      ? Math.floor(Number(input.year))
      : null;

  try {
    await setDoc(doc(db, 'vehicles', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      name: input.name.trim().slice(0, 120) || 'My Vehicle',
      year: cleanYear,
      mileage: Math.max(0, Math.min(2000000, Math.round(Number(input.mileage) || 0))),
      notes: (input.notes ?? '').trim().slice(0, 4000),
      serviceHistory: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVehicle(
  vehicleId: string,
  updates: UpdateVehicleInput
): Promise<void> {
  const path = `vehicles/${vehicleId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) {
    payload.name = updates.name.trim().slice(0, 120) || 'My Vehicle';
  }
  if (updates.year !== undefined) {
    payload.year =
      updates.year !== null && Number(updates.year) >= 1900 && Number(updates.year) <= 2100
        ? Math.floor(Number(updates.year))
        : null;
  }
  if (updates.mileage !== undefined) {
    payload.mileage = Math.max(
      0,
      Math.min(2000000, Math.round(Number(updates.mileage) || 0))
    );
  }
  if (updates.notes !== undefined) {
    payload.notes = updates.notes.trim().slice(0, 4000);
  }
  if (updates.serviceHistory !== undefined) {
    payload.serviceHistory = sanitizeVehicleHistory(updates.serviceHistory);
  }

  try {
    await updateDoc(doc(db, 'vehicles', vehicleId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVehicle(vehicleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'vehicles', vehicleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `vehicles/${vehicleId}`);
  }
}

// ============================================================================
// 3. Home Lists Collection (/homeLists)
// ============================================================================

export function subscribeToHomeLists(
  uid: string,
  onData: (lists: HomeList[]) => void
): () => void {
  const path = 'homeLists';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: HomeList[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: typeof d.title === 'string' ? d.title : 'List',
          kind: (d.kind as HomeList['kind']) || 'custom',
          isRepeating: Boolean(d.isRepeating),
          items: sanitizeHomeListItems(d.items),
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

export async function createHomeList(
  uid: string,
  input: CreateHomeListInput
): Promise<string> {
  const id = generateSafeId('hlist');
  const path = `homeLists/${id}`;
  try {
    await setDoc(doc(db, 'homeLists', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      title: input.title.trim().slice(0, 120) || 'New List',
      kind: input.kind ?? 'custom',
      isRepeating: Boolean(input.isRepeating),
      items: sanitizeHomeListItems(input.items ?? []),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateHomeList(
  listId: string,
  updates: UpdateHomeListInput
): Promise<void> {
  const path = `homeLists/${listId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 120) || 'List';
  }
  if (updates.kind !== undefined) payload.kind = updates.kind;
  if (updates.isRepeating !== undefined) {
    payload.isRepeating = Boolean(updates.isRepeating);
  }
  if (updates.items !== undefined) {
    payload.items = sanitizeHomeListItems(updates.items);
  }
  try {
    await updateDoc(doc(db, 'homeLists', listId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHomeList(listId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'homeLists', listId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `homeLists/${listId}`);
  }
}

// ============================================================================
// 4. Family People Collection (/people — strictly owner-only private)
// ============================================================================

export function subscribeToPeople(
  uid: string,
  onData: (people: Person[]) => void
): () => void {
  const path = 'people';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list: Person[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          name: typeof d.name === 'string' ? d.name : 'Person',
          relationship: typeof d.relationship === 'string' ? d.relationship : '',
          birthday: sanitizeDate(d.birthday),
          birthdayYearKnown: d.birthdayYearKnown !== false,
          anniversary: sanitizeDate(d.anniversary),
          anniversaryYearKnown: d.anniversaryYearKnown !== false,
          contactPhone: typeof d.contactPhone === 'string' ? d.contactPhone : '',
          contactEmail: typeof d.contactEmail === 'string' ? d.contactEmail : '',
          address: typeof d.address === 'string' ? d.address : '',
          notes: typeof d.notes === 'string' ? d.notes : '',
          giftIdeas: sanitizeGiftIdeas(d.giftIdeas),
          contactFrequency: (d.contactFrequency as ContactFrequency) || 'none',
          lastContacted: sanitizeDate(d.lastContacted),
          contactSnoozedUntil: sanitizeDate(d.contactSnoozedUntil),
          contactLog: sanitizeContactLog(d.contactLog),
          remindBirthdayWeekBefore: d.remindBirthdayWeekBefore !== false,
          remindBirthdayOnDay: d.remindBirthdayOnDay !== false,
          remindAnniversaryWeekBefore: d.remindAnniversaryWeekBefore !== false,
          remindAnniversaryOnDay: d.remindAnniversaryOnDay !== false,
          archived: Boolean(d.archived),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createPerson(
  uid: string,
  input: CreatePersonInput
): Promise<string> {
  const id = generateSafeId('person');
  const path = `people/${id}`;
  try {
    await setDoc(doc(db, 'people', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      name: input.name.trim().slice(0, 120) || 'Unnamed',
      relationship: (input.relationship ?? '').trim().slice(0, 80),
      birthday: sanitizeDate(input.birthday),
      birthdayYearKnown: input.birthdayYearKnown !== false,
      anniversary: sanitizeDate(input.anniversary),
      anniversaryYearKnown: input.anniversaryYearKnown !== false,
      contactPhone: (input.contactPhone ?? '').trim().slice(0, 40),
      contactEmail: (input.contactEmail ?? '').trim().slice(0, 254),
      address: (input.address ?? '').trim().slice(0, 400),
      notes: (input.notes ?? '').slice(0, 10000),
      giftIdeas: sanitizeGiftIdeas(input.giftIdeas ?? []),
      contactFrequency: input.contactFrequency ?? 'none',
      lastContacted: sanitizeDate(input.lastContacted),
      contactSnoozedUntil: null,
      contactLog: [],
      remindBirthdayWeekBefore: input.remindBirthdayWeekBefore !== false,
      remindBirthdayOnDay: input.remindBirthdayOnDay !== false,
      remindAnniversaryWeekBefore: input.remindAnniversaryWeekBefore !== false,
      remindAnniversaryOnDay: input.remindAnniversaryOnDay !== false,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePerson(
  personId: string,
  updates: UpdatePersonInput
): Promise<void> {
  const path = `people/${personId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) payload.name = updates.name.trim().slice(0, 120) || 'Unnamed';
  if (updates.relationship !== undefined) {
    payload.relationship = updates.relationship.trim().slice(0, 80);
  }
  if (updates.birthday !== undefined) payload.birthday = sanitizeDate(updates.birthday);
  if (updates.birthdayYearKnown !== undefined) {
    payload.birthdayYearKnown = Boolean(updates.birthdayYearKnown);
  }
  if (updates.anniversary !== undefined) {
    payload.anniversary = sanitizeDate(updates.anniversary);
  }
  if (updates.anniversaryYearKnown !== undefined) {
    payload.anniversaryYearKnown = Boolean(updates.anniversaryYearKnown);
  }
  if (updates.contactPhone !== undefined) {
    payload.contactPhone = updates.contactPhone.trim().slice(0, 40);
  }
  if (updates.contactEmail !== undefined) {
    payload.contactEmail = updates.contactEmail.trim().slice(0, 254);
  }
  if (updates.address !== undefined) {
    payload.address = updates.address.trim().slice(0, 400);
  }
  if (updates.notes !== undefined) payload.notes = updates.notes.slice(0, 10000);
  if (updates.giftIdeas !== undefined) {
    payload.giftIdeas = sanitizeGiftIdeas(updates.giftIdeas);
  }
  if (updates.contactFrequency !== undefined) {
    payload.contactFrequency = updates.contactFrequency;
  }
  if (updates.lastContacted !== undefined) {
    payload.lastContacted = sanitizeDate(updates.lastContacted);
  }
  if (updates.contactSnoozedUntil !== undefined) {
    payload.contactSnoozedUntil = sanitizeDate(updates.contactSnoozedUntil);
  }
  if (updates.contactLog !== undefined) {
    payload.contactLog = sanitizeContactLog(updates.contactLog);
  }
  if (updates.remindBirthdayWeekBefore !== undefined) {
    payload.remindBirthdayWeekBefore = Boolean(updates.remindBirthdayWeekBefore);
  }
  if (updates.remindBirthdayOnDay !== undefined) {
    payload.remindBirthdayOnDay = Boolean(updates.remindBirthdayOnDay);
  }
  if (updates.remindAnniversaryWeekBefore !== undefined) {
    payload.remindAnniversaryWeekBefore = Boolean(updates.remindAnniversaryWeekBefore);
  }
  if (updates.remindAnniversaryOnDay !== undefined) {
    payload.remindAnniversaryOnDay = Boolean(updates.remindAnniversaryOnDay);
  }
  if (updates.archived !== undefined) payload.archived = Boolean(updates.archived);

  try {
    await updateDoc(doc(db, 'people', personId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function logPersonContact(
  person: Person,
  entry: { date: string; method: string; notes: string }
): Promise<void> {
  const cleanDate = sanitizeDate(entry.date) || new Date().toISOString().slice(0, 10);
  const nextEntry: ContactLogEntry = {
    id: generateSafeId('clog'),
    date: cleanDate,
    method: entry.method.trim().slice(0, 40) || 'call',
    notes: entry.notes.trim().slice(0, 1000),
  };
  const nextLog = [nextEntry, ...person.contactLog].slice(0, 100);
  const newestLastContacted =
    !person.lastContacted || cleanDate >= person.lastContacted
      ? cleanDate
      : person.lastContacted;
  await updatePerson(person.id, {
    lastContacted: newestLastContacted,
    contactSnoozedUntil: null,
    contactLog: nextLog,
  });
}

export async function deletePerson(personId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'people', personId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `people/${personId}`);
  }
}

// ============================================================================
// 5. Family Dates Collection (/familyDates)
// ============================================================================

export function subscribeToFamilyDates(
  uid: string,
  onData: (dates: FamilyDateRecord[]) => void
): () => void {
  const path = 'familyDates';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list: FamilyDateRecord[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: typeof d.title === 'string' ? d.title : 'Family Date',
          date: sanitizeDate(d.date) || new Date().toISOString().slice(0, 10),
          yearKnown: d.yearKnown !== false,
          repeatYearly: d.repeatYearly !== false,
          kind: (d.kind as FamilyDateKind) || 'other',
          personId: typeof d.personId === 'string' ? d.personId : null,
          remindWeekBefore: d.remindWeekBefore !== false,
          remindOnDay: d.remindOnDay !== false,
          notes: typeof d.notes === 'string' ? d.notes : '',
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createFamilyDate(
  uid: string,
  input: CreateFamilyDateInput
): Promise<string> {
  const id = generateSafeId('fdate');
  const path = `familyDates/${id}`;
  const cleanDate = sanitizeDate(input.date) || new Date().toISOString().slice(0, 10);
  try {
    await setDoc(doc(db, 'familyDates', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      title: input.title.trim().slice(0, 160) || 'Important Date',
      date: cleanDate,
      yearKnown: input.yearKnown !== false,
      repeatYearly: input.repeatYearly !== false,
      kind: input.kind ?? 'other',
      personId: input.personId ?? null,
      remindWeekBefore: input.remindWeekBefore !== false,
      remindOnDay: input.remindOnDay !== false,
      notes: (input.notes ?? '').trim().slice(0, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFamilyDate(
  dateId: string,
  updates: UpdateFamilyDateInput
): Promise<void> {
  const path = `familyDates/${dateId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 160) || 'Important Date';
  }
  if (updates.date !== undefined) {
    const clean = sanitizeDate(updates.date);
    if (clean) payload.date = clean;
  }
  if (updates.yearKnown !== undefined) payload.yearKnown = Boolean(updates.yearKnown);
  if (updates.repeatYearly !== undefined) {
    payload.repeatYearly = Boolean(updates.repeatYearly);
  }
  if (updates.kind !== undefined) payload.kind = updates.kind;
  if (updates.personId !== undefined) payload.personId = updates.personId ?? null;
  if (updates.remindWeekBefore !== undefined) {
    payload.remindWeekBefore = Boolean(updates.remindWeekBefore);
  }
  if (updates.remindOnDay !== undefined) {
    payload.remindOnDay = Boolean(updates.remindOnDay);
  }
  if (updates.notes !== undefined) payload.notes = updates.notes.trim().slice(0, 2000);

  try {
    await updateDoc(doc(db, 'familyDates', dateId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFamilyDate(dateId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'familyDates', dateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `familyDates/${dateId}`);
  }
}

// ============================================================================
// 6. Family Plans Collection (/familyPlans)
// ============================================================================

export function subscribeToFamilyPlans(
  uid: string,
  onData: (plans: FamilyPlan[]) => void
): () => void {
  const path = 'familyPlans';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: FamilyPlan[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: typeof d.title === 'string' ? d.title : 'Family Plan',
          date: sanitizeDate(d.date) || new Date().toISOString().slice(0, 10),
          endDate: sanitizeDate(d.endDate),
          involvedPeople: Array.isArray(d.involvedPeople)
            ? d.involvedPeople
                .filter((p: unknown): p is string => typeof p === 'string' && p.trim().length > 0)
                .slice(0, 40)
            : [],
          location: typeof d.location === 'string' ? d.location : '',
          notes: typeof d.notes === 'string' ? d.notes : '',
          linkedTaskId: typeof d.linkedTaskId === 'string' ? d.linkedTaskId : null,
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => a.date.localeCompare(b.date));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createFamilyPlan(
  uid: string,
  input: CreateFamilyPlanInput
): Promise<string> {
  const id = generateSafeId('fplan');
  const path = `familyPlans/${id}`;
  const cleanDate = sanitizeDate(input.date) || new Date().toISOString().slice(0, 10);
  const cleanTitle = input.title.trim().slice(0, 200) || 'Family Plan';

  // Create a linked parent task in the Family area so the plan's checklist uses existing subtasks
  let linkedTaskId = input.linkedTaskId ?? null;
  if (!linkedTaskId) {
    linkedTaskId = await createTask(uid, {
      title: `Plan: ${cleanTitle}`,
      notes: input.notes ?? '',
      areaId: input.areaId,
      dueDate: cleanDate,
      familyPlanId: id,
    });
  }

  try {
    await setDoc(doc(db, 'familyPlans', id), {
      id,
      ownerId: uid,
      areaId: input.areaId,
      title: cleanTitle,
      date: cleanDate,
      endDate: sanitizeDate(input.endDate),
      involvedPeople: (input.involvedPeople ?? [])
        .map((p) => p.trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 40),
      location: (input.location ?? '').trim().slice(0, 240),
      notes: (input.notes ?? '').slice(0, 5000),
      linkedTaskId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFamilyPlan(
  planId: string,
  updates: UpdateFamilyPlanInput
): Promise<void> {
  const path = `familyPlans/${planId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, 200) || 'Family Plan';
  }
  if (updates.date !== undefined) {
    const clean = sanitizeDate(updates.date);
    if (clean) payload.date = clean;
  }
  if (updates.endDate !== undefined) payload.endDate = sanitizeDate(updates.endDate);
  if (updates.involvedPeople !== undefined) {
    payload.involvedPeople = updates.involvedPeople
      .map((p) => p.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 40);
  }
  if (updates.location !== undefined) {
    payload.location = updates.location.trim().slice(0, 240);
  }
  if (updates.notes !== undefined) payload.notes = updates.notes.slice(0, 5000);
  if (updates.linkedTaskId !== undefined) {
    payload.linkedTaskId = updates.linkedTaskId ?? null;
  }

  try {
    await updateDoc(doc(db, 'familyPlans', planId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFamilyPlan(planId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'familyPlans', planId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `familyPlans/${planId}`);
  }
}

// ============================================================================
// Family Quick Helpers (Reach-out tasks, Gift/Card tasks, Weekly Check-in)
// ============================================================================

export async function createReachOutTask(
  uid: string,
  areaId: string,
  person: Person,
  todayYMD: string
): Promise<string> {
  return createTask(uid, {
    title: `Reach out to ${person.name}`,
    notes: person.relationship
      ? `Check in with ${person.name} (${person.relationship}).`
      : `Check in with ${person.name}.`,
    areaId,
    dueDate: todayYMD,
    priority: 'low',
    personId: person.id,
  });
}

export async function createGiftOrCardTask(
  uid: string,
  areaId: string,
  options: {
    title: string;
    occurrenceDate: string;
    todayYMD: string;
    personId?: string | null;
    familyDateId?: string | null;
  }
): Promise<string> {
  const weekBefore = addDaysYMD(options.occurrenceDate, -7);
  const dueDate = weekBefore >= options.todayYMD ? weekBefore : options.todayYMD;
  return createTask(uid, {
    title: `Plan gift or card: ${options.title}`,
    notes: `Upcoming date: ${options.occurrenceDate}`,
    areaId,
    dueDate,
    priority: 'medium',
    personId: options.personId ?? null,
    familyDateId: options.familyDateId ?? null,
  });
}

export async function createWeeklyFamilyCheckInTemplate(
  uid: string,
  areaId: string,
  todayYMD: string
): Promise<string> {
  // Schedule for the upcoming Sunday (or today if Sunday)
  const [y, m, d] = todayYMD.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dayOfWeek = dt.getDay(); // 0 = Sun
  const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
  const dueDate = addDaysYMD(todayYMD, daysUntilSunday);

  const parentTaskId = await createTask(uid, {
    title: 'Weekly family check-in',
    notes:
      'Short family huddle agenda:\n1. This week’s schedule & logistics\n2. Household needs & meals\n3. Wins & things to celebrate',
    areaId,
    dueDate,
    dueTime: '18:00',
    priority: 'medium',
    recurrence: {
      frequency: 'weekly',
      interval: 1,
      daysOfWeek: [0], // Sunday
      dayOfMonth: null,
      nthWeekday: null,
      endType: 'never',
      endDate: null,
      endCount: null,
      basis: 'fixed',
    },
  });

  // Add the starter agenda items as subtasks
  for (let i = 0; i < WEEKLY_FAMILY_CHECKIN_SUBTASKS.length; i++) {
    await createTask(uid, {
      title: WEEKLY_FAMILY_CHECKIN_SUBTASKS[i],
      areaId,
      parentId: parentTaskId,
      position: (i + 1) * 1000,
    });
  }

  return parentTaskId;
}
