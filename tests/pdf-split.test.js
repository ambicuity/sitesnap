import { describe, expect, test } from 'vitest';
import { computeSmartPageSlices } from '../src/shared/pdf-split.js';

describe('computeSmartPageSlices', () => {
  test('covers complete height without gaps', () => {
    const slices = computeSmartPageSlices({
      totalHeight: 5000,
      targetSliceHeight: 1100,
      minSliceHeight: 700,
      rowScore: (y) => (y % 200 === 0 ? 1000 : 1)
    });

    const covered = slices.reduce((sum, slice) => sum + slice.height, 0);
    expect(covered).toBe(5000);
    expect(slices.length).toBeGreaterThan(3);
  });
});
