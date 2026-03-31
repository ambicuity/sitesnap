import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const source = fs.readFileSync(path.resolve(process.cwd(), 'src/sidepanel/App.jsx'), 'utf8');

describe('sidepanel rotation contract', () => {
  it('avoids css rotate transforms for canvas viewport rotation', () => {
    expect(source.includes('transform: `rotate(')).toBe(false);
    expect(source.includes('applyViewportRotation(')).toBe(true);
    expect(source.includes('viewportToBasePoint(')).toBe(true);
  });
});
