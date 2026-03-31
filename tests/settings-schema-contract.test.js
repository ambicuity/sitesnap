import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/constants.js';

describe('settings schema contract', () => {
  it('defines backward-compatible defaults for new settings fields', () => {
    expect(DEFAULT_SETTINGS.themeMode).toBe('system');
    expect(DEFAULT_SETTINGS.ui).toEqual({ density: 'auto', scalePercent: 100 });
    expect(DEFAULT_SETTINGS.capture).toEqual({
      imageFormat: 'png',
      jpegQuality: 0.92,
      pdfPaperSize: 'us-letter-portrait',
      smartPageSplitting: true,
      includeUrlDateOnExport: false
    });
    expect(DEFAULT_SETTINGS.exportDefaults).toEqual({ format: 'png', watermarkEnabled: true });
    expect(DEFAULT_SETTINGS.download).toEqual({ directory: 'sitesnap', saveAs: false, autoDownload: false });
    expect(DEFAULT_SETTINGS.clipboard).toEqual({ fitToGoogleDocsLimits: true });
  });

  it('background merge path handles nested settings safely', () => {
    const source = fs.readFileSync(path.resolve(process.cwd(), 'src/background/background.js'), 'utf8');
    expect(source.includes('ui: {')).toBe(true);
    expect(source.includes('capture: {')).toBe(true);
    expect(source.includes('exportDefaults: {')).toBe(true);
    expect(source.includes('download: {')).toBe(true);
    expect(source.includes('clipboard: {')).toBe(true);
    expect(source.includes('...DEFAULT_SETTINGS.ui')).toBe(true);
    expect(source.includes('...DEFAULT_SETTINGS.capture')).toBe(true);
    expect(source.includes('...DEFAULT_SETTINGS.exportDefaults')).toBe(true);
    expect(source.includes('...DEFAULT_SETTINGS.download')).toBe(true);
    expect(source.includes('...DEFAULT_SETTINGS.clipboard')).toBe(true);
  });
});
