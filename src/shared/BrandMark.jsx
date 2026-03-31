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

export default function BrandMark({ size = 20, gradientId = 'brandGrad' }) {
  const safeSize = Math.max(12, Number(size || 20));
  const src = resolveBrandIconUrl(safeSize);
  return (
    <img
      src={src}
      width={safeSize}
      height={safeSize}
      alt=""
      aria-hidden="true"
      draggable="false"
      decoding="async"
      data-gradient-id={gradientId}
      style={{ display: 'block', objectFit: 'contain' }}
    />
  );
}
