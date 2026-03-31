import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const styles = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/main.css'), 'utf8');

describe('settings visual contract', () => {
  it('uses explicit primary vs muted text hierarchy on settings page', () => {
    expect(styles.includes('.settings-field {')).toBe(true);
    expect(styles.includes('color: var(--oled-text);')).toBe(true);
    expect(styles.includes('.settings-help {')).toBe(true);
    expect(styles.includes('.settings-help strong,')).toBe(true);
    expect(styles.includes('.settings-help code')).toBe(true);
  });

  it('applies settings-specific range and input/select color styles', () => {
    expect(styles.includes('.settings-field .sp-select')).toBe(true);
    expect(styles.includes('.settings-field .sp-form-input')).toBe(true);
    expect(styles.includes('.settings-field .sp-range')).toBe(true);
    expect(styles.includes('max-width: 220px;')).toBe(true);
  });
});
