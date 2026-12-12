import {
  APP_NAME,
  APP_VERSION,
  BACKUP_SCHEMA_VERSION,
} from '../constants/appVersion';
import { Area, Task, UserSettings } from '../types/planner';
import { Project, WordLog } from '../projects/types';
import { FitnessDistanceUnit, FitnessWeightUnit, Workout } from '../fitness/types';

export const BACKUP_COLLECTION_KEYS = [
  'areas',
  'tasks',
  'weeklyReviews',
  'projects',
  'wordLogs',
  'studyLogs',
  'writingIdeas',
  'clients',
  'sessions',
  'workouts',
  'workoutTemplates',
  'measurements',
  'fitnessPlans',
  'maintenanceItems',
  'vehicles',
  'homeLists',
  'people',
  'familyDates',
  'familyPlans',
  'preparations',
  'churchSeries',
  'prayerRequests',
  'serviceRoles',
  'churchRecurringEvents',
  'churchMeetings',
  'devotionLogs',
  'devotionPlans',
] as const;

export type BackupCollectionKey = (typeof BACKUP_COLLECTION_KEYS)[number];

export const BACKUP_COLLECTION_LABELS: Record<BackupCollectionKey, string> = {
  areas: 'Areas',
  tasks: 'Tasks & Subtasks',
  weeklyReviews: 'Weekly Reviews',
  projects: 'Projects',
  wordLogs: 'Word-Count Logs',
  studyLogs: 'Study Logs',
  writingIdeas: 'Writing Ideas & Notes',
  clients: 'Coaching Clients',
  sessions: 'Coaching Sessions',
  workouts: 'Workouts',
  workoutTemplates: 'Workout Templates',
  measurements: 'Body Measurements',
  fitnessPlans: 'Fitness Weekly Plans',
  maintenanceItems: 'Home Maintenance',
  vehicles: 'Vehicles',
  homeLists: 'Home Lists',
  people: 'Family People',
  familyDates: 'Family Dates',
  familyPlans: 'Family Plans',
  preparations: 'Sermon & Lesson Prep',
  churchSeries: 'Teaching Series',
  prayerRequests: 'Prayer Requests',
  serviceRoles: 'Serving Roles',
  churchRecurringEvents: 'Church Recurring Events',
  churchMeetings: 'Church Meetings',
  devotionLogs: 'Devotion Logs',
  devotionPlans: 'Devotion Reading Plans',
};

export interface BackupGenericDoc {
  id: string;
  updatedAt?: string | null;
  createdAt?: string | null;
  [key: string]: unknown;
}

export interface CadenceBackupFile {
  appName: string;
  appVersion: string;
  schemaVersion: number;
  exportedAt: string;
  excludedSensitiveFields: string[];
  userPreferences: Record<string, unknown>;
  collections: Record<BackupCollectionKey, BackupGenericDoc[]>;
}

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  meta: {
    appVersion: string;
    schemaVersion: number;
    exportedAt: string;
  } | null;
  counts: Partial<Record<BackupCollectionKey, number>>;
  totalItems: number;
  normalized: CadenceBackupFile | null;
}

export interface MergePlanCollection {
  toCreate: BackupGenericDoc[];
  toUpdate: BackupGenericDoc[];
  skippedOlder: number;
}

export interface MergePlanResult {
  byCollection: Record<BackupCollectionKey, MergePlanCollection>;
  totalCreate: number;
  totalUpdate: number;
  totalSkippedOlder: number;
}

const SENSITIVE_SETTINGS_KEYS = new Set([
  'uid',
  'deviceTokens',
  'coachingPinHash',
  'createdAt',
  'updatedAt',
]);

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

function serializeValue(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  if (Array.isArray(val)) return val.map(serializeValue);
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.toDate === 'function') {
      try {
        const d = (obj.toDate as () => Date)();
        if (d instanceof Date && !Number.isNaN(d.getTime())) {
          return d.toISOString();
        }
      } catch {
        return null;
      }
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        out[k] = serializeValue(v);
      }
    }
    return out;
  }
  return val;
}

