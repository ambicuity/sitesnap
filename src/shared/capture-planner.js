export function computeCapturePlan({
  fullHeight,
  fullWidth,
  viewportHeight,
  viewportWidth,
  overlap,
  stepRatio
}) {
  const safeViewportHeight = Math.max(1, Math.floor(viewportHeight || 1));
  const safeFullHeight = Math.max(safeViewportHeight, Math.floor(fullHeight || safeViewportHeight));
  const safeFullWidth = Math.max(1, Math.floor(fullWidth || viewportWidth || 1));
  const safeViewportWidth = Math.max(1, Math.floor(viewportWidth || safeFullWidth));
  const safeOverlap = Math.max(0, Math.floor(overlap || 0));
  const stride = Math.max(1, Math.floor(safeViewportHeight * Math.max(0.1, Math.min(stepRatio || 0.75, 1))));

  const positions = buildVerticalCapturePositions({
    maxScrollY: Math.max(0, safeFullHeight - safeViewportHeight),
    viewportHeight: safeViewportHeight,
    stride,
    overlap: safeOverlap
  });
  const xPositions = [];
  const maxX = Math.max(0, safeFullWidth - safeViewportWidth);

  // Always include x=0; add columns for pages wider than viewport
  xPositions.push(0);
  let nextX = safeViewportWidth;
  while (nextX < maxX) {
    xPositions.push(nextX);
    nextX += safeViewportWidth;
  }
  if (maxX > 0 && xPositions[xPositions.length - 1] !== maxX) {
    xPositions.push(maxX);
  }

  const arrangements = [];
  for (const y of positions) {
    for (const x of xPositions) {
      arrangements.push({ x, y });
    }
  }

  return {
    fullHeight: safeFullHeight,
    fullWidth: safeFullWidth,
    viewportHeight: safeViewportHeight,
    viewportWidth: safeViewportWidth,
    overlap: safeOverlap,
    stride,
    positions,
    xPositions,
    arrangements
  };
}

export function buildVerticalCapturePositions({
  maxScrollY,
  viewportHeight,
  stride,
  overlap
}) {
  const safeMaxScrollY = Math.max(0, Math.floor(maxScrollY || 0));
  const safeViewportHeight = Math.max(1, Math.floor(viewportHeight || 1));
  const safeStride = Math.max(1, Math.floor(stride || safeViewportHeight));
  const safeOverlap = Math.max(0, Math.floor(overlap || 0));
  const yStep = Math.max(1, safeStride - safeOverlap);

  const positions = [0];
  let nextY = yStep;
  while (nextY < safeMaxScrollY) {
    positions.push(nextY);
    nextY += yStep;
  }
  if (safeMaxScrollY > 0 && positions[positions.length - 1] !== safeMaxScrollY) {
    positions.push(safeMaxScrollY);
  }
  return positions;
}

