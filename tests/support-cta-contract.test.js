import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function read(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('buy me a coffee cta contract', () => {
  it('defines shared support url constant', () => {
    const brandSource = read('src/shared/brand.js');
    expect(brandSource.includes("export const BRAND_SUPPORT_URL = 'https://buymeacoffee.com/ritesh.rana';")).toBe(true);
  });

  it('renders support CTA on launcher, workspace, and welcome with safe external attributes', () => {
    const launcherSource = read('src/launcher/LauncherApp.jsx');
    const workspaceSource = read('src/sidepanel/App.jsx');
    const welcomeSource = read('src/welcome/WelcomeApp.jsx');

    for (const source of [launcherSource, workspaceSource, welcomeSource]) {
      expect(source.includes('href={BRAND_SUPPORT_URL}')).toBe(true);
      expect(source.includes('target="_blank"')).toBe(true);
      expect(source.includes('rel="noopener noreferrer"')).toBe(true);
      expect(source.includes('Buy me a coffee')).toBe(true);
    }
  });

  it('renders support CTA in editor header template', () => {
    const editorSource = read('src/editor/main.js');
    expect(editorSource.includes('escapeHTML(BRAND_SUPPORT_URL)')).toBe(true);
    expect(editorSource.includes("renderIconSvg('coffee'")).toBe(true);
    expect(editorSource.includes('target="_blank"')).toBe(true);
    expect(editorSource.includes('rel="noopener noreferrer"')).toBe(true);
    expect(editorSource.includes('Buy me a coffee')).toBe(true);
  });
});