/**
 * Builds a complete portable JSON backup payload, explicitly stripping device push tokens,
 * PIN hashes, Google OAuth credentials, and calendar sync tokens.
 */
export function buildFullBackupPayload(
  collections: Partial<Record<BackupCollectionKey, unknown[]>>,
  userSettings: Partial<UserSettings> | null,
  exportedAtIso: string = new Date().toISOString()
): CadenceBackupFile {
  const safePrefs: Record<string, unknown> = {};
  if (userSettings) {
    for (const [k, v] of Object.entries(userSettings)) {
      if (SENSITIVE_SETTINGS_KEYS.has(k)) continue;
      if (k.toLowerCase().includes('token') || k.toLowerCase().includes('secret')) {
        continue;
      }
      safePrefs[k] = serializeValue(v);
    }
  }

  const normalizedCollections = {} as Record<BackupCollectionKey, BackupGenericDoc[]>;
  for (const key of BACKUP_COLLECTION_KEYS) {
    const rawList = Array.isArray(collections[key]) ? collections[key]! : [];
    normalizedCollections[key] = rawList.map((item) => {
      const serialized = serializeValue(item) as Record<string, unknown>;
      // Strip ownerId so backups are cleanly re-bound to the importing account
      const copy: Record<string, unknown> = {};
      for (const [field, val] of Object.entries(serialized)) {
        if (field === 'ownerId') continue;
        copy[field] = val;
      }
      return copy as BackupGenericDoc;
    });
  }

  return {
    appName: APP_NAME,
    appVersion: APP_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: exportedAtIso,
    excludedSensitiveFields: [
      'Google Calendar OAuth tokens',
      'FCM push deviceTokens',
      'PIN lock hashes (coachingPinHash)',
      'Calendar syncTokens',
    ],
    userPreferences: safePrefs,
    collections: normalizedCollections,
  };
}

/**
 * Validates an uploaded JSON backup string before any Firestore writes occur.
 */
