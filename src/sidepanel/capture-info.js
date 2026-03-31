const CAPTURE_INFO_POSITIONS = new Set(['top', 'bottom', 'left', 'right', 'center']);

export function isMeaningfulText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function detectBrowserName(userAgent = '') {
  const ua = String(userAgent || '');
  if (!ua) {
    return 'Unknown';
  }
  if (/Brave/i.test(ua)) {
    return 'Brave';
  }
  if (/Edg\//i.test(ua)) {
    return 'Microsoft Edge';
  }
  if (/Chrome\//i.test(ua) || /Chromium\//i.test(ua)) {
    return 'Google Chrome';
  }
  return 'Chromium';
}

export function formatCaptureMetadata({ capturedAt, url, browserName }) {
  const safeDate = Number.isFinite(Number(capturedAt)) ? new Date(Number(capturedAt)) : new Date();
  const safeUrl = String(url || 'about:blank');
  const safeBrowser = String(browserName || 'Unknown');
  return [
    `Date & Time of Capture: ${safeDate.toLocaleString()}`,
    `URL: ${safeUrl}`,
    `Browser: ${safeBrowser}`
  ].join('\n');
}

export function normalizeCaptureInfoPosition(value) {
  return CAPTURE_INFO_POSITIONS.has(value) ? value : 'top';
}

export function clampPoint(x, y, width, height, margin = 12) {
  const safeWidth = Math.max(1, Number(width || 1));
  const safeHeight = Math.max(1, Number(height || 1));
  const safeMargin = Math.max(0, Number(margin || 0));
  return {
    x: Math.min(safeWidth - safeMargin, Math.max(safeMargin, Number(x || 0))),
    y: Math.min(safeHeight - safeMargin, Math.max(safeMargin, Number(y || 0)))
  };
}

export function anchorToCanvasPoint(position, width, height, margin = 24) {
  const safePosition = normalizeCaptureInfoPosition(position);
  const safeWidth = Math.max(1, Number(width || 1));
  const safeHeight = Math.max(1, Number(height || 1));
  const safeMargin = Math.max(0, Number(margin || 0));
  const centerX = safeWidth / 2;
  const centerY = safeHeight / 2;

  if (safePosition === 'bottom') {
    return clampPoint(centerX, safeHeight - safeMargin, safeWidth, safeHeight, safeMargin);
  }
  if (safePosition === 'left') {
    return clampPoint(safeMargin, centerY, safeWidth, safeHeight, safeMargin);
  }
  if (safePosition === 'right') {
    return clampPoint(safeWidth - safeMargin, centerY, safeWidth, safeHeight, safeMargin);
  }
  if (safePosition === 'center') {
    return clampPoint(centerX, centerY, safeWidth, safeHeight, safeMargin);
  }
  return clampPoint(centerX, safeMargin, safeWidth, safeHeight, safeMargin);
}
