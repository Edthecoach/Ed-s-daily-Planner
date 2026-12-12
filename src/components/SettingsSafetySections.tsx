import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  Keyboard,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { APP_NAME, APP_VERSION } from '../constants/appVersion';
import {
  Area,
  SafetyAndSearchSettingsPatch,
  UserSettings,
} from '../types/planner';
import { TrashItem } from '../types/trash';
import {
  BACKUP_COLLECTION_KEYS,
  BACKUP_COLLECTION_LABELS,
  BackupValidationResult,
  CadenceBackupFile,
  validateBackupFile,
} from '../backup/backupService';
import { BackupRestoreSummary } from '../backup/backupExecutor';
import { TRASH_RETENTION_DAYS } from '../services/trashRepository';

interface SettingsSafetySectionsProps {
  settings: UserSettings;
  areas: Area[];
  trashItems: TrashItem[];
  calendarConnected: boolean;
  onUpdateSafetyAndSearch: (patch: SafetyAndSearchSettingsPatch) => Promise<void>;
  onExportFullJson: () => Promise<void>;
  onExportTasksCsv: () => void;
  onExportWorkoutsCsv: () => void;
  onExportWordLogsCsv: () => void;
  onExecuteRestore: (
    backup: CadenceBackupFile,
    mode: 'merge' | 'replace'
  ) => Promise<BackupRestoreSummary>;
  onRestoreTrashItem: (item: TrashItem) => Promise<void>;
  onPermanentlyDeleteTrashItem: (itemId: string) => Promise<void>;
  onOpenOnboarding: () => void;
  onOpenShortcuts: () => void;
}

const SECURITY_AUDIT_CHECKS: {
  title: string;
  status: 'pass' | 'info';
  detail: string;
}[] = [
  {
    title: 'Owner-only Firestore security rules',
    status: 'pass',
    detail:
      'All 31 Firestore collections require verified sign-in, enforce ownerId == request.auth.uid, validate types/sizes, and fall back to deny-all.',
  },
  {
    title: 'Zero private secrets in client bundle',
    status: 'pass',
    detail:
      'No private API keys, OAuth client secrets, or refresh tokens are stored in client source or exported backups.',
  },
  {
    title: 'Google Calendar token lifecycle',
    status: 'info',
    detail:
      'Calendar OAuth access tokens stay strictly in memory (never written to localStorage or Firestore) and are revoked via Google OAuth revoke on disconnect.',
  },
  {
    title: 'Privacy-safe push notification payloads',
    status: 'pass',
    detail:
      'Prayer reminders send only "Time to pray", and Morning Digest / coaching alerts redact client names when hidden in Coaching settings.',
  },
  {
    title: 'PIN lock enforced in Global Search',
    status: 'pass',
    detail:
      'When Coaching or Prayer PIN lock is enabled and locked, matching private items stay hidden until unlocked.',
  },
  {
    title: 'Backup sanitization & CSV formula safety',
    status: 'pass',
    detail:
      'JSON backups omit push device tokens, PIN hashes, and calendar tokens; CSV exports neutralize spreadsheet formula prefixes.',
  },
];

