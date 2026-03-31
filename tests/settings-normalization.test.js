import { describe, expect, it } from 'vitest';
import { normalizeSettings } from '../src/shared/settings.js';

describe('settings normalization', () => {
  it('defaults missing download directory to sitesnap', () => {
    const normalized = normalizeSettings({ download: { saveAs: false } });
    expect(normalized.download.directory).toBe('sitesnap');
  });

  it('defaults blank download directory to sitesnap', () => {
    const normalized = normalizeSettings({ download: { directory: '   ', saveAs: false } });
    expect(normalized.download.directory).toBe('sitesnap');
  });

  it('preserves valid custom download directory', () => {
    const normalized = normalizeSettings({ download: { directory: 'reports/sitesnap', saveAs: true } });
    expect(normalized.download.directory).toBe('reports/sitesnap');
    expect(normalized.download.saveAs).toBe(true);
  });
});
