import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function read(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('settings slider interaction contract', () => {
  it('uses local draft state and commit-on-release for range controls', () => {
    const source = read('src/settings/SettingsApp.jsx');
    expect(source.includes('uiScaleDraft')).toBe(true);
    expect(source.includes('jpegQualityDraft')).toBe(true);
    expect(source.includes('commitUiScale')).toBe(true);
    expect(source.includes('commitJpegQuality')).toBe(true);
    expect(source.includes('onPointerUp={commitUiScale}')).toBe(true);
    expect(source.includes('onPointerUp={commitJpegQuality}')).toBe(true);
  });

  it('avoids savePatch calls directly inside slider onChange handlers', () => {
    const source = read('src/settings/SettingsApp.jsx');
    expect(source.includes("onChange={(e) => savePatch({ ui: { scalePercent: Number(e.target.value) || 100 } })}")).toBe(false);
    expect(source.includes("onChange={(e) => savePatch({ capture: { jpegQuality: (Number(e.target.value) || 92) / 100 } })}")).toBe(false);
  });
});