function getDaysRemaining(expiresAt: Date | null): number {
  if (!expiresAt) return TRASH_RETENTION_DAYS;
  const diff = expiresAt.getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

export const SettingsSafetySections: React.FC<SettingsSafetySectionsProps> = ({
  settings,
  areas,
  trashItems,
  calendarConnected,
  onUpdateSafetyAndSearch,
  onExportFullJson,
  onExportTasksCsv,
  onExportWorkoutsCsv,
  onExportWordLogsCsv,
  onExecuteRestore,
  onRestoreTrashItem,
  onPermanentlyDeleteTrashItem,
  onOpenOnboarding,
  onOpenShortcuts,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exportingJson, setExportingJson] = useState(false);
  const [validation, setValidation] = useState<BackupValidationResult | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [replaceConfirmText, setReplaceConfirmText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importBanner, setImportBanner] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [busyTrashId, setBusyTrashId] = useState<string | null>(null);

  const areasMap = useMemo(() => {
    const m = new Map<string, Area>();
    for (const a of areas) m.set(a.id, a);
    return m;
  }, [areas]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportBanner(null);
    setReplaceConfirmText('');
    setSelectedFileName(file.name);
    try {
      const text = await file.text();
      const result = validateBackupFile(text);
      setValidation(result);
    } catch {
      setValidation({
        valid: false,
        errors: ['Could not read the selected file.'],
        warnings: [],
        meta: null,
        counts: {},
        totalItems: 0,
        normalized: null,
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!validation?.valid || !validation.normalized) return;
    if (importMode === 'replace' && replaceConfirmText.trim() !== 'REPLACE ALL') {
      return;
    }
    setIsImporting(true);
    setImportBanner(null);
    try {
      const summary = await onExecuteRestore(validation.normalized, importMode);
      setImportBanner({
        kind: 'success',
        message:
          importMode === 'replace'
            ? `Restored ${summary.createdCount.toLocaleString()} items (replaced ${summary.deletedCount.toLocaleString()} existing items).`
            : `Merge complete: ${summary.createdCount.toLocaleString()} added, ${summary.updatedCount.toLocaleString()} updated, ${summary.skippedCount.toLocaleString()} newer local items kept.`,
      });
      setValidation(null);
      setSelectedFileName(null);
      setReplaceConfirmText('');
    } catch (err) {
      setImportBanner({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Restore failed. Your existing data was left intact where possible.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Global Search & Privacy */}
      <section
        id="settings-search"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 scroll-mt-20"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Search className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Global Search & Privacy
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Choose whether private Prayer requests or Coaching notes appear in global search (⌘K / Ctrl+K). When PIN lock is on, locked items always stay hidden until unlocked.
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 cursor-pointer">
            <div>
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Exclude Prayer requests from search
              </span>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Keeps prayer titles, names, and notes out of global search results completely.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.searchExcludePrayer}
              onChange={(e) =>
                void onUpdateSafetyAndSearch({
                  searchExcludePrayer: e.target.checked,
                })
              }
              className="w-4 h-4 accent-sky-600 shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 cursor-pointer">
            <div>
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Exclude Coaching clients & session notes from search
              </span>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hides client profiles, coaching session notes, and client follow-up tasks from search.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.searchExcludeCoaching}
              onChange={(e) =>
                void onUpdateSafetyAndSearch({
                  searchExcludeCoaching: e.target.checked,
                })
              }
              className="w-4 h-4 accent-sky-600 shrink-0"
            />
          </label>
        </div>
      </section>

      {/* 2. Backup, Restore & CSV Exports */}
      <section
        id="settings-backup"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-5 scroll-mt-20"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Backup, Restore & Exports
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Download a complete JSON backup of every collection (tokens and PIN hashes are excluded automatically), or export CSV spreadsheets.
              </p>
            </div>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 sm:text-right shrink-0 tabular-nums">
            <span className="block font-medium text-slate-700 dark:text-slate-300">
              Last backup
            </span>
            <span>{settings.lastBackupDate || 'Never exported'}</span>
          </div>
        </div>

        {/* Full Export & CSV Actions */}
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={exportingJson}
            onClick={async () => {
              setExportingJson(true);
              try {
                await onExportFullJson();
              } finally {
                setExportingJson(false);
              }
            }}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exportingJson ? 'Preparing JSON…' : 'Export all data (JSON)'}
          </button>

          <button
            type="button"
            onClick={onExportTasksCsv}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-4 h-4 text-slate-400" />
            Tasks CSV
          </button>

          <button
            type="button"
            onClick={onExportWorkoutsCsv}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-4 h-4 text-slate-400" />
            Workouts CSV
          </button>

          <button
            type="button"
            onClick={onExportWordLogsCsv}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-4 h-4 text-slate-400" />
            Word-count log CSV
          </button>
        </div>

        {/* Monthly Backup Reminder Toggle */}
        <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 cursor-pointer">
          <div>
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Monthly backup reminder
            </span>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sends a gentle notification on the 1st of the month if you have not exported a backup in the past month. Off by default.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.backupReminderEnabled}
            onChange={(e) =>
              void onUpdateSafetyAndSearch({
                backupReminderEnabled: e.target.checked,
              })
            }
            className="w-4 h-4 accent-sky-600 shrink-0"
          />
        </label>

        {/* Import Data */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Import data from JSON backup
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Files are validated and previewed before anything is written to Firestore.
              </p>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Upload className="w-4 h-4" />
                Choose backup JSON…
              </button>
            </div>
          </div>

          {importBanner && (
            <div
              role="status"
              className={`p-3 rounded-xl border text-xs ${
                importBanner.kind === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
              }`}
            >
              {importBanner.message}
            </div>
          )}

          {validation && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {selectedFileName || 'Backup preview'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setValidation(null);
                    setSelectedFileName(null);
                    setReplaceConfirmText('');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Cancel
                </button>
              </div>

              {!validation.valid ? (
                <div className="space-y-1 text-xs text-rose-700 dark:text-rose-300">
                  {validation.errors.map((err, i) => (
                    <p key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <span>{err}</span>
                    </p>
                  ))}
                </div>
              ) : (
                <>
                  <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                    <span>App version: v{validation.meta?.appVersion}</span>
                    <span>
                      Exported:{' '}
                      {validation.meta?.exportedAt
                        ? new Date(validation.meta.exportedAt).toLocaleString()
                        : '—'}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {validation.totalItems.toLocaleString()} total records
                    </span>
                  </div>

                  {/* Collection counts preview */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px] max-h-40 overflow-y-auto pr-1">
                    {BACKUP_COLLECTION_KEYS.filter(
                      (k) => (validation.counts[k] ?? 0) > 0
                    ).map((k) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
                      >
                        <span className="text-slate-600 dark:text-slate-300 truncate">
                          {BACKUP_COLLECTION_LABELS[k]}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {validation.counts[k]}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Mode selector */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label
                      className={`p-3 rounded-xl border cursor-pointer ${
                        importMode === 'merge'
                          ? 'border-sky-400 dark:border-sky-600 bg-sky-50/70 dark:bg-sky-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="backupImportMode"
                          checked={importMode === 'merge'}
                          onChange={() => setImportMode('merge')}
                        />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Merge (recommended)
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        Adds missing records and only updates items when the backup copy is newer.
                      </p>
                    </label>

                    <label
                      className={`p-3 rounded-xl border cursor-pointer ${
                        importMode === 'replace'
                          ? 'border-rose-400 dark:border-rose-600 bg-rose-50/70 dark:bg-rose-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="backupImportMode"
                          checked={importMode === 'replace'}
                          onChange={() => setImportMode('replace')}
                        />
                        <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                          Replace all
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        Deletes current planner records first, then restores everything from this file.
                      </p>
                    </label>
                  </div>

                  {importMode === 'replace' && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 space-y-2">
                      <p className="text-xs font-medium text-rose-800 dark:text-rose-200">
                        This permanently replaces your existing planner collections. Type{' '}
                        <code className="font-mono font-bold">REPLACE ALL</code> to confirm:
                      </p>
                      <input
                        type="text"
                        value={replaceConfirmText}
                        onChange={(e) => setReplaceConfirmText(e.target.value)}
                        placeholder="REPLACE ALL"
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={
                      isImporting ||
                      (importMode === 'replace' &&
                        replaceConfirmText.trim() !== 'REPLACE ALL')
                    }
                    onClick={() => void handleConfirmImport()}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-40 ${
                      importMode === 'replace'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-sky-600 hover:bg-sky-700'
                    }`}
                  >
                    {isImporting
                      ? 'Restoring data…'
                      : importMode === 'replace'
                      ? 'Replace all planner data'
                      : 'Merge backup into planner'}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 3. 30-Day Trash */}
      <section
        id="settings-trash"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 scroll-mt-20"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Trash2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Trash ({trashItems.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Deleted tasks, projects, and writing notes stay here for {TRASH_RETENTION_DAYS} days before permanent removal.
              </p>
            </div>
          </div>
        </div>

        {trashItems.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            Trash is empty.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
            {trashItems.map((item) => {
              const area = item.areaId ? areasMap.get(item.areaId) : null;
              const daysLeft = getDaysRemaining(item.expiresAt);
              const isBusy = busyTrashId === item.id;
              return (
                <div
                  key={item.id}
                  className="px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {item.itemType}
                      </span>
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {area ? area.name : 'Inbox'} · {daysLeft}{' '}
                      {daysLeft === 1 ? 'day' : 'days'} remaining
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyTrashId(item.id);
                        try {
                          await onRestoreTrashItem(item);
                        } finally {
                          setBusyTrashId(null);
                        }
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyTrashId(item.id);
                        try {
                          await onPermanentlyDeleteTrashItem(item.id);
                        } finally {
                          setBusyTrashId(null);
                        }
                      }}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
                    >
                      Delete forever
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Security Checklist */}
      <section
        id="settings-security"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 scroll-mt-20"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Security & Privacy Checklist
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Summary of the security review across Firestore rules, tokens, backups, and notifications. See <code className="font-mono">SECURITY.md</code> for full technical notes.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
          {SECURITY_AUDIT_CHECKS.map((check) => (
            <div
              key={check.title}
              className="px-4 py-3 flex items-start gap-3 bg-white dark:bg-slate-900"
            >
              {check.status === 'pass' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                    {check.title}
                  </p>
                  <span
                    className={`text-[11px] font-semibold shrink-0 ${
                      check.status === 'pass'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-sky-700 dark:text-sky-400'
                    }`}
                  >
                    {check.status === 'pass' ? 'Verified' : 'Documented'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {check.detail}
                </p>
              </div>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Current account posture: Coaching PIN {settings.coachingPinEnabled ? 'ON' : 'OFF'} · Prayer PIN{' '}
          {settings.churchPrayerPinRequired ? 'ON' : 'OFF'} · Google Calendar{' '}
          {calendarConnected ? 'Connected (read-only)' : 'Not connected'}
        </p>
      </section>

      {/* 5. About & Setup */}
      <section
        id="settings-about"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 scroll-mt-20"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
              <Info className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                About {APP_NAME}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Version {APP_VERSION} · Offline-capable PWA backed by Cloud Firestore
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onOpenOnboarding}
            className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Run quick setup again
          </button>

          <button
            type="button"
            onClick={onOpenShortcuts}
            className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Keyboard className="w-4 h-4 text-slate-500" />
            Keyboard shortcuts (?)
          </button>
        </div>
      </section>
    </div>
  );
};
