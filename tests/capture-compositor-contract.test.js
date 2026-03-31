import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function read(file) {
  return fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
}

describe('reference compositor integration contract', () => {
  it('uses shared compositor across all capture rendering surfaces', () => {
    const sidepanel = read('src/sidepanel/App.jsx');
    const editor = read('src/editor/main.js');
    const launcher = read('src/launcher/LauncherApp.jsx');

    expect(sidepanel.includes("composeCaptureToCanvas")).toBe(true);
    expect(editor.includes("composeCaptureToCanvas")).toBe(true);
    expect(launcher.includes("composeCaptureToCanvas")).toBe(true);
  });

  it('exposes bgRegions from content init and stores schemaVersion=2 captures', () => {
    const content = read('src/content/capture-content.js');
    const background = read('src/background/background.js');
    const compositor = read('src/shared/capture-compositor.js');

    expect(content.includes('bgRegions: arrangements.bgRegions || []')).toBe(true);
    expect(content.includes('popPosition(requestedIndex)')).toBe(true);
    expect(content.includes('addPageHeightChange(')).toBe(true);
    expect(content.includes('frameCaptureMode')).toBe(true);
    expect(background.includes('schemaVersion: 2')).toBe(true);
    expect(background.includes('clip: scrolled?.clip')).toBe(false);
    expect(background.includes('const clip = scrolled?.clip')).toBe(true);
    expect(background.includes('capture: chunk.capture')).toBe(true);
    expect(background.includes('if (scrolled?.done)')).toBe(true);

    // schema-v2 canvas bounds must come from frame coverage, not inflated metrics.
    expect(compositor.includes('const metricWidth')).toBe(false);
    expect(compositor.includes('const metricHeight')).toBe(false);
    expect(compositor.includes('clip/capture rects are invalid')).toBe(true);
    expect(compositor.includes('mask size from clip')).toBe(true);
    expect(compositor.includes('clip.width')).toBe(true);
    expect(compositor.includes('clip.height')).toBe(true);
    expect(compositor.includes("getContext('2d', { willReadFrequently: true })")).toBe(true);
  });
});
