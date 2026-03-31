import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const source = fs.readFileSync(path.resolve(process.cwd(), 'src/sidepanel/App.jsx'), 'utf8');

describe('sidepanel fit-width behavior contract', () => {
  it('uses computeFitWidthZoom and no longer hardcodes zoom=1 for fit action', () => {
    expect(source.includes('computeFitWidthZoom')).toBe(true);
    expect(source.includes('applyFitWidth({ force: true })')).toBe(true);
    expect(source.includes("patch: { zoom: 1, fitMode: 'fitWidth' }")).toBe(false);
  });
});
