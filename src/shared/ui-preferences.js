import { DEFAULT_SETTINGS, STORAGE_KEYS } from './constants.js';

function normalizeDensity(value) {
  return ['auto', 'comfortable', 'compact'].includes(value) ? value : DEFAULT_SETTINGS.ui.density;
}

function normalizeScalePercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.ui.scalePercent;
  return Math.max(85, Math.min(120, Math.round(n)));
}

function densityFactor(density) {
  if (density === 'comfortable') return 1.05;
  if (density === 'compact') return 0.92;
  return 1;
}

export function applyUiPreferencesToDocument(ui = {}) {
  if (typeof document === 'undefined') return;
  const density = normalizeDensity(ui.density);
  const scalePercent = normalizeScalePercent(ui.scalePercent);
  const sizeFactor = (scalePercent / 100) * densityFactor(density);

  document.documentElement.dataset.uiDensity = density;
  document.documentElement.style.setProperty('--ui-size-factor', String(sizeFactor));
}

export async function initializeUiPreferences(onChange) {
  const apply = (ui) => {
    const normalized = {
      density: normalizeDensity(ui?.density),
      scalePercent: normalizeScalePercent(ui?.scalePercent)
    };
    applyUiPreferencesToDocument(normalized);
    if (typeof onChange === 'function') onChange(normalized);
  };

  try {
    const stored = await chrome.storage.local.get(STORAGE_KEYS.USER_SETTINGS);
    const ui = stored?.[STORAGE_KEYS.USER_SETTINGS]?.ui || DEFAULT_SETTINGS.ui;
    apply(ui);
  } catch {
    apply(DEFAULT_SETTINGS.ui);
  }

  const listener = (changes, areaName) => {
    if (areaName !== 'local') return;
    if (!Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.USER_SETTINGS)) return;
    const ui = changes[STORAGE_KEYS.USER_SETTINGS]?.newValue?.ui || DEFAULT_SETTINGS.ui;
    apply(ui);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

