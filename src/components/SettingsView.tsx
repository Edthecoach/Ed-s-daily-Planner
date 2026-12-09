import React, { useState } from 'react';
import {
  Plus,
  ArrowUp,
  ArrowDown,
  Archive,
  ArchiveRestore,
  Pencil,
  Check,
  X,
  Sun,
  Moon,
  Monitor,
  LogOut,
  Calendar,
  RefreshCw,
  Trash2,
  AlertCircle,
  Unlink,
} from 'lucide-react';
import {
  Area,
  AREA_COLOR_PALETTE,
  AREA_ICON_OPTIONS,
  AREA_MODULE_DESCRIPTORS,
  AreaType,
  CreateAreaInput,
  ThemeMode,
  UpdateAreaInput,
  UserSettings,
} from '../types/planner';
import {
  CalendarKeywordRule,
  CalendarMapping,
  CalendarSettings,
} from '../types/calendar';
import { AreaIcon } from './AreaIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  userEmail: string | null;
  settings: UserSettings;
  areas: Area[];
  calendarSettings: CalendarSettings;
  isSyncingCalendar: boolean;
  calendarTokenExpired: boolean;
  calendarSyncError: string | null;
  onConnectGoogleCalendar: () => Promise<void>;
  onDisconnectGoogleCalendar: () => Promise<void>;
  onSyncCalendarNow: () => Promise<void>;
  onUpdateCalendarConfig: (
    nextCalendars: CalendarMapping[],
    nextKeywordRules: CalendarKeywordRule[]
  ) => Promise<void>;
  onUpdateSettings: (
    updates: Partial<Pick<UserSettings, 'autoCompleteParent' | 'themeMode'>>
  ) => Promise<void>;
  onCreateArea: (input: CreateAreaInput) => Promise<void>;
  onUpdateArea: (areaId: string, input: UpdateAreaInput) => Promise<void>;
  onToggleArchiveArea: (areaId: string, archived: boolean) => Promise<void>;
  onReorderAreas: (orderedAreas: Area[]) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  userEmail,
  settings,
  areas,
  calendarSettings,
  isSyncingCalendar,
  calendarTokenExpired,
  calendarSyncError,
  onConnectGoogleCalendar,
  onDisconnectGoogleCalendar,
  onSyncCalendarNow,
  onUpdateCalendarConfig,
  onUpdateSettings,
  onCreateArea,
  onUpdateArea,
  onToggleArchiveArea,
  onReorderAreas,
  onSignOut,
}) => {
  // New Area Form State
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(AREA_COLOR_PALETTE[0].value);
  const [newIcon, setNewIcon] = useState<string>(AREA_ICON_OPTIONS[0]);
  const [newType, setNewType] = useState<AreaType>('list');
  const [showAddArea, setShowAddArea] = useState(false);

  // Editing Area State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#0d9488');
  const [editIcon, setEditIcon] = useState('Home');
  const [editType, setEditType] = useState<AreaType>('list');

  // Calendar UI State
  const [connectingCalendar, setConnectingCalendar] = useState(false);
  const [disconnectConfirmOpen, setDisconnectConfirmOpen] = useState(false);
  const [disconnectingCalendar, setDisconnectingCalendar] = useState(false);
  const [newKeyword, setNewKeyword] = useState('');
  const [newRuleAreaId, setNewRuleAreaId] = useState('');

  const activeAreas = areas.filter((a) => !a.archived);
  const archivedAreas = areas.filter((a) => a.archived);

  const startEditing = (area: Area) => {
    setEditingId(area.id);
    setEditName(area.name);
    setEditColor(area.color);
    setEditIcon(area.icon);
    setEditType(area.type);
  };

  const handleSaveEdit = async (area: Area) => {
    if (!editName.trim()) return;
    await onUpdateArea(area.id, {
      name: editName.trim(),
      color: editColor,
      icon: editIcon,
      type: editType,
      sortOrder: area.sortOrder,
      archived: area.archived,
    });
    setEditingId(null);
  };

  const handleCreateAreaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onCreateArea({
      name: newName.trim(),
      color: newColor,
      icon: newIcon,
      type: newType,
      sortOrder: areas.length,
    });
    setNewName('');
    setShowAddArea(false);
  };

  const handleMoveArea = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= activeAreas.length) return;
    const reordered = [...activeAreas];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    await onReorderAreas([...reordered, ...archivedAreas]);
  };

  const handleConnectClick = async () => {
    setConnectingCalendar(true);
    try {
      await onConnectGoogleCalendar();
    } finally {
      setConnectingCalendar(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    setDisconnectingCalendar(true);
    try {
      await onDisconnectGoogleCalendar();
      setDisconnectConfirmOpen(false);
    } finally {
      setDisconnectingCalendar(false);
    }
  };

  const handleToggleCalendarEnabled = async (calendarId: string) => {
    const next = calendarSettings.calendars.map((c) =>
      c.calendarId === calendarId ? { ...c, enabled: !c.enabled } : c
    );
    await onUpdateCalendarConfig(next, calendarSettings.keywordRules);
  };

  const handleCalendarAreaChange = async (
    calendarId: string,
    areaId: string
  ) => {
    const next = calendarSettings.calendars.map((c) =>
      c.calendarId === calendarId
        ? { ...c, defaultAreaId: areaId || null }
        : c
    );
    await onUpdateCalendarConfig(next, calendarSettings.keywordRules);
  };

  const handleCalendarColorChange = async (
    calendarId: string,
    color: string
  ) => {
    const next = calendarSettings.calendars.map((c) =>
      c.calendarId === calendarId ? { ...c, color } : c
    );
    await onUpdateCalendarConfig(next, calendarSettings.keywordRules);
  };

  const handleAddKeywordRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newKeyword.trim();
    if (!clean || !newRuleAreaId) return;
    const nextRule: CalendarKeywordRule = {
      id: `rule_${Date.now().toString(36)}`,
      keyword: clean,
      areaId: newRuleAreaId,
    };
    await onUpdateCalendarConfig(calendarSettings.calendars, [
      ...calendarSettings.keywordRules,
      nextRule,
    ]);
    setNewKeyword('');
  };

  const handleDeleteKeywordRule = async (ruleId: string) => {
    const nextRules = calendarSettings.keywordRules.filter(
      (r) => r.id !== ruleId
    );
    await onUpdateCalendarConfig(calendarSettings.calendars, nextRules);
  };

  const lastSyncedText = calendarSettings.lastSyncedAt
    ? calendarSettings.lastSyncedAt.toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'Not synced yet';

  return (
    <div className="space-y-8 pb-24 lg:pb-12 max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Connect Google Calendar, customize your life and work areas, and adjust planner behavior.
        </p>
      </div>

      {/* Google Calendar Integration Section */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Google Calendar (Read-Only)
              </h2>
              {calendarSettings.connected ? (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Connected as{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {calendarSettings.connectedEmail || userEmail}
                  </span>
                  {' · '}Last synced {lastSyncedText}
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Sync read-only events into your Today, Upcoming, and Area views.
                </p>
              )}
            </div>
          </div>

          {!calendarSettings.connected ? (
            <button
              type="button"
              onClick={handleConnectClick}
              disabled={connectingCalendar}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 shadow-2xs disabled:opacity-50"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              {connectingCalendar ? 'Connecting...' : 'Connect Google Calendar'}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {calendarTokenExpired ? (
                <button
                  type="button"
                  onClick={handleConnectClick}
                  disabled={connectingCalendar}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 whitespace-nowrap shrink-0"
                >
                  {connectingCalendar ? 'Reconnecting...' : 'Reconnect'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSyncCalendarNow}
                  disabled={isSyncingCalendar}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSyncingCalendar ? 'animate-spin' : ''}`}
                  />
                  {isSyncingCalendar ? 'Syncing...' : 'Sync now'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setDisconnectConfirmOpen(true)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Unlink className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </div>
          )}
        </div>

        {/* Token expired / error notices */}
        {calendarSettings.connected && calendarTokenExpired && (
          <div className="px-5 py-3 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-100 dark:border-amber-900/40 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
            <span>
              Your Google Calendar session has expired. Your last synced events remain visible offline — click Reconnect to resume syncing.
            </span>
          </div>
        )}

        {calendarSyncError && (
          <div className="px-5 py-3 bg-rose-50/70 dark:bg-rose-950/30 border-b border-rose-100 dark:border-rose-900/40 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{calendarSyncError}</span>
          </div>
        )}

        {/* Disconnect Confirmation Dialog */}
        {disconnectConfirmOpen && (
          <div className="p-5 bg-rose-50/60 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-rose-800 dark:text-rose-200">
              <strong>Disconnect Google Calendar?</strong> This will remove the stored connection token and delete all synced calendar events from your planner. Your tasks will remain untouched.
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDisconnectConfirmOpen(false)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDisconnect}
                disabled={disconnectingCalendar}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
              >
                {disconnectingCalendar ? 'Disconnecting...' : 'Confirm Disconnect'}
              </button>
            </div>
          </div>
        )}

        {/* Calendar Picker & Area/Color Mappings */}
        {calendarSettings.connected && (
          <div className="p-5 space-y-6">
            <div className="space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Calendars to Sync
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tick calendars to sync and map each to a default area and color.
                </p>
              </div>

              {calendarSettings.calendars.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No calendars found. Click Reconnect to refresh your calendar list.
                </p>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {calendarSettings.calendars.map((cal) => (
                    <div
                      key={cal.calendarId}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <label className="flex items-center gap-3 cursor-pointer min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={cal.enabled}
                          onChange={() =>
                            handleToggleCalendarEnabled(cal.calendarId)
                          }
                          className="w-4 h-4 rounded accent-sky-600 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {cal.summary}
                            {cal.primary ? ' (Primary)' : ''}
                          </div>
                        </div>
                      </label>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={cal.defaultAreaId || ''}
                          onChange={(e) =>
                            handleCalendarAreaChange(
                              cal.calendarId,
                              e.target.value
                            )
                          }
                          aria-label={`Default area for ${cal.summary}`}
                          className="min-h-[38px] px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
                        >
                          <option value="">No area (Neutral)</option>
                          {activeAreas.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>

                        <input
                          type="color"
                          value={cal.color}
                          onChange={(e) =>
                            handleCalendarColorChange(
                              cal.calendarId,
                              e.target.value
                            )
                          }
                          aria-label={`Color for ${cal.summary}`}
                          className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent cursor-pointer p-0.5"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Optional Keyword Rules */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Keyword Mapping Rules (Optional)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Match event titles to override the calendar's default area (e.g., title contains "Coaching" maps to Coaching).
                </p>
              </div>

              {calendarSettings.keywordRules.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {calendarSettings.keywordRules.map((rule) => {
                    const matchedArea = areas.find((a) => a.id === rule.areaId);
                    return (
                      <div
                        key={rule.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="text-slate-700 dark:text-slate-200">
                          Title contains{' '}
                          <span className="font-semibold">"{rule.keyword}"</span>{' '}
                          →{' '}
                          <span className="font-semibold inline-flex items-center gap-1.5">
                            {matchedArea && (
                              <span
                                className="w-2 h-2 rounded-full inline-block"
                                style={{ backgroundColor: matchedArea.color }}
                              />
                            )}
                            {matchedArea ? matchedArea.name : 'Unknown area'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteKeywordRule(rule.id)}
                          aria-label={`Remove rule for ${rule.keyword}`}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <form
                onSubmit={handleAddKeywordRule}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <input
                  type="text"
                  value={newKeyword}
                  onChange={(e) => setNewKeyword(e.target.value)}
                  placeholder='Title contains (e.g., "Coaching")'
                  maxLength={80}
                  className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
                <select
                  value={newRuleAreaId}
                  onChange={(e) => setNewRuleAreaId(e.target.value)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="">Map to area...</option>
                  {activeAreas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!newKeyword.trim() || !newRuleAreaId}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  Add Rule
                </button>
              </form>
            </div>
          </div>
        )}
      </section>

      {/* Subtask & Theme Preferences */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Auto-complete parent task
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-lg">
              Automatically mark a parent task as done when its last open subtask is checked.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoCompleteParent}
            onClick={() =>
              onUpdateSettings({
                autoCompleteParent: !settings.autoCompleteParent,
              })
            }
            className={`min-h-[32px] w-12 rounded-full p-1 transition-colors shrink-0 flex items-center ${
              settings.autoCompleteParent
                ? 'bg-sky-600 justify-end'
                : 'bg-slate-200 dark:bg-slate-700 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
          </button>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Appearance
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Follows your device system setting by default.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 self-start sm:self-auto">
            {(
              [
                { mode: 'system', label: 'System', icon: Monitor },
                { mode: 'light', label: 'Light', icon: Sun },
                { mode: 'dark', label: 'Dark', icon: Moon },
              ] as {
                mode: ThemeMode;
                label: string;
                icon: React.FC<{ className?: string }>;
              }[]
            ).map(({ mode, label, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ themeMode: mode })}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  settings.themeMode === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Areas Management Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Areas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add, rename, recolor, reorder, or archive your areas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddArea((prev) => !prev)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Area
          </button>
        </div>

        {showAddArea && (
          <form
            onSubmit={handleCreateAreaSubmit}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Create New Area
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Area Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Side Projects, Reading..."
                  required
                  maxLength={80}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Area Type
                </label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as AreaType)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                >
                  {Object.values(AREA_MODULE_DESCRIPTORS).map((desc) => (
                    <option key={desc.type} value={desc.type}>
                      {desc.label} ({desc.type})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Color Accent
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {AREA_COLOR_PALETTE.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setNewColor(c.value)}
                    aria-label={c.name}
                    style={{ backgroundColor: c.value }}
                    className={`w-8 h-8 rounded-xl flex items-center justify-center text-white transition-transform ${
                      newColor === c.value
                        ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-105'
                        : ''
                    }`}
                  >
                    {newColor === c.value && <Check className="w-4 h-4" />}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Icon
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {AREA_ICON_OPTIONS.map((iconName) => (
                  <button
                    key={iconName}
                    type="button"
                    onClick={() => setNewIcon(iconName)}
                    className={`min-h-[40px] min-w-[40px] rounded-xl border flex items-center justify-center transition-colors ${
                      newIcon === iconName
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <AreaIcon name={iconName} className="w-4 h-4" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddArea(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
              >
                Create Area
              </button>
            </div>
          </form>
        )}

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {activeAreas.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No active areas. Create a new area above or unarchive an existing one.
            </div>
          ) : (
            activeAreas.map((area, idx) => {
              const isEditing = editingId === area.id;

              if (isEditing) {
                return (
                  <div
                    key={area.id}
                    className="p-4 space-y-4 bg-slate-50/60 dark:bg-slate-800/30"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        maxLength={80}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                      />
                      <select
                        value={editType}
                        onChange={(e) => setEditType(e.target.value as AreaType)}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                      >
                        {Object.values(AREA_MODULE_DESCRIPTORS).map((desc) => (
                          <option key={desc.type} value={desc.type}>
                            {desc.label} ({desc.type})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {AREA_COLOR_PALETTE.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          onClick={() => setEditColor(c.value)}
                          style={{ backgroundColor: c.value }}
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-white ${
                            editColor === c.value
                              ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white'
                              : ''
                          }`}
                        >
                          {editColor === c.value && <Check className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {AREA_ICON_OPTIONS.map((iconName) => (
                        <button
                          key={iconName}
                          type="button"
                          onClick={() => setEditIcon(iconName)}
                          className={`min-h-[36px] min-w-[36px] rounded-lg border flex items-center justify-center ${
                            editIcon === iconName
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <AreaIcon name={iconName} className="w-4 h-4" />
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(area)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Save
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={area.id}
                  className="p-3.5 sm:px-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: area.color }}
                    >
                      <AreaIcon name={area.icon} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {area.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Type: {area.type}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveArea(idx, -1)}
                      aria-label={`Move ${area.name} up`}
                      className="min-h-[40px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === activeAreas.length - 1}
                      onClick={() => handleMoveArea(idx, 1)}
                      aria-label={`Move ${area.name} down`}
                      className="min-h-[40px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditing(area)}
                      aria-label={`Edit ${area.name}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleArchiveArea(area.id, true)}
                      aria-label={`Archive ${area.name}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Archive area"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {archivedAreas.length > 0 && (
          <div className="pt-4 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Archived Areas ({archivedAreas.length})
            </h3>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {archivedAreas.map((area) => (
                <div
                  key={area.id}
                  className="p-3.5 sm:px-4 flex items-center justify-between gap-3 opacity-75"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: area.color }}
                    >
                      <AreaIcon name={area.icon} className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300 truncate">
                      {area.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleArchiveArea(area.id, false)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    <ArchiveRestore className="w-3.5 h-3.5" />
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Account & Install App */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Account
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Signed in as {userEmail || 'Authenticated User'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
};
