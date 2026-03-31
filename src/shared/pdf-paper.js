export const PDF_PAPER_PRESETS = Object.freeze({
  'us-letter-portrait': Object.freeze({ key: 'us-letter-portrait', width: 612, height: 792 }),
  'us-letter-landscape': Object.freeze({ key: 'us-letter-landscape', width: 792, height: 612 }),
  'a4-portrait': Object.freeze({ key: 'a4-portrait', width: 595.28, height: 841.89 }),
  'a4-landscape': Object.freeze({ key: 'a4-landscape', width: 841.89, height: 595.28 })
});

const DEFAULT_PAPER_KEY = 'us-letter-portrait';

export function normalizePdfPaperSize(value) {
  const key = String(value || '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PDF_PAPER_PRESETS, key)
    ? key
    : DEFAULT_PAPER_KEY;
}

export function resolvePdfPaper(value) {
  const key = normalizePdfPaperSize(value);
  return PDF_PAPER_PRESETS[key];
}
