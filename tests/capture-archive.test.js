import { describe, expect, it } from 'vitest';
import {
  clearSessionArchive,
  deleteCaptureChunks,
  hasCaptureChunks,
  loadCaptureChunks,
  saveCaptureChunks
} from '../src/background/capture-archive.js';

describe('capture archive', () => {
  it('saves and loads chunk rows in index order', async () => {
    const sessionId = 'session-a';
    await clearSessionArchive();
    const refs = await saveCaptureChunks(sessionId, [
      { index: 2, x: 0, y: 1200, dataUrl: 'data:image/png;base64,ccc' },
      { index: 0, x: 0, y: 0, dataUrl: 'data:image/png;base64,aaa' },
      { index: 1, x: 0, y: 600, dataUrl: 'data:image/png;base64,bbb' }
    ]);

    expect(refs).toHaveLength(3);
    const loaded = await loadCaptureChunks(sessionId);
    expect(loaded.map((chunk) => chunk.index)).toEqual([0, 1, 2]);
    expect(loaded[0].dataUrl).toContain('aaa');
  });

  it('supports delete and presence checks', async () => {
    const sessionId = 'session-b';
    await clearSessionArchive();
    await saveCaptureChunks(sessionId, [{ index: 0, x: 0, y: 0, dataUrl: 'data:image/png;base64,aaa' }]);
    expect(await hasCaptureChunks(sessionId)).toBe(true);
    await deleteCaptureChunks(sessionId);
    expect(await hasCaptureChunks(sessionId)).toBe(false);
    expect(await loadCaptureChunks(sessionId)).toEqual([]);
  });

  it('filters corrupt chunk rows during load path', async () => {
    const sessionId = 'session-c';
    await clearSessionArchive();
    await saveCaptureChunks(sessionId, [
      { index: 0, x: 0, y: 0, dataUrl: 'data:image/png;base64,ok' },
      { index: 1, x: 0, y: 500, dataUrl: '' },
      { index: 2, x: 0, y: 900, dataUrl: null }
    ]);

    const loaded = await loadCaptureChunks(sessionId);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].index).toBe(0);
  });
});
