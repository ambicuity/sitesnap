import { describe, expect, it } from 'vitest';
import { buildCaptureInfoAnnotation, resolveInkColor } from '../src/sidepanel/annotation-style.js';

describe('annotation style helpers', () => {
  it('resolves ink color from annotation/style/fallback', () => {
    expect(resolveInkColor({ annotationStrokeColor: '#112233', styleStrokeColor: '#abcdef' })).toBe('#112233');
    expect(resolveInkColor({ styleStrokeColor: '#abcdef' })).toBe('#abcdef');
    expect(resolveInkColor({})).toBe('#FFFFFF');
  });

  it('builds capture-info annotation with dedicated font size and line height', () => {
    const annotation = buildCaptureInfoAnnotation({
      id: 'a1',
      entityId: 'e1',
      zIndex: 7,
      text: 'Captured at 12:00',
      x: 120,
      y: 240,
      textAlign: 'center',
      style: {
        strokeColor: '#22CC88',
        fontFamily: 'Inter'
      },
      captureInfoFontSize: 28
    });

    expect(annotation.kind).toBe('text');
    expect(annotation.strokeColor).toBe('#22CC88');
    expect(annotation.fontSize).toBe(28);
    expect(annotation.lineHeight).toBe(Math.round(28 * 1.3));
    expect(annotation.textAlign).toBe('center');
    expect(annotation.isNote).toBe(false);
  });
});
