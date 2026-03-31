import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function read(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('settings page contract', () => {
  it('includes settings.html entry and vite build input', () => {
    const html = read('settings.html');
    const viteConfig = read('vite.config.js');
    expect(html.includes('/src/settings/main.jsx')).toBe(true);
    expect(viteConfig.includes("settings: 'settings.html'")).toBe(true);
  });

  it('renders required tabs and about content', () => {
    const settingsSource = read('src/settings/SettingsApp.jsx');
    const brandSource = read('src/shared/brand.js');
    expect(settingsSource.includes('General')).toBe(true);
    expect(settingsSource.includes('How It Works')).toBe(true);
    expect(settingsSource.includes('About')).toBe(true);
    expect(settingsSource.includes('Ritesh Rana')).toBe(true);
    expect(settingsSource.includes('contact@riteshrana.engineer')).toBe(true);
    expect(settingsSource.includes('https://github.com/ambicuity/sitesnap')).toBe(true);
    expect(settingsSource.includes('BRAND_SUPPORT_URL')).toBe(true);
    expect(brandSource.includes("https://buymeacoffee.com/ritesh.rana")).toBe(true);
    expect(settingsSource.includes('Enable tracker blocking rules')).toBe(false);
    expect(settingsSource.includes('Enable AI provider suggestions')).toBe(false);
    expect(settingsSource.includes('AI endpoint')).toBe(false);
    expect(settingsSource.includes('AI API key')).toBe(false);
  });

  it('keeps settings persistence through runtime update path', () => {
    const settingsSource = read('src/settings/SettingsApp.jsx');
    expect(settingsSource.includes('runtimeClient.updateSettings({ patch })')).toBe(true);
  });

  it('includes detailed how-it-works and practical settings groups', () => {
    const settingsSource = read('src/settings/SettingsApp.jsx');
    expect(settingsSource.includes('1. Basic quick start')).toBe(true);
    expect(settingsSource.includes('2. Capture pipeline details')).toBe(true);
    expect(settingsSource.includes('3. Editing workflow')).toBe(true);
    expect(settingsSource.includes('4. Export and download behavior')).toBe(true);
    expect(settingsSource.includes('5. Troubleshooting and constraints')).toBe(true);
    expect(settingsSource.includes('Capture image format')).toBe(true);
    expect(settingsSource.includes('JPEG quality')).toBe(true);
    expect(settingsSource.includes('PDF paper size')).toBe(true);
    expect(settingsSource.includes('Smart page splitting')).toBe(true);
    expect(settingsSource.includes('Add URL and date/time on export')).toBe(true);
    expect(settingsSource.includes('Download directory')).toBe(true);
    expect(settingsSource.includes('Downloads/sitesnap')).toBe(true);
    expect(settingsSource.includes('Auto-download files')).toBe(true);
    expect(settingsSource.includes('Fit copied images to Google Docs limits')).toBe(true);
    expect(settingsSource.includes('Permissions')).toBe(true);
    expect(settingsSource.includes('issue report / feedback')).toBe(true);
  });
});
