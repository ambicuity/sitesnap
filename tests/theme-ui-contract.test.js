import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function read(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('theme ui contract', () => {
  it('wires initializeDocumentTheme in page entries', () => {
    const entries = ['src/popup/main.jsx', 'src/sidepanel/main.jsx', 'src/workspace/main.jsx', 'src/welcome/main.jsx', 'src/settings/main.jsx'];
    for (const relPath of entries) {
      const source = read(relPath);
      expect(source.includes('initializeDocumentTheme')).toBe(true);
      expect(source.includes('applyThemeToDocument')).toBe(true);
      expect(source.includes('initializeUiPreferences')).toBe(true);
    }
  });

  it('renders theme cycle controls across launcher/workspace/editor/welcome', () => {
    const launcher = read('src/launcher/LauncherApp.jsx');
    const workspace = read('src/sidepanel/App.jsx');
    const editor = read('src/editor/main.js');
    const welcome = read('src/welcome/WelcomeApp.jsx');

    expect(launcher.includes('cycleThemeMode')).toBe(true);
    expect(workspace.includes('cycleThemeMode')).toBe(true);
    expect(editor.includes('js-theme-cycle')).toBe(true);
    expect(welcome.includes('cycleThemeMode')).toBe(true);
  });
});
