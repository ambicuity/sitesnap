import { getViewportSize, normalizeRightAngle } from './viewport-rotation.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function computeFitWidthZoom({
  imageWidth,
  imageHeight,
  rotationDeg = 0,
  containerWidth,
  horizontalPadding = 32
}) {
  const baseWidth = Math.max(1, Number(imageWidth || 0));
  const baseHeight = Math.max(1, Number(imageHeight || 0));
  const viewport = getViewportSize(baseWidth, baseHeight, normalizeRightAngle(rotationDeg || 0));
  const availableWidth = Math.max(1, Number(containerWidth || 0) - Number(horizontalPadding || 0));
  const rawZoom = availableWidth / Math.max(1, viewport.width);
  return clamp(rawZoom, 0.1, 1);
}
