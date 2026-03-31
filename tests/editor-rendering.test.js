import { describe, expect, it } from 'vitest';
import {
  computeTextLineHeight,
  drawSelectionPreviewRect,
  HIGHLIGHT_STYLE,
  SELECTION_PREVIEW_STYLE,
  TEXT_STYLE_DEFAULTS,
  drawWatermarkFooter,
  normalizeRect,
  pixelateImageDataRegion
} from '../src/editor/rendering.js';

describe('editor rendering helpers', () => {
  it('normalizes drag rectangles within bounds', () => {
    const rect = normalizeRect({ x: -10, y: 5 }, { x: 110, y: 40 }, 100, 30);
    expect(rect).toEqual({ x: 0, y: 5, width: 100, height: 25 });
  });

  it('pixelates region data and mutates pixel values', () => {
    const width = 8;
    const height = 8;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        data[i] = x * 25;
        data[i + 1] = y * 25;
        data[i + 2] = 100;
        data[i + 3] = 255;
      }
    }
    const before = data.slice();
    const image = { width, height, data };
    pixelateImageDataRegion(image, { x: 0, y: 0, width, height }, 4);
    expect(data).not.toEqual(before);
  });

  it('uses marker-like highlight style and workspace-aligned text defaults', () => {
    expect(HIGHLIGHT_STYLE.fillColor).toContain('0.24');
    expect(HIGHLIGHT_STYLE.secondPassColor).toContain('0.12');
    expect(TEXT_STYLE_DEFAULTS.fontFamily).toContain('Inter');
    expect(TEXT_STYLE_DEFAULTS.fontSize).toBe(14);
  });

  it('draws footer watermark using URL and timestamp region', () => {
    const calls = [];
    const ctx = {
      set fillStyle(value) {
        calls.push(['fillStyle', value]);
      },
      set font(value) {
        calls.push(['font', value]);
      },
      set textBaseline(value) {
        calls.push(['textBaseline', value]);
      },
      set textAlign(value) {
        calls.push(['textAlign', value]);
      },
      fillRect: (...args) => calls.push(['fillRect', ...args]),
      fillText: (...args) => calls.push(['fillText', ...args])
    };
    drawWatermarkFooter(ctx, { width: 320, height: 200 }, 'https://example.com', Date.UTC(2026, 0, 1));
    expect(calls.some((item) => item[0] === 'fillRect')).toBe(true);
    expect(calls.some((item) => item[0] === 'fillText')).toBe(true);
  });

  it('draws inset preview rectangle so all edges are visible', () => {
    const calls = [];
    const ctx = {
      set strokeStyle(value) {
        calls.push(['strokeStyle', value]);
      },
      set lineWidth(value) {
        calls.push(['lineWidth', value]);
      },
      setLineDash: (dash) => calls.push(['setLineDash', dash]),
      strokeRect: (...args) => calls.push(['strokeRect', ...args])
    };
    const drawn = drawSelectionPreviewRect(
      ctx,
      { x: 0, y: 0, width: 10, height: 20 },
      { x: 0, y: 0, width: 100, height: 100 }
    );
    expect(drawn).toBe(true);
    expect(calls.some((item) => item[0] === 'strokeStyle' && item[1] === SELECTION_PREVIEW_STYLE.strokeColor)).toBe(true);
    expect(calls.some((item) => item[0] === 'strokeRect' && item[1] === 0.5 && item[2] === 0.5 && item[3] === 9 && item[4] === 19)).toBe(true);
  });

  it('computes text line height from selected text size', () => {
    expect(computeTextLineHeight(10)).toBe(13);
    expect(computeTextLineHeight(40)).toBe(52);
  });
});
