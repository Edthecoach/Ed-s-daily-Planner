import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Clock,
  Filter,
  Lock,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Area } from '../types/planner';
import {
  querySearchIndex,
  SEARCH_TYPE_LABELS,
  SEARCH_TYPE_ORDER,
  SearchHit,
  SearchIndexedDoc,
  SearchItemType,
  SnippetPart,
} from '../search/searchEngine';

const RECENT_SEARCHES_KEY = 'cadence_recent_searches_v1';
const MAX_RECENT_SEARCHES = 8;

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function saveRecentSearches(items: string[]): void {
  try {
    localStorage.setItem(
      RECENT_SEARCHES_KEY,
      JSON.stringify(items.slice(0, MAX_RECENT_SEARCHES))
    );
  } catch {
    // ignore storage quota failures
  }
}

interface GlobalSearchModalProps {
  open: boolean;
  index: SearchIndexedDoc[];
  areas: Area[];
  excludePrayer: boolean;
  excludeCoaching: boolean;
  coachingPinLocked: boolean;
  prayerPinLocked: boolean;
  onClose: () => void;
  onSelectHit: (doc: SearchIndexedDoc) => void;
  onRequestUnlockCoaching: () => void;
  onRequestUnlockPrayer: () => void;
}

const HighlightedText: React.FC<{ parts: SnippetPart[] }> = ({ parts }) => (
  <>
    {parts.map((part, idx) =>
      part.highlight ? (
        <mark
          key={idx}
          className="bg-amber-200/80 dark:bg-amber-500/35 text-slate-900 dark:text-amber-100 rounded px-0.5 font-medium"
        >
          {part.text}
        </mark>
      ) : (
        <React.Fragment key={idx}>{part.text}</React.Fragment>
      )
    )}
  </>
);

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  index,
  areas,
  excludePrayer,
  excludeCoaching,
  coachingPinLocked,
  prayerPinLocked,
  onClose,
  onSelectHit,
  onRequestUnlockCoaching,
  onRequestUnlockPrayer,
}) => {
  const [queryText, setQueryText] = useState('');
  const [selectedType, setSelectedType] = useState<SearchItemType | 'all'>('all');
  const [selectedAreaId, setSelectedAreaId] = useState<string>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadRecentSearches()
  );
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setActiveIndex(0);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
    }
  }, [open]);

  const hasActiveFilters =
    selectedType !== 'all' ||
    selectedAreaId !== '' ||
    dateFrom !== '' ||
    dateTo !== '';

  const shouldShowResults = queryText.trim().length > 0 || hasActiveFilters;

  const result = useMemo(() => {
    if (!open || !shouldShowResults) {
      return {
        hits: [] as SearchHit[],
        grouped: [],
        totalMatched: 0,
        hiddenByCoachingPin: 0,
        hiddenByPrayerPin: 0,
      };
    }
    return querySearchIndex(index, queryText, {
      types: selectedType === 'all' ? undefined : [selectedType],
      areaId: selectedAreaId || null,
      dateFrom: dateFrom || null,
      dateTo: dateTo || null,
      excludePrayer,
      excludeCoaching,
      coachingPinLocked,
      prayerPinLocked,
      maxResults: 60,
    });
  }, [
    open,
    shouldShowResults,
    index,
    queryText,
    selectedType,
    selectedAreaId,
    dateFrom,
    dateTo,
    excludePrayer,
    excludeCoaching,
    coachingPinLocked,
    prayerPinLocked,
  ]);

  const flatHits = useMemo(
    () => result.grouped.flatMap((g) => g.items),
    [result.grouped]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [queryText, selectedType, selectedAreaId, dateFrom, dateTo]);

  const commitRecentSearch = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = [
        clean,
        ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
      ].slice(0, MAX_RECENT_SEARCHES);
      saveRecentSearches(next);
      return next;
    });
  };

  const handleChooseHit = (doc: SearchIndexedDoc) => {
    commitRecentSearch(queryText);
    onSelectHit(doc);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (flatHits.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatHits.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatHits.length) % flatHits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatHits[activeIndex];
      if (target) handleChooseHit(target.doc);
    }
  };

  const clearFilters = () => {
    setSelectedType('all');
    setSelectedAreaId('');
    setDateFrom('');
    setDateTo('');
  };

  if (!open) return null;

  let runningRowIdx = 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 backdrop-blur-[2px] p-2.5 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:pt-14 sm:px-6 overflow-y-auto overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]">
        {/* Search Input Header */}
        <div className="flex items-center gap-2 px-3.5 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-5 h-5 text-slate-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search tasks, events, projects, notes…"
            aria-label="Search across Cadence"
            className="flex-1 min-w-0 min-h-[44px] bg-transparent text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => setQueryText('')}
              aria-label="Clear search text"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-label="Toggle search filters"
            className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              showFilters || hasActiveFilters
                ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">Filters</span>
            {hasActiveFilters && (
              <span className="w-1.5 h-1.5 rounded-full bg-sky-600 dark:bg-sky-400" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="min-h-[44px] min-w-[44px] -mr-1 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Optional Filter Drawer */}
        {showFilters && (
          <div className="px-4 py-3 bg-slate-50/90 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Type
              </label>
              <select
                value={selectedType}
                onChange={(e) =>
                  setSelectedType(e.target.value as SearchItemType | 'all')
                }
                className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm sm:text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="all">All types</option>
                {SEARCH_TYPE_ORDER.map((t) => (
                  <option key={t} value={t}>
                    {SEARCH_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Area
              </label>
              <select
                value={selectedAreaId}
                onChange={(e) => setSelectedAreaId(e.target.value)}
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="">All areas</option>
                <option value="__inbox__">Inbox (No area)</option>
                {areas
                  .filter((a) => !a.archived)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                From date
              </label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                To date
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
                />
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 shrink-0"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {!shouldShowResults ? (
            <div className="p-4 sm:p-5 space-y-5">
              {recentSearches.length > 0 ? (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      Recent searches
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRecentSearches([]);
                        saveRecentSearches([]);
                      }}
                      className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setQueryText(term)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-6">
                  <Search className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Search across your entire planner
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Tasks, subtasks, calendar events, projects, milestones, coaching clients and sessions, writing ideas, people, prayer requests, sermon prep, maintenance, and lists.
                  </p>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="tabular-nums">
                  {index.length.toLocaleString()} indexed items · typo-tolerant
                </span>
                <div className="flex items-center gap-2">
                  {excludePrayer && <span>Prayer excluded in Settings</span>}
                  {excludeCoaching && <span>Coaching excluded in Settings</span>}
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* PIN lock notice banners if protected items matched */}
              {(result.hiddenByCoachingPin > 0 || result.hiddenByPrayerPin > 0) && (
                <div className="px-4 py-3 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200/80 dark:border-amber-900/50 space-y-2">
                  {result.hiddenByCoachingPin > 0 && (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {result.hiddenByCoachingPin}{' '}
                          {result.hiddenByCoachingPin === 1 ? 'match' : 'matches'} in
                          Coaching hidden while PIN lock is active.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRequestUnlockCoaching();
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 shrink-0"
                      >
                        Unlock Coaching
                      </button>
                    </div>
                  )}
                  {result.hiddenByPrayerPin > 0 && (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {result.hiddenByPrayerPin}{' '}
                          {result.hiddenByPrayerPin === 1 ? 'match' : 'matches'} in
                          Prayer hidden while PIN lock is active.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRequestUnlockPrayer();
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 shrink-0"
                      >
                        Unlock Prayer
                      </button>
                    </div>
                  )}
                </div>
              )}

              {result.grouped.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <Filter className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    No matching items found
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Try a shorter keyword or clear your active filters.
                  </p>
                </div>
              ) : (
                result.grouped.map((group) => (
                  <section key={group.type} aria-label={group.label}>
                    <div className="px-4 py-2 bg-slate-50/80 dark:bg-slate-950/60 flex items-center justify-between">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {group.label}
                      </h3>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {group.items.length}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {group.items.map((hit) => {
                        const rowIndex = runningRowIdx++;
                        const isActive = rowIndex === activeIndex;
                        return (
                          <button
                            key={hit.doc.uid}
                            type="button"
                            onMouseEnter={() => setActiveIndex(rowIndex)}
                            onClick={() => handleChooseHit(hit.doc)}
                            className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors ${
                              isActive
                                ? 'bg-sky-50/90 dark:bg-sky-950/40'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                              style={{ backgroundColor: hit.doc.areaColor }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                  <HighlightedText parts={hit.titleParts} />
                                </p>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                                  {hit.doc.areaName}
                                </span>
                              </div>
                              {hit.doc.subtitle && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {hit.doc.subtitle}
                                </p>
                              )}
                              {hit.snippetParts.length > 0 && hit.doc.body && (
                                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-1">
                                  <HighlightedText parts={hit.snippetParts} />
                                </p>
                              )}
                            </div>
                            {hit.doc.dateYmd && (
                              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 tabular-nums shrink-0 mt-0.5">
                                <Calendar className="w-3 h-3" />
                                {hit.doc.dateYmd}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))
              )}
            </>
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/70 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <div className="hidden sm:flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>Esc Close</span>
          </div>
          <span className="tabular-nums">
            {shouldShowResults
              ? `${result.totalMatched} ${result.totalMatched === 1 ? 'result' : 'results'}${
                  result.totalMatched > result.hits.length
                    ? ` (showing top ${result.hits.length})`
                    : ''
                }`
              : 'Shortcut: ⌘K / Ctrl+K or /'}
          </span>
        </div>
      </div>
    </div>
  );
};
