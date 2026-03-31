import { describe, expect, test } from 'vitest';
import { computeCapturePlan, computeStitchLayout } from '../src/shared/capture-planner.js';

describe('computeCapturePlan', () => {
  test('builds deterministic positions for long pages', () => {
    const plan = computeCapturePlan({
      fullHeight: 12000,
      fullWidth: 1200,
      viewportHeight: 900,
      viewportWidth: 1200,
      overlap: 120,
      stepRatio: 0.78
    });

    expect(plan.positions[0]).toBe(0);
    expect(plan.positions[plan.positions.length - 1]).toBe(11100);
    expect(plan.xPositions).toEqual([0]);
    expect(plan.arrangements[0]).toEqual({ x: 0, y: 0 });
    expect(plan.positions.length).toBeGreaterThan(10);
  });

  test('normalizes tiny and invalid metrics safely', () => {
    const plan = computeCapturePlan({
      fullHeight: 0,
      fullWidth: 0,
      viewportHeight: 0,
      viewportWidth: 0,
      overlap: -20,
      stepRatio: 99
    });

    expect(plan.fullHeight).toBeGreaterThanOrEqual(1);
    expect(plan.viewportHeight).toBeGreaterThanOrEqual(1);
    expect(plan.arrangements).toHaveLength(1);
    expect(plan.positions).toHaveLength(1);
    expect(plan.positions[0]).toBe(0);
  });

  test('adds horizontal capture columns for wide pages', () => {
    const plan = computeCapturePlan({
      fullHeight: 1800,
      fullWidth: 2200,
      viewportHeight: 900,
      viewportWidth: 1200,
      overlap: 120,
      stepRatio: 0.78
    });

    expect(plan.xPositions).toEqual([0, 1000]);
    expect(plan.arrangements.length).toBe(plan.positions.length * plan.xPositions.length);
  });
});

describe('computeStitchLayout', () => {
  test('creates non-overlapping draw frames', () => {
    const layout = computeStitchLayout({
      metrics: {
        fullHeight: 1800,
        viewportHeight: 900,
        viewportWidth: 1200
      },
      chunkYs: [0, 780, 900],
      sourceWidth: 1200,
      sourceHeight: 900
    });

    expect(layout.width).toBe(1200);
    expect(layout.height).toBeGreaterThanOrEqual(1800);
    expect(layout.frames.length).toBe(3);
    expect(layout.frames[1].dstY).toBeGreaterThanOrEqual(layout.frames[0].dstY + layout.frames[0].dstHeight);
    expect(layout.frames[2].dstY).toBeGreaterThanOrEqual(layout.frames[1].dstY + layout.frames[1].dstHeight);
  });

  test('sorts non-monotonic chunk y values and deduplicates exact positions', () => {
    const layout = computeStitchLayout({
      metrics: {
        fullHeight: 2000,
        viewportHeight: 1000,
        viewportWidth: 1000
      },
      chunkYs: [1000, 0, 1000, 500],
      sourceWidth: 1000,
      sourceHeight: 1000
    });

    expect(layout.frames.map((frame) => frame.y)).toEqual([0, 500, 1000]);
  });

  test('handles transient jumps when backfill chunks are inserted later', () => {
    const layout = computeStitchLayout({
      metrics: {
        fullHeight: 2800,
        viewportHeight: 900,
        viewportWidth: 1200
      },
      chunks: [
        { x: 0, y: 0 },
        { x: 0, y: 1700 }, // jump forward
        { x: 0, y: 850 } // backfill inserted later
      ],
      sourceWidth: 1200,
      sourceHeight: 900
    });

    expect(layout.frames.map((frame) => frame.y)).toEqual([0, 850, 1700]);
    expect(layout.frames[1].dstY).toBeGreaterThanOrEqual(layout.frames[0].dstY + layout.frames[0].dstHeight - 2);
  });

  test('lays out multi-column frames without changing target width', () => {
    const layout = computeStitchLayout({
      metrics: {
        fullHeight: 1800,
        fullWidth: 2200,
        viewportHeight: 900,
        viewportWidth: 1200
      },
      chunks: [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 0, y: 900 },
        { x: 1000, y: 900 }
      ],
      sourceWidth: 1200,
      sourceHeight: 900
    });

    expect(layout.width).toBe(2200);
    expect(layout.height).toBe(1800);
    expect(layout.frames).toHaveLength(4);
    expect(layout.frames[1].dstX).toBeGreaterThanOrEqual(layout.frames[0].dstX + layout.frames[0].dstWidth - 1);
  });

  test('does not create duplicate tail bands when rows lag requested offsets', () => {
    const layout = computeStitchLayout({
      metrics: {
        fullHeight: 3600,
        viewportHeight: 900,
        viewportWidth: 1200
      },
      chunks: [
        { x: 0, y: 0 },
        { x: 0, y: 620 },
        { x: 0, y: 1220 },
        // requested may have jumped farther, but observed row stayed near 1238
        { x: 0, y: 1238 },
        { x: 0, y: 1840 },
        { x: 0, y: 2440 }
      ],
      sourceWidth: 1200,
      sourceHeight: 900
    });

    const ys = layout.frames.map((frame) => frame.y);
    expect(ys).toEqual([0, 620, 1220, 1238, 1840, 2440]);
    expect(layout.frames[3].dstY).toBeGreaterThanOrEqual(layout.frames[2].dstY + layout.frames[2].dstHeight - 2);
  });
});
