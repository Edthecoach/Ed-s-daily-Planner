import { Area, Task } from '../types/planner';
import { CalendarEvent } from '../types/calendar';
import { Project, WritingIdea } from '../projects/types';
import { Client, Session } from '../coaching/types';
import { HomeList, MaintenanceItem, Person } from '../homeFamily/types';
import { PrayerRequest, Preparation } from '../church/types';

export type SearchItemType =
  | 'task'
  | 'event'
  | 'project'
  | 'client'
  | 'session'
  | 'writing_idea'
  | 'person'
  | 'prayer'
  | 'preparation'
  | 'maintenance'
  | 'list_item';

export const SEARCH_TYPE_LABELS: Record<SearchItemType, string> = {
  task: 'Tasks & Subtasks',
  event: 'Calendar Events',
  project: 'Projects & Milestones',
  client: 'Coaching Clients',
  session: 'Coaching Sessions',
  writing_idea: 'Writing Ideas & Notes',
  person: 'People',
  prayer: 'Prayer Requests',
  preparation: 'Sermon & Lesson Prep',
  maintenance: 'Home Maintenance',
  list_item: 'Home List Items',
};

export const SEARCH_TYPE_ORDER: SearchItemType[] = [
  'task',
  'event',
  'project',
  'preparation',
  'client',
  'session',
  'writing_idea',
  'person',
  'prayer',
  'maintenance',
  'list_item',
];

export interface SearchIndexedDoc {
  uid: string; // unique index key: `${type}:${id}`
  id: string;
  type: SearchItemType;
  title: string;
  subtitle: string;
  body: string;
  areaId: string | null;
  areaName: string;
  areaColor: string;
  dateYmd: string | null; // YYYY-MM-DD for date filtering
  parentId?: string | null;
  secondaryId?: string | null; // e.g., clientId for sessions, listId for list items, projectId for milestones
  privacyScope: 'normal' | 'coaching' | 'prayer';
  // Precomputed lowercase search fields for sub-10ms filtering across thousands of items
  titleLower: string;
  bodyLower: string;
  tokens: string[];
}

export interface SearchDataSource {
  areas: Area[];
  tasks: Task[];
  events: CalendarEvent[];
  projects: Project[];
  clients: Client[];
  sessions: Session[];
  writingIdeas: WritingIdea[];
  people: Person[];
  prayerRequests: PrayerRequest[];
  preparations: Preparation[];
  maintenanceItems: MaintenanceItem[];
  homeLists: HomeList[];
}

export interface SearchQueryFilters {
  types?: SearchItemType[];
  areaId?: string | null;
  dateFrom?: string | null; // YYYY-MM-DD
  dateTo?: string | null; // YYYY-MM-DD
  excludePrayer?: boolean;
  excludeCoaching?: boolean;
  coachingPinLocked?: boolean;
  prayerPinLocked?: boolean;
  maxResults?: number;
}

export interface SnippetPart {
  text: string;
  highlight: boolean;
}

export interface SearchHit {
  doc: SearchIndexedDoc;
  score: number;
  snippetParts: SnippetPart[];
  titleParts: SnippetPart[];
}

export interface SearchQueryResult {
  hits: SearchHit[];
  grouped: { type: SearchItemType; label: string; items: SearchHit[] }[];
  totalMatched: number;
  hiddenByCoachingPin: number;
  hiddenByPrayerPin: number;
}

function normalizeTokenText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9'\-]+/g, ' ').trim();
}

function tokenize(text: string): string[] {
  const norm = normalizeTokenText(text);
  if (!norm) return [];
  const raw = norm.split(/\s+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of raw) {
    if (w.length > 0 && !seen.has(w)) {
      seen.add(w);
      out.push(w);
    }
  }
  return out;
}

