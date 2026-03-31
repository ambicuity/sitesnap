import { describe, expect, it } from 'vitest';
import {
  clampJpegQuality,
  getCanvasExportOptions,
  normalizeExportFormat
} from '../src/shared/export-formats.js';

describe('export format helpers', () => {
  it('normalizes jpg aliases and unsupported values', () => {
    expect(normalizeExportFormat('jpg')).toBe('jpeg');
    expect(normalizeExportFormat('jpeg')).toBe('jpeg');
    expect(normalizeExportFormat('weird')).toBe('png');
  });

  it('clamps jpeg quality safely', () => {
    expect(clampJpegQuality(2)).toBe(1);
    expect(clampJpegQuality(0.2)).toBe(0.5);
    expect(clampJpegQuality(0.876)).toBe(0.88);
  });

  it('resolves canvas options for jpeg and png', () => {
    expect(getCanvasExportOptions('jpeg', 0.81)).toEqual({
      format: 'jpeg',
      mimeType: 'image/jpeg',
      extension: '.jpg',
      quality: 0.81
    });
    expect(getCanvasExportOptions('png', 0.2)).toEqual({
      format: 'png',
      mimeType: 'image/png',
      extension: '.png',
      quality: 1
    });
  });
});
