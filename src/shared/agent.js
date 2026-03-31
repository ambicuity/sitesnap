const PRODUCTIVITY_HOSTS = ['docs.google.com', 'notion.so', 'github.com', 'linear.app', 'figma.com'];
const RISKY_TERMS = ['urgent wire', 'gift card', 'wallet connect', 'reset password now', 'seed phrase'];

export function buildLocalSuggestions(context) {
  const suggestions = [];
  const hostname = context?.hostname || '';
  const title = context?.title?.toLowerCase() || '';
  const url = context?.url?.toLowerCase() || '';
  const signals = context?.signals || {};

  if (PRODUCTIVITY_HOSTS.some((host) => hostname.includes(host))) {
    suggestions.push({
      id: 'workflow-checkpoint',
      priority: 95,
      label: 'Capture a progress checkpoint',
      reason: 'You are on a productivity surface with likely in-progress work.',
      macroId: 'collect-headings'
    });
  }

  if (signals.hasFormFields) {
    suggestions.push({
      id: 'focus-mode',
      priority: 90,
      label: 'Jump to your active input',
      reason: 'A writable field is available right now.',
      macroId: 'focus-primary-input'
    });
  }

  if (signals.paragraphCount > 20 || title.includes('blog') || title.includes('article')) {
    suggestions.push({
      id: 'reader-cleanup',
      priority: 88,
      label: 'Switch to reader cleanup mode',
      reason: 'This looks content-heavy and likely benefits from cleanup.',
      macroId: 'toggle-reader-cleanup'
    });
  }

  const hasRiskPattern = RISKY_TERMS.some((term) => title.includes(term) || url.includes(term));
  if (hasRiskPattern || signals.suspiciousFormCount > 0) {
    suggestions.push({
      id: 'security-check',
      priority: 99,
      label: 'Run a quick trust check before acting',
      reason: 'Potential social engineering pattern detected in this tab.',
      macroId: null,
      severity: 'high'
    });
  }

  if (!suggestions.length) {
    suggestions.push({
      id: 'context-refresh',
      priority: 70,
      label: 'Snapshot this page context',
      reason: 'No strong pattern found yet; start with a lightweight context capture.',
      macroId: 'collect-headings'
    });
  }

  return suggestions.sort((a, b) => b.priority - a.priority).slice(0, 6);
}

export function normalizeRemoteSuggestions(remoteSuggestions, fallback) {
  if (!Array.isArray(remoteSuggestions)) {
    return fallback;
  }

  const normalized = remoteSuggestions
    .filter((item) => item && typeof item.label === 'string' && item.label.trim().length > 0)
    .map((item, index) => ({
      id: item.id || `remote-${index}`,
      priority: Number.isFinite(item.priority) ? item.priority : 75,
      label: item.label.trim(),
      reason: typeof item.reason === 'string' ? item.reason.trim() : 'Remote model suggestion.',
      macroId: typeof item.macroId === 'string' ? item.macroId : null,
      severity: item.severity === 'high' ? 'high' : 'normal'
    }))
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 6);

  return normalized.length ? normalized : fallback;
}
