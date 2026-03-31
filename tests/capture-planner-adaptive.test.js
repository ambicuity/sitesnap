import { describe, expect, test } from 'vitest';
import { buildVerticalCapturePositions, computeCapturePlan } from '../src/shared/capture-planner.js';

describe('capture planner supported surface', () => {
  test('buildVerticalCapturePositions remains deterministic and bounded', () => {
    const positions = buildVerticalCapturePositions({
      maxScrollY: 2600,
      viewportHeight: 900,
      stride: 700,
      overlap: 100
    });
    expect(positions).toEqual([0, 600, 1200, 1800, 2400, 2600]);
  });

  test('computeCapturePlan emits stable row/column arrangements', () => {
    const plan = computeCapturePlan({
      fullHeight: 4200,
      fullWidth: 2200,
      viewportHeight: 900,
      viewportWidth: 1200,
      overlap: 120,
      stepRatio: 0.78
    });
    expect(plan.positions[0]).toBe(0);
    expect(plan.positions[plan.positions.length - 1]).toBe(3300);
    expect(plan.xPositions).toEqual([0, 1000]);
    expect(plan.arrangements.length).toBe(plan.positions.length * plan.xPositions.length);
  });
});
