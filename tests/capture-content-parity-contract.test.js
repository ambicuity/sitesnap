import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function readContentSource() {
  return fs.readFileSync(path.resolve(process.cwd(), 'src/content/capture-content.js'), 'utf8');
}

describe('capture content parity contract', () => {
  it('includes fast-capture index-addressable scroll path with dynamic height adjustment', () => {
    const source = readContentSource();

    expect(source.includes('addPageHeightChange(position, changeAmount)')).toBe(true);
    expect(source.includes("reason: 'height-change-adjustment'")).toBe(true);
    expect(source.includes('skipCapture: true')).toBe(true);
    expect(source.includes('const requestedIndex = Math.max(0, Number(request?.payload?.index || 0));')).toBe(true);
    expect(source.includes('popPosition(requestedIndex)')).toBe(true);
    expect(source.includes('data: { done: true }')).toBe(true);
    expect(source.includes('scrollTo(position.elt, position.scrollX, yAdjust)')).toBe(true);
  });

  it('applies fixed-header policy per frame (top row visible, non-top rows hidden)', () => {
    const source = readContentSource();

    expect(source.includes('hideFixedHeader: !isFirst')).toBe(true);
    expect(source.includes('StyleManager.popAllFixed();')).toBe(true);
    expect(source.includes('StyleManager.updateFixed(')).toBe(true);
    expect(source.includes('snapshot: captureState.fixedSnapshot')).toBe(true);
    expect(source.includes('collectFixedSnapshot(scrollableElt)')).toBe(true);
    expect(source.includes('options?.snapshot || mgr.collectFixedSnapshot(scrollableElt)')).toBe(true);
    expect(source.includes('// Convert fixed/sticky to absolute one time')).toBe(false);
  });
});
