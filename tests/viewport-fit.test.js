import { describe, expect, it } from 'vitest';
import { computeFitWidthZoom } from '../src/sidepanel/viewport-fit.js';

describe('viewport fit-width zoom', () => {
  it('computes fit width zoom and clamps between 0.1 and 1', () => {
    expect(computeFitWidthZoom({ imageWidth: 3000, imageHeight: 4000, containerWidth: 1200, rotationDeg: 0 }))
      .toBeCloseTo((1200 - 32) / 3000, 6);
    expect(computeFitWidthZoom({ imageWidth: 600, imageHeight: 900, containerWidth: 1400, rotationDeg: 0 })).toBe(1);
    expect(computeFitWidthZoom({ imageWidth: 9000, imageHeight: 4000, containerWidth: 200, rotationDeg: 0 })).toBe(0.1);
  });

  it('uses rotated viewport width for 90/270 rotations', () => {
    const zoom0 = computeFitWidthZoom({ imageWidth: 1600, imageHeight: 4000, containerWidth: 1200, rotationDeg: 0 });
    const zoom90 = computeFitWidthZoom({ imageWidth: 1600, imageHeight: 4000, containerWidth: 1200, rotationDeg: 90 });
    expect(zoom90).toBeLessThan(zoom0);
  });
});
