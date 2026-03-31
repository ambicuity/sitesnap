import { describe, expect, it, vi } from 'vitest';
import {
  cycleThemeMode,
  getThemeModeIcon,
  initializeDocumentTheme,
  normalizeThemeMode,
  resolveEffectiveTheme
} from '../src/shared/theme.js';

describe('theme core', () => {
  it('normalizes modes and cycles deterministically', () => {
    expect(normalizeThemeMode('light')).toBe('light');
    expect(normalizeThemeMode('invalid')).toBe('system');
    expect(cycleThemeMode('system')).toBe('light');
    expect(cycleThemeMode('light')).toBe('dark');
    expect(cycleThemeMode('dark')).toBe('system');
  });

  it('resolves effective theme from mode and system preference', () => {
    expect(resolveEffectiveTheme('dark', false)).toBe('dark');
    expect(resolveEffectiveTheme('light', true)).toBe('light');
    expect(resolveEffectiveTheme('system', true)).toBe('dark');
    expect(resolveEffectiveTheme('system', false)).toBe('light');
  });

  it('maps theme icons by mode', () => {
    expect(getThemeModeIcon('system')).toBe('device-desktop');
    expect(getThemeModeIcon('light')).toBe('sun');
    expect(getThemeModeIcon('dark')).toBe('moon');
  });

  it('initializes theme and reacts to storage/system changes', async () => {
    const mediaListeners = new Set();
    const storageListeners = new Set();
    const media = {
      matches: true,
      addEventListener: (_event, listener) => mediaListeners.add(listener),
      removeEventListener: (_event, listener) => mediaListeners.delete(listener)
    };

    globalThis.window = { matchMedia: vi.fn(() => media) };
    globalThis.document = { documentElement: { dataset: {}, style: {} } };
    globalThis.chrome = {
      storage: {
        local: {
          get: vi.fn(async () => ({ userSettings: { themeMode: 'system' } }))
        },
        onChanged: {
          addListener: vi.fn((listener) => storageListeners.add(listener)),
          removeListener: vi.fn((listener) => storageListeners.delete(listener))
        }
      }
    };

    const seen = [];
    const cleanup = await initializeDocumentTheme((mode, effective) => {
      seen.push({ mode, effective });
    });

    expect(seen[0]).toEqual({ mode: 'system', effective: 'dark' });
    expect(globalThis.document.documentElement.dataset.theme).toBe('dark');

    media.matches = false;
    for (const listener of mediaListeners) {
      listener({ matches: false });
    }
    expect(globalThis.document.documentElement.dataset.theme).toBe('light');

    for (const listener of storageListeners) {
      listener({ userSettings: { newValue: { themeMode: 'dark' } } }, 'local');
    }
    expect(globalThis.document.documentElement.dataset.theme).toBe('dark');

    cleanup();
  });
});
