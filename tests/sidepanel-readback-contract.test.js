import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('sidepanel readback contract', () => {
  it('uses willReadFrequently for readback-heavy canvas contexts', () => {
    const sidepanel = fs.readFileSync(path.resolve(process.cwd(), 'src/sidepanel/App.jsx'), 'utf8');
    const imageEngine = fs.readFileSync(path.resolve(process.cwd(), 'src/sidepanel/image-engine.js'), 'utf8');
    expect(sidepanel.includes("getContext('2d', { willReadFrequently: true })")).toBe(true);
    expect(imageEngine.includes("getContext('2d', { willReadFrequently: true })")).toBe(true);
  });
});
