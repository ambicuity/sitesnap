function hexToRgb(input) {
  const value = String(input || '').trim();
  const short = /^#([a-f\d])([a-f\d])([a-f\d])$/i;
  const normalized = value.replace(short, (_m, r, g, b) => `#${r}${r}${g}${g}${b}${b}`);
  const long = /^#([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(normalized);
  if (!long) return { r: 80, g: 180, b: 255 };
  return {
    r: parseInt(long[1], 16),
    g: parseInt(long[2], 16),
    b: parseInt(long[3], 16)
  };
}

export function colorWithOpacity(color, opacity = 1) {
  const { r, g, b } = hexToRgb(color);
  const a = Math.max(0, Math.min(1, Number(opacity || 0)));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function selectionDashArray(strokeDash) {
  if (strokeDash === 'solid') return [];
  if (strokeDash === 'dotted') return [2, 4];
  return [6, 4];
}

export function smoothLassoPoints(points, smoothing = 0, width, height) {
  if (!Array.isArray(points) || points.length < 3) return Array.isArray(points) ? [...points] : [];
  const factor = Math.max(0, Math.min(1, Number(smoothing || 0)));
  if (factor <= 0) return [...points];

  const result = new Array(points.length);
  result[0] = { ...points[0] };
  result[points.length - 1] = { ...points[points.length - 1] };

  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const current = points[i];
    const next = points[i + 1];
    const avgX = (prev.x + next.x) / 2;
    const avgY = (prev.y + next.y) / 2;
    let x = current.x * (1 - factor) + avgX * factor;
    let y = current.y * (1 - factor) + avgY * factor;

    if (Number.isFinite(width)) x = Math.max(0, Math.min(width - 1, x));
    if (Number.isFinite(height)) y = Math.max(0, Math.min(height - 1, y));

    result[i] = { x, y };
  }
  return result;
}

export function selectionMaskPixel(maskValue, fillColor, fillOpacity) {
  const { r, g, b } = hexToRgb(fillColor);
  const opacity = Math.max(0, Math.min(1, Number(fillOpacity || 0)));
  const alpha = Math.floor(Math.max(0, Number(maskValue || 0)) * opacity);
  return { r, g, b, a: alpha };
}

export function blendSelectionMaskIntoImageData(imageData, mask, fillColor, fillOpacity) {
  if (!imageData?.data || !mask) return false;
  if (mask.length !== imageData.data.length / 4) return false;

  const { r: overlayR, g: overlayG, b: overlayB } = hexToRgb(fillColor);
  const opacity = Math.max(0, Math.min(1, Number(fillOpacity || 0)));
  const data = imageData.data;

  for (let i = 0; i < mask.length; i += 1) {
    const maskValue = Number(mask[i] || 0);
    if (!maskValue) continue;

    const alpha = (maskValue * opacity) / 255;
    if (alpha <= 0) continue;

    const px = i * 4;
    const baseR = data[px];
    const baseG = data[px + 1];
    const baseB = data[px + 2];

    data[px] = Math.round(baseR * (1 - alpha) + overlayR * alpha);
    data[px + 1] = Math.round(baseG * (1 - alpha) + overlayG * alpha);
    data[px + 2] = Math.round(baseB * (1 - alpha) + overlayB * alpha);
    // Keep original alpha channel to avoid clearing/export transparency artifacts.
  }

  return true;
}
