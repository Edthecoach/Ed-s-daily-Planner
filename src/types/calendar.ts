export interface CalendarMapping {
  calendarId: string;
  summary: string;
  primary: boolean;
  enabled: boolean;
  defaultAreaId: string | null;
  color: string;
  syncToken: string | null;
}

export interface CalendarKeywordRule {
  id: string;
  keyword: string;
  areaId: string;
}

export interface CalendarSettings {
  uid: string;
  connected: boolean;
  connectedEmail: string | null;
  calendars: CalendarMapping[];
  keywordRules: CalendarKeywordRule[];
  lastSyncedAt: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type CalendarEventStatus = 'confirmed' | 'tentative' | 'cancelled';

export interface CalendarEvent {
  id: string;
  ownerId: string;
  googleEventId: string;
  calendarId: string;
  title: string;
  description: string;
  location: string;
  start: string; // YYYY-MM-DD if allDay, else RFC3339 datetime
  end: string; // YYYY-MM-DD (exclusive) if allDay, else RFC3339 datetime
  allDay: boolean;
  status: CalendarEventStatus;
  htmlLink: string;
  areaId: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CalendarSyncResult {
  syncedCalendars: number;
  upsertedCount: number;
  deletedCount: number;
  tokenExpired?: boolean;
  error?: string;
}
