import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit3,
  FileCheck2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AuthorizationRecord,
  CreateAuthorizationInput,
  UpdateAuthorizationInput,
} from '../services/authorizationRepository';
import { getOffsetDateString } from '../utils/plannerUtils';

interface UpcomingAuthorizationsSectionProps {
  authorizations: AuthorizationRecord[];
  todayStr: string;
  onCreateAuthorization: (input: CreateAuthorizationInput) => Promise<void>;
  onUpdateAuthorization: (
    authId: string,
    input: UpdateAuthorizationInput
  ) => Promise<void>;
  onDeleteAuthorization: (authId: string) => Promise<void>;
}

type AuthFilterMode = 'all' | 'active' | 'expired' | 'renewed';

function parseLocalDateNoon(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y || 2000, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

function diffCalendarDays(fromYmd: string, toYmd: string): number {
  const fromMs = parseLocalDateNoon(fromYmd).getTime();
  const toMs = parseLocalDateNoon(toYmd).getTime();
  return Math.round((toMs - fromMs) / 86_400_000);
}

function formatCalendarDate(ymd: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '—';
  const dt = parseLocalDateNoon(ymd);
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const UpcomingAuthorizationsSection: React.FC<
  UpcomingAuthorizationsSectionProps
> = ({
  authorizations,
  todayStr,
  onCreateAuthorization,
  onUpdateAuthorization,
  onDeleteAuthorization,
}) => {
  const [filter, setFilter] = useState<AuthFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [authNumber, setAuthNumber] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [expirationDate, setExpirationDate] = useState(() =>
    getOffsetDateString(90)
  );
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isExpiredRecord = (a: AuthorizationRecord): boolean =>
    a.status === 'active' && Boolean(a.expirationDate) && a.expirationDate < todayStr;

  const isCurrentActiveRecord = (a: AuthorizationRecord): boolean =>
    a.status === 'active' && (!a.expirationDate || a.expirationDate >= todayStr);

  const statusCounts = useMemo(() => {
    let active = 0;
    let expired = 0;
    let renewed = 0;
    for (const a of authorizations) {
      if (a.status === 'renewed') {
        renewed++;
      } else if (a.expirationDate && a.expirationDate < todayStr) {
        expired++;
      } else {
        active++;
      }
    }
    return {
      all: authorizations.length,
      active,
      expired,
      renewed,
    };
  }, [authorizations, todayStr]);

  const openAuthCount = statusCounts.active + statusCounts.expired;
  const overdueCount = statusCounts.expired;
  const trimmedSearch = searchQuery.trim().toLowerCase();

  const visibleAuthorizations = useMemo(() => {
    return authorizations.filter((a) => {
      if (filter === 'active' && !isCurrentActiveRecord(a)) return false;
      if (filter === 'expired' && !isExpiredRecord(a)) return false;
      if (filter === 'renewed' && a.status !== 'renewed') return false;

      if (trimmedSearch) {
        const haystack = `${a.title} ${a.authNumber} ${a.notes}`.toLowerCase();
        if (!haystack.includes(trimmedSearch)) return false;
      }
      return true;
    });
  }, [authorizations, filter, trimmedSearch, todayStr]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setAuthNumber('');
    setStartDate(todayStr);
    setExpirationDate(getOffsetDateString(90));
    setNotes('');
    setFormError(null);
    setFormOpen(false);
  };

  const openNewForm = () => {
    setEditingId(null);
    setTitle('');
    setAuthNumber('');
    setStartDate(todayStr);
    setExpirationDate(getOffsetDateString(90));
    setNotes('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (item: AuthorizationRecord) => {
    setEditingId(item.id);
    setTitle(item.title);
    setAuthNumber(item.authNumber);
    setStartDate(item.startDate || todayStr);
    setExpirationDate(item.expirationDate || todayStr);
    setNotes(item.notes);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Please enter a name or label for this authorization.');
      return;
    }
    if (!startDate || !expirationDate) {
      setFormError('Both start date and expiration date are required.');
      return;
    }
    if (expirationDate < startDate) {
      setFormError('Expiration date cannot be earlier than the start date.');
      return;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      if (editingId) {
        const existing = authorizations.find((a) => a.id === editingId);
        await onUpdateAuthorization(editingId, {
          title: trimmedTitle,
          authNumber: authNumber.trim(),
          startDate,
          expirationDate,
          status: existing?.status ?? 'active',
          notes: notes.trim(),
        });
      } else {
        await onCreateAuthorization({
          title: trimmedTitle,
          authNumber: authNumber.trim(),
          startDate,
          expirationDate,
          notes: notes.trim(),
        });
      }
      resetForm();
    } catch {
      setFormError('Could not save authorization. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleRenewed = async (item: AuthorizationRecord) => {
    await onUpdateAuthorization(item.id, {
      title: item.title,
      authNumber: item.authNumber,
      startDate: item.startDate,
      expirationDate: item.expirationDate,
      status: item.status === 'active' ? 'renewed' : 'active',
      notes: item.notes,
    });
  };

  const handleDelete = async (authId: string) => {
    setDeletingId(authId);
    try {
      await onDeleteAuthorization(authId);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      aria-labelledby="section-upcoming-authorizations"
      className="space-y-3"
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <FileCheck2 className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
          <h2
            id="section-upcoming-authorizations"
            className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate"
          >
            Upcoming Authorizations
          </h2>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            ({openAuthCount})
          </span>
          {overdueCount > 0 && (
            <span className="text-xs font-semibold text-red-600 dark:text-red-400 tabular-nums shrink-0">
              · {overdueCount} overdue
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => (formOpen ? resetForm() : openNewForm())}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {formOpen ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Add Auth</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Single-Elevation Container */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        {/* Filter Tabs + Search Bar Toolbar */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="Filter authorizations by status"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 overflow-x-auto max-w-full"
          >
            {(
              [
                { id: 'all', label: 'All', count: statusCounts.all },
                { id: 'active', label: 'Active', count: statusCounts.active },
                { id: 'expired', label: 'Expired', count: statusCounts.expired },
                { id: 'renewed', label: 'Renewed', count: statusCounts.renewed },
              ] as const
            ).map((tab) => {
              const isSelected = filter === tab.id;
              const isExpiredAlert = tab.id === 'expired' && tab.count > 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`tabular-nums ${
                      isExpiredAlert
                        ? 'text-red-600 dark:text-red-400 font-semibold'
                        : isSelected
                        ? 'text-slate-500 dark:text-slate-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64 shrink-0">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search authorizations..."
              aria-label="Search authorizations by title or reference"
              className="w-full min-h-[38px] pl-8.5 pr-8 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear authorization search"
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        {/* Inline Create / Edit Form */}
        {formOpen && (
          <form
            onSubmit={handleSubmit}
            className="p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200/80 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit authorization' : 'New authorization'}
              </h3>
            </div>

            {formError && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="auth-title-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Authorization / Client name
                </label>
                <input
                  id="auth-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Jordan Smith — Speech Therapy"
                  maxLength={200}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-number-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Auth # / Reference (optional)
                </label>
                <input
                  id="auth-number-input"
                  type="text"
                  value={authNumber}
                  onChange={(e) => setAuthNumber(e.target.value)}
                  placeholder="e.g. AUTH-2026-4812"
                  maxLength={80}
                  className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 tabular-nums"
                />
              </div>
            </div>

            {/* Two-Side Date Inputs: Left = Start Date of Auth, Right = Auth Expiration Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="auth-start-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Start Date of Auth
                </label>
                <input
                  id="auth-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-expiration-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Auth Expiration Date
                </label>
                <input
                  id="auth-expiration-date"
                  type="date"
                  value={expirationDate}
                  onChange={(e) => setExpirationDate(e.target.value)}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-notes-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Notes (optional)
              </label>
              <input
                id="auth-notes-input"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Approved units, payer contact, or renewal notes..."
                maxLength={1000}
                className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetForm}
                disabled={isSaving}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || !title.trim()}
                className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isSaving
                  ? 'Saving...'
                  : editingId
                  ? 'Save Changes'
                  : 'Save Authorization'}
              </button>
            </div>
          </form>
        )}

        {/* Two-Side Table Header (Desktop) */}
        {visibleAuthorizations.length > 0 && (
          <div className="hidden md:grid md:grid-cols-12 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
            <div className="col-span-5 px-4 py-2.5">Authorization</div>
            <div className="col-span-3 px-4 py-2.5 border-l border-slate-100 dark:border-slate-800">
              Start Date of Auth
            </div>
            <div className="col-span-3 px-4 py-2.5 border-l border-slate-100 dark:border-slate-800">
              Auth Expiration Date
            </div>
            <div className="col-span-1 px-3 py-2.5 text-right">Actions</div>
          </div>
        )}

        {/* Empty State */}
        {visibleAuthorizations.length === 0 ? (
          <div className="p-7 text-center">
            <FileCheck2 className="w-7 h-7 text-slate-300 dark:text-slate-700 mx-auto mb-2 stroke-[1.75]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {authorizations.length === 0
                ? 'No upcoming authorizations yet'
                : trimmedSearch
                ? `No authorizations match “${searchQuery.trim()}”`
                : `No ${filter} authorizations`}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {authorizations.length === 0
                ? 'Track authorization start dates alongside expiration dates. Any past-due expiration date automatically turns red based on today’s calendar date.'
                : 'Try switching status tabs or clearing your search query to view other authorizations.'}
            </p>
            {!formOpen && authorizations.length === 0 ? (
              <button
                type="button"
                onClick={openNewForm}
                className="mt-4 min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First Authorization
              </button>
            ) : (filter !== 'all' || trimmedSearch) && authorizations.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setSearchQuery('');
                }}
                className="mt-4 min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Reset filters
              </button>
            ) : null}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleAuthorizations.map((item) => {
              const isRenewed = item.status === 'renewed';
              const isOverdue =
                !isRenewed &&
                Boolean(item.expirationDate) &&
                item.expirationDate < todayStr;
              const daysUntilExpiration = item.expirationDate
                ? diffCalendarDays(todayStr, item.expirationDate)
                : 0;
              const daysUntilStart = item.startDate
                ? diffCalendarDays(todayStr, item.startDate)
                : 0;
              const isExpiringToday =
                !isRenewed && item.expirationDate === todayStr;
              const isExpiringSoon =
                !isRenewed &&
                daysUntilExpiration > 0 &&
                daysUntilExpiration <= 14;

              const startStatusText =
                daysUntilStart > 0
                  ? `Starts in ${daysUntilStart}d`
                  : daysUntilStart === 0
                  ? 'Starts today'
                  : 'Started';

              const expirationStatusText = isRenewed
                ? 'Renewed'
                : isOverdue
                ? `Overdue · ${Math.abs(daysUntilExpiration)}d ago`
                : isExpiringToday
                ? 'Expires today'
                : `In ${daysUntilExpiration}d`;

              return (
                <div
                  key={item.id}
                  className="grid grid-cols-1 md:grid-cols-12 items-stretch hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                >
                  {/* Title / Reference / Notes */}
                  <div className="md:col-span-5 px-4 py-3.5 flex flex-col justify-center min-w-0">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span
                        className={`text-sm font-medium truncate ${
                          isRenewed
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.title}
                      </span>
                      {item.authNumber && (
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                          · {item.authNumber}
                        </span>
                      )}
                    </div>
                    {item.notes && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.notes}
                      </p>
                    )}
                  </div>

                  {/* Two-Side Date Columns (Side-by-Side on BOTH Mobile and Desktop) */}
                  <div className="md:col-span-6 grid grid-cols-2 border-t md:border-t-0 md:border-l border-slate-100 dark:border-slate-800 divide-x divide-slate-100 dark:divide-slate-800">
                    {/* Left Side: Start Date of Auth */}
                    <div className="px-4 py-3 flex flex-col justify-center">
                      <span className="md:hidden text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                        Start Date of Auth
                      </span>
                      <span className="text-sm font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                        {formatCalendarDate(item.startDate)}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {startStatusText}
                      </span>
                    </div>

                    {/* Right Side: Auth Expiration Date (Turns RED if overdue based on calendar date) */}
                    <div
                      className={`px-4 py-3 flex flex-col justify-center ${
                        isOverdue
                          ? 'bg-red-50/75 dark:bg-red-950/30'
                          : ''
                      }`}
                    >
                      <span className="md:hidden text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                        Auth Expiration Date
                      </span>
                      <span
                        className={`text-sm tabular-nums inline-flex items-center gap-1.5 ${
                          isOverdue
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : isExpiringToday || isExpiringSoon
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : isRenewed
                            ? 'text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-slate-100 font-medium'
                        }`}
                      >
                        {isOverdue && (
                          <AlertCircle
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span>{formatCalendarDate(item.expirationDate)}</span>
                      </span>
                      <span
                        className={`text-xs tabular-nums mt-0.5 ${
                          isOverdue
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : isExpiringToday || isExpiringSoon
                            ? 'text-amber-700 dark:text-amber-400 font-medium'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {expirationStatusText}
                      </span>
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="md:col-span-1 px-3 py-2 md:py-3 border-t md:border-t-0 md:border-l border-slate-100 dark:border-slate-800 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => void handleToggleRenewed(item)}
                      title={
                        isRenewed
                          ? 'Mark active again'
                          : 'Mark as renewed'
                      }
                      aria-label={
                        isRenewed
                          ? `Restore ${item.title} to active`
                          : `Mark ${item.title} as renewed`
                      }
                      className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
                    >
                      {isRenewed ? (
                        <RotateCcw className="w-3.5 h-3.5" />
                      ) : (
                        <Check className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditForm(item)}
                      title="Edit authorization"
                      aria-label={`Edit ${item.title}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      disabled={deletingId === item.id}
                      title="Delete authorization"
                      aria-label={`Delete ${item.title}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
