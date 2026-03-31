import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const sidepanelPath = path.resolve(process.cwd(), 'src/sidepanel/App.jsx');
const source = fs.readFileSync(sidepanelPath, 'utf8');

describe('sidepanel style routing contract', () => {
  it('routes ink color through setStyle, not applyAdjust', () => {
    expect(source.includes('runtimeClient.setStyle({ opId: opId(), patch: { strokeColor: e.target.value } })')).toBe(true);
    expect(source.includes('applyAdjust({ opId: opId(), adjustments: { strokeColor:')).toBe(false);
  });

  it('uses dedicated capture info font size for insert flow', () => {
    expect(source.includes('captureInfoFontSize')).toBe(true);
    expect(source.includes('buildCaptureInfoAnnotation')).toBe(true);
  });

  it('routes text size control through setStyle fontSize patch', () => {
    expect(source.includes('runtimeClient.setStyle({ opId: opId(), patch: { fontSize: Number(e.target.value) || 14 } })')).toBe(true);
  });

  it('removes magic/instant/resize from the sidepanel tool registry', () => {
    expect(source.includes("{ id: 'smartLasso'")).toBe(false);
    expect(source.includes("{ id: 'instantAlpha'")).toBe(false);
    expect(source.includes("{ id: 'adjustSize'")).toBe(false);
  });

  it('uses active-tab-first capture invocation without pinning previous tabId', () => {
    expect(source.includes('runtimeClient.startScrollCapture({})')).toBe(true);
    expect(source.includes('preferredSourceTabId')).toBe(false);
  });
});
