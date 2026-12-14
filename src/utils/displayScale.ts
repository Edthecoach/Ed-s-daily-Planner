export type TextScaleMode = 'compact' | 'comfortable' | 'large';

const STORAGE_KEY = 'cadence_text_scale';

export function getSavedTextScale(): TextScaleMode {
  if (typeof window === 'undefined') return 'comfortable';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'compact' || raw === 'comfortable' || raw === 'large') {
      return raw;
    }
  } catch {
    // Ignore storage access errors in private browsing
  }
  return 'comfortable';
}

export function applyTextScale(mode: TextScaleMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.textScale = mode;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Ignore storage access errors
    }
  }
}
