import { describe, expect, it } from 'vitest';
import {
  applyInstantAlpha,
  maskFromEllipse,
  maskFromRect,
  maskFromSmartLasso
} from '../src/sidepanel/image-engine.js';
import { normalizeSelectionRect } from '../src/sidepanel/selection-geometry.js';

function createMockImage(width, height, fill = [0, 0, 0, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const idx = i * 4;
    data[idx] = fill[0];
    data[idx + 1] = fill[1];
    data[idx + 2] = fill[2];
    data[idx + 3] = fill[3];
  }
  return { width, height, data };
}

describe('image engine masks', () => {
  it('builds rectangle mask with expected fill', () => {
    const mask = maskFromRect(10, 10, { x: 2, y: 2, width: 3, height: 4 });
    const selected = mask.reduce((sum, value) => sum + (value ? 1 : 0), 0);
    expect(selected).toBe(12);
  });

  it('builds ellipse mask that stays within bounds', () => {
    const mask = maskFromEllipse(10, 10, { x: 1, y: 1, width: 8, height: 8 });
    expect(mask.length).toBe(100);
    const selected = mask.reduce((sum, value) => sum + (value ? 1 : 0), 0);
    expect(selected).toBeGreaterThan(0);
    expect(selected).toBeLessThan(64);
  });

  it('uses normalized edge-clamped rectangle geometry consistently for masks', () => {
    const rect = normalizeSelectionRect({ x: -10, y: 3.6 }, { x: 13.2, y: 11 }, 10, 10);
    const mask = maskFromRect(10, 10, rect);
    const selected = mask.reduce((sum, value) => sum + (value ? 1 : 0), 0);
    expect(rect).toEqual({ x: 0, y: 4, width: 9, height: 5 });
    expect(selected).toBe(45);
  });

  it('builds smart lasso mask around seed color region', () => {
    const image = createMockImage(8, 8, [40, 40, 40, 255]);
    for (let y = 0; y < 8; y += 1) {
      for (let x = 4; x < 8; x += 1) {
        const i = (y * 8 + x) * 4;
        image.data[i] = 180;
        image.data[i + 1] = 180;
        image.data[i + 2] = 180;
      }
    }
    const mask = maskFromSmartLasso(image, 1, 1, { tolerance: 28, gradientStop: 160 });
    const selected = mask.reduce((sum, value) => sum + (value ? 1 : 0), 0);
    expect(selected).toBeGreaterThan(8);
    expect(selected).toBeLessThan(40);
  });

  it('respects maxVisited bounds for smart lasso', () => {
    const image = createMockImage(32, 32, [60, 60, 60, 255]);
    const mask = maskFromSmartLasso(image, 16, 16, {
      tolerance: 255,
      gradientStop: 255,
      maxVisited: 24
    });
    const selected = mask.reduce((sum, value) => sum + (value ? 1 : 0), 0);
    expect(selected).toBeLessThanOrEqual(24);
    expect(selected).toBeGreaterThan(0);
  });

  it('supports downsampled smart lasso preview masks', () => {
    const image = createMockImage(40, 40, [80, 80, 80, 255]);
    const mask = maskFromSmartLasso(image, 20, 20, {
      tolerance: 255,
      gradientStop: 255,
      downsample: 4,
      maxVisited: 40
    });
    const selected = mask.reduce((sum, value) => sum + (value ? 1 : 0), 0);
    expect(selected).toBeGreaterThan(0);
    expect(selected).toBeLessThanOrEqual(40 * 16);
  });
});

describe('instant alpha', () => {
  it('applies alpha preview and commit with threshold', () => {
    const image = createMockImage(4, 4, [120, 120, 120, 255]);
    const mask = new Uint8ClampedArray(16);
    mask[0] = 255;
    mask[1] = 255;
    const preview = applyInstantAlpha(image, mask, 128, false);
    const committed = applyInstantAlpha(image, mask, 128, true);

    expect(preview.data[3]).toBeLessThan(255);
    expect(committed.data[3]).toBe(0);
  });
});
