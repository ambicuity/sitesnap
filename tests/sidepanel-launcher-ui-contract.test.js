import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const launcherPath = path.resolve(process.cwd(), 'src/launcher/LauncherApp.jsx');
const source = fs.readFileSync(launcherPath, 'utf8');
const stylesPath = path.resolve(process.cwd(), 'src/styles/main.css');
const stylesSource = fs.readFileSync(stylesPath, 'utf8');

describe('sidepanel launcher ui contract', () => {
  it('reuses popup class names for visual parity', () => {
    const required = [
      'popup-root',
      'popup-app-bar',
      'popup-context-strip',
      'popup-menu-bar',
      'popup-recent',
      'popup-status-bar'
    ];
    for (const token of required) {
      expect(source.includes(token)).toBe(true);
    }
  });

  it('supports sidepanel adaptive wrapper classes', () => {
    expect(source.includes('sidepanel-launcher-shell')).toBe(true);
    expect(source.includes('sidepanel-launcher-card')).toBe(true);
  });

  it('uses full-width sidepanel launcher wrapper styles (no fixed popup-width card)', () => {
    expect(stylesSource.includes('.sidepanel-launcher-shell')).toBe(true);
    expect(stylesSource.includes('.sidepanel-launcher-card')).toBe(true);
    expect(stylesSource.includes('.sidepanel-launcher-card {\n  width: 100%;')).toBe(true);
  });

  it('keeps launcher action runtime flows intact', () => {
    expect(source.includes('runtimeClient.startScrollCapture({})')).toBe(true);
    expect(source.includes('runtimeClient.openEditor({ sessionId: recent.sessionId })')).toBe(true);
    expect(source.includes("quickExport('png')")).toBe(true);
    expect(source.includes("quickExport('jpeg')")).toBe(true);
    expect(source.includes("quickExport('pdf')")).toBe(true);
  });

  it('uses stable popup sizing without persistent preferred export states', () => {
    expect(stylesSource.includes('width: 408px;')).toBe(true);
    expect(stylesSource.includes('max-width: 408px;')).toBe(true);
    expect(stylesSource.includes('.popup-quick-export-btn--preferred')).toBe(false);
  });
});
