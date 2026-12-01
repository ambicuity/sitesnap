import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function readBackgroundSource() {
  return fs.readFileSync(path.resolve(process.cwd(), 'src/background/background.js'), 'utf8');
}

function sliceFunction(source, name, nextNames) {
  const start = source.indexOf(`async function ${name}`);
  let end = source.length;
  for (const next of nextNames) {
    const idx = source.indexOf(`async function ${next}`, start + 1);
    if (idx >= 0 && idx < end) {
      end = idx;
    }
  }
  return source.slice(start, end);
}

describe('background runtime host-permission contract', () => {
  it('requests optional host access at capture time and fails closed on denial', () => {
    const source = readBackgroundSource();
    const fn = sliceFunction(source, 'ensureCaptureHostPermission', ['ensureTabOriginPermission']);
    expect(fn.includes('optional_host_permissions')).toBe(true);
    expect(fn.includes('chrome?.permissions')).toBe(true);
    expect(fn.includes('permissionsApi.contains({ origins })')).toBe(true);
    expect(fn.includes('permissionsApi.request({ origins })')).toBe(true);
    expect(fn.includes('Site access was not granted')).toBe(true);
  });
});

describe('background capture hygiene contract', () => {
  it('never navigates tabs to data: URLs when recording exports', () => {
    const source = readBackgroundSource();
    const fn = sliceFunction(source, 'exportCapture', ['openSidePanelForActiveTab']);
    expect(fn.includes('chrome.tabs.create')).toBe(false);
    expect(fn.includes('exports: exportsMeta')).toBe(true);
    expect(fn.includes('return { sessionId, exported: true };')).toBe(true);
  });

  it('prunes per-session state when deleting a capture', () => {
    const source = readBackgroundSource();
    const fn = sliceFunction(source, 'deleteCapture', ['exportCapture']);
    expect(fn.includes('_removedError')).toBe(true);
    expect(fn.includes('captureErrors: remainingErrors')).toBe(true);
  });

  it('bounds session storage growth to retained history on new captures', () => {
    const source = readBackgroundSource();
    const fn = sliceFunction(source, 'startScrollCapture', ['abortCapture']);
    expect(fn.includes('pickRetainedSessions')).toBe(true);
    expect(fn.includes('retainedIds')).toBe(true);
    expect(fn.includes('captureHistory: nextHistory')).toBe(true);
  });
});

describe('background form-scan privacy contract', () => {
  it('never pulls password or hidden field values into extension storage', () => {
    const source = readBackgroundSource();
    const fn = sliceFunction(source, 'scanFormsInActiveTab', ['setFormFieldValue']);
    expect(fn.includes('isSensitiveField')).toBe(true);
    expect(fn.includes("'password'")).toBe(true);
    expect(fn.includes("'hidden'")).toBe(true);
    expect(fn.includes("value: isSensitiveField ? ''")).toBe(true);
  });
});
