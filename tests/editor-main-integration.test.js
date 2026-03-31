import { describe, expect, it } from 'vitest';
import { applyEditorOperation, createInitialEditorState } from '../src/shared/editor-state.js';
import { drawAnnotation, normalizeRect } from '../src/editor/rendering.js';
import { normalizeEditorTool } from '../src/editor/tooling.js';

function makeContext(width = 300, height = 200) {
  let imageData = {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4).fill(128)
  };
  const calls = [];
  return {
    calls,
    set fillStyle(value) {
      calls.push(['fillStyle', value]);
    },
    set strokeStyle(value) {
      calls.push(['strokeStyle', value]);
    },
    set lineWidth(value) {
      calls.push(['lineWidth', value]);
    },
    set font(value) {
      calls.push(['font', value]);
    },
    set textAlign(value) {
      calls.push(['textAlign', value]);
    },
    set textBaseline(value) {
      calls.push(['textBaseline', value]);
    },
    fillRect: (...args) => calls.push(['fillRect', ...args]),
    strokeRect: (...args) => calls.push(['strokeRect', ...args]),
    fillText: (...args) => calls.push(['fillText', ...args]),
    getImageData: (_x, _y, w, h) => ({
      width: w,
      height: h,
      data: imageData.data.slice(0, w * h * 4)
    }),
    putImageData: (next, _x, _y) => {
      imageData = next;
      calls.push(['putImageData', next.width, next.height]);
    }
  };
}

describe('standalone editor interaction lifecycle', () => {
  it('supports pointer-style crop/blur/highlight/text operation flow and rerender', () => {
    const ctx = makeContext();
    let state = createInitialEditorState();
    let renderCount = 0;
    const render = () => {
      renderCount += 1;
      for (const annotation of state.annotations) {
        drawAnnotation(ctx, annotation);
      }
    };

    const dragRect = normalizeRect({ x: 20, y: 30 }, { x: 120, y: 150 }, 300, 200);
    state = applyEditorOperation(state, { type: 'crop', payload: dragRect });
    render();
    expect(state.crop).toEqual({ x: 20, y: 30, width: 100, height: 120 });

    state = applyEditorOperation(state, { type: 'blur', payload: { x: 24, y: 34, width: 60, height: 40 } });
    render();
    state = applyEditorOperation(state, { type: 'highlight', payload: { x: 30, y: 40, width: 80, height: 50 } });
    render();
    state = applyEditorOperation(state, {
      type: 'text',
      payload: { x: 40, y: 44, text: 'Hello', fontFamily: 'Inter, system-ui, sans-serif', fontSize: 22, lineHeight: 29 }
    });
    render();

    expect(state.annotations).toHaveLength(3);
    expect(renderCount).toBe(4);
    expect(ctx.calls.some((item) => item[0] === 'putImageData')).toBe(true);
    expect(ctx.calls.some((item) => item[0] === 'fillText')).toBe(true);
    expect(ctx.calls.some((item) => item[0] === 'font' && item[1] === '22px Inter, system-ui, sans-serif')).toBe(true);
  });

  it('keeps tool id normalization stable for active tool indicator', () => {
    expect(normalizeEditorTool('text')).toBe('text');
    expect(normalizeEditorTool('magic')).toBe('crop');
  });
});
