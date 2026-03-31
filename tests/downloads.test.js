import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createObjectUrl: vi.fn(() => 'blob:sitesnap-test'),
  revokeObjectUrl: vi.fn()
}));

vi.mock('../src/shared/filesystem.js', () => ({
  createObjectUrl: mocks.createObjectUrl,
  revokeObjectUrl: mocks.revokeObjectUrl
}));

import { downloadBlobViaBackground, sanitizeDownloadFilename } from '../src/shared/downloads.js';

describe('download helpers', () => {
  beforeEach(() => {
    mocks.createObjectUrl.mockClear();
    mocks.revokeObjectUrl.mockClear();
  });

  it('sanitizes hostile filenames and preserves png extension', () => {
    const output = sanitizeDownloadFilename('  bad <> name ::: ???.png  ');
    expect(output).toBe('bad-name.png');
  });

  it('normalizes unsupported extensions using fallback', () => {
    const output = sanitizeDownloadFilename('capture.exe', '.pdf');
    expect(output).toBe('capture.pdf');
  });

  it('normalizes jpeg extensions and preserves jpg output', () => {
    const output = sanitizeDownloadFilename('capture.jpeg');
    expect(output).toBe('capture.jpg');
  });

  it('dispatches download to background with object URL', async () => {
    const downloadFile = vi.fn(async () => ({ downloadId: 9 }));
    const blob = new Blob(['abc'], { type: 'image/png' });

    const result = await downloadBlobViaBackground(blob, 'my file.png', { downloadFile });

    expect(mocks.createObjectUrl).toHaveBeenCalledTimes(1);
    expect(downloadFile).toHaveBeenCalledTimes(1);
    expect(downloadFile).toHaveBeenCalledWith({
      url: 'blob:sitesnap-test',
      filename: 'my-file.png'
    });
    expect(mocks.revokeObjectUrl).not.toHaveBeenCalled();
    expect(result.filename).toBe('my-file.png');
  });

  it('revokes object URL when background download fails', async () => {
    const blob = new Blob(['abc'], { type: 'application/pdf' });
    const downloadFile = vi.fn(async () => {
      throw new Error('download failed');
    });

    await expect(downloadBlobViaBackground(blob, 'report.pdf', { downloadFile })).rejects.toThrow('download failed');
    expect(mocks.revokeObjectUrl).toHaveBeenCalledWith('blob:sitesnap-test');
  });

  it('infers jpg extension from image/jpeg blob type', async () => {
    const downloadFile = vi.fn(async () => ({ downloadId: 10 }));
    const blob = new Blob(['abc'], { type: 'image/jpeg' });
    const result = await downloadBlobViaBackground(blob, 'capture', { downloadFile });
    expect(downloadFile).toHaveBeenCalledWith({
      url: 'blob:sitesnap-test',
      filename: 'capture.jpg'
    });
    expect(result.filename).toBe('capture.jpg');
  });
});
