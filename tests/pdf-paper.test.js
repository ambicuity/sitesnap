import { describe, expect, it } from 'vitest';
import { normalizePdfPaperSize, resolvePdfPaper } from '../src/shared/pdf-paper.js';

describe('pdf paper presets', () => {
  it('normalizes supported and unsupported paper keys', () => {
    expect(normalizePdfPaperSize('a4-landscape')).toBe('a4-landscape');
    expect(normalizePdfPaperSize('US-LETTER-PORTRAIT')).toBe('us-letter-portrait');
    expect(normalizePdfPaperSize('unknown')).toBe('us-letter-portrait');
  });

  it('resolves expected dimensions for all presets', () => {
    expect(resolvePdfPaper('us-letter-portrait')).toMatchObject({ width: 612, height: 792 });
    expect(resolvePdfPaper('us-letter-landscape')).toMatchObject({ width: 792, height: 612 });
    expect(resolvePdfPaper('a4-portrait')).toMatchObject({ width: 595.28, height: 841.89 });
    expect(resolvePdfPaper('a4-landscape')).toMatchObject({ width: 841.89, height: 595.28 });
  });
});
