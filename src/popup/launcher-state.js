const RESTRICTED_PREFIXES = ['chrome://', 'edge://', 'about:', 'chrome-extension://'];

export function isRestrictedCaptureUrl(url) {
  const value = String(url || '').toLowerCase();
  if (!value) {
    return true;
  }
  return RESTRICTED_PREFIXES.some((prefix) => value.startsWith(prefix));
}

export function canCaptureContext(context) {
  if (!context?.tabId || isRestrictedCaptureUrl(context?.url)) {
    return false;
  }
  // Capture only runs on http(s) pages — other schemes (file:, devtools:,
  // view-source:, ftp:, …) would fail or fall back to an unrelated tab.
  try {
    const protocol = new URL(String(context.url || '')).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export function latestCaptureFromHistory(history) {
  if (!Array.isArray(history) || !history.length) {
    return null;
  }
  return history.find((entry) => entry?.available !== false) || history[0] || null;
}

export function formatCaptureSummary(entry) {
  if (!entry?.sessionId) {
    return 'No capture sessions yet.';
  }
  if (entry.available === false) {
    return 'unavailable • recapture required';
  }
  return `${entry.status || 'unknown'} • ${entry.frameCount || 0} frames`;
}