function extractYmdFromIsoOrYmd(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Fast bounded Damerau-Levenshtein check: returns true if edit distance between a and b is <= 1.
 * Handles single substitution, insertion, deletion, or adjacent character transposition
 * in O(n) time without allocating a matrix — ideal for thousands of items on each keystroke.
 */
export function isWithinEditDistanceOne(a: string, b: string): boolean {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > 1) return false;
  if (a === b) return true;

  let i = 0;
  let j = 0;
  let edits = 0;

  while (i < lenA && j < lenB) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    edits++;
    if (edits > 1) return false;

    if (lenA === lenB) {
      // Adjacent transposition check (e.g. "seromn" vs "sermon")
      if (i + 1 < lenA && a[i] === b[j + 1] && a[i + 1] === b[j]) {
        i += 2;
        j += 2;
      } else {
        // Single substitution
        i++;
        j++;
      }
    } else if (lenA > lenB) {
      i++;
    } else {
      j++;
    }
  }

  if (i < lenA || j < lenB) {
    edits++;
  }
  return edits <= 1;
}

function scoreTermAgainstDoc(term: string, doc: SearchIndexedDoc): number {
  // Fast substring check in title
  const titleIdx = doc.titleLower.indexOf(term);
  if (titleIdx === 0) return 120;
  if (titleIdx > 0) {
    const prevChar = doc.titleLower[titleIdx - 1];
    return prevChar === ' ' || prevChar === '-' || prevChar === '/' ? 105 : 85;
  }

  // Fast substring check in body
  const bodyIdx = doc.bodyLower.indexOf(term);
  if (bodyIdx >= 0) {
    return bodyIdx === 0 ? 70 : 55;
  }

  // Typo-tolerant token check for terms >= 4 characters
  if (term.length >= 4) {
    const termFirst = term[0];
    const termLen = term.length;
    for (let k = 0; k < doc.tokens.length; k++) {
      const tok = doc.tokens[k];
      if (tok.length < 3) continue;
      // Check typo against full token
      if (Math.abs(tok.length - termLen) <= 1) {
        if (isWithinEditDistanceOne(term, tok)) {
          return 38;
        }
      }
      // Check typo against token prefix when user typed a partial word with a typo
      if (tok.length > termLen && tok[0] === termFirst) {
        if (isWithinEditDistanceOne(term, tok.slice(0, termLen))) {
          return 30;
        }
      }
    }
  }

  return 0;
}

export function buildHighlightParts(text: string, queryTerms: string[]): SnippetPart[] {
  if (!text) return [];
  if (queryTerms.length === 0) return [{ text, highlight: false }];

  const lower = text.toLowerCase();
  const ranges: [number, number][] = [];

  for (const term of queryTerms) {
    if (!term) continue;
    let pos = 0;
    while (pos < lower.length) {
      const idx = lower.indexOf(term, pos);
      if (idx === -1) break;
      ranges.push([idx, idx + term.length]);
      pos = idx + term.length;
    }
  }

  // Fallback: highlight fuzzy-matched word if no exact substring found
  if (ranges.length === 0) {
    const wordRegex = /[a-zA-Z0-9'\-]+/g;
    let m: RegExpExecArray | null;
    while ((m = wordRegex.exec(text)) !== null) {
      const wordLower = m[0].toLowerCase();
      for (const term of queryTerms) {
        if (
          term.length >= 4 &&
          (isWithinEditDistanceOne(term, wordLower) ||
            (wordLower.length > term.length &&
              isWithinEditDistanceOne(term, wordLower.slice(0, term.length))))
        ) {
          ranges.push([m.index, m.index + m[0].length]);
          break;
        }
      }
    }
  }

  if (ranges.length === 0) {
    return [{ text, highlight: false }];
  }

  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [ranges[0]];
  for (let i = 1; i < ranges.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = ranges[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push(curr);
    }
  }

  const parts: SnippetPart[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) {
      parts.push({ text: text.slice(cursor, start), highlight: false });
    }
    parts.push({ text: text.slice(start, end), highlight: true });
    cursor = end;
  }
  if (cursor < text.length) {
    parts.push({ text: text.slice(cursor), highlight: false });
  }
  return parts;
}