export function computeStitchLayout({ metrics = {}, chunks = [], chunkYs = [], sourceWidth, sourceHeight }) {
  const safeSourceWidth = Math.max(1, Math.floor(sourceWidth || 1));
  const safeSourceHeight = Math.max(1, Math.floor(sourceHeight || 1));
  const desiredViewportWidth = Math.max(1, Math.floor(metrics.viewportWidth || safeSourceWidth));
  const desiredViewportHeight = Math.max(1, Math.floor(metrics.viewportHeight || safeSourceHeight));

  // DPR = ratio of captured device pixels to CSS viewport pixels
  // e.g., on Retina: sourceWidth=3360, viewportWidth=1680 → dpr=2
  const dpr = safeSourceWidth / desiredViewportWidth;

  const safeChunks = (Array.isArray(chunks) && chunks.length ? chunks : chunkYs.map((y) => ({ x: 0, y })))
    .map((chunk) => ({
      x: Math.max(0, Number(chunk?.x || 0)),
      y: Math.max(0, Number(chunk?.y || 0))
    }))
    .filter((chunk) => Number.isFinite(chunk.x) && Number.isFinite(chunk.y))
    .sort((a, b) => (a.y - b.y) || (a.x - b.x));

  const normalizeAxis = (values = [], tolerance = 2) => {
    const sorted = [...new Set(values.map((value) => Math.max(0, Number(value || 0))))].sort((a, b) => a - b);
    const canonicalByValue = new Map();
    let canonical = null;
    for (const value of sorted) {
      if (canonical == null || value - canonical > tolerance) {
        canonical = value;
      }
      canonicalByValue.set(value, canonical);
    }
    return canonicalByValue;
  };

  const axisToleranceY = Math.max(2, Math.min(8, Math.floor(Number(metrics.overlap || 0) * 0.04)));
  const axisToleranceX = 2;
  const canonicalX = normalizeAxis(safeChunks.map((chunk) => chunk.x), axisToleranceX);
  const canonicalY = normalizeAxis(safeChunks.map((chunk) => chunk.y), axisToleranceY);

  const stabilizedChunks = safeChunks.map((chunk) => ({
    x: canonicalX.get(chunk.x) ?? chunk.x,
    y: canonicalY.get(chunk.y) ?? chunk.y,
    sourceX: chunk.x,
    sourceY: chunk.y
  })).sort((a, b) => (a.y - b.y) || (a.x - b.x));

  const uniqueChunks = [];
  const uniqueKeys = new Set();
  for (const chunk of stabilizedChunks) {
    const key = `${chunk.x}:${chunk.y}`;
    if (uniqueKeys.has(key)) {
      continue;
    }
    uniqueKeys.add(key);
    uniqueChunks.push(chunk);
  }

  // Target canvas dimensions at native device-pixel resolution
  const metricHeight = Math.max(0, Math.floor(Number(metrics.fullHeight || 0)));
  const metricWidth = Math.max(0, Math.floor(Number(metrics.fullWidth || 0)));
  const naturalHeightFromChunks = uniqueChunks.length
    ? Math.max(...uniqueChunks.map((chunk) => chunk.y + desiredViewportHeight))
    : desiredViewportHeight;
  const naturalWidthFromChunks = uniqueChunks.length
    ? Math.max(...uniqueChunks.map((chunk) => chunk.x + desiredViewportWidth))
    : desiredViewportWidth;

  // Scale UP to device pixels (not down!)
  const targetHeight = Math.max(
    1,
    Math.floor(Math.max(metricHeight || 0, naturalHeightFromChunks) * dpr)
  );
  const targetWidth = Math.max(
    1,
    Math.floor(Math.max(metricWidth || 0, naturalWidthFromChunks) * dpr)
  );

  const frames = [];
  const columnBottomByX = new Map();
  const rowRightByY = new Map();

  for (const chunk of uniqueChunks) {
    // Map CSS-pixel chunk positions to device-pixel canvas positions
    const rawLeft = Math.max(0, Math.round(chunk.x * dpr));
    const rawTop = Math.max(0, Math.round(chunk.y * dpr));
    // Each chunk covers sourceWidth × sourceHeight device pixels
    const rawRight = Math.max(rawLeft + 1, rawLeft + safeSourceWidth);
    const rawBottom = Math.max(rawTop + 1, rawTop + safeSourceHeight);

    let dstLeft = Math.min(rawLeft, targetWidth - 1);
    let dstTop = Math.min(rawTop, targetHeight - 1);
    const previousRight = rowRightByY.get(chunk.y) || 0;
    const previousBottom = columnBottomByX.get(chunk.x) || 0;

    if (dstLeft > previousRight && dstLeft - previousRight <= 2) {
      dstLeft = previousRight;
    }
    if (dstTop > previousBottom && dstTop - previousBottom <= 2) {
      dstTop = previousBottom;
    }

    dstLeft = Math.max(previousRight, Math.min(dstLeft, targetWidth - 1));
    dstTop = Math.max(previousBottom, Math.min(dstTop, targetHeight - 1));

    const dstRight = Math.max(dstLeft + 1, Math.min(targetWidth, rawRight));
    const dstBottom = Math.max(dstTop + 1, Math.min(targetHeight, rawBottom));

    // srcX/srcY: crop from source image to handle overlap (in device pixels)
    const srcX = Math.max(0, dstLeft - rawLeft);
    const srcY = Math.max(0, dstTop - rawTop);
    const srcWidth = Math.max(1, Math.min(safeSourceWidth - srcX, dstRight - dstLeft));
    const srcHeight = Math.max(1, Math.min(safeSourceHeight - srcY, dstBottom - dstTop));

    frames.push({
      x: chunk.x,
      y: chunk.y,
      sourceX: chunk.sourceX,
      sourceY: chunk.sourceY,
      srcX,
      srcY,
      srcWidth,
      srcHeight,
      dstX: dstLeft,
      dstY: dstTop,
      dstWidth: Math.max(1, dstRight - dstLeft),
      dstHeight: Math.max(1, dstBottom - dstTop)
    });
    rowRightByY.set(chunk.y, dstRight);
    columnBottomByX.set(chunk.x, dstBottom);
  }

  return {
    width: targetWidth,
    height: targetHeight,
    scale: dpr,
    frames
  };
}
