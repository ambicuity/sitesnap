import { describe, expect, it } from 'vitest';
import {
  clearSessionArchive,
  loadCaptureChunks,
  saveCaptureChunks
} from '../src/background/capture-archive.js';

describe('capture archive schema v2 metadata', () => {
  it('persists reference frame metadata for clip/capture composition', async () => {
    const sessionId = 'session-schema-v2';
    await clearSessionArchive();

    const refs = await saveCaptureChunks(sessionId, [{
      index: 0,
      x: 10,
      y: 20,
      dataUrl: 'data:image/png;base64,aaa',
      clip: { x: 0, y: 0, width: 1280, height: 720 },
      capture: { x: 40, y: 80, width: 1240, height: 640 },
      isMain: true,
      isTopOfElt: false
    }]);

    expect(refs).toHaveLength(1);
    expect(refs[0].clip).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(refs[0].capture).toEqual({ x: 40, y: 80, width: 1240, height: 640 });
    expect(refs[0].isMain).toBe(true);
    expect(refs[0].isTopOfElt).toBe(false);

    const loaded = await loadCaptureChunks(sessionId);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].clip).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(loaded[0].capture).toEqual({ x: 40, y: 80, width: 1240, height: 640 });
    expect(loaded[0].isMain).toBe(true);
    expect(loaded[0].isTopOfElt).toBe(false);
  });
});

