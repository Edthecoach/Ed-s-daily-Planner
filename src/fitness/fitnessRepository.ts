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
  deleteTaskWithSubtasks,
  generateSafeId,
  updateTaskDetails,
  VALIDATION_LIMITS,
} from '../services/plannerRepository';
import { Task } from '../types/planner';
import { toLocalDateString } from '../utils/recurrence';
import { addDaysYMD, getWeekdayYMD } from './fitnessStats';
import {
  BodyMeasurement,
  createDefaultWeeklyPlanDays,
  CreateMeasurementInput,
  CreateWorkoutInput,
  CreateWorkoutTemplateInput,
  FitnessDayPlan,
  FitnessDistanceUnit,
  FitnessWaistUnit,
  FitnessWeeklyPlan,
  FitnessWeightUnit,
  UpdateWorkoutInput,
  UpdateWorkoutTemplateInput,
  Workout,
  WorkoutExercise,
  WorkoutFeeling,
  WorkoutIntensity,
  WorkoutSet,
  WorkoutTemplate,
  WorkoutType,
  WORKOUT_TYPE_META,
} from './types';

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

const VALID_WORKOUT_TYPES: WorkoutType[] = [
  'strength',
  'run',
  'walk',
  'bike',
  'swim',
  'mobility',
  'sports',
  'other',
];

function sanitizeWorkoutType(val: unknown): WorkoutType {
  return VALID_WORKOUT_TYPES.includes(val as WorkoutType)
    ? (val as WorkoutType)
    : 'other';
}

function sanitizeIntensity(val: unknown): WorkoutIntensity {
  return val === 'easy' || val === 'hard' ? val : 'moderate';
}

function sanitizeFeeling(val: unknown): WorkoutFeeling {
  const n = Math.round(Number(val));
  if (n >= 1 && n <= 5) return n as WorkoutFeeling;
  return 3;
}

function sanitizeDistanceUnit(val: unknown): FitnessDistanceUnit {
  return val === 'km' ? 'km' : 'mi';
}

function sanitizeWeightUnit(val: unknown): FitnessWeightUnit {
  return val === 'kg' ? 'kg' : 'lb';
}

function sanitizeWaistUnit(val: unknown): FitnessWaistUnit {
  return val === 'cm' ? 'cm' : 'in';
}

function sanitizeDateYMD(val: unknown): string {
  if (typeof val === 'string' && VALIDATION_LIMITS.DATE_PATTERN.test(val.trim())) {
    return val.trim();
  }
  return toLocalDateString(new Date());
}

function sanitizeOptionalNumber(
  val: unknown,
  min: number,
  max: number,
  decimals = 2
): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
}

export function sanitizeExercises(raw: unknown): WorkoutExercise[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 40)
    .map((item, idx) => {
      const name = typeof item.name === 'string' ? item.name.trim().slice(0, 100) : '';
      const rawSets = Array.isArray(item.sets) ? item.sets : [];
      const sets: WorkoutSet[] = rawSets
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .slice(0, 30)
        .map((s, sIdx) => ({
          id:
            typeof s.id === 'string' && s.id.trim()
              ? s.id.trim().slice(0, 64)
              : `set_${idx}_${sIdx}`,
          reps: Math.min(1000, Math.max(0, Math.floor(Number(s.reps) || 0))),
          weight: Math.round(Math.min(5000, Math.max(0, Number(s.weight) || 0)) * 10) / 10,
          note: typeof s.note === 'string' ? s.note.trim().slice(0, 120) : '',
        }));

      return {
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim().slice(0, 64)
            : `ex_${idx}`,
        name,
        sets,
      };
    })
    .filter((ex) => ex.name.length > 0);
}

