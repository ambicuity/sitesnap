import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(process.cwd());
const targets = [
  'src/launcher/LauncherApp.jsx',
  'src/sidepanel/App.jsx',
  'src/editor/main.js'
];

describe('export download routing', () => {
  it('uses shared background download helper in all export surfaces', () => {
    for (const target of targets) {
      const fullPath = path.resolve(repoRoot, target);
      const source = fs.readFileSync(fullPath, 'utf8');
      expect(source.includes('downloadBlobViaBackground')).toBe(true);
      expect(source.includes('nativeAnchorDownload')).toBe(false);
    }
  });
});
