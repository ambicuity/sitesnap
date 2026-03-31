import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function readBackgroundSource() {
  return fs.readFileSync(path.resolve(process.cwd(), 'src/background/background.js'), 'utf8');
}

describe('background strict schema-v2 contract', () => {
  it('validates strict top coverage and frame metadata before persisting captures', () => {
    const source = readBackgroundSource();
    expect(source.includes('function hasStrictTopCoverage(')).toBe(true);
    expect(source.includes('function assertStrictCaptureV2Result(')).toBe(true);
    expect(source.includes('assertStrictCaptureV2Result(captured);')).toBe(true);
    expect(source.includes('Capture metadata invalid for strict schema-v2 composition. Re-capture required.')).toBe(true);
    expect(source.includes('Capture failed strict top-coverage validation. Re-capture required.')).toBe(true);
  });
});
