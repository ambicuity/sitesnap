import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function readText(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function fileExists(relPath) {
  return fs.existsSync(path.resolve(process.cwd(), relPath));
}

describe('brand asset contract', () => {
  it('ships required icon files in public/icons', () => {
    const required = [
      'public/icons/icon16.png',
      'public/icons/icon32.png',
      'public/icons/icon48.png',
      'public/icons/icon128.png',
      'public/icons/icon256.png',
      'public/icons/icon512.png'
    ];
    for (const relPath of required) {
      expect(fileExists(relPath)).toBe(true);
    }
  });

  it('keeps manifest runtime icon mappings on 16/48/128', () => {
    const publicManifest = JSON.parse(readText('public/manifest.json'));
    const rootManifest = JSON.parse(readText('manifest.json'));
    for (const manifest of [publicManifest, rootManifest]) {
      expect(manifest.icons).toEqual({
        16: 'icons/icon16.png',
        48: 'icons/icon48.png',
        128: 'icons/icon128.png'
      });
      expect(manifest.action?.default_icon).toEqual({
        16: 'icons/icon16.png',
        48: 'icons/icon48.png',
        128: 'icons/icon128.png'
      });
    }
  });

  it('uses shared icon pack paths in BrandMark sources', () => {
    const componentSource = readText('src/shared/BrandMark.jsx');
    const helperSource = readText('src/shared/brand.js');
    for (const token of ['icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png', 'icons/icon128.png']) {
      expect(componentSource.includes(token)).toBe(true);
      expect(helperSource.includes(token)).toBe(true);
    }
  });
});
