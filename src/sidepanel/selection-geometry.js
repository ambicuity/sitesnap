export function normalizeSelectionPoint(point, width, height, options = {}) {
  const maxX = Math.max(0, Number(width || 0) - 1);
  const maxY = Math.max(0, Number(height || 0) - 1);
  const round = options.round !== false;

  let x = Number.isFinite(point?.x) ? point.x : 0;
  let y = Number.isFinite(point?.y) ? point.y : 0;

  x = Math.min(maxX, Math.max(0, x));
  y = Math.min(maxY, Math.max(0, y));

  return {
    x: round ? Math.round(x) : x,
    y: round ? Math.round(y) : y
  };
}

export function normalizeSelectionRect(start, end, width, height) {
  const p0 = normalizeSelectionPoint(start, width, height, { round: true });
  const p1 = normalizeSelectionPoint(end, width, height, { round: true });
  return {
    x: Math.min(p0.x, p1.x),
    y: Math.min(p0.y, p1.y),
    width: Math.abs(p1.x - p0.x),
    height: Math.abs(p1.y - p0.y)
  };
}

export function normalizeSelectionPolygon(points, width, height) {
  return (Array.isArray(points) ? points : []).map((point) =>
    normalizeSelectionPoint(point, width, height, { round: true })
  );
}

export function computeOverlayDriftMetrics(canvasRect, overlayRect) {
  if (!canvasRect || !overlayRect) return { maxDelta: 0, dx: 0, dy: 0, dw: 0, dh: 0 };
  const dx = Math.abs((overlayRect.left || 0) - (canvasRect.left || 0));
  const dy = Math.abs((overlayRect.top || 0) - (canvasRect.top || 0));
  const dw = Math.abs((overlayRect.width || 0) - (canvasRect.width || 0));
  const dh = Math.abs((overlayRect.height || 0) - (canvasRect.height || 0));
  return { dx, dy, dw, dh, maxDelta: Math.max(dx, dy, dw, dh) };
}