function sanitizeDayPlans(raw: unknown, defaultUnit: FitnessDistanceUnit = 'mi'): FitnessDayPlan[] {
  const defaults = createDefaultWeeklyPlanDays(defaultUnit);
  if (!Array.isArray(raw)) return defaults;

  const byDay = new Map<number, FitnessDayPlan>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const dayOfWeek = Math.floor(Number(obj.dayOfWeek));
    if (dayOfWeek < 0 || dayOfWeek > 6) continue;
    const workoutType = sanitizeWorkoutType(obj.workoutType);
    byDay.set(dayOfWeek, {
      dayOfWeek,
      mode: obj.mode === 'workout' ? 'workout' : 'rest',
      templateId:
        typeof obj.templateId === 'string' && obj.templateId.trim()
          ? obj.templateId.trim().slice(0, 128)
          : null,
      workoutType,
      title:
        typeof obj.title === 'string'
          ? obj.title.trim().slice(0, 200)
          : WORKOUT_TYPE_META[workoutType].label,
      duration: Math.min(1440, Math.max(5, Math.round(Number(obj.duration) || 30))),
      intensity: sanitizeIntensity(obj.intensity),
      distance: sanitizeOptionalNumber(obj.distance, 0, 1000, 2),
      distanceUnit: sanitizeDistanceUnit(obj.distanceUnit),
      linkedTaskSeriesId:
        typeof obj.linkedTaskSeriesId === 'string' && obj.linkedTaskSeriesId.trim()
          ? obj.linkedTaskSeriesId.trim().slice(0, 128)
          : null,
    });
  }

  return defaults.map((def) => byDay.get(def.dayOfWeek) || def);
}

// ============================================================================
// Workouts Collection
// ============================================================================

