/**
 * On-Device Private Search History (localStorage)
 * Zero server uploads — every saved fingerprint and thumbnail stays inside this browser.
 */

const HISTORY_KEY = 'sherlock.visual.history.v1';
const MAX_HISTORY_ITEMS = 18;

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
    // If quota is tight, trim aggressively and retry once
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next.slice(0, 6)));
    } catch {
      // Silently ignore unavailable storage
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

export function formatRelativeTime(timestamp) {
  const deltaSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (deltaSec < 60) return 'Just now';
  if (deltaSec < 3600) return `${Math.floor(deltaSec / 60)}m ago`;
  if (deltaSec < 86400) return `${Math.floor(deltaSec / 3600)}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
