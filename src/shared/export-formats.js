export const EXPORT_FORMATS = Object.freeze(['png', 'jpeg', 'pdf']);
export const IMAGE_EXPORT_FORMATS = Object.freeze(['png', 'jpeg']);
export const DEFAULT_EXPORT_FORMAT = 'png';
export const DEFAULT_JPEG_QUALITY = 0.92;

export function normalizeExportFormat(value, options = {}) {
  const allowPdf = options.allowPdf !== false;
  const fallback = options.fallback || DEFAULT_EXPORT_FORMAT;
  const raw = String(value || '').trim().toLowerCase();
  const normalized = raw === 'jpg' ? 'jpeg' : raw;

  if (normalized === 'png' || normalized === 'jpeg') return normalized;
  if (allowPdf && normalized === 'pdf') return normalized;
  return fallback;
}

export function clampJpegQuality(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_JPEG_QUALITY;
  const clamped = Math.max(0.5, Math.min(1, numeric));
  return Math.round(clamped * 100) / 100;
}

export function formatToMimeType(format) {
  const normalized = normalizeExportFormat(format);
  if (normalized === 'jpeg') return 'image/jpeg';
  if (normalized === 'pdf') return 'application/pdf';
  return 'image/png';
}

export function formatToExtension(format) {
  const normalized = normalizeExportFormat(format);
  if (normalized === 'jpeg') return '.jpg';
  if (normalized === 'pdf') return '.pdf';
  return '.png';
}

export function getCanvasExportOptions(format, jpegQuality = DEFAULT_JPEG_QUALITY) {
  const normalized = normalizeExportFormat(format, { allowPdf: false, fallback: 'png' });
  if (normalized === 'jpeg') {
    return {
      format: 'jpeg',
      mimeType: 'image/jpeg',
      extension: '.jpg',
      quality: clampJpegQuality(jpegQuality)
    };
  }
  return {
    format: 'png',
    mimeType: 'image/png',
    extension: '.png',
    quality: 1
  };
}