export function subscribeToWorkouts(
  uid: string,
  onData: (workouts: Workout[]) => void
): () => void {
  const path = 'workouts';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Workout[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          date: sanitizeDateYMD(d.date),
          type: sanitizeWorkoutType(d.type),
          title: typeof d.title === 'string' ? d.title : 'Workout',
          duration: Math.max(1, Math.round(Number(d.duration) || 30)),
          intensity: sanitizeIntensity(d.intensity),
          feeling: sanitizeFeeling(d.feeling),
          distance: typeof d.distance === 'number' ? d.distance : null,
          distanceUnit: sanitizeDistanceUnit(d.distanceUnit),
          calories: typeof d.calories === 'number' ? d.calories : null,
          avgHeartRate: typeof d.avgHeartRate === 'number' ? d.avgHeartRate : null,
          exercises: sanitizeExercises(d.exercises),
          notes: typeof d.notes === 'string' ? d.notes : '',
          templateId: typeof d.templateId === 'string' ? d.templateId : null,
          plannedTaskId: typeof d.plannedTaskId === 'string' ? d.plannedTaskId : null,
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => {
        const dateDiff = b.date.localeCompare(a.date);
        if (dateDiff !== 0) return dateDiff;
        return (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0);
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createWorkout(
  uid: string,
  input: CreateWorkoutInput
): Promise<string> {
  const workoutId = generateSafeId('wrk');
  const path = `workouts/${workoutId}`;
  const type = sanitizeWorkoutType(input.type);
  const cleanTitle =
    (input.title || '').trim().slice(0, 200) || WORKOUT_TYPE_META[type].label;

  try {
    await setDoc(doc(db, 'workouts', workoutId), {
      id: workoutId,
      ownerId: uid,
      areaId: input.areaId,
      date: sanitizeDateYMD(input.date),
      type,
      title: cleanTitle,
      duration: Math.min(1440, Math.max(1, Math.round(Number(input.duration) || 30))),
      intensity: sanitizeIntensity(input.intensity),
      feeling: sanitizeFeeling(input.feeling),
      distance: sanitizeOptionalNumber(input.distance, 0, 1000, 2),
      distanceUnit: sanitizeDistanceUnit(input.distanceUnit),
      calories: sanitizeOptionalNumber(input.calories, 0, 20000, 0),
      avgHeartRate: sanitizeOptionalNumber(input.avgHeartRate, 25, 250, 0),
      exercises: sanitizeExercises(input.exercises),
      notes: (input.notes || '').slice(0, 5000),
      templateId: input.templateId ?? null,
      plannedTaskId: input.plannedTaskId ?? null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return workoutId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWorkout(
  workoutId: string,
  input: UpdateWorkoutInput
): Promise<void> {
  const path = `workouts/${workoutId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (input.date !== undefined) payload.date = sanitizeDateYMD(input.date);
  if (input.type !== undefined) payload.type = sanitizeWorkoutType(input.type);
  if (input.title !== undefined) {
    payload.title = input.title.trim().slice(0, 200) || 'Workout';
  }
  if (input.duration !== undefined) {
    payload.duration = Math.min(1440, Math.max(1, Math.round(Number(input.duration) || 30)));
  }
  if (input.intensity !== undefined) {
    payload.intensity = sanitizeIntensity(input.intensity);
  }
  if (input.feeling !== undefined) {
    payload.feeling = sanitizeFeeling(input.feeling);
  }
  if (input.distance !== undefined) {
    payload.distance = sanitizeOptionalNumber(input.distance, 0, 1000, 2);
  }
  if (input.distanceUnit !== undefined) {
    payload.distanceUnit = sanitizeDistanceUnit(input.distanceUnit);
  }
  if (input.calories !== undefined) {
    payload.calories = sanitizeOptionalNumber(input.calories, 0, 20000, 0);
  }
  if (input.avgHeartRate !== undefined) {
    payload.avgHeartRate = sanitizeOptionalNumber(input.avgHeartRate, 25, 250, 0);
  }
  if (input.exercises !== undefined) {
    payload.exercises = sanitizeExercises(input.exercises);
  }
  if (input.notes !== undefined) {
    payload.notes = input.notes.slice(0, 5000);
  }

  try {
    await updateDoc(doc(db, 'workouts', workoutId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWorkout(workoutId: string): Promise<void> {
  const path = `workouts/${workoutId}`;
  try {
    await deleteDoc(doc(db, 'workouts', workoutId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Workout Templates Collection
// ============================================================================

export function subscribeToWorkoutTemplates(
  uid: string,
  onData: (templates: WorkoutTemplate[]) => void
): () => void {
  const path = 'workoutTemplates';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: WorkoutTemplate[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          title: typeof d.title === 'string' ? d.title : 'Template',
          type: sanitizeWorkoutType(d.type),
          duration: Math.max(1, Math.round(Number(d.duration) || 30)),
          intensity: sanitizeIntensity(d.intensity),
          distance: typeof d.distance === 'number' ? d.distance : null,
          distanceUnit: sanitizeDistanceUnit(d.distanceUnit),
          exercises: sanitizeExercises(d.exercises),
          notes: typeof d.notes === 'string' ? d.notes : '',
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

export async function createWorkoutTemplate(
  uid: string,
  input: CreateWorkoutTemplateInput
): Promise<string> {
  const templateId = generateSafeId('wtpl');
  const path = `workoutTemplates/${templateId}`;
  const type = sanitizeWorkoutType(input.type);
  const cleanTitle = (input.title || '').trim().slice(0, 200);
  if (!cleanTitle) throw new Error('Template title is required.');

  try {
    await setDoc(doc(db, 'workoutTemplates', templateId), {
      id: templateId,
      ownerId: uid,
      areaId: input.areaId,
      title: cleanTitle,
      type,
      duration: Math.min(1440, Math.max(1, Math.round(Number(input.duration) || 30))),
      intensity: sanitizeIntensity(input.intensity),
      distance: sanitizeOptionalNumber(input.distance, 0, 1000, 2),
      distanceUnit: sanitizeDistanceUnit(input.distanceUnit),
      exercises: sanitizeExercises(input.exercises),
      notes: (input.notes || '').slice(0, 5000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return templateId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWorkoutTemplate(
  templateId: string,
  input: UpdateWorkoutTemplateInput
): Promise<void> {
  const path = `workoutTemplates/${templateId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (input.title !== undefined) {
    payload.title = input.title.trim().slice(0, 200) || 'Template';
  }
  if (input.type !== undefined) payload.type = sanitizeWorkoutType(input.type);
  if (input.duration !== undefined) {
    payload.duration = Math.min(1440, Math.max(1, Math.round(Number(input.duration) || 30)));
  }
  if (input.intensity !== undefined) {
    payload.intensity = sanitizeIntensity(input.intensity);
  }
  if (input.distance !== undefined) {
    payload.distance = sanitizeOptionalNumber(input.distance, 0, 1000, 2);
  }
  if (input.distanceUnit !== undefined) {
    payload.distanceUnit = sanitizeDistanceUnit(input.distanceUnit);
  }
  if (input.exercises !== undefined) {
    payload.exercises = sanitizeExercises(input.exercises);
  }
  if (input.notes !== undefined) {
    payload.notes = input.notes.slice(0, 5000);
  }

  try {
    await updateDoc(doc(db, 'workoutTemplates', templateId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWorkoutTemplate(templateId: string): Promise<void> {
  const path = `workoutTemplates/${templateId}`;
  try {
    await deleteDoc(doc(db, 'workoutTemplates', templateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Private Body Measurements Collection
// ============================================================================

export function subscribeToMeasurements(
  uid: string,
  onData: (measurements: BodyMeasurement[]) => void
): () => void {
  const path = 'measurements';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(400));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: BodyMeasurement[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          date: sanitizeDateYMD(d.date),
          weight: typeof d.weight === 'number' ? d.weight : null,
          weightUnit: sanitizeWeightUnit(d.weightUnit),
          waist: typeof d.waist === 'number' ? d.waist : null,
          waistUnit: sanitizeWaistUnit(d.waistUnit),
          bpSystolic: typeof d.bpSystolic === 'number' ? d.bpSystolic : null,
          bpDiastolic: typeof d.bpDiastolic === 'number' ? d.bpDiastolic : null,
          restingHeartRate:
            typeof d.restingHeartRate === 'number' ? d.restingHeartRate : null,
          notes: typeof d.notes === 'string' ? d.notes : '',
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      list.sort((a, b) => {
        const dateDiff = b.date.localeCompare(a.date);
        if (dateDiff !== 0) return dateDiff;
        return (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0);
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createMeasurement(
  uid: string,
  input: CreateMeasurementInput
): Promise<string> {
  const measurementId = generateSafeId('meas');
  const path = `measurements/${measurementId}`;

  try {
    await setDoc(doc(db, 'measurements', measurementId), {
      id: measurementId,
      ownerId: uid,
      areaId: input.areaId,
      date: sanitizeDateYMD(input.date),
      weight: sanitizeOptionalNumber(input.weight, 1, 1500, 1),
      weightUnit: sanitizeWeightUnit(input.weightUnit),
      waist: sanitizeOptionalNumber(input.waist, 1, 300, 1),
      waistUnit: sanitizeWaistUnit(input.waistUnit),
      bpSystolic: sanitizeOptionalNumber(input.bpSystolic, 40, 300, 0),
      bpDiastolic: sanitizeOptionalNumber(input.bpDiastolic, 20, 200, 0),
      restingHeartRate: sanitizeOptionalNumber(input.restingHeartRate, 25, 240, 0),
      notes: (input.notes || '').slice(0, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return measurementId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMeasurement(measurementId: string): Promise<void> {
  const path = `measurements/${measurementId}`;
  try {
    await deleteDoc(doc(db, 'measurements', measurementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Weekly Workout Plans Collection & Recurring Task Sync
// ============================================================================

export function subscribeToFitnessPlans(
  uid: string,
  onData: (plans: FitnessWeeklyPlan[]) => void
): () => void {
  const path = 'fitnessPlans';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(20));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: FitnessWeeklyPlan[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          areaId: d.areaId,
          days: sanitizeDayPlans(d.days),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveFitnessWeeklyPlan(
  uid: string,
  areaId: string,
  days: FitnessDayPlan[],
  existingPlanId?: string | null
): Promise<string> {
  const safeDays = sanitizeDayPlans(days);
  if (existingPlanId) {
    const path = `fitnessPlans/${existingPlanId}`;
    try {
      await updateDoc(doc(db, 'fitnessPlans', existingPlanId), {
        days: safeDays,
        updatedAt: serverTimestamp(),
      });
      return existingPlanId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const planId = generateSafeId('fplan');
  const path = `fitnessPlans/${planId}`;
  try {
    await setDoc(doc(db, 'fitnessPlans', planId), {
      id: planId,
      ownerId: uid,
      areaId,
      days: safeDays,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return planId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function getNextDateForWeekday(todayYMD: string, targetDayOfWeek: number): string {
  const todayWd = getWeekdayYMD(todayYMD);
  const delta = (targetDayOfWeek - todayWd + 7) % 7;
  return addDaysYMD(todayYMD, delta);
}

/**
 * Syncs the weekly schedule into recurring Fitness area tasks (using the existing recurrence engine).
 * - For each workout day: updates the existing open recurring plan task for that weekday or creates a new weekly recurring task.
 * - For each rest day: removes any open recurring plan task tied to that weekday so rest days stay clear.
 */
export async function syncFitnessPlanToTasks(
  uid: string,
  areaId: string,
  days: FitnessDayPlan[],
  existingAreaTasks: Task[],
  allTasks: Task[],
  todayYMD: string
): Promise<{ created: number; updated: number; removed: number }> {
  let created = 0;
  let updated = 0;
  let removed = 0;

  const openPlanTasks = existingAreaTasks.filter(
    (t) =>
      t.status === 'open' &&
      t.parentId === null &&
      typeof t.fitnessPlanDay === 'number' &&
      t.fitnessPlanDay >= 0 &&
      t.fitnessPlanDay <= 6
  );

  for (const dayPlan of days) {
    const existingForDay = openPlanTasks.find(
      (t) => t.fitnessPlanDay === dayPlan.dayOfWeek
    );

    if (dayPlan.mode === 'rest') {
      if (existingForDay) {
        await deleteTaskWithSubtasks(existingForDay.id, allTasks, 'this_and_future');
        removed += 1;
      }
      continue;
    }

    const label =
      dayPlan.title.trim() || WORKOUT_TYPE_META[dayPlan.workoutType].label;
    const dueDate = getNextDateForWeekday(todayYMD, dayPlan.dayOfWeek);
    const recurrence = {
      frequency: 'weekly' as const,
      interval: 1,
      daysOfWeek: [dayPlan.dayOfWeek],
      dayOfMonth: null,
      nthWeekday: null,
      endType: 'never' as const,
      endDate: null,
      endCount: null,
      basis: 'fixed' as const,
    };

    if (existingForDay) {
      await updateTaskDetails(
        existingForDay,
        {
          title: label,
          notes: existingForDay.notes,
          areaId,
          status: 'open',
          dueDate: existingForDay.dueDate || dueDate,
          dueTime: existingForDay.dueTime,
          priority: existingForDay.priority,
          reminderAt: existingForDay.reminderAt,
          reminderRules: existingForDay.reminderRules,
          position: existingForDay.position,
          recurrence,
          seriesId: existingForDay.seriesId,
          workoutTemplateId: dayPlan.templateId,
          fitnessWorkoutType: dayPlan.workoutType,
          fitnessDurationMinutes: dayPlan.duration,
          fitnessPlanDay: dayPlan.dayOfWeek,
        },
        allTasks,
        'this_and_future'
      );
      updated += 1;
    } else {
      await createTask(uid, {
        title: label,
        notes: `Planned ${WORKOUT_TYPE_META[dayPlan.workoutType].label.toLowerCase()} workout (${dayPlan.duration} min)`,
        areaId,
        dueDate,
        priority: 'none',
        recurrence,
        workoutTemplateId: dayPlan.templateId,
        fitnessWorkoutType: dayPlan.workoutType,
        fitnessDurationMinutes: dayPlan.duration,
        fitnessPlanDay: dayPlan.dayOfWeek,
      });
      created += 1;
    }
  }

  return { created, updated, removed };
}

/**
 * Seeds starter workout templates in a single batch if the user clicks "Add starter templates".
 */
export async function seedStarterWorkoutTemplates(
  uid: string,
  areaId: string,
  templates: Array<Omit<CreateWorkoutTemplateInput, 'areaId'>>
): Promise<void> {
  const batch = writeBatch(db);
  for (const tpl of templates) {
    const id = generateSafeId('wtpl');
    batch.set(doc(db, 'workoutTemplates', id), {
      id,
      ownerId: uid,
      areaId,
      title: tpl.title.slice(0, 200),
      type: sanitizeWorkoutType(tpl.type),
      duration: Math.min(1440, Math.max(1, Math.round(tpl.duration || 30))),
      intensity: sanitizeIntensity(tpl.intensity),
      distance: sanitizeOptionalNumber(tpl.distance, 0, 1000, 2),
      distanceUnit: sanitizeDistanceUnit(tpl.distanceUnit),
      exercises: sanitizeExercises(tpl.exercises),
      notes: (tpl.notes || '').slice(0, 5000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'workoutTemplates');
  }
}
