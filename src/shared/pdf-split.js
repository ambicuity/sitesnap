export function computeSmartPageSlices({
  totalHeight,
  targetSliceHeight,
  minSliceHeight,
  maxSearchOffset = 140,
  rowScore = () => 0
}) {
  const slices = [];
  let cursor = 0;
  const safeTarget = Math.max(1, Math.floor(targetSliceHeight));
  const safeMin = Math.max(1, Math.floor(minSliceHeight || safeTarget * 0.55));
  const safeHeight = Math.max(1, Math.floor(totalHeight || 1));

  while (cursor < safeHeight) {
    if (cursor + safeTarget >= safeHeight) {
      slices.push({ y: cursor, height: safeHeight - cursor });
      break;
    }

    const proposedCut = cursor + safeTarget;
    let bestCut = proposedCut;
    let bestScore = Number.NEGATIVE_INFINITY;
    const start = Math.max(cursor + safeMin, proposedCut - maxSearchOffset);
    const end = Math.min(safeHeight - 1, proposedCut + maxSearchOffset);

    for (let y = start; y <= end; y += 1) {
      const score = rowScore(y);
      if (score > bestScore) {
        bestScore = score;
        bestCut = y;
      }
    }

    const height = Math.max(safeMin, bestCut - cursor);
    slices.push({ y: cursor, height });
    cursor += height;
  }

  return slices;
}
