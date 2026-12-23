/**
 * On-Device Private Storage (localStorage)
 * Manages search history, saved match bookmarks, theme, privacy mode, and scoring weights.
 */

const HISTORY_KEY = 'sherlock.visual.history.v1';
const BOOKMARKS_KEY = 'sherlock.visual.bookmarks.v1';
const SETTINGS_KEY = 'sherlock.visual.settings.v1';
const MAX_HISTORY_ITEMS = 24;

export const DEFAULT_SETTINGS = {
  theme: 'light', // 'light' | 'dark'
  incognito: false,
  apiEndpoint: '',
  weights: {
    structure: 45,
    color: 25,
    lighting: 12,
    composition: 18,
  },
};

export function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistoryEntry(entry) {
  const existing = loadHistory().filter((item) => item.id !== entry.id);
  const next = [entry, ...existing].slice(0, MAX_HISTORY_ITEMS);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next.slice(0, 6)));
    } catch {
      // ignore unavailable storage
    }
  }
  return next;
}

export function deleteHistoryEntry(id) {
  const next = loadHistory().filter((item) => item.id !== id);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearAllHistory() {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
  return [];
}

export function loadBookmarks() {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleBookmark(id) {
  const current = new Set(loadBookmarks());
  if (current.has(id)) current.delete(id);
  else current.add(id);
  const next = Array.from(current);
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw);
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      incognito: Boolean(parsed.incognito),
      apiEndpoint: typeof parsed.apiEndpoint === 'string' ? parsed.apiEndpoint.trim() : '',
      weights: {
        structure: Number.isFinite(parsed.weights?.structure) ? parsed.weights.structure : DEFAULT_SETTINGS.weights.structure,
        color: Number.isFinite(parsed.weights?.color) ? parsed.weights.color : DEFAULT_SETTINGS.weights.color,
        lighting: Number.isFinite(parsed.weights?.lighting) ? parsed.weights.lighting : DEFAULT_SETTINGS.weights.lighting,
        composition: Number.isFinite(parsed.weights?.composition) ? parsed.weights.composition : DEFAULT_SETTINGS.weights.composition,
      },
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
  return settings;
}

export function formatRelativeTime(timestamp) {
  const deltaSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (deltaSec < 60) return 'Just now';
  if (deltaSec < 3600) return `${Math.floor(deltaSec / 60)}m ago`;
  if (deltaSec < 86400) return `${Math.floor(deltaSec / 3600)}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
