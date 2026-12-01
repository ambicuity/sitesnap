import { describe, expect, it } from 'vitest';
import {
  canCaptureContext,
  formatCaptureSummary,
  isRestrictedCaptureUrl,
  latestCaptureFromHistory
} from '../src/popup/launcher-state.js';

describe('popup launcher state helpers', () => {
  it('rejects restricted browser URLs for capture', () => {
    expect(isRestrictedCaptureUrl('chrome://extensions')).toBe(true);
    expect(isRestrictedCaptureUrl('about:blank')).toBe(true);
    expect(isRestrictedCaptureUrl('https://example.com')).toBe(false);
  });

  it('computes capturable context correctly', () => {
    expect(canCaptureContext({ tabId: 123, url: 'https://example.com/page' })).toBe(true);
    expect(canCaptureContext({ tabId: 123, url: 'http://example.com/page' })).toBe(true);
    expect(canCaptureContext({ tabId: 123, url: 'chrome://flags' })).toBe(false);
    expect(canCaptureContext({ tabId: 0, url: 'https://example.com' })).toBe(false);
  });

  it('rejects non-http(s) schemes that capture cannot run on', () => {
    expect(canCaptureContext({ tabId: 123, url: 'file:///tmp/page.html' })).toBe(false);
    expect(canCaptureContext({ tabId: 123, url: 'devtools://devtools/bundled/inspector.html' })).toBe(false);
    expect(canCaptureContext({ tabId: 123, url: 'view-source:https://example.com' })).toBe(false);
    expect(canCaptureContext({ tabId: 123, url: 'ftp://example.com/file' })).toBe(false);
    expect(canCaptureContext({ tabId: 123, url: '' })).toBe(false);
    expect(canCaptureContext({ tabId: 123 })).toBe(false);
  });

  it('returns latest capture from history and formats summary', () => {
    const latest = latestCaptureFromHistory([
      { sessionId: 'capture-1', status: 'completed', frameCount: 12, available: true },
      { sessionId: 'capture-0', status: 'completed', frameCount: 8 }
    ]);

    expect(latest?.sessionId).toBe('capture-1');
    expect(formatCaptureSummary(latest)).toContain('12');
    expect(formatCaptureSummary(null)).toContain('No capture sessions');
  });

  it('prefers available captures and marks unavailable summaries', () => {
    const latest = latestCaptureFromHistory([
      { sessionId: 'capture-3', status: 'completed', frameCount: 5, available: false },
      { sessionId: 'capture-2', status: 'completed', frameCount: 9, available: true }
    ]);

    expect(latest?.sessionId).toBe('capture-2');
    expect(formatCaptureSummary({ sessionId: 'capture-x', available: false })).toContain('unavailable');
  });
});
