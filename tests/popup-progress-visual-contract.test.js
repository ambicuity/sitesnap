import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const theme = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/theme.css'), 'utf8');
const styles = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/main.css'), 'utf8');

describe('popup capture progress visual contract', () => {
  it('defines dedicated progress tokens for both themes', () => {
    expect(theme.includes('--popup-progress-banner-bg')).toBe(true);
    expect(theme.includes('--popup-progress-track')).toBe(true);
    expect(theme.includes('--popup-progress-fill-a')).toBe(true);
    expect(theme.includes('--popup-progress-fill-b')).toBe(true);
    expect(theme.includes('--popup-progress-label')).toBe(true);
  });

  it('uses larger, high-visibility capture banner styles', () => {
    expect(styles.includes('.popup-capture-banner-track')).toBe(true);
    expect(styles.includes('height: 8px;')).toBe(true);
    expect(styles.includes('border-radius: 999px;')).toBe(true);
    expect(styles.includes('min-width: 150px;')).toBe(true);
    expect(styles.includes('background: var(--popup-progress-banner-bg);')).toBe(true);
  });
});
