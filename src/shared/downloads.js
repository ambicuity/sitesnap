import { createObjectUrl, revokeObjectUrl } from './filesystem.js';
import { runtimeClient } from './runtime.js';
import { formatToExtension, normalizeExportFormat } from './export-formats.js';

const DEFAULT_FILENAME = 'sitesnap-capture.png';
const ALLOWED_EXTENSIONS = new Set(['.png', '.pdf', '.jpg', '.jpeg']);

function normalizeExtension(ext = '') {
  const lower = String(ext || '').toLowerCase();
  if (lower === '.jpg') return '.jpg';
  if (lower === '.jpeg') return '.jpg';
  return ALLOWED_EXTENSIONS.has(lower) ? lower : '.png';
}

function inferExtensionFromMime(type = '') {
  const lower = String(type || '').toLowerCase();
  if (lower.includes('image/jpeg') || lower.includes('image/jpg')) return '.jpg';
  if (lower.includes('application/pdf')) return '.pdf';
  if (lower.includes('image/png')) return '.png';
  if (lower.includes('image/')) {
    return formatToExtension(normalizeExportFormat(lower.split('/')[1], { allowPdf: false, fallback: 'png' }));
  }
  return '.png';
}

export function sanitizeDownloadFilename(filename, fallbackExtension = '.png') {
  const raw = String(filename || DEFAULT_FILENAME).trim() || DEFAULT_FILENAME;
  const extMatch = raw.match(/\.[^/.]+$/);
  const inputExt = extMatch ? extMatch[0].toLowerCase() : '';
  const ext = inputExt
    ? (ALLOWED_EXTENSIONS.has(inputExt) ? normalizeExtension(inputExt) : normalizeExtension(fallbackExtension))
    : normalizeExtension(fallbackExtension);

  const base = raw
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9-_.]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_.]+|[-_.]+$/g, '')
    .slice(0, 180);

  const safeBase = base || 'sitesnap-capture';
  return `${safeBase}${ext}`;
}

function assertBlobLike(blob) {
  if (!blob || typeof blob.size !== 'number' || typeof blob.type !== 'string') {
    throw new Error('Invalid export output: expected a Blob.');
  }
  if (blob.size <= 0) {
    throw new Error('Invalid export output: file is empty.');
  }
}

export async function downloadBlobViaBackground(blob, filename, client = runtimeClient) {
  assertBlobLike(blob);
  const inferredExt = inferExtensionFromMime(blob.type);
  const safeFilename = sanitizeDownloadFilename(filename, inferredExt);
  const objectUrl = createObjectUrl(blob);

  try {
    await client.downloadFile({ url: objectUrl, filename: safeFilename });
    return { filename: safeFilename };
  } catch (error) {
    revokeObjectUrl(objectUrl);
    throw error;
  }
}
