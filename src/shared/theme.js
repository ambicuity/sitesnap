import { DEFAULT_SETTINGS, STORAGE_KEYS } from './constants.js';
import { normalizeSettings } from './settings.js';

export const THEME_MODE_ORDER = Object.freeze(['system', 'light', 'dark']);
const SYSTEM_MEDIA_QUERY = '(prefers-color-scheme: dark)';

export function normalizeThemeMode(value) {
  return THEME_MODE_ORDER.includes(value) ? value : DEFAULT_SETTINGS.themeMode;
}

export function cycleThemeMode(currentMode) {
  const mode = normalizeThemeMode(currentMode);
  const index = THEME_MODE_ORDER.indexOf(mode);
  return THEME_MODE_ORDER[(index + 1) % THEME_MODE_ORDER.length];
}

export function resolveEffectiveTheme(mode, prefersDark) {
  const normalized = normalizeThemeMode(mode);
  if (normalized === 'light') return 'light';
  if (normalized === 'dark') return 'dark';
  return prefersDark ? 'dark' : 'light';
}

export function getSystemPrefersDark() {
  try {
    return Boolean(window.matchMedia?.(SYSTEM_MEDIA_QUERY)?.matches);
  } catch {
    return true;
  }
}

export function applyThemeToDocument(effectiveTheme) {
  if (typeof document === 'undefined') return;
  const theme = effectiveTheme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function getThemeModeIcon(mode) {
  if (mode === 'light') return 'sun';
  if (mode === 'dark') return 'moon';
  return 'device-desktop';
}

export function getThemeCycleA11y(mode) {
  const normalized = normalizeThemeMode(mode);
  const next = cycleThemeMode(normalized);
  return {
    title: `Theme: ${normalized}. Click to switch to ${next}.`,
    label: `Theme mode ${normalized}. Switch to ${next}.`
  };
}

export async function getStoredThemeMode() {
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEYS.USER_SETTINGS);
    return normalizeThemeMode(stored?.[STORAGE_KEYS.USER_SETTINGS]?.themeMode);
  } catch {
    return DEFAULT_SETTINGS.themeMode;
  }
}

export async function persistThemeMode(themeMode) {
  const nextMode = normalizeThemeMode(themeMode);
  const stored = await chrome.storage.local.get(STORAGE_KEYS.USER_SETTINGS);
  const currentSettings = stored?.[STORAGE_KEYS.USER_SETTINGS] || {};
  const nextSettings = normalizeSettings({
    ...DEFAULT_SETTINGS,
    ...currentSettings,
    ui: {
      ...DEFAULT_SETTINGS.ui,
      ...(currentSettings.ui || {})
    },
    capture: {
      ...DEFAULT_SETTINGS.capture,
      ...(currentSettings.capture || {})
    },
    exportDefaults: {
      ...DEFAULT_SETTINGS.exportDefaults,
      ...(currentSettings.exportDefaults || {})
    },
    download: {
      ...DEFAULT_SETTINGS.download,
      ...(currentSettings.download || {})
    },
    clipboard: {
      ...DEFAULT_SETTINGS.clipboard,
      ...(currentSettings.clipboard || {})
    },
    themeMode: nextMode
  });
  await chrome.storage.local.set({ [STORAGE_KEYS.USER_SETTINGS]: nextSettings });
  return nextMode;
}

export async function initializeDocumentTheme(onModeChange) {
  let currentMode = DEFAULT_SETTINGS.themeMode;
  const applyCurrent = () => {
    const effective = resolveEffectiveTheme(currentMode, getSystemPrefersDark());
    applyThemeToDocument(effective);
    if (typeof onModeChange === 'function') {
      onModeChange(currentMode, effective);
    }
  };

  const savedMode = await getStoredThemeMode();
  currentMode = savedMode;
  applyCurrent();

  const media = window.matchMedia?.(SYSTEM_MEDIA_QUERY);
  const mediaListener = () => {
    if (currentMode === 'system') {
      applyCurrent();
    }
  };
  media?.addEventListener?.('change', mediaListener);

  const storageListener = (changes, areaName) => {
    if (areaName !== 'local') return;
    if (!Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.USER_SETTINGS)) return;
    const next = normalizeThemeMode(changes[STORAGE_KEYS.USER_SETTINGS]?.newValue?.themeMode);
    if (next === currentMode) return;
    currentMode = next;
    applyCurrent();
  };
  chrome.storage.onChanged.addListener(storageListener);

  return () => {
    media?.removeEventListener?.('change', mediaListener);
    chrome.storage.onChanged.removeListener(storageListener);
  };
}

export function subscribeThemeMode(onModeChange) {
  const listener = (changes, areaName) => {
    if (areaName !== 'local') return;
    if (!Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.USER_SETTINGS)) return;
    const next = normalizeThemeMode(changes[STORAGE_KEYS.USER_SETTINGS]?.newValue?.themeMode);
    if (typeof onModeChange === 'function') {
      onModeChange(next);
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
