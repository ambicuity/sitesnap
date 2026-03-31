import { describe, expect, it } from 'vitest';
import { chooseCaptureTabCandidate, isCapturableTabUrl } from '../src/shared/capture-target.js';

describe('capture target helpers', () => {
  it('detects capturable tab urls', () => {
    expect(isCapturableTabUrl('https://example.com')).toBe(true);
    expect(isCapturableTabUrl('http://example.com')).toBe(true);
    expect(isCapturableTabUrl('chrome-extension://abc/workspace.html')).toBe(false);
    expect(isCapturableTabUrl('chrome://extensions')).toBe(false);
  });

  it('uses explicit requested tab when capturable', () => {
    const requestedTab = { id: 10, url: 'https://requested.example' };
    const activeTab = { id: 11, url: 'https://active.example' };
    const result = chooseCaptureTabCandidate({ requestedTab, activeTab });

    expect(result.source).toBe('requested-tab');
    expect(result.tab?.id).toBe(10);
  });

  it('falls back when requested tab is restricted', () => {
    const requestedTab = { id: 10, url: 'chrome-extension://x/workspace.html' };
    const sameWindowTabs = [
      { id: 20, url: 'chrome://extensions', lastAccessed: 2000, active: false },
      { id: 21, url: 'https://workspace-fallback.example', lastAccessed: 3000, active: false }
    ];
    const result = chooseCaptureTabCandidate({ requestedTab, sameWindowTabs });

    expect(result.source).toBe('same-window-fallback');
    expect(result.tab?.id).toBe(21);
  });

  it('falls back to history when active/same-window are restricted', () => {
    const activeTab = { id: 1, url: 'chrome-extension://x/workspace.html', active: true };
    const sameWindowTabs = [{ id: 2, url: 'chrome://flags', active: false, lastAccessed: 5000 }];
    const historyTabs = [{ id: 3, url: 'https://history.example', active: false, lastAccessed: 1000 }];
    const result = chooseCaptureTabCandidate({ activeTab, sameWindowTabs, historyTabs });

    expect(result.source).toBe('history-fallback');
    expect(result.tab?.id).toBe(3);
  });

  it('returns none when no capturable tabs exist', () => {
    const result = chooseCaptureTabCandidate({
      requestedTab: { id: 1, url: 'chrome-extension://x/workspace.html' },
      activeTab: { id: 2, url: 'chrome://extensions' },
      sameWindowTabs: [{ id: 3, url: 'about:blank' }],
      historyTabs: [{ id: 4, url: 'chrome://flags' }]
    });

    expect(result.source).toBe('none');
    expect(result.tab).toBe(null);
  });
});
