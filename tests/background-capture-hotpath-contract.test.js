import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function readBackgroundSource() {
  return fs.readFileSync(path.resolve(process.cwd(), 'src/background/background.js'), 'utf8');
}

describe('background capture hot path contract', () => {
  it('does not poll storage session state in per-frame capture loop', () => {
    const source = readBackgroundSource();
    const start = source.indexOf('async function performCapturePass');
    const end = source.indexOf('async function startScrollCapture');
    const fn = start >= 0 && end > start ? source.slice(start, end) : source;

    expect(fn.includes('while (chunks.length < maxFrameBudget)')).toBe(true);
    expect(fn.includes('getCaptureState()')).toBe(false);
    expect(fn.includes('abortedCaptureSessions.has(sessionId)')).toBe(true);
    expect(fn.includes('if (scrolled?.done)')).toBe(true);
    expect(fn.includes('MAX_REPEATED_SIGNATURES')).toBe(true);
    expect(fn.includes('repeatedSignatureAbort')).toBe(true);
    expect(fn.includes('STRICT_TOP_TOLERANCE_PX')).toBe(true);
    expect(fn.includes('STRICT_TOP_RECAPTURE_ERROR')).toBe(true);
    expect(fn.includes('buildFrameSignature(')).toBe(true);
    expect(fn.includes('CAPTURE_ENGINE_DEFAULTS.captureIntervalMs')).toBe(true);
    expect(fn.includes('CAPTURE_ENGINE_DEFAULTS.adaptiveCaptureInterval')).toBe(true);
    expect(fn.includes('intervalRecoverEverySuccesses')).toBe(true);
    expect(fn.includes('quotaBackoffCount')).toBe(true);
    expect(fn.includes('intervalMinMs')).toBe(true);
    expect(fn.includes('intervalMaxMs')).toBe(true);
    expect(fn.includes('discoverCaptureFrames')).toBe(true);
    expect(fn.includes('chooseDominantFrameRoute')).toBe(true);
    expect(fn.includes('frameRoutingFallback')).toBe(true);
    expect(fn.includes('metrics: {')).toBe(true);
    expect(fn.includes('benchmark: {')).toBe(true);
  });
});
