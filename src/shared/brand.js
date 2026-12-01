export const BRAND_NAME = 'SiteSnap';
export const BRAND_ASSISTANT_NAME = 'SiteSnap Workspace Assistant';
export const BRAND_MANIFEST_DESCRIPTION = 'Capture full-page screenshots, annotate with precision, and export professional PNG/PDF files.';
export const BRAND_EXPORT_SUBJECT = 'SiteSnap Export';
function resolveExtensionVersion() {
  try {
    const version = globalThis?.chrome?.runtime?.getManifest?.()?.version;
    if (version) {
      return String(version);
    }
  } catch {
    // Non-extension contexts (tests, previews) use the static fallback below.
  }
  return '1.0.5';
}

export const BRAND_FOOTER_COPY = `SiteSnap v${resolveExtensionVersion()} · Built for Chrome 123+ · Private by default`;
export const BRAND_SUPPORT_URL = 'https://buymeacoffee.com/ritesh.rana';

function resolveBrandIconPath(size) {
  const n = Math.max(12, Number(size || 20));
  if (n <= 16) return 'icons/icon16.png';
  if (n <= 32) return 'icons/icon32.png';
  if (n <= 48) return 'icons/icon48.png';
  return 'icons/icon128.png';
}

function resolveBrandIconUrl(size) {
  const path = resolveBrandIconPath(size);
  try {
    if (globalThis?.chrome?.runtime?.getURL) {
      return globalThis.chrome.runtime.getURL(path);
    }
  } catch {
    // Fallback to relative path for non-extension contexts.
  }
  return path;
}

export function getBrandMarkSvg({ size = 20, gradientId = 'brandGrad' } = {}) {
  const safeSize = Math.max(12, Number(size || 20));
  const src = resolveBrandIconUrl(safeSize);
  return `<img src="${src}" width="${safeSize}" height="${safeSize}" alt="" aria-hidden="true" data-gradient-id="${gradientId}" draggable="false" decoding="async" style="display:block;object-fit:contain;" />`;
}
