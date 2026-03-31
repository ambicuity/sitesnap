import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function read(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('settings trigger contract', () => {
  it('adds settings trigger in launcher/workspace/editor/welcome surfaces', () => {
    const launcher = read('src/launcher/LauncherApp.jsx');
    const workspace = read('src/sidepanel/App.jsx');
    const editor = read('src/editor/main.js');
    const welcome = read('src/welcome/WelcomeApp.jsx');

    expect(launcher.includes('openSettingsPage')).toBe(true);
    expect(workspace.includes('openSettingsPage')).toBe(true);
    expect(editor.includes('js-open-settings')).toBe(true);
    expect(welcome.includes('openSettingsPage')).toBe(true);
  });
});

