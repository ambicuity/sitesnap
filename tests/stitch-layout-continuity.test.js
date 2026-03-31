import { describe, expect, it } from 'vitest';
import { computeStitchLayout } from '../src/shared/capture-planner.js';

describe('stitch layout continuity', () => {
  it('normalizes tiny row drift to avoid seam gaps', () => {
    const layout = computeStitchLayout({
      metrics: {
        viewportWidth: 1280,
        viewportHeight: 720,
        fullWidth: 1280,
        fullHeight: 2800,
        overlap: 120
      },
      chunks: [
        { x: 0, y: 0 },
        { x: 0, y: 600 },
        { x: 0, y: 601 },
        { x: 0, y: 1200 },
        { x: 0, y: 1799 }
      ],
      sourceWidth: 1280,
      sourceHeight: 720
    });

    const col = layout.frames
      .filter((frame) => frame.x === 0)
      .sort((a, b) => a.dstY - b.dstY);

    expect(col.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < col.length; i += 1) {
      const prevBottom = col[i - 1].dstY + col[i - 1].dstHeight;
      expect(col[i].dstY).toBeLessThanOrEqual(prevBottom + 1);
    }
  });
});
