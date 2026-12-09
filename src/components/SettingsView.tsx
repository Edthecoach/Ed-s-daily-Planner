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
import { AreaIcon } from './AreaIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  userEmail: string | null;
  settings: UserSettings;
  areas: Area[];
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

  return (
    <div className="space-y-8 pb-24 lg:pb-12 max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Customize your life and work areas, subtask behavior, and display preferences.
        </p>
      </div>

      {/* Subtask & Theme Preferences */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {/* Auto-Complete Parent Task Setting */}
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
              onUpdateSettings({ autoCompleteParent: !settings.autoCompleteParent })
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

        {/* Theme Mode Setting */}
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
              ] as { mode: ThemeMode; label: string; icon: React.FC<{ className?: string }> }[]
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

        {/* Add Area Form */}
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

            {/* Color Picker */}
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
                      newColor === c.value ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-105' : ''
                    }`}
                  >
                    {newColor === c.value && <Check className="w-4 h-4" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Icon Picker */}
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

        {/* Active Areas List */}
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
                  <div key={area.id} className="p-4 space-y-4 bg-slate-50/60 dark:bg-slate-800/30">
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
                            editColor === c.value ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white' : ''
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

        {/* Archived Areas */}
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
