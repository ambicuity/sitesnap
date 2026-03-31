import { describe, expect, it } from 'vitest';
import { createEditorRuntimeState, normalizeEditorTool } from '../src/shared/editor-contracts.js';
import { editorReducer } from '../src/shared/editor-reducer.js';

describe('editor contracts', () => {
  it('normalizes tool ids', () => {
    expect(normalizeEditorTool('draw')).toBe('draw');
    expect(normalizeEditorTool('smartLasso')).toBe('view');
    expect(normalizeEditorTool('instantAlpha')).toBe('view');
    expect(normalizeEditorTool('adjustSize')).toBe('view');
    expect(normalizeEditorTool('unknown')).toBe('view');
  });

  it('creates safe runtime defaults', () => {
    const state = createEditorRuntimeState({});
    expect(state.tool).toBe('view');
    expect(state.viewport.fitMode).toBe('fitWidth');
    expect(state.selectionStyle.strokeColor).toBe('#1A9FFF');
    expect(state.selectionStyle.includeInExport).toBe(true);
    expect(state.annotations).toEqual([]);
    expect(state.history).toEqual([]);
    expect(state.redoStack).toEqual([]);
  });
});

describe('editor reducer', () => {
  it('updates viewport and tool transitions', () => {
    const initial = createEditorRuntimeState({});
    const withZoom = editorReducer(initial, { type: 'VIEW_SET', payload: { zoom: 1.8 } });
    const withTool = editorReducer(withZoom, { type: 'TOOL_SET', payload: { tool: 'text' } });

    expect(withZoom.viewport.zoom).toBe(1.8);
    expect(withTool.tool).toBe('text');
  });

  it('applies form scan and set value updates', () => {
    const initial = createEditorRuntimeState({});
    const scanned = editorReducer(initial, {
      type: 'FORM_SCAN',
      payload: {
        forms: [{ id: 'email', label: 'Email', value: '' }]
      }
    });
    const updated = editorReducer(scanned, {
      type: 'FORM_SET_VALUE',
      payload: { id: 'email', value: 'user@example.com' }
    });

    expect(updated.forms[0].value).toBe('user@example.com');
  });

  it('supports deterministic undo redo history', () => {
    const initial = createEditorRuntimeState({});
    const zoomed = editorReducer(initial, { type: 'VIEW_SET', payload: { patch: { zoom: 2 }, opId: 'op-1' } });
    const undo = editorReducer(zoomed, { type: 'HISTORY_STEP', payload: { direction: 'undo', opId: 'op-2' } });
    const redo = editorReducer(undo, { type: 'HISTORY_STEP', payload: { direction: 'redo', opId: 'op-3' } });

    expect(zoomed.viewport.zoom).toBe(2);
    expect(undo.viewport.zoom).toBe(1);
    expect(redo.viewport.zoom).toBe(2);
  });

  it('ignores duplicate opId messages', () => {
    const initial = createEditorRuntimeState({});
    const once = editorReducer(initial, { type: 'TOOL_SET', payload: { tool: 'draw', opId: 'dup-1' } });
    const twice = editorReducer(once, { type: 'TOOL_SET', payload: { tool: 'text', opId: 'dup-1' } });
    expect(once.tool).toBe('draw');
    expect(twice.tool).toBe('draw');
  });

  it('updates style via STYLE_SET without polluting adjustments', () => {
    const initial = createEditorRuntimeState({});
    const styled = editorReducer(initial, {
      type: 'STYLE_SET',
      payload: { strokeColor: '#00AAFF', strokeWidth: 3, opId: 'style-1' }
    });

    expect(styled.style.strokeColor).toBe('#00AAFF');
    expect(styled.style.strokeWidth).toBe(3);
    expect(styled.adjustments.strokeColor).toBeUndefined();
  });

  it('keeps ADJUST_APPLY scoped to adjustments', () => {
    const initial = createEditorRuntimeState({});
    const adjusted = editorReducer(initial, {
      type: 'ADJUST_APPLY',
      payload: { adjustments: { brightness: 20 }, previewOnly: true, opId: 'adj-1' }
    });

    expect(adjusted.adjustments.brightness).toBe(20);
    expect(adjusted.style.strokeColor).toBe('#FFFFFF');
  });

  it('updates selection style via SELECTION_STYLE_SET only', () => {
    const initial = createEditorRuntimeState({});
    const selected = editorReducer(initial, {
      type: 'SELECTION_STYLE_SET',
      payload: { strokeColor: '#FF0055', fillOpacity: 0.2, includeInExport: false, opId: 'sel-style-1' }
    });

    expect(selected.selectionStyle.strokeColor).toBe('#FF0055');
    expect(selected.selectionStyle.fillOpacity).toBe(0.2);
    expect(selected.selectionStyle.includeInExport).toBe(false);
    expect(selected.style.strokeColor).toBe('#FFFFFF');
    expect(selected.adjustments.strokeColor).toBeUndefined();
  });
});