export function validateBackupFile(rawText: string): BackupValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!rawText || typeof rawText !== 'string') {
    return {
      valid: false,
      errors: ['Backup file is empty.'],
      warnings,
      meta: null,
      counts: {},
      totalItems: 0,
      normalized: null,
    };
  }

  if (rawText.length > 25 * 1024 * 1024) {
    return {
      valid: false,
      errors: ['Backup file exceeds the 25 MB safety limit.'],
      warnings,
      meta: null,
      counts: {},
      totalItems: 0,
      normalized: null,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: false,
      errors: ['Invalid JSON format. Please choose a Cadence JSON backup file.'],
      warnings,
      meta: null,
      counts: {},
      totalItems: 0,
      normalized: null,
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      errors: ['Backup root must be a JSON object.'],
      warnings,
      meta: null,
      counts: {},
      totalItems: 0,
      normalized: null,
    };
  }

  const root = parsed as Record<string, unknown>;
  const schemaVersion = Number(root.schemaVersion);
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) {
    errors.push('Missing or invalid backup schemaVersion.');
  } else if (schemaVersion > BACKUP_SCHEMA_VERSION) {
    errors.push(
      `This backup was created with a newer schema (v${schemaVersion}). Update the app before importing.`
    );
  }

  const appVersion =
    typeof root.appVersion === 'string' && root.appVersion.trim()
      ? root.appVersion.trim()
      : 'unknown';

  const exportedAt =
    typeof root.exportedAt === 'string' && !Number.isNaN(Date.parse(root.exportedAt))
      ? root.exportedAt
      : '';
  if (!exportedAt) {
    errors.push('Missing or invalid exportedAt timestamp.');
  }

  if (
    !root.collections ||
    typeof root.collections !== 'object' ||
    Array.isArray(root.collections)
  ) {
    errors.push('Backup is missing the "collections" object.');
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      warnings,
      meta: null,
      counts: {},
      totalItems: 0,
      normalized: null,
    };
  }

  const rawCollections = root.collections as Record<string, unknown>;
  const normalizedCollections = {} as Record<BackupCollectionKey, BackupGenericDoc[]>;
  const counts: Partial<Record<BackupCollectionKey, number>> = {};
  let totalItems = 0;

  for (const key of BACKUP_COLLECTION_KEYS) {
    const rawList = rawCollections[key];
    if (rawList === undefined) {
      normalizedCollections[key] = [];
      counts[key] = 0;
      continue;
    }
    if (!Array.isArray(rawList)) {
      errors.push(`Collection "${key}" must be an array.`);
      continue;
    }

    const validDocs: BackupGenericDoc[] = [];
    const seenIds = new Set<string>();

    for (let idx = 0; idx < rawList.length; idx++) {
      const item = rawList[idx];
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        errors.push(`Collection "${key}" contains a non-object item at index ${idx}.`);
        break;
      }
      const record = item as Record<string, unknown>;
      const id = record.id;
      if (typeof id !== 'string' || !SAFE_ID_PATTERN.test(id)) {
        errors.push(`Collection "${key}" has an item with an invalid id at index ${idx}.`);
        break;
      }
      if (seenIds.has(id)) {
        warnings.push(`Duplicate id "${id}" in "${key}" — keeping first entry.`);
        continue;
      }
      seenIds.add(id);
      validDocs.push(record as BackupGenericDoc);
    }

    normalizedCollections[key] = validDocs;
    counts[key] = validDocs.length;
    totalItems += validDocs.length;
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      warnings,
      meta: { appVersion, schemaVersion, exportedAt },
      counts,
      totalItems,
      normalized: null,
    };
  }

  const safePrefs: Record<string, unknown> = {};
  if (
    root.userPreferences &&
    typeof root.userPreferences === 'object' &&
    !Array.isArray(root.userPreferences)
  ) {
    for (const [k, v] of Object.entries(
      root.userPreferences as Record<string, unknown>
    )) {
      if (SENSITIVE_SETTINGS_KEYS.has(k)) continue;
      if (k.toLowerCase().includes('token') || k.toLowerCase().includes('secret')) {
        continue;
      }
      safePrefs[k] = v;
    }
  }

  return {
    valid: true,
    errors: [],
    warnings,
    meta: { appVersion, schemaVersion, exportedAt },
    counts,
    totalItems,
    normalized: {
      appName: typeof root.appName === 'string' ? root.appName : APP_NAME,
      appVersion,
      schemaVersion,
      exportedAt,
      excludedSensitiveFields: [],
      userPreferences: safePrefs,
      collections: normalizedCollections,
    },
  };
}

function getTimestampMillis(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object' && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  return 0;
}

/**
 * Plans a safe Merge import that never overwrites a local item whose updatedAt
 * is newer than or equal to the backup item's updatedAt.
 */
export function planMergeImport(
  existingByCollection: Partial<Record<BackupCollectionKey, { id: string; updatedAt?: unknown }[]>>,
  incomingByCollection: Record<BackupCollectionKey, BackupGenericDoc[]>
): MergePlanResult {
  const byCollection = {} as Record<BackupCollectionKey, MergePlanCollection>;
  let totalCreate = 0;
  let totalUpdate = 0;
  let totalSkippedOlder = 0;

  for (const key of BACKUP_COLLECTION_KEYS) {
    const existingList = existingByCollection[key] ?? [];
    const existingMap = new Map<string, number>();
    for (const doc of existingList) {
      existingMap.set(doc.id, getTimestampMillis(doc.updatedAt));
    }

    const toCreate: BackupGenericDoc[] = [];
    const toUpdate: BackupGenericDoc[] = [];
    let skippedOlder = 0;

    for (const incoming of incomingByCollection[key] ?? []) {
      if (!existingMap.has(incoming.id)) {
        toCreate.push(incoming);
        totalCreate++;
      } else {
        const localMs = existingMap.get(incoming.id) ?? 0;
        const incomingMs = getTimestampMillis(incoming.updatedAt);
        if (incomingMs > localMs) {
          toUpdate.push(incoming);
          totalUpdate++;
        } else {
          skippedOlder++;
          totalSkippedOlder++;
        }
      }
    }

    byCollection[key] = { toCreate, toUpdate, skippedOlder };
  }

  return {
    byCollection,
    totalCreate,
    totalUpdate,
    totalSkippedOlder,
  };
}

