import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const sidepanelPath = path.resolve(process.cwd(), 'src/sidepanel/App.jsx');
const source = fs.readFileSync(sidepanelPath, 'utf8');

describe('selection style contract', () => {
  it('routes selection controls through setSelectionStyle', () => {
    expect(source.includes('runtimeClient.setSelectionStyle')).toBe(true);
  });

  it('does not keep hardcoded blue selection preview values', () => {
    expect(source.includes("ctx.strokeStyle = 'rgba(26,159,255,0.85)'")).toBe(false);
    expect(source.includes('image.data[px] = 80; image.data[px + 1] = 180; image.data[px + 2] = 255;')).toBe(false);
  });
});
