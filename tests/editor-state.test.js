import { describe, expect, test } from 'vitest';
import { applyEditorOperation, createInitialEditorState } from '../src/shared/editor-state.js';

describe('editor state reducer', () => {
  test('adds and undoes annotations deterministically', () => {
    let state = createInitialEditorState();
    state = applyEditorOperation(state, { type: 'highlight', payload: { x: 10, y: 10, width: 40, height: 30 } });
    state = applyEditorOperation(state, { type: 'text', payload: { x: 20, y: 20, text: 'Hi' } });
    expect(state.annotations).toHaveLength(2);

    state = applyEditorOperation(state, { type: 'undo' });
    expect(state.annotations).toHaveLength(1);
    state = applyEditorOperation(state, { type: 'redo' });
    expect(state.annotations).toHaveLength(2);
  });

  test('clear resets crop and annotations', () => {
    let state = createInitialEditorState({
      crop: { x: 1, y: 2, width: 3, height: 4 },
      annotations: [{ type: 'blur', payload: { x: 1, y: 1, width: 2, height: 2 } }]
    });

    state = applyEditorOperation(state, { type: 'clear' });
    expect(state.crop).toBeNull();
    expect(state.annotations).toHaveLength(0);
  });

  test('undo redo restores crop and watermark transitions', () => {
    let state = createInitialEditorState();
    state = applyEditorOperation(state, { type: 'crop', payload: { x: 12, y: 24, width: 100, height: 90 } });
    state = applyEditorOperation(state, { type: 'watermark', payload: { enabled: false } });
    expect(state.crop?.x).toBe(12);
    expect(state.watermarkEnabled).toBe(false);

    state = applyEditorOperation(state, { type: 'undo' });
    expect(state.crop?.x).toBe(12);
    expect(state.watermarkEnabled).toBe(true);

    state = applyEditorOperation(state, { type: 'undo' });
    expect(state.crop).toBeNull();
    expect(state.watermarkEnabled).toBe(true);

    state = applyEditorOperation(state, { type: 'redo' });
    expect(state.crop?.x).toBe(12);
    state = applyEditorOperation(state, { type: 'redo' });
    expect(state.watermarkEnabled).toBe(false);
  });
});
