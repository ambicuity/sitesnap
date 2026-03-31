import { describe, expect, test } from 'vitest';
import {
  anchorToCanvasPoint,
  clampPoint,
  detectBrowserName,
  formatCaptureMetadata,
  isMeaningfulText
} from '../src/sidepanel/capture-info.js';

describe('capture-info helpers', () => {
  test('detects common Chromium browsers', () => {
    expect(detectBrowserName('Mozilla/5.0 Brave Chrome/124.0.0.0 Safari/537.36')).toBe('Brave');
    expect(detectBrowserName('Mozilla/5.0 Edg/124.0.2478.51 Chrome/124.0.0.0 Safari/537.36')).toBe('Microsoft Edge');
    expect(detectBrowserName('Mozilla/5.0 Chrome/124.0.0.0 Safari/537.36')).toBe('Google Chrome');
    expect(detectBrowserName('Mozilla/5.0 Chromium/123.0.0.0 Safari/537.36')).toBe('Google Chrome');
  });

  test('formats capture metadata with 3 lines', () => {
    const formatted = formatCaptureMetadata({
      capturedAt: Date.UTC(2026, 2, 21, 12, 30, 0),
      url: 'https://example.com',
      browserName: 'Google Chrome'
    });
    const lines = formatted.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0].startsWith('Date & Time of Capture:')).toBe(true);
    expect(lines[1]).toBe('URL: https://example.com');
    expect(lines[2]).toBe('Browser: Google Chrome');
  });

  test('maps anchor positions inside bounds', () => {
    const width = 1200;
    const height = 900;
    for (const position of ['top', 'bottom', 'left', 'right', 'center']) {
      const point = anchorToCanvasPoint(position, width, height, 24);
      expect(point.x).toBeGreaterThanOrEqual(24);
      expect(point.x).toBeLessThanOrEqual(width - 24);
      expect(point.y).toBeGreaterThanOrEqual(24);
      expect(point.y).toBeLessThanOrEqual(height - 24);
    }
  });

  test('clamps out-of-bounds points', () => {
    const point = clampPoint(-100, 9999, 800, 600, 20);
    expect(point.x).toBe(20);
    expect(point.y).toBe(580);
  });

  test('rejects empty annotation text values', () => {
    expect(isMeaningfulText('')).toBe(false);
    expect(isMeaningfulText('    ')).toBe(false);
    expect(isMeaningfulText('\n\t')).toBe(false);
    expect(isMeaningfulText('Hello')).toBe(true);
  });
});
