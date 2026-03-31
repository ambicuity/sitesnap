import { describe, expect, it } from 'vitest';
import {
  computeOverlayDriftMetrics,
  normalizeSelectionPoint,
  normalizeSelectionPolygon,
  normalizeSelectionRect
} from '../src/sidepanel/selection-geometry.js';

describe('selection geometry helpers', () => {
  it('normalizes and clamps points to image bounds', () => {
    expect(normalizeSelectionPoint({ x: -20, y: 500 }, 100, 80)).toEqual({ x: 0, y: 79 });
    expect(normalizeSelectionPoint({ x: 99.7, y: 0.3 }, 100, 80)).toEqual({ x: 99, y: 0 });
    expect(normalizeSelectionPoint({ x: 10.4, y: 20.6 }, 100, 80)).toEqual({ x: 10, y: 21 });
  });

  it('builds monotonic drag rectangle from any drag direction', () => {
    const a = normalizeSelectionRect({ x: 90, y: 60 }, { x: 20, y: 10 }, 120, 90);
    const b = normalizeSelectionRect({ x: 20, y: 10 }, { x: 90, y: 60 }, 120, 90);
    expect(a).toEqual({ x: 20, y: 10, width: 70, height: 50 });
    expect(b).toEqual(a);
  });

  it('normalizes polygon points before lasso mask generation', () => {
    const points = normalizeSelectionPolygon(
      [{ x: -5, y: -10 }, { x: 25.6, y: 8.2 }, { x: 101, y: 40 }],
      100,
      40
    );
    expect(points).toEqual([{ x: 0, y: 0 }, { x: 26, y: 8 }, { x: 99, y: 39 }]);
  });

  it('computes overlay/canvas drift metrics for diagnostics', () => {
    const drift = computeOverlayDriftMetrics(
      { left: 100, top: 200, width: 500, height: 300 },
      { left: 102, top: 198, width: 499, height: 302 }
    );
    expect(drift).toEqual({ dx: 2, dy: 2, dw: 1, dh: 2, maxDelta: 2 });
  });
});
