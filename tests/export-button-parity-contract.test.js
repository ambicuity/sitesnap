import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const launcherSource = fs.readFileSync(path.resolve(process.cwd(), 'src/launcher/LauncherApp.jsx'), 'utf8');
const sidepanelSource = fs.readFileSync(path.resolve(process.cwd(), 'src/sidepanel/App.jsx'), 'utf8');
const editorSource = fs.readFileSync(path.resolve(process.cwd(), 'src/editor/main.js'), 'utf8');

describe('export button visual parity contract', () => {
  it('does not apply persistent preferred class to popup quick export buttons', () => {
    expect(launcherSource.includes('popup-quick-export-btn--preferred')).toBe(false);
  });

  it('does not apply persistent preferred class to sidepanel export buttons', () => {
    expect(sidepanelSource.includes('sp-menu-btn--preferred')).toBe(false);
  });

  it('does not apply persistent preferred class to editor export buttons', () => {
    expect(editorSource.includes("classList.toggle('sp-menu-btn--preferred'")).toBe(false);
  });
});
