import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const editorMainPath = path.resolve(process.cwd(), 'src/editor/main.js');
const source = fs.readFileSync(editorMainPath, 'utf8');

describe('editor main contracts', () => {
  it('configures readback-heavy canvas with willReadFrequently', () => {
    expect(source.includes("getContext('2d', { willReadFrequently: true })")).toBe(true);
  });

  it('shows selection preview for crop blur and highlight tools', () => {
    expect(source.includes("activeTool === 'crop' || activeTool === 'blur' || activeTool === 'highlight'")).toBe(true);
    expect(source.includes('drawSelectionPreviewRect(ctx, previewRect, crop)')).toBe(true);
  });

  it('includes text size control in composer and payload line height computation', () => {
    expect(source.includes('js-text-size')).toBe(true);
    expect(source.includes('js-text-size-value')).toBe(true);
    expect(source.includes('computeTextLineHeight(fontSize)')).toBe(true);
  });
});
