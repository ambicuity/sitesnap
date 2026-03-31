import { DEFAULT_SETTINGS, STORAGE_KEYS } from './constants.js';
import { clampJpegQuality, normalizeExportFormat } from './export-formats.js';
import { normalizePdfPaperSize } from './pdf-paper.js';

function sanitizeDownloadDirectory(value) {
  return String(value || '')
    .replace(/[^a-z0-9/_-]+/gi, '')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

export function createDefaultSettings() {
  return {
    ...DEFAULT_SETTINGS,
    ui: { ...DEFAULT_SETTINGS.ui },
    capture: { ...DEFAULT_SETTINGS.capture },
    exportDefaults: { ...DEFAULT_SETTINGS.exportDefaults },
    download: { ...DEFAULT_SETTINGS.download },
    clipboard: { ...DEFAULT_SETTINGS.clipboard }
  };
}

export function normalizeSettings(raw = {}) {
  const merged = {
    ...createDefaultSettings(),
    ...(raw || {}),
    ui: { ...DEFAULT_SETTINGS.ui, ...((raw || {}).ui || {}) },
    capture: { ...DEFAULT_SETTINGS.capture, ...((raw || {}).capture || {}) },
    exportDefaults: { ...DEFAULT_SETTINGS.exportDefaults, ...((raw || {}).exportDefaults || {}) },
    download: { ...DEFAULT_SETTINGS.download, ...((raw || {}).download || {}) },
    clipboard: { ...DEFAULT_SETTINGS.clipboard, ...((raw || {}).clipboard || {}) }
  };

  merged.capture.imageFormat = normalizeExportFormat(merged.capture.imageFormat, { allowPdf: true, fallback: 'png' });
  merged.capture.jpegQuality = clampJpegQuality(merged.capture.jpegQuality);
  merged.capture.pdfPaperSize = normalizePdfPaperSize(merged.capture.pdfPaperSize);
  merged.exportDefaults.format = normalizeExportFormat(merged.exportDefaults.format, { allowPdf: true, fallback: 'png' });
  const normalizedDirectory = sanitizeDownloadDirectory(merged.download?.directory);
  merged.download.directory = normalizedDirectory || DEFAULT_SETTINGS.download.directory;

  return merged;
}

export async function getUserSettings() {
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEYS.USER_SETTINGS);
    return normalizeSettings(stored?.[STORAGE_KEYS.USER_SETTINGS] || {});
  } catch {
    return normalizeSettings({});
  }
}