export function extractSnippet(
  body: string,
  queryTerms: string[],
  maxLength = 135
): SnippetPart[] {
  const clean = body.replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const lower = clean.toLowerCase();
  let matchIndex = -1;
  for (const term of queryTerms) {
    const idx = lower.indexOf(term);
    if (idx !== -1 && (matchIndex === -1 || idx < matchIndex)) {
      matchIndex = idx;
    }
  }

  let sliceStart = 0;
  if (matchIndex > 45) {
    sliceStart = Math.max(0, matchIndex - 38);
    const spaceAfter = clean.indexOf(' ', sliceStart);
    if (spaceAfter !== -1 && spaceAfter < matchIndex - 10) {
      sliceStart = spaceAfter + 1;
    }
  }

  const sliceEnd = Math.min(clean.length, sliceStart + maxLength);
  let excerpt = clean.slice(sliceStart, sliceEnd).trim();
  if (sliceStart > 0) excerpt = `…${excerpt}`;
  if (sliceEnd < clean.length) excerpt = `${excerpt}…`;

  return buildHighlightParts(excerpt, queryTerms);
}

/**
 * Builds a flat, pre-tokenized client-side search index across all planner collections.
 */
export function buildSearchIndex(data: SearchDataSource): SearchIndexedDoc[] {
  const areasMap = new Map<string, Area>();
  for (const area of data.areas) {
    areasMap.set(area.id, area);
  }

  const resolveAreaMeta = (areaId: string | null) => {
    if (!areaId) {
      return { areaName: 'Inbox', areaColor: '#64748b' };
    }
    const a = areasMap.get(areaId);
    return a
      ? { areaName: a.name, areaColor: a.color }
      : { areaName: 'Planner', areaColor: '#64748b' };
  };

  const docs: SearchIndexedDoc[] = [];

  const pushDoc = (
    item: Omit<SearchIndexedDoc, 'uid' | 'titleLower' | 'bodyLower' | 'tokens'>
  ) => {
    const titleLower = item.title.toLowerCase();
    const bodyLower = `${item.subtitle} ${item.body}`.toLowerCase();
    const tokens = tokenize(`${item.title} ${item.subtitle} ${item.body}`);
    docs.push({
      ...item,
      uid: `${item.type}:${item.id}`,
      titleLower,
      bodyLower,
      tokens,
    });
  };

  // 1. Tasks & Subtasks
  const parentTaskTitleMap = new Map<string, string>();
  for (const t of data.tasks) {
    if (t.parentId === null) {
      parentTaskTitleMap.set(t.id, t.title);
    }
  }
  for (const t of data.tasks) {
    const { areaName, areaColor } = resolveAreaMeta(t.areaId);
    const parentTitle = t.parentId ? parentTaskTitleMap.get(t.parentId) : null;
    const subtitleParts: string[] = [];
    if (parentTitle) subtitleParts.push(`Subtask of ${parentTitle}`);
    if (t.status === 'done') subtitleParts.push('Completed');
    else if (t.status === 'someday') subtitleParts.push('Someday');
    if (t.dueDate) subtitleParts.push(`Due ${t.dueDate}`);

    const areaObj = t.areaId ? areasMap.get(t.areaId) : null;
    const privacyScope: 'normal' | 'coaching' =
      areaObj?.type === 'coaching' || Boolean(t.clientId) ? 'coaching' : 'normal';

    pushDoc({
      id: t.id,
      type: 'task',
      title: t.title,
      subtitle: subtitleParts.join(' · '),
      body: t.notes || '',
      areaId: t.areaId,
      areaName,
      areaColor,
      dateYmd: t.dueDate,
      parentId: t.parentId,
      privacyScope,
    });
  }

  // 2. Calendar Events
  for (const ev of data.events) {
    if (ev.status === 'cancelled') continue;
    const { areaName, areaColor } = resolveAreaMeta(ev.areaId);
    const dateYmd = extractYmdFromIsoOrYmd(ev.start);
    const body = [ev.location, ev.description].filter(Boolean).join(' · ');
    pushDoc({
      id: ev.id,
      type: 'event',
      title: ev.title || '(Untitled event)',
      subtitle: dateYmd ? `${dateYmd}${ev.allDay ? ' · All day' : ''}` : 'Calendar event',
      body,
      areaId: ev.areaId,
      areaName: ev.areaId ? areaName : 'Google Calendar',
      areaColor: ev.areaId ? areaColor : '#0284c7',
      dateYmd,
      privacyScope: 'normal',
    });
  }

  // 3. Projects & Milestones
  for (const p of data.projects) {
    if (p.archived) continue;
    const { areaName, areaColor } = resolveAreaMeta(p.areaId);
    const milestoneText = (p.milestones ?? []).map((m) => m.title).join(' · ');
    const body = [p.description, p.nextAction, p.notes, milestoneText]
      .filter(Boolean)
      .join(' · ');
    pushDoc({
      id: p.id,
      type: 'project',
      title: p.title,
      subtitle: `${p.status.charAt(0).toUpperCase() + p.status.slice(1)}${p.targetDate ? ` · Target ${p.targetDate}` : ''}`,
      body,
      areaId: p.areaId,
      areaName,
      areaColor: p.color || areaColor,
      dateYmd: p.targetDate || p.startDate || null,
      privacyScope: 'normal',
    });

    for (const m of p.milestones ?? []) {
      pushDoc({
        id: `${p.id}__ms__${m.id}`,
        type: 'project',
        title: m.title,
        subtitle: `Milestone in ${p.title}${m.targetDate ? ` · ${m.targetDate}` : ''}`,
        body: m.learnedNotes || '',
        areaId: p.areaId,
        areaName,
        areaColor: p.color || areaColor,
        dateYmd: m.targetDate || null,
        secondaryId: p.id,
        privacyScope: 'normal',
      });
    }
  }

  // 4. Coaching Clients
  const clientsById = new Map<string, Client>();
  for (const c of data.clients) {
    clientsById.set(c.id, c);
    if (c.archived) continue;
    const { areaName, areaColor } = resolveAreaMeta(c.areaId);
    const body = [c.goals, c.notes, c.contactEmail, c.contactPhone]
      .filter(Boolean)
      .join(' · ');
    pushDoc({
      id: c.id,
      type: 'client',
      title: c.name,
      subtitle: `Coaching client · ${c.status}`,
      body,
      areaId: c.areaId,
      areaName,
      areaColor: c.colorTag || areaColor,
      dateYmd: c.startDate || null,
      privacyScope: 'coaching',
    });
  }

  // 5. Coaching Sessions
  for (const s of data.sessions) {
    const client = clientsById.get(s.clientId);
    const { areaName, areaColor } = resolveAreaMeta(s.areaId);
    const clientLabel = client ? client.name : 'Client';
    const body = [s.topic, s.notes, s.keyTakeaways].filter(Boolean).join(' · ');
    pushDoc({
      id: s.id,
      type: 'session',
      title: s.topic ? `${clientLabel} — ${s.topic}` : `Session with ${clientLabel}`,
      subtitle: `${s.date} · ${s.startTime} · ${s.status}`,
      body,
      areaId: s.areaId,
      areaName,
      areaColor: client?.colorTag || areaColor,
      dateYmd: s.date,
      secondaryId: s.clientId,
      privacyScope: 'coaching',
    });
  }

  // 6. Writing Ideas & Notes
  for (const idea of data.writingIdeas) {
    if (idea.archived) continue;
    const { areaName, areaColor } = resolveAreaMeta(idea.areaId);
    pushDoc({
      id: idea.id,
      type: 'writing_idea',
      title: idea.title,
      subtitle: `Writing ${idea.kind}`,
      body: idea.content || '',
      areaId: idea.areaId,
      areaName,
      areaColor,
      dateYmd: extractYmdFromIsoOrYmd(idea.updatedAt?.toISOString() ?? null),
      secondaryId: idea.projectId,
      privacyScope: 'normal',
    });
  }

  // 7. People (Family)
  for (const person of data.people) {
    if (person.archived) continue;
    const { areaName, areaColor } = resolveAreaMeta(person.areaId);
    const giftText = (person.giftIdeas ?? []).map((g) => g.text).join(' · ');
    const body = [
      person.relationship,
      person.notes,
      giftText,
      person.contactEmail,
      person.contactPhone,
    ]
      .filter(Boolean)
      .join(' · ');
    pushDoc({
      id: person.id,
      type: 'person',
      title: person.name,
      subtitle: person.relationship || 'Family & Friends',
      body,
      areaId: person.areaId,
      areaName,
      areaColor,
      dateYmd: person.birthday || person.lastContacted || null,
      privacyScope: 'normal',
    });
  }

  // 8. Prayer Requests (Church)
  for (const pr of data.prayerRequests) {
    if (pr.status === 'archived') continue;
    const { areaName, areaColor } = resolveAreaMeta(pr.areaId);
    const body = [pr.personOrGroup, pr.details, pr.answerNote]
      .filter(Boolean)
      .join(' · ');
    pushDoc({
      id: pr.id,
      type: 'prayer',
      title: pr.title,
      subtitle: `${pr.category} · ${pr.status}${pr.personOrGroup ? ` · ${pr.personOrGroup}` : ''}`,
      body,
      areaId: pr.areaId,
      areaName,
      areaColor,
      dateYmd: pr.dateAdded || null,
      privacyScope: 'prayer',
    });
  }

  // 9. Preparations (Church)
  for (const prep of data.preparations) {
    if (prep.archived) continue;
    const { areaName, areaColor } = resolveAreaMeta(prep.areaId);
    const outlineText = (prep.outlineItems ?? []).map((o) => o.text).join(' · ');
    const body = [
      prep.scripturePassages,
      prep.theme,
      prep.audience,
      prep.notes,
      prep.passageContext,
      prep.keyPoints,
      outlineText,
      prep.illustrations,
      prep.application,
      prep.closing,
    ]
      .filter(Boolean)
      .join(' · ');
    pushDoc({
      id: prep.id,
      type: 'preparation',
      title: prep.title,
      subtitle: [
        prep.scripturePassages,
        prep.dateDelivered ? `Delivery ${prep.dateDelivered}` : prep.status,
      ]
        .filter(Boolean)
        .join(' · '),
      body,
      areaId: prep.areaId,
      areaName,
      areaColor,
      dateYmd: prep.dateDelivered || null,
      privacyScope: 'normal',
    });
  }

  // 10. Home Maintenance Items
  for (const m of data.maintenanceItems) {
    if (m.archived) continue;
    const { areaName, areaColor } = resolveAreaMeta(m.areaId);
    const body = [m.category, m.vendor, m.notes].filter(Boolean).join(' · ');
    pushDoc({
      id: m.id,
      type: 'maintenance',
      title: m.title,
      subtitle: `${m.category.toUpperCase()}${m.nextDue ? ` · Next due ${m.nextDue}` : ''}`,
      body,
      areaId: m.areaId,
      areaName,
      areaColor,
      dateYmd: m.nextDue || m.lastDone || null,
      privacyScope: 'normal',
    });
  }

  // 11. Home List Items
  for (const list of data.homeLists) {
    const { areaName, areaColor } = resolveAreaMeta(list.areaId);
    for (const item of list.items ?? []) {
      pushDoc({
        id: `${list.id}__item__${item.id}`,
        type: 'list_item',
        title: item.text,
        subtitle: `${list.title}${item.checked ? ' · Checked' : ''}`,
        body: [item.quantity, item.category, list.title].filter(Boolean).join(' · '),
        areaId: list.areaId,
        areaName,
        areaColor,
        dateYmd: null,
        secondaryId: list.id,
        privacyScope: 'normal',
      });
    }
  }

  return docs;
}

