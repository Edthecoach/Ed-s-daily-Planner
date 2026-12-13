import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import { enableNetwork, waitForPendingWrites } from 'firebase/firestore';
import { db } from '../firebase';

type SyncBannerState = 'online' | 'offline' | 'syncing' | 'synced';

export const OfflineIndicator: React.FC = () => {
  const [state, setState] = useState<SyncBannerState>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
  );

  useEffect(() => {
    let syncedTimer: number | null = null;

    const handleOffline = () => {
      if (syncedTimer) window.clearTimeout(syncedTimer);
      setState('offline');
    };

    const handleOnline = () => {
      setState('syncing');
      enableNetwork(db)
        .catch(() => {})
        .then(() => waitForPendingWrites(db))
        .then(() => {
          setState('synced');
          syncedTimer = window.setTimeout(() => {
            setState('online');
          }, 3500);
        })
        .catch(() => {
          setState('online');
        });
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (syncedTimer) window.clearTimeout(syncedTimer);
    };
  }, []);

  if (state === 'online') return null;

  if (state === 'syncing') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mb-4 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-sky-900 dark:text-sky-200"
      >
        <RefreshCw className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400 animate-spin" />
        <span>
          Back online — syncing your queued offline changes (newest edits win automatically)…
        </span>
      </div>
    );
  }

  if (state === 'synced') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mb-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-emerald-900 dark:text-emerald-200"
      >
        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>All offline changes are synced.</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200"
    >
      <WifiOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>
        You are offline. Cached planner data stays available, and edits you make now will sync automatically when you reconnect.
      </span>
    </div>
  );
};
