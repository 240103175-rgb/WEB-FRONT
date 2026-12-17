import { describe, expect, it } from 'vitest';
import { checkUpload } from './upload';

describe('upload precheck (#44)', () => {
  it('accepts allowed types within limits', () => {
    expect(checkUpload('image', { type: 'image/webp', size: 5 * 1024 * 1024 })).toBeNull();
    expect(checkUpload('file', { type: 'application/pdf', size: 20 * 1024 * 1024 })).toBeNull();
  });
  it('rejects wrong types and oversize files with a localized message key', () => {
    expect(checkUpload('image', { type: 'image/svg+xml', size: 10 })).toBe('uploadBadImage');
    expect(checkUpload('image', { type: 'image/png', size: 5 * 1024 * 1024 + 1 })).toBe('uploadTooBigImage');
    expect(checkUpload('file', { type: 'image/png', size: 10 })).toBe('uploadBadPdf');
    expect(checkUpload('file', { type: 'application/pdf', size: 21 * 1024 * 1024 })).toBe('uploadTooBigPdf');
  });
});
