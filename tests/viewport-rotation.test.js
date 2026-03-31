import { describe, expect, it } from 'vitest';
import {
  applyViewportRotation,
  baseToViewportPoint,
  getViewportSize,
  normalizeRightAngle,
  viewportToBasePoint
} from '../src/sidepanel/viewport-rotation.js';

describe('viewport rotation geometry', () => {
  it('normalizes arbitrary degrees to right-angle steps', () => {
    expect(normalizeRightAngle(0)).toBe(0);
    expect(normalizeRightAngle(91)).toBe(90);
    expect(normalizeRightAngle(-90)).toBe(270);
    expect(normalizeRightAngle(179)).toBe(180);
    expect(normalizeRightAngle(271)).toBe(270);
  });

  it('swaps viewport dimensions for 90/270 only', () => {
    expect(getViewportSize(1200, 800, 0)).toEqual({ width: 1200, height: 800 });
    expect(getViewportSize(1200, 800, 90)).toEqual({ width: 800, height: 1200 });
    expect(getViewportSize(1200, 800, 180)).toEqual({ width: 1200, height: 800 });
    expect(getViewportSize(1200, 800, 270)).toEqual({ width: 800, height: 1200 });
  });

  it('maps forward and inverse points consistently', () => {
    const width = 1200;
    const height = 800;
    const point = { x: 315.5, y: 222.25 };
    for (const rotation of [0, 90, 180, 270]) {
      const viewport = baseToViewportPoint(point, width, height, rotation);
      const roundTrip = viewportToBasePoint(viewport, width, height, rotation);
      expect(roundTrip.x).toBeCloseTo(point.x, 6);
      expect(roundTrip.y).toBeCloseTo(point.y, 6);
    }
  });

  it('applies explicit canvas transforms for each rotation step', () => {
    const ops = [];
    const fakeCtx = {
      translate: (x, y) => ops.push(['translate', x, y]),
      rotate: (deg) => ops.push(['rotate', deg])
    };
    applyViewportRotation(fakeCtx, 1200, 800, 90);
    expect(ops[0]).toEqual(['translate', 800, 0]);
    expect(ops[1][0]).toBe('rotate');
  });
});
