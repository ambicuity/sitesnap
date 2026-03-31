export function isCapturableTabUrl(url) {
  try {
    const parsed = new URL(String(url || ''));
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sortByPriority(tabs = []) {
  return [...tabs].sort((a, b) => {
    const activeDelta = Number(Boolean(b?.active)) - Number(Boolean(a?.active));
    if (activeDelta !== 0) return activeDelta;
    return Number(b?.lastAccessed || 0) - Number(a?.lastAccessed || 0);
  });
}

export function chooseCaptureTabCandidate({
  requestedTab = null,
  activeTab = null,
  sameWindowTabs = [],
  historyTabs = []
} = {}) {
  if (requestedTab && isCapturableTabUrl(requestedTab.url)) {
    return { tab: requestedTab, source: 'requested-tab' };
  }

  if (activeTab && isCapturableTabUrl(activeTab.url)) {
    return { tab: activeTab, source: 'active-tab' };
  }

  const sameWindowCandidates = sortByPriority(
    (Array.isArray(sameWindowTabs) ? sameWindowTabs : []).filter((tab) => isCapturableTabUrl(tab?.url))
  );
  if (sameWindowCandidates.length > 0) {
    return { tab: sameWindowCandidates[0], source: 'same-window-fallback' };
  }

  const historyCandidates = sortByPriority(
    (Array.isArray(historyTabs) ? historyTabs : []).filter((tab) => isCapturableTabUrl(tab?.url))
  );
  if (historyCandidates.length > 0) {
    return { tab: historyCandidates[0], source: 'history-fallback' };
  }

  return { tab: null, source: 'none' };
}
