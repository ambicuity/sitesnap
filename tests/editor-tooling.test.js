import { describe, expect, it } from 'vitest';
import {
  applyToolButtonState,
  formatActiveToolLabel,
  normalizeEditorTool,
  resolveToolButton
} from '../src/editor/tooling.js';

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    contains(value) {
      return set.has(value);
    },
    toggle(value, force) {
      if (force) {
        set.add(value);
      } else {
        set.delete(value);
      }
    },
    dump() {
      return [...set];
    }
  };
}

function makeToolButton(tool) {
  const attrs = {};
  return {
    dataset: { tool },
    classList: makeClassList(['js-tool', 'sp-menu-btn']),
    setAttribute(name, value) {
      attrs[name] = value;
    },
    getAttribute(name) {
      return attrs[name];
    }
  };
}

describe('editor tooling helpers', () => {
  it('normalizes tool ids and labels', () => {
    expect(normalizeEditorTool('blur')).toBe('blur');
    expect(normalizeEditorTool('unknown')).toBe('crop');
    expect(formatActiveToolLabel('highlight')).toBe('ACTIVE TOOL: HIGHLIGHT');
  });

  it('resolves js-tool buttons through closest(button)', () => {
    const toolButton = { classList: { contains: (name) => name === 'js-tool' } };
    const target = {
      closest: (selector) => (selector === 'button' ? toolButton : null)
    };
    expect(resolveToolButton(target)).toBe(toolButton);
    expect(resolveToolButton({ closest: () => null })).toBeNull();
  });

  it('applies deterministic active states to tool buttons', () => {
    const crop = makeToolButton('crop');
    const blur = makeToolButton('blur');
    const root = {
      querySelectorAll: () => [crop, blur]
    };
    const active = applyToolButtonState(root, 'blur');
    expect(active).toBe('blur');
    expect(crop.getAttribute('aria-pressed')).toBe('false');
    expect(blur.getAttribute('aria-pressed')).toBe('true');
    expect(crop.classList.dump()).not.toContain('sp-menu-btn--active');
    expect(blur.classList.dump()).toContain('sp-menu-btn--active');
  });
});