/**
 * Queries the pre-built client-side index with case-insensitivity, 1-edit typo tolerance,
 * multi-term AND matching, privacy exclusion & PIN lock enforcement, and grouped results.
 */
export function querySearchIndex(
  index: SearchIndexedDoc[],
  rawQuery: string,
  filters: SearchQueryFilters = {}
): SearchQueryResult {
  const queryTerms = tokenize(rawQuery);
  const typeSet =
    filters.types && filters.types.length > 0 ? new Set(filters.types) : null;
  const maxResults = filters.maxResults ?? 60;

  let hiddenByCoachingPin = 0;
  let hiddenByPrayerPin = 0;

  const matched: SearchHit[] = [];

  for (let i = 0; i < index.length; i++) {
    const doc = index[i];

    // Privacy exclusions from Settings
    if (filters.excludePrayer && doc.privacyScope === 'prayer') continue;
    if (filters.excludeCoaching && doc.privacyScope === 'coaching') continue;

    // Type filter
    if (typeSet && !typeSet.has(doc.type)) continue;

    // Area filter
    if (filters.areaId) {
      if (filters.areaId === '__inbox__') {
        if (doc.areaId !== null) continue;
      } else if (doc.areaId !== filters.areaId) {
        continue;
      }
    }

    // Date range filter
    if (filters.dateFrom || filters.dateTo) {
      if (!doc.dateYmd) continue;
      if (filters.dateFrom && doc.dateYmd < filters.dateFrom) continue;
      if (filters.dateTo && doc.dateYmd > filters.dateTo) continue;
    }

    // Score against query terms
    let totalScore = 0;
    if (queryTerms.length === 0) {
      // Allow browsing when a filter is active even with empty query
      totalScore = 10;
    } else {
      let allMatched = true;
      for (let t = 0; t < queryTerms.length; t++) {
        const s = scoreTermAgainstDoc(queryTerms[t], doc);
        if (s === 0) {
          allMatched = false;
          break;
        }
        totalScore += s;
      }
      if (!allMatched) continue;
    }

    // PIN lock gate check: count hidden matches without exposing their text
    if (doc.privacyScope === 'coaching' && filters.coachingPinLocked) {
      hiddenByCoachingPin++;
      continue;
    }
    if (doc.privacyScope === 'prayer' && filters.prayerPinLocked) {
      hiddenByPrayerPin++;
      continue;
    }

    matched.push({
      doc,
      score: totalScore,
      titleParts: buildHighlightParts(doc.title, queryTerms),
      snippetParts: extractSnippet(
        doc.body || doc.subtitle,
        queryTerms,
        130
      ),
    });
  }

  matched.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.doc.title.localeCompare(b.doc.title);
  });

  const limited = matched.slice(0, maxResults);

  const byType = new Map<SearchItemType, SearchHit[]>();
  for (const hit of limited) {
    const arr = byType.get(hit.doc.type) ?? [];
    arr.push(hit);
    byType.set(hit.doc.type, arr);
  }

  const grouped: { type: SearchItemType; label: string; items: SearchHit[] }[] = [];
  for (const t of SEARCH_TYPE_ORDER) {
    const items = byType.get(t);
    if (items && items.length > 0) {
      grouped.push({
        type: t,
        label: SEARCH_TYPE_LABELS[t],
        items,
      });
    }
  }

  return {
    hits: limited,
    grouped,
    totalMatched: matched.length,
    hiddenByCoachingPin,
    hiddenByPrayerPin,
  };
}
