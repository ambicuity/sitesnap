import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function read(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('background download settings contract', () => {
  it('applies download directory and saveAs settings in download handler', () => {
    const source = read('src/background/background.js');
    expect(source.includes('sanitizeRelativeDownloadDirectory')).toBe(true);
    expect(source.includes('buildDownloadTargetFilename')).toBe(true);
    expect(source.includes("const settings = await getSettings();")).toBe(true);
    expect(source.includes('settings.download?.directory')).toBe(true);
    expect(source.includes('settings.download?.saveAs')).toBe(true);
    expect(source.includes('chrome.downloads.download({ url, filename: resolvedFilename, saveAs })')).toBe(true);
    expect(source.includes("if (!safeDirectory) return safeName;")).toBe(true);
    expect(source.includes('return `${safeDirectory}/${safeName}`;')).toBe(true);
  });
});
