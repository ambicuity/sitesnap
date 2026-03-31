import { describe, expect, it } from 'vitest';
import {
  blendSelectionMaskIntoImageData,
  colorWithOpacity,
  selectionDashArray,
  selectionMaskPixel,
  smoothLassoPoints
} from '../src/sidepanel/selection-style.js';

describe('selection style helpers', () => {
  it('builds rgba from hex and opacity', () => {
    expect(colorWithOpacity('#3366FF', 0.5)).toBe('rgba(51, 102, 255, 0.5)');
  });

  it('maps dash variants deterministically', () => {
    expect(selectionDashArray('solid')).toEqual([]);
    expect(selectionDashArray('dashed')).toEqual([6, 4]);
    expect(selectionDashArray('dotted')).toEqual([2, 4]);
  });

  it('converts mask value + fill style to rgba pixel channels', () => {
    const px = selectionMaskPixel(255, '#50B4FF', 0.5);
    expect(px).toEqual({ r: 80, g: 180, b: 255, a: 127 });
  });

  it('blends selection tint without wiping non-selected pixels', () => {
    const imageData = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([
        100, 120, 140, 255, // selected pixel
        10, 20, 30, 255 // non-selected pixel
      ])
    };
    const mask = new Uint8ClampedArray([255, 0]);
    const ok = blendSelectionMaskIntoImageData(imageData, mask, '#50B4FF', 0.5);

    expect(ok).toBe(true);
    expect(Array.from(imageData.data.slice(4, 8))).toEqual([10, 20, 30, 255]);
    expect(imageData.data[0]).not.toBe(100);
    expect(imageData.data[1]).not.toBe(120);
    expect(imageData.data[2]).not.toBe(140);
    expect(imageData.data[3]).toBe(255);
  });

  it('rejects mask/image size mismatch and keeps pixels unchanged', () => {
    const imageData = {
      width: 1,
      height: 1,
      data: new Uint8ClampedArray([40, 50, 60, 255])
    };
    const before = Array.from(imageData.data);
    const ok = blendSelectionMaskIntoImageData(imageData, new Uint8ClampedArray([255, 255]), '#50B4FF', 0.5);
    expect(ok).toBe(false);
    expect(Array.from(imageData.data)).toEqual(before);
  });

  it('smooths lasso points with bounded coordinates', () => {
    const raw = [
      { x: 0, y: 0 },
      { x: 5, y: 10 },
      { x: 10, y: 0 },
      { x: 15, y: 10 },
      { x: 20, y: 0 }
    ];
    const smoothed = smoothLassoPoints(raw, 0.6, 21, 11);
    expect(smoothed).toHaveLength(raw.length);
    expect(smoothed[0]).toEqual(raw[0]);
    expect(smoothed[smoothed.length - 1]).toEqual(raw[raw.length - 1]);
    expect(smoothed[1].y).toBeLessThanOrEqual(10);
    expect(smoothed[1].x).toBeGreaterThanOrEqual(0);
    expect(smoothed[3].x).toBeLessThanOrEqual(20);
  });
});
