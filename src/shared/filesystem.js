/**
 * Creates a temporary Object URL for a blob.
 * The background chrome.downloads.download() handler accepts blob: URLs
 * created from within the same extension origin (chrome-extension://).
 * Returns the Object URL — caller must revoke it after download completes.
 */
export function createObjectUrl(blob) {
  return URL.createObjectURL(blob);
}

export function revokeObjectUrl(url) {
  URL.revokeObjectURL(url);
}
