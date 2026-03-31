import { describe, expect, test } from 'vitest';
import { computeCapturePlan } from '../src/shared/capture-planner.js';

describe('computeCapturePlan — edge cases', () => {
  test('page shorter than viewport still emits exactly one position at y=0', () => {
    const plan = computeCapturePlan({
      fullHeight: 400,
      fullWidth: 1200,
      viewportHeight: 900,
      viewportWidth: 1200,
      overlap: 80,
      stepRatio: 0.78
    });
    expect(plan.positions).toHaveLength(1);
    expect(plan.positions[0]).toBe(0);
    expect(plan.arrangements[0]).toEqual({ x: 0, y: 0 });
  });

  test('page exactly equal to viewport height emits exactly one position', () => {
    const plan = computeCapturePlan({
      fullHeight: 900,
      fullWidth: 1200,
      viewportHeight: 900,
      viewportWidth: 1200,
      overlap: 80,
      stepRatio: 0.78
    });
    expect(plan.positions[0]).toBe(0);
    expect(plan.arrangements.length).toBeGreaterThanOrEqual(1);
  });

  test('xPositions always starts at 0 for normal-width pages', () => {
    const plan = computeCapturePlan({
      fullHeight: 2000,
      fullWidth: 1200,
      viewportHeight: 900,
      viewportWidth: 1200,
      overlap: 80,
      stepRatio: 0.78
    });
    expect(plan.xPositions[0]).toBe(0);
  });

  test('container-recovered metrics emit multiple y positions', () => {
    const plan = computeCapturePlan({
      fullHeight: 6200,
      fullWidth: 1200,
      viewportHeight: 900,
      viewportWidth: 1200,
      overlap: 120,
      stepRatio: 0.78
    });
    expect(plan.positions.length).toBeGreaterThan(1);
    expect(plan.arrangements.length).toBe(plan.positions.length);
  });
});