/**
 * Escapes a single CSV cell per RFC-4180 and neutralizes spreadsheet formula injection.
 */
export function sanitizeCsvCell(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let str = String(raw).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTasksCsv(tasks: Task[], areas: Area[]): string {
  const areaNameById = new Map<string, string>();
  for (const a of areas) {
    areaNameById.set(a.id, a.name);
  }
  const headers = [
    'ID',
    'Title',
    'Status',
    'Area',
    'Due Date',
    'Due Time',
    'Priority',
    'Parent Task ID',
    'Recurring',
    'Completed At',
    'Notes',
  ];
  const rows = [headers.map(sanitizeCsvCell).join(',')];
  for (const t of tasks) {
    rows.push(
      [
        t.id,
        t.title,
        t.status,
        t.areaId ? areaNameById.get(t.areaId) ?? t.areaId : 'Inbox',
        t.dueDate ?? '',
        t.dueTime ?? '',
        t.priority,
        t.parentId ?? '',
        t.recurrence ? t.recurrence.frequency : '',
        t.completedAt ? t.completedAt.toISOString() : '',
        t.notes ?? '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }
  return rows.join('\n');
}

export function buildWordLogsCsv(
  wordLogs: WordLog[],
  projects: Project[],
  areas: Area[]
): string {
  const projectById = new Map<string, string>();
  for (const p of projects) projectById.set(p.id, p.title);
  const areaById = new Map<string, string>();
  for (const a of areas) areaById.set(a.id, a.name);

  const headers = ['Date', 'Project', 'Area', 'Words', 'Minutes', 'Notes'];
  const rows = [headers.map(sanitizeCsvCell).join(',')];
  const sorted = [...wordLogs].sort((a, b) => b.date.localeCompare(a.date));
  for (const log of sorted) {
    rows.push(
      [
        log.date,
        log.projectId ? projectById.get(log.projectId) ?? log.projectId : 'General',
        areaById.get(log.areaId) ?? log.areaId,
        log.words,
        log.minutes ?? '',
        log.notes ?? '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }
  return rows.join('\n');
}

export function buildWorkoutsCsv(
  workouts: Workout[],
  distanceUnit: FitnessDistanceUnit,
  weightUnit: FitnessWeightUnit
): string {
  const headers = [
    'Date',
    'Title',
    'Type',
    'Duration (min)',
    'Intensity',
    'Felt (1-5)',
    `Distance (${distanceUnit})`,
    'Calories',
    'Avg HR',
    `Strength Sets (${weightUnit})`,
    'Notes',
  ];
  const rows = [headers.map(sanitizeCsvCell).join(',')];
  const sorted = [...workouts].sort((a, b) => b.date.localeCompare(a.date));
  for (const w of sorted) {
    const setsSummary = (w.exercises ?? [])
      .map(
        (ex) =>
          `${ex.name}: ${(ex.sets ?? [])
            .map((s) => `${s.reps}x${s.weight}${weightUnit}`)
            .join(', ')}`
      )
      .join(' | ');
    rows.push(
      [
        w.date,
        w.title,
        w.type,
        w.duration,
        w.intensity,
        w.feeling,
        w.distance ?? '',
        w.calories ?? '',
        w.avgHeartRate ?? '',
        setsSummary,
        w.notes ?? '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }
  return rows.join('\n');
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}
