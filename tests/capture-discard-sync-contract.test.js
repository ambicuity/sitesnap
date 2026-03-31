import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const launcherSource = fs.readFileSync(path.resolve(process.cwd(), 'src/launcher/LauncherApp.jsx'), 'utf8');
const sidepanelSource = fs.readFileSync(path.resolve(process.cwd(), 'src/sidepanel/App.jsx'), 'utf8');

describe('capture discard sync contract', () => {
  it('rehydrates launcher on capture state storage-session updates', () => {
    expect(launcherSource.includes("areaName !== 'session'")).toBe(true);
    expect(launcherSource.includes('STORAGE_KEYS.CAPTURE_STATE')).toBe(true);
    expect(launcherSource.includes('hydrate().catch(() => undefined)')).toBe(true);
  });

  it('refreshes sidepanel/workspace on capture state storage-session updates', () => {
    expect(sidepanelSource.includes("areaName !== 'session'")).toBe(true);
    expect(sidepanelSource.includes('STORAGE_KEYS.CAPTURE_STATE')).toBe(true);
    expect(sidepanelSource.includes('refreshWorkspace().catch(() => undefined)')).toBe(true);
    expect(sidepanelSource.includes('loadInitialImage().catch(() => undefined)')).toBe(true);
  });
});
