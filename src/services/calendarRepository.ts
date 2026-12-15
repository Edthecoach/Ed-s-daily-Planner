import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  DocumentReference,
  DocumentSnapshot,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  Query,
  query,
  QuerySnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  CalendarEvent,
  CalendarEventStatus,
  CalendarKeywordRule,
  CalendarMapping,
  CalendarSettings,
  CalendarSyncResult,
} from '../types/calendar';
import { resolveEventAreaId } from '../utils/calendarUtils';

export const CALENDAR_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
] as const;

// Strictly in-memory token cache (NEVER persisted in localStorage, sessionStorage, or Firestore)
let cachedCalendarAccessToken: string | null = null;
let tokenListeners = new Set<() => void>();

function notifyTokenChange(): void {
  for (const listener of tokenListeners) {
    listener();
  }
}

export function subscribeToCalendarTokenState(listener: () => void): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function hasCalendarAccessToken(): boolean {
  return Boolean(cachedCalendarAccessToken);
}

export function clearCalendarAccessToken(): void {
  cachedCalendarAccessToken = null;
  notifyTokenChange();
}

// Automatically clear in-memory access token whenever user signs out
onAuthStateChanged(auth, (user) => {
  if (!user && cachedCalendarAccessToken) {
    cachedCalendarAccessToken = null;
    notifyTokenChange();
  }
});

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

/**
 * Deterministic, collision-resistant Firestore document ID matching ^[a-zA-Z0-9_\-]+$ (<= 128 chars).
 */
function hashStringHex(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function buildEventDocId(
  uid: string,
  calendarId: string,
  googleEventId: string
): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
  const calHash = hashStringHex(calendarId);
  const evHash = hashStringHex(`${calendarId}::${googleEventId}`);
  return `ev_${safeUid}_${calHash}_${evHash}`.slice(0, 128);
}

class TokenExpiredError extends Error {
  constructor(message = 'Google Calendar access token expired.') {
    super(message);
    this.name = 'TokenExpiredError';
  }
}

class SyncTokenGoneError extends Error {
  constructor(message = 'Calendar sync token expired (410 Gone).') {
    super(message);
    this.name = 'SyncTokenGoneError';
  }
}

function isFirestoreCode(err: unknown, codes: string[]): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err);
  for (const target of codes) {
    if (code === target || code === `firestore/${target}`) return true;
    if (target === 'permission-denied' && /missing or insufficient permissions/i.test(msg)) {
      return true;
    }
    if (target === 'not-found' && /no document to update/i.test(msg)) {
      return true;
    }
  }
  return false;
}

async function getDocServerFirst(ref: DocumentReference): Promise<DocumentSnapshot> {
  try {
    return await getDocFromServer(ref);
  } catch {
    return await getDoc(ref);
  }
}

async function getDocsServerFirst(q: Query): Promise<QuerySnapshot> {
  try {
    return await getDocsFromServer(q);
  } catch {
    return await getDocs(q);
  }
}

