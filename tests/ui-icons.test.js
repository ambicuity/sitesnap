import { describe, expect, it } from 'vitest';
import { ICON_NAMES, isKnownIconName, renderIconSvg } from '../src/shared/ui-icons.jsx';

describe('ui-icons', () => {
  it('renders required editor icon set', () => {
    const required = ['sitesnap', 'crop', 'blur', 'highlight', 'text', 'undo', 'redo', 'clear', 'watermark', 'png', 'pdf', 'coffee', 'sun', 'moon', 'device-desktop', 'settings', 'book', 'info-circle'];
    for (const name of required) {
      const svg = renderIconSvg(name, { size: 14, className: 'sp-menu-icon-svg' });
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('stroke-linecap="round"');
      expect(svg).toContain('stroke-linejoin="round"');
      expect(svg).toContain('sp-menu-icon-svg');
    }
  });

  it('keeps redo and clear paths stable', () => {
    const redo = renderIconSvg('redo');
    const clear = renderIconSvg('clear');
    expect(redo).toContain('icon-tabler-arrow-forward-up');
    expect(clear).toContain('icon-tabler-clear-all');
  });

  it('falls back to default icon when unknown', () => {
    const unknown = renderIconSvg('does-not-exist');
    expect(unknown).toContain('icon-tabler-camera');
  });

  it('falls back safely for malformed raw svg override', () => {
    const malformed = renderIconSvg('crop', { rawSvgOverride: '<div>broken</div>' });
    expect(malformed).toContain('viewBox="0 0 24 24"');
    expect(malformed).toContain('<rect x="4" y="6" width="16" height="12" rx="2"/>');
  });

  it('exposes known icon helpers', () => {
    expect(Array.isArray(ICON_NAMES)).toBe(true);
    expect(isKnownIconName('crop')).toBe(true);
    expect(isKnownIconName('unknown-name')).toBe(false);
  });
});
