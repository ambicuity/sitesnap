import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ICON_NAMES } from '../src/shared/ui-icons.jsx';

function read(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function extractSingleQuotedValues(source, pattern) {
  const values = [];
  for (const match of source.matchAll(pattern)) {
    values.push(match[1]);
  }
  return values;
}

describe('icon registry contract', () => {
  it('covers all sidepanel toolbar tool icon keys', () => {
    const sidepanelSource = read('src/sidepanel/App.jsx');
    const toolIconNames = extractSingleQuotedValues(sidepanelSource, /icon:\s*'([^']+)'/g);
    expect(toolIconNames.length).toBeGreaterThan(0);
    for (const iconName of toolIconNames) {
      expect(ICON_NAMES).toContain(iconName);
    }
  });

  it('covers all explicit IconGlyph names in popup, welcome, and sidepanel', () => {
    const paths = ['src/launcher/LauncherApp.jsx', 'src/welcome/WelcomeApp.jsx', 'src/sidepanel/App.jsx', 'src/settings/SettingsApp.jsx'];
    for (const relPath of paths) {
      const source = read(relPath);
      const explicitNames = extractSingleQuotedValues(source, /<IconGlyph\s+name="([^"]+)"/g);
      for (const iconName of explicitNames) {
        expect(ICON_NAMES).toContain(iconName);
      }
    }
  });

  it('includes required editor action icons', () => {
    const requiredEditorIcons = ['crop', 'blur', 'highlight', 'text', 'undo', 'redo', 'clear', 'watermark', 'png', 'pdf'];
    for (const iconName of requiredEditorIcons) {
      expect(ICON_NAMES).toContain(iconName);
    }
  });

  it('includes required theme icons', () => {
    for (const iconName of ['sun', 'moon', 'device-desktop']) {
      expect(ICON_NAMES).toContain(iconName);
    }
  });
});