function sanitizeAreaId(areaId: string | null | undefined): string | null {
  if (!areaId || typeof areaId !== 'string') return null;
  const trimmed = areaId.trim();
  if (trimmed.length >= 1 && trimmed.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

// ============================================================================
// Google Calendar Authorization (Separate from basic sign-in)
// ============================================================================

export async function connectGoogleCalendar(
  uid: string
): Promise<{ uid: string; email: string | null; calendars: CalendarMapping[] }> {
  const provider = new GoogleAuthProvider();
  for (const scope of CALENDAR_OAUTH_SCOPES) {
    provider.addScope(scope);
  }
  const customParams: Record<string, string> = { prompt: 'consent' };
  if (auth.currentUser?.email) {
    customParams.login_hint = auth.currentUser.email;
  }
  provider.setCustomParameters(customParams);

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Google Calendar permission. Please try again.');
  }

  // Always target the currently authenticated Firebase user so Firestore rules match request.auth.uid
  const activeUid = result.user?.uid || auth.currentUser?.uid || uid;

  cachedCalendarAccessToken = credential.accessToken;
  notifyTokenChange();

  const connectedEmail = result.user?.email || auth.currentUser?.email || null;

  // Fetch the user's calendars list
  const fetchedCalendars = await fetchGoogleCalendarsList(credential.accessToken, connectedEmail);

  // Merge with any existing stored calendar mappings & keyword rules
  const existing = await getCalendarSettingsOnce(activeUid);
  const existingCalMap = new Map(
    (existing?.calendars || []).map((c) => [c.calendarId, c])
  );

  const mergedCalendars: CalendarMapping[] = fetchedCalendars
    .slice(0, 50)
    .map((cal) => {
      const prev = existingCalMap.get(cal.calendarId);
      if (prev) {
        return {
          ...prev,
          summary: cal.summary,
          primary: cal.primary,
        };
      }
      return cal;
    });

  await saveCalendarSettings(activeUid, {
    connected: true,
    connectedEmail,
    calendars: mergedCalendars,
    keywordRules: existing?.keywordRules || [],
    lastSyncedAt: existing?.lastSyncedAt || null,
  });

  return { uid: activeUid, email: connectedEmail, calendars: mergedCalendars };
}

async function fetchGoogleCalendarsList(
  accessToken: string,
  fallbackEmail: string | null
): Promise<CalendarMapping[]> {
  try {
    const res = await fetch(
      'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=50',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (res.status === 401) {
      clearCalendarAccessToken();
      throw new TokenExpiredError();
    }

    if (!res.ok) {
      // Fallback to primary calendar if calendarList is unavailable
      return [
        {
          calendarId: 'primary',
          summary: fallbackEmail || 'Primary Calendar',
          primary: true,
          enabled: true,
          defaultAreaId: null,
          color: '#2563eb',
          syncToken: null,
        },
      ];
    }

    const data = await res.json();
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length === 0) {
      return [
        {
          calendarId: 'primary',
          summary: fallbackEmail || 'Primary Calendar',
          primary: true,
          enabled: true,
          defaultAreaId: null,
          color: '#2563eb',
          syncToken: null,
        },
      ];
    }

    return items.map((item: Record<string, unknown>) => {
      const isPrimary = Boolean(item.primary);
      const rawColor =
        typeof item.backgroundColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.backgroundColor)
          ? item.backgroundColor
          : '#2563eb';
      return {
        calendarId: String(item.id || 'primary'),
        summary: String(item.summaryOverride || item.summary || item.id || 'Calendar').slice(0, 120),
        primary: isPrimary,
        enabled: isPrimary, // Primary calendar is on by default
        defaultAreaId: null,
        color: rawColor,
        syncToken: null,
      };
    });
  } catch (err) {
    if (err instanceof TokenExpiredError) throw err;
    return [
      {
        calendarId: 'primary',
        summary: fallbackEmail || 'Primary Calendar',
        primary: true,
        enabled: true,
        defaultAreaId: null,
        color: '#2563eb',
        syncToken: null,
      },
    ];
  }
}

export async function disconnectGoogleCalendar(uid: string): Promise<void> {
  const tokenToRevoke = cachedCalendarAccessToken;
  clearCalendarAccessToken();

  // Best-effort OAuth token revocation
  if (tokenToRevoke) {
    try {
      await fetch(
        `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`,
        { method: 'POST' }
      );
    } catch {
      // Ignore network revocation failures when offline
    }
  }

  // Delete all synced events for this user in Firestore
  await deleteAllUserSyncedEvents(uid);

  // Reset calendarSettings doc
  await saveCalendarSettings(uid, {
    connected: false,
    connectedEmail: null,
    calendars: [],
    keywordRules: [],
    lastSyncedAt: null,
  });
}

// ============================================================================
// Firestore Persistence for CalendarSettings & Events
// ============================================================================

export function getDefaultCalendarSettings(uid: string): CalendarSettings {
  return {
    uid,
    connected: false,
    connectedEmail: null,
    calendars: [],
    keywordRules: [],
    lastSyncedAt: null,
    createdAt: null,
    updatedAt: null,
  };
}

