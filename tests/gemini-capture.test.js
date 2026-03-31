import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

function read(file) {
  return fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
}

describe('capture engine iframe routing contracts', () => {
  test('content init exposes dominant-frame metadata and frame capture mode', () => {
    const source = read('src/content/capture-content.js');
    expect(source.includes('dominantFrame')).toBe(true);
    expect(source.includes('frameCaptureMode')).toBe(true);
    expect(source.includes('frameContext')).toBe(true);
    expect(source.includes('dominantFrameOffset')).toBe(true);
  });

  test('background supports dominant-frame route selection with document fallback', () => {
    const source = read('src/background/background.js');
    expect(source.includes('discoverCaptureFrames')).toBe(true);
    expect(source.includes('chooseDominantFrameRoute')).toBe(true);
    expect(source.includes("kind: 'dominant-frame'")).toBe(true);
    expect(source.includes('frameRoutingFallback')).toBe(true);
    expect(source.includes('activeRoute = { ...topRoute }')).toBe(true);
  });
});
