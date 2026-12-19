import type { Transaction } from '../models/types';

export type Attachments = Pick<Transaction, 'placeName' | 'latitude' | 'longitude'> & {
  // Undefined means the original local files, even if unavailable on this device.
  files?: File[];
};

export function receiptError(files: Pick<File, 'size' | 'type'>[]) {
  if (files.length > 5) return '每筆交易最多可附 5 個檔案。';
  for (const file of files) {
    if (!/^(image\/(png|jpeg|webp|gif|heic|heif|avif)|application\/pdf)$/i.test(file.type)) {
      return '請選擇一般相片或 PDF。';
    }
    if (!file.size || file.size > 15 * 1024 * 1024) return '請選擇非空白且不超過 15 MB 的檔案。';
  }
  return '';
}

const storeName = 'receipts';

function withReceipts<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open('ledgerflow-attachments', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const transaction = db.transaction(storeName, mode);
        const result = action(transaction.objectStore(storeName));
        transaction.onabort = () => reject(transaction.error);
        transaction.oncomplete = () => resolve(result.result);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export function readReceipt(id: string): Promise<File[] | undefined> {
  return withReceipts('readonly', store => store.get(id));
}

export async function writeReceipt(files: File[]) {
  if (!files.length) return undefined;
  const error = receiptError(files);
  if (error) throw new Error(error);
  const id = crypto.randomUUID();
  try {
    await withReceipts('readwrite', store => store.add(files, id));
    return id;
  } catch {
    throw new Error('無法儲存收據，請檢查裝置空間或移除附件再試。');
  }
}

export function cleanupRemovedReceipts(prev: Transaction[], next: Transaction[]) {
  if (prev === next) return;
  const removed = new Set(prev.map(row => row.receiptId).filter((id): id is string => !!id));
  for (const row of next) if (row.receiptId) removed.delete(row.receiptId);
  if (!removed.size) return;
  void withReceipts('readwrite', store => {
    const [first, ...others] = removed;
    for (const id of others) store.delete(id);
    return store.delete(first);
  }).catch(() => { /* Browser storage may be disabled. The ledger is already saved. */ });
}
