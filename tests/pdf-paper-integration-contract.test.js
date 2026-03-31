import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function read(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('pdf paper integration contract', () => {
  it('uses shared paper resolver in all pdf export surfaces', () => {
    const launcher = read('src/launcher/LauncherApp.jsx');
    const sidepanel = read('src/sidepanel/App.jsx');
    const editor = read('src/editor/main.js');

    expect(launcher.includes('resolvePdfPaper')).toBe(true);
    expect(launcher.includes('buildPdfFromCanvas(canvas, exportPrefs.pdfPaperSize)')).toBe(true);

    expect(sidepanel.includes('resolvePdfPaper')).toBe(true);
    expect(sidepanel.includes('buildPdfFromCanvas(exportCanvas, exportPrefs.pdfPaperSize)')).toBe(true);

    expect(editor.includes('resolvePdfPaper')).toBe(true);
    expect(editor.includes('buildPdfBlobFromCanvas(output, exportPreferences.pdfPaperSize)')).toBe(true);
  });
});
