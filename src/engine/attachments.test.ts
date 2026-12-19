import { describe, expect, it } from 'vitest';
import { receiptError } from './attachments';

describe('收據檔案', () => {
  const photo = { size: 900, type: 'image/jpeg' };
  it('最多五個檔案，支援照片及 PDF', () => {
    expect(receiptError([photo, { ...photo, type: 'application/pdf' }])).toBe('');
    expect(receiptError(Array(5).fill(photo))).toBe('');
    expect(receiptError(Array(6).fill(photo))).toContain('5 個');
  });
  it('拒絕空檔、過大檔案及不支援的格式', () => {
    expect(receiptError([{ ...photo, type: 'image/svg+xml' }])).toBeTruthy();
    expect(receiptError([{ ...photo, size: 0 }])).toBeTruthy();
    expect(receiptError([{ ...photo, size: 16 * 1024 * 1024 }])).toBeTruthy();
  });
});
