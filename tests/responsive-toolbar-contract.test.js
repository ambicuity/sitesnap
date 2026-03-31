import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const styles = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/main.css'), 'utf8');

describe('responsive toolbar contract', () => {
  it('adds responsive toolbar/layout breakpoints for sidepanel workspace', () => {
    expect(styles.includes('@media (max-width: 1360px)')).toBe(true);
    expect(styles.includes('.sp-header')).toBe(true);
    expect(styles.includes('.sp-menubar')).toBe(true);
    expect(styles.includes('flex-wrap: wrap;')).toBe(true);
    expect(styles.includes('@media (max-width: 1120px)')).toBe(true);
    expect(styles.includes('@media (max-width: 900px)')).toBe(true);
  });

  it('guards launcher against ultra-narrow collapse', () => {
    expect(styles.includes('.sidepanel-launcher-shell')).toBe(true);
    expect(styles.includes('overflow: auto;')).toBe(true);
    expect(styles.includes('min-width: 300px;')).toBe(true);
    expect(styles.includes('@media (max-width: 420px)')).toBe(true);
  });
});