async function getCalendarSettingsOnce(uid: string): Promise<CalendarSettings | null> {
  const path = `calendarSettings/${uid}`;
  try {
    const snap = await getDocServerFirst(doc(db, 'calendarSettings', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: d.uid,
      connected: Boolean(d.connected),
      connectedEmail: d.connectedEmail ?? null,
      calendars: Array.isArray(d.calendars) ? (d.calendars as CalendarMapping[]) : [],
      keywordRules: Array.isArray(d.keywordRules)
        ? (d.keywordRules as CalendarKeywordRule[])
        : [],
      lastSyncedAt: toDateOrNull(d.lastSyncedAt),
      createdAt: toDateOrNull(d.createdAt),
      updatedAt: toDateOrNull(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeToCalendarSettings(
  uid: string,
  onData: (settings: CalendarSettings) => void
): () => void {
  const path = `calendarSettings/${uid}`;
  return onSnapshot(
    doc(db, 'calendarSettings', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(getDefaultCalendarSettings(uid));
        return;
      }
      const d = snap.data();
      onData({
        uid: d.uid,
        connected: Boolean(d.connected),
        connectedEmail: d.connectedEmail ?? null,
        calendars: Array.isArray(d.calendars) ? (d.calendars as CalendarMapping[]) : [],
        keywordRules: Array.isArray(d.keywordRules)
          ? (d.keywordRules as CalendarKeywordRule[])
          : [],
        lastSyncedAt: toDateOrNull(d.lastSyncedAt),
        createdAt: toDateOrNull(d.createdAt),
        updatedAt: toDateOrNull(d.updatedAt),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveCalendarSettings(
  uid: string,
  data: {
    connected: boolean;
    connectedEmail: string | null;
    calendars: CalendarMapping[];
    keywordRules: CalendarKeywordRule[];
    lastSyncedAt: Date | null | 'SERVER_NOW';
  }
): Promise<void> {
  const path = `calendarSettings/${uid}`;
  const ref = doc(db, 'calendarSettings', uid);

  const sanitizedCalendars = data.calendars.slice(0, 50).map((c) => ({
    calendarId: String(c.calendarId).slice(0, 256),
    summary: String(c.summary || 'Calendar').slice(0, 120),
    primary: Boolean(c.primary),
    enabled: Boolean(c.enabled),
    defaultAreaId: c.defaultAreaId || null,
    color: /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : '#2563eb',
    syncToken: c.syncToken ? String(c.syncToken).slice(0, 512) : null,
  }));

  const sanitizedRules = data.keywordRules.slice(0, 50).map((r) => ({
    id: String(r.id).slice(0, 64),
    keyword: String(r.keyword).trim().slice(0, 80),
    areaId: String(r.areaId).slice(0, 128),
  }));

  const lastSyncedValue =
    data.lastSyncedAt === 'SERVER_NOW'
      ? serverTimestamp()
      : data.lastSyncedAt instanceof Date
      ? Timestamp.fromDate(data.lastSyncedAt)
      : null;

  const updatePayload = {
    connected: Boolean(data.connected),
    connectedEmail: data.connectedEmail ? data.connectedEmail.slice(0, 254) : null,
    calendars: sanitizedCalendars,
    keywordRules: sanitizedRules,
    lastSyncedAt: lastSyncedValue,
    updatedAt: serverTimestamp(),
  };

  const createPayload = {
    uid,
    ...updatePayload,
    createdAt: serverTimestamp(),
  };

  try {
    const snap = await getDocServerFirst(ref);
    if (!snap.exists()) {
      try {
        await setDoc(ref, createPayload);
      } catch (setErr) {
        // Multi-tab race: document was created on server concurrently -> update instead
        if (isFirestoreCode(setErr, ['permission-denied'])) {
          const fresh = await getDocServerFirst(ref);
          if (fresh.exists()) {
            await updateDoc(ref, updatePayload);
            return;
          }
        }
        throw setErr;
      }
    } else {
      try {
        await updateDoc(ref, updatePayload);
      } catch (updateErr) {
        if (isFirestoreCode(updateErr, ['not-found'])) {
          await setDoc(ref, createPayload);
          return;
        }
        throw updateErr;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToCalendarEvents(
  uid: string,
  onData: (events: CalendarEvent[]) => void
): () => void {
  const path = 'events';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(1000)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CalendarEvent[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          ownerId: d.ownerId,
          googleEventId: d.googleEventId,
          calendarId: d.calendarId,
          title: d.title ?? '',
          description: d.description ?? '',
          location: d.location ?? '',
          start: d.start ?? '',
          end: d.end ?? '',
          allDay: Boolean(d.allDay),
          status: (d.status as CalendarEventStatus) || 'confirmed',
          htmlLink: d.htmlLink ?? '',
          areaId: d.areaId ?? null,
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

async function deleteEventsForCalendar(
  uid: string,
  calendarId: string
): Promise<string[]> {
  const path = 'events';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid));
    const snap = await getDocsServerFirst(q);
    const matchingDocs = snap.docs.filter(
      (d) => d.data().calendarId === calendarId
    );
    if (matchingDocs.length === 0) return [];

    // Commit in chunks of 400 to respect Firestore batch limit (500)
    for (let i = 0; i < matchingDocs.length; i += 400) {
      const batch = writeBatch(db);
      for (const docSnap of matchingDocs.slice(i, i + 400)) {
        batch.delete(docSnap.ref);
      }
      await batch.commit();
    }
    return matchingDocs.map((d) => d.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function deleteAllUserSyncedEvents(uid: string): Promise<void> {
  const path = 'events';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid));
    const snap = await getDocsServerFirst(q);
    if (snap.empty) return;
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = writeBatch(db);
      for (const docSnap of snap.docs.slice(i, i + 400)) {
        batch.delete(docSnap.ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Updates cached events' areaId in Firestore whenever the user changes a calendar default area or keyword rules.
 */
export async function remapExistingCalendarEvents(
  events: CalendarEvent[],
  calendars: CalendarMapping[],
  keywordRules: CalendarKeywordRule[]
): Promise<void> {
  const calMap = new Map(calendars.map((c) => [c.calendarId, c]));
  const changed: { id: string; nextAreaId: string | null }[] = [];

  for (const ev of events) {
    const nextAreaId = resolveEventAreaId(
      ev.title,
      calMap.get(ev.calendarId),
      keywordRules
    );
    if (nextAreaId !== ev.areaId) {
      changed.push({ id: ev.id, nextAreaId });
    }
  }

  if (changed.length === 0) return;

  try {
    for (let i = 0; i < changed.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of changed.slice(i, i + 400)) {
        batch.update(doc(db, 'events', item.id), {
          areaId: item.nextAreaId,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'events');
  }
}

/**
 * Updates calendar selections/mappings and clears stored events for any calendar that was disabled.
 */
export async function updateCalendarMappingsAndRules(
  uid: string,
  settings: CalendarSettings,
  nextCalendars: CalendarMapping[],
  nextKeywordRules: CalendarKeywordRule[],
  existingEvents: CalendarEvent[]
): Promise<void> {
  const prevEnabledSet = new Set(
    settings.calendars.filter((c) => c.enabled).map((c) => c.calendarId)
  );

  // If a calendar was turned OFF, clear its stored events and reset its syncToken
  const cleanedCalendars = await Promise.all(
    nextCalendars.map(async (cal) => {
      if (!cal.enabled && prevEnabledSet.has(cal.calendarId)) {
        await deleteEventsForCalendar(uid, cal.calendarId);
        return { ...cal, syncToken: null };
      }
      return cal;
    })
  );

  await saveCalendarSettings(uid, {
    connected: settings.connected,
    connectedEmail: settings.connectedEmail,
    calendars: cleanedCalendars,
    keywordRules: nextKeywordRules,
    lastSyncedAt: settings.lastSyncedAt,
  });

  // Immediately re-evaluate areaId on existing cached events
  await remapExistingCalendarEvents(
    existingEvents,
    cleanedCalendars,
    nextKeywordRules
  );
}

// ============================================================================
// Incremental & Full Sync Engine (30 days back .. 12 months ahead, syncToken, 410 recovery)
// ============================================================================

interface GoogleCalendarEventRaw {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
}

async function fetchCalendarEventsPages(
  accessToken: string,
  calendarId: string,
  syncToken: string | null
): Promise<{
  items: GoogleCalendarEventRaw[];
  nextSyncToken: string | null;
}> {
  const allItems: GoogleCalendarEventRaw[] = [];
  let pageToken: string | null = null;
  let finalSyncToken: string | null = null;

  // Initial full sync window: 30 days back and 12 months ahead
  const now = new Date();
  const timeMinDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const timeMaxDate = new Date(
    now.getFullYear(),
    now.getMonth() + 12,
    now.getDate(),
    23,
    59,
    59
  );
  const timeMinIso = timeMinDate.toISOString();
  const timeMaxIso = timeMaxDate.toISOString();

  let pageGuard = 0;
  do {
    const params = new URLSearchParams();
    params.set('singleEvents', 'true');
    params.set('maxResults', '250');

    if (syncToken) {
      // Incremental sync using saved syncToken
      params.set('syncToken', syncToken);
    } else {
      // Initial full sync covering 30 days back and 12 months ahead
      params.set('timeMin', timeMinIso);
      params.set('timeMax', timeMaxIso);
    }

    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      calendarId
    )}/events?${params.toString()}`;

    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (res.status === 401) {
      clearCalendarAccessToken();
      throw new TokenExpiredError();
    }

    if (res.status === 410) {
      throw new SyncTokenGoneError();
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      // If incremental syncToken is rejected with 400, treat as expired syncToken and recover via full sync
      if (syncToken && res.status === 400) {
        throw new SyncTokenGoneError();
      }
      throw new Error(
        `Google Calendar request failed (${res.status})${
          errText ? `: ${errText.slice(0, 120)}` : ''
        }`
      );
    }

    const data = await res.json();
    if (Array.isArray(data.items)) {
      allItems.push(...(data.items as GoogleCalendarEventRaw[]));
    }

    pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : null;
    if (!pageToken && typeof data.nextSyncToken === 'string') {
      // nextSyncToken appears only on the last page of results
      finalSyncToken = data.nextSyncToken;
    }

    pageGuard++;
  } while (pageToken && pageGuard < 30);

  return {
    items: allItems,
    nextSyncToken: finalSyncToken,
  };
}

async function fetchAllExistingEventIds(
  uid: string,
  fallbackEvents: CalendarEvent[]
): Promise<Set<string>> {
  const ids = new Set<string>(fallbackEvents.map((e) => e.id));
  try {
    const snap = await getDocsServerFirst(
      query(collection(db, 'events'), where('ownerId', '==', uid))
    );
    for (const docSnap of snap.docs) {
      ids.add(docSnap.id);
    }
  } catch {
    // Fall back to in-memory snapshot IDs if query fails; per-doc reconciliation handles races
  }
  return ids;
}

async function applySyncedEventsToFirestore(
  uid: string,
  calendarMapping: CalendarMapping,
  keywordRules: CalendarKeywordRule[],
  rawItems: GoogleCalendarEventRaw[],
  existingEventIds: Set<string>
): Promise<{ upsertedCount: number; deletedCount: number }> {
  let upsertedCount = 0;
  let deletedCount = 0;

  const cleanCalendarId = String(calendarMapping.calendarId || '').trim().slice(0, 512);
  if (!cleanCalendarId) {
    return { upsertedCount: 0, deletedCount: 0 };
  }

  // Deduplicate raw items by deterministic Firestore docId (last occurrence wins)
  const dedupedByDocId = new Map<string, GoogleCalendarEventRaw>();
  for (const item of rawItems) {
    const rawId = typeof item.id === 'string' ? item.id.trim() : '';
    if (!rawId) continue;
    const docId = buildEventDocId(uid, cleanCalendarId, rawId);
    dedupedByDocId.set(docId, { ...item, id: rawId });
  }

  type PendingOp =
    | { kind: 'delete'; id: string }
    | {
        kind: 'upsert';
        mode: 'create' | 'update';
        id: string;
        createPayload: Record<string, unknown>;
        updatePayload: Record<string, unknown>;
      };

  const ops: PendingOp[] = [];

  for (const [docId, item] of dedupedByDocId.entries()) {
    // Deleted or cancelled events come back in results -> remove from Firestore store
    if (item.status === 'cancelled') {
      if (existingEventIds.has(docId)) {
        ops.push({ kind: 'delete', id: docId });
        existingEventIds.delete(docId);
        deletedCount++;
      }
      continue;
    }

    const allDay = Boolean(item.start?.date && !item.start?.dateTime);
    const startRaw =
      typeof item.start?.dateTime === 'string' && item.start.dateTime
        ? item.start.dateTime
        : typeof item.start?.date === 'string'
        ? item.start.date
        : '';
    const endRaw =
      typeof item.end?.dateTime === 'string' && item.end.dateTime
        ? item.end.dateTime
        : typeof item.end?.date === 'string' && item.end.date
        ? item.end.date
        : startRaw;

    const startVal = startRaw.trim().slice(0, 64);
    const endVal = (endRaw.trim() || startVal).slice(0, 64);
    if (!startVal || !endVal) continue;

    const title = (typeof item.summary === 'string' && item.summary ? item.summary : '(No title)').slice(0, 500);
    const description = (typeof item.description === 'string' ? item.description : '').slice(0, 5000);
    const location = (typeof item.location === 'string' ? item.location : '').slice(0, 500);
    const status: CalendarEventStatus =
      item.status === 'tentative' ? 'tentative' : 'confirmed';
    const htmlLink = (typeof item.htmlLink === 'string' ? item.htmlLink : '').slice(0, 1000);
    const areaId = sanitizeAreaId(resolveEventAreaId(title, calendarMapping, keywordRules));
    const googleEventId = item.id.slice(0, 512);

    const updatePayload: Record<string, unknown> = {
      title,
      description,
      location,
      start: startVal,
      end: endVal,
      allDay,
      status,
      htmlLink,
      areaId,
      updatedAt: serverTimestamp(),
    };

    const createPayload: Record<string, unknown> = {
      id: docId,
      ownerId: uid,
      googleEventId,
      calendarId: cleanCalendarId,
      ...updatePayload,
      createdAt: serverTimestamp(),
    };

    const exists = existingEventIds.has(docId);
    ops.push({
      kind: 'upsert',
      mode: exists ? 'update' : 'create',
      id: docId,
      createPayload,
      updatePayload,
    });
    existingEventIds.add(docId);
    upsertedCount++;
  }

  // Commit in chunks of 400; if a multi-tab race or stale cache causes permission-denied / not-found,
  // reconcile each op in that chunk against server state so create vs update always matches Firestore.
  for (let i = 0; i < ops.length; i += 400) {
    const chunk = ops.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, 'events', op.id);
      if (op.kind === 'delete') {
        batch.delete(ref);
      } else if (op.mode === 'create') {
        batch.set(ref, op.createPayload);
      } else {
        batch.update(ref, op.updatePayload);
      }
    }

    try {
      await batch.commit();
    } catch (batchErr) {
      if (!isFirestoreCode(batchErr, ['permission-denied', 'not-found'])) {
        throw batchErr;
      }

      // Reconcile chunk item-by-item against authoritative server existence
      for (const op of chunk) {
        const ref = doc(db, 'events', op.id);
        const snap = await getDocServerFirst(ref);
        if (op.kind === 'delete') {
          if (snap.exists()) {
            await deleteDoc(ref);
          }
        } else if (snap.exists()) {
          await updateDoc(ref, op.updatePayload);
        } else {
          await setDoc(ref, op.createPayload);
        }
      }
    }
  }

  return { upsertedCount, deletedCount };
}

/**
 * Runs a full or incremental sync for all enabled calendars of the user.
 * - Keeps one syncToken per calendar.
 * - Handles 410 Gone by clearing that calendar's stored events + syncToken and retrying with a full sync.
 * - Returns tokenExpired=true if the in-memory OAuth token is missing or expired (401).
 */
const activeCalendarSyncPromises = new Map<string, Promise<CalendarSyncResult>>();

export async function syncAllEnabledCalendars(
  uid: string,
  settings: CalendarSettings,
  existingEvents: CalendarEvent[]
): Promise<CalendarSyncResult> {
  const existingInFlight = activeCalendarSyncPromises.get(uid);
  if (existingInFlight) {
    return existingInFlight;
  }

  const runPromise = runSyncAllEnabledCalendarsInternal(
    uid,
    settings,
    existingEvents
  ).finally(() => {
    activeCalendarSyncPromises.delete(uid);
  });

  activeCalendarSyncPromises.set(uid, runPromise);
  return runPromise;
}

async function runSyncAllEnabledCalendarsInternal(
  uid: string,
  settings: CalendarSettings,
  existingEvents: CalendarEvent[]
): Promise<CalendarSyncResult> {
  if (!settings.connected) {
    return { syncedCalendars: 0, upsertedCount: 0, deletedCount: 0 };
  }

  if (!cachedCalendarAccessToken) {
    return {
      syncedCalendars: 0,
      upsertedCount: 0,
      deletedCount: 0,
      tokenExpired: true,
    };
  }

  if (!auth.currentUser) {
    return {
      syncedCalendars: 0,
      upsertedCount: 0,
      deletedCount: 0,
      tokenExpired: true,
    };
  }

  if (auth.currentUser.uid !== uid) {
    return {
      syncedCalendars: 0,
      upsertedCount: 0,
      deletedCount: 0,
      error: 'Your signed-in Google account changed. Please reconnect Google Calendar.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      syncedCalendars: 0,
      upsertedCount: 0,
      deletedCount: 0,
      error: 'Offline — showing last synced calendar events.',
    };
  }

  const enabledCalendars = settings.calendars.filter((c) => c.enabled);
  if (enabledCalendars.length === 0) {
    await saveCalendarSettings(uid, {
      connected: settings.connected,
      connectedEmail: settings.connectedEmail,
      calendars: settings.calendars,
      keywordRules: settings.keywordRules,
      lastSyncedAt: 'SERVER_NOW',
    });
    return { syncedCalendars: 0, upsertedCount: 0, deletedCount: 0 };
  }

  const existingEventIds = await fetchAllExistingEventIds(uid, existingEvents);
  const updatedCalendars = [...settings.calendars];
  let totalUpserted = 0;
  let totalDeleted = 0;
  let syncedCalendars = 0;

  try {
    for (let i = 0; i < updatedCalendars.length; i++) {
      const cal = updatedCalendars[i];
      if (!cal.enabled) continue;

      let result: { items: GoogleCalendarEventRaw[]; nextSyncToken: string | null };

      try {
        result = await fetchCalendarEventsPages(
          cachedCalendarAccessToken,
          cal.calendarId,
          cal.syncToken
        );
      } catch (err) {
        if (err instanceof SyncTokenGoneError) {
          // 410 Gone: Clear that calendar's stored events and syncToken, then run a full sync again
          const clearedIds = await deleteEventsForCalendar(uid, cal.calendarId);
          totalDeleted += clearedIds.length;
          for (const id of clearedIds) {
            existingEventIds.delete(id);
          }
          for (const ev of existingEvents) {
            if (ev.calendarId === cal.calendarId) {
              existingEventIds.delete(ev.id);
            }
          }
          result = await fetchCalendarEventsPages(
            cachedCalendarAccessToken,
            cal.calendarId,
            null
          );
        } else {
          throw err;
        }
      }

      const applied = await applySyncedEventsToFirestore(
        uid,
        cal,
        settings.keywordRules,
        result.items,
        existingEventIds
      );

      totalUpserted += applied.upsertedCount;
      totalDeleted += applied.deletedCount;
      syncedCalendars++;

      updatedCalendars[i] = {
        ...cal,
        syncToken: result.nextSyncToken ?? cal.syncToken,
      };
    }

    await saveCalendarSettings(uid, {
      connected: settings.connected,
      connectedEmail: settings.connectedEmail,
      calendars: updatedCalendars,
      keywordRules: settings.keywordRules,
      lastSyncedAt: 'SERVER_NOW',
    });

    return {
      syncedCalendars,
      upsertedCount: totalUpserted,
      deletedCount: totalDeleted,
    };
  } catch (err) {
    if (err instanceof TokenExpiredError) {
      return {
        syncedCalendars,
        upsertedCount: totalUpserted,
        deletedCount: totalDeleted,
        tokenExpired: true,
      };
    }
    return {
      syncedCalendars,
      upsertedCount: totalUpserted,
      deletedCount: totalDeleted,
      error:
        err instanceof Error
          ? err.message
          : 'Could not sync Google Calendar right now.',
    };
  }
}

export interface CreateTimeBlockParams {
  calendarId: string;
  title: string;
  description?: string;
  dateYmd: string; // YYYY-MM-DD
  startTimeHHMM: string; // HH:MM (24h)
  durationMinutes: number;
}

export interface CreateTimeBlockResult {
  ok: boolean;
  googleEventId?: string;
  htmlLink?: string;
  tokenExpired?: boolean;
  insufficientScope?: boolean;
  error?: string;
}

function addMinutesToLocalDateTime(
  dateYmd: string,
  startTimeHHMM: string,
  durationMinutes: number
): { startLocalIso: string; endLocalIso: string } {
  const [y, m, d] = dateYmd.split('-').map(Number);
  const [hh, mm] = startTimeHHMM.split(':').map(Number);
  const startDate = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
  const endDate = new Date(startDate.getTime() + Math.max(5, durationMinutes) * 60_000);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const formatLocal = (dt: Date) =>
    `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:00`;
  return {
    startLocalIso: formatLocal(startDate),
    endLocalIso: formatLocal(endDate),
  };
}

/**
 * Creates a confirmed time-block event directly in the user's Google Calendar
 * and immediately caches it into Firestore so Today/Upcoming timelines reflect it right away.
 * Must ONLY be invoked after explicit user confirmation in TimeBlockModal.
 */
export async function createGoogleCalendarTimeBlock(
  uid: string,
  settings: CalendarSettings,
  params: CreateTimeBlockParams
): Promise<CreateTimeBlockResult> {
  if (!cachedCalendarAccessToken) {
    return {
      ok: false,
      tokenExpired: true,
      error: 'Reconnect Google Calendar to create a time block.',
    };
  }

  const calendarId = (params.calendarId || 'primary').trim();
  const title = params.title.trim().slice(0, 500);
  if (!title) {
    return { ok: false, error: 'Please enter a title for the time block.' };
  }

  const { startLocalIso, endLocalIso } = addMinutesToLocalDateTime(
    params.dateYmd,
    params.startTimeHHMM,
    params.durationMinutes
  );
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  try {
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      calendarId
    )}/events`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cachedCalendarAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: title,
        description: (params.description || '').trim().slice(0, 4000) || undefined,
        start: {
          dateTime: startLocalIso,
          timeZone,
        },
        end: {
          dateTime: endLocalIso,
          timeZone,
        },
      }),
    });

    if (res.status === 401) {
      clearCalendarAccessToken();
      return {
        ok: false,
        tokenExpired: true,
        error: 'Your Google Calendar session expired. Reconnect to continue.',
      };
    }

    if (res.status === 403) {
      return {
        ok: false,
        insufficientScope: true,
        error:
          'Google Calendar needs write permission to create events. Click Reconnect to grant access.',
      };
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        error: `Could not create Google Calendar event (${res.status})${
          errText ? `: ${errText.slice(0, 120)}` : ''
        }`,
      };
    }

    const created = (await res.json()) as GoogleCalendarEventRaw;

    // Immediately cache the created event into Firestore so Timeline updates without waiting for full sync
    const matchingMapping: CalendarMapping =
      settings.calendars.find((c) => c.calendarId === calendarId) || {
        calendarId,
        summary: calendarId === 'primary' ? 'Primary Calendar' : calendarId,
        primary: calendarId === 'primary',
        enabled: true,
        defaultAreaId: null,
        syncToken: null,
        color: '#0284c7',
      };

    if (created && created.id) {
      try {
        await applySyncedEventsToFirestore(
          uid,
          matchingMapping,
          settings.keywordRules,
          [created],
          new Set<string>()
        );
      } catch {
        // Event was created in Google Calendar; Firestore will reconcile on next sync
      }
    }

    return {
      ok: true,
      googleEventId: created.id,
      htmlLink: typeof created.htmlLink === 'string' ? created.htmlLink : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Could not reach Google Calendar right now.',
    };
  }
}

