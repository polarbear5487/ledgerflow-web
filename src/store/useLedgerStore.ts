import { useCallback, useEffect, useState } from 'react';
import { validateBackup } from './backup';
import type {
  Account,
  AppSettings,
  Category,
  LedgerStoreData,
  Merchant,
  Transaction,
} from '../models/types';

const STORAGE_KEY = 'ledgerflow_store_v1';

function seedDefaultCategories(): Category[] {
  const now = new Date().toISOString();
  const accNames = [
    '現金', '銀行帳戶', '信用卡', '股票', 'ETF', '加密貨幣',
    '房地產', '汽車', '收藏品', '房貸', '貸款', '信用卡債',
  ];
  const txNames = ['餐飲', '交通', '購物', '居住', '娛樂', '醫療', '日用', '薪資', '投資收益', '課程', '買菜', '自由接案', '禮物'];

  return [
    ...accNames.map((name, idx) => ({
      id: `acc-cat-${idx}`,
      name,
      scope: 'account' as const,
      sortOrder: idx,
      createdAt: now,
      updatedAt: now,
    })),
    ...txNames.map((name, idx) => ({
      id: `tx-cat-${idx}`,
      name,
      scope: 'transaction' as const,
      sortOrder: idx,
      createdAt: now,
      updatedAt: now,
    })),
  ];
}

function createInitialStore(): LedgerStoreData {
  return {
    version: 1,
    settings: {
      primaryCurrency: 'TWD',
      periodMode: 'calendar',
      hidePercentages: false,
      isProUnlocked: true,
      exchangeRatesToPrimary: {
        TWD: '1',
        USD: '32.5',
        JPY: '0.215',
        EUR: '34.8',
        HKD: '4.18',
        GBP: '41.2',
      },
    },
    accounts: [],
    transactions: [],
    categories: seedDefaultCategories(),
    merchants: [],
    budgets: [],
    goals: [],
    recurrings: [],
  };
}

function loadStore() {
  const empty = createInitialStore();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return { data: empty, readError: false };
    const parsed = JSON.parse(raw) as LedgerStoreData;
    if (!Array.isArray(parsed?.accounts) || !Array.isArray(parsed.transactions) || !parsed.settings) {
      throw new Error('帳本格式錯誤');
    }
    const categories = parsed.categories?.length ? parsed.categories : empty.categories;
    // 只為舊版的預設分類補上新捷徑，保留所有既有 ID。
    const extra = empty.categories.filter((c) =>
      c.scope === 'transaction' && c.sortOrder >= 9 &&
      !categories.some((item) => item.id === c.id || item.name === c.name)
    );
    const data = { ...empty, ...parsed, categories: [...categories, ...extra] };
    return { data, readError: false };
  } catch {
    // 不可將讀取失敗誤判為全新的帳本，否則下一次寫入會覆蓋原檔。
    return { data: empty, readError: true };
  }
}

export function useLedgerStore() {
  const [initial] = useState(loadStore);
  const [data, setData] = useState(initial.data);
  const [writeFailed, setWriteFailed] = useState(false);
  useEffect(() => {
    if (initial.readError) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      setWriteFailed(false);
    } catch {
      setWriteFailed(true);
    }
  }, [data, initial.readError]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const addAccountWithStartingTx = useCallback((account: Account, startingTx: Transaction) => {
    setData((prev) => ({
      ...prev,
      accounts: [...prev.accounts, account],
      transactions: [startingTx, ...prev.transactions],
    }));
  }, []);

  const updateAccount = useCallback((id: string, patch: Partial<Account>) => {
    const now = new Date().toISOString();
    setData((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === id ? { ...a, ...patch, updatedAt: now } : a)),
    }));
  }, []);

  const deleteAccountCascade = useCallback((accountId: string) => {
    setData((prev) => ({
      ...prev,
      accounts: prev.accounts.filter((a) => a.id !== accountId),
      transactions: prev.transactions.filter((t) => t.accountId !== accountId),
    }));
  }, []);

  const upsertMerchant = useCallback((name: string, categoryId?: string): string | undefined => {
    const trimmed = name.trim();
    if (!trimmed) return undefined;
    const now = new Date().toISOString();
    const existing = data.merchants.find((m) => m.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      if (categoryId && existing.defaultCategoryId !== categoryId) {
        setData((prev) => ({
          ...prev,
          merchants: prev.merchants.map((m) =>
            m.id === existing.id ? { ...m, defaultCategoryId: categoryId, updatedAt: now } : m
          ),
        }));
      }
      return existing.id;
    }
    const created: Merchant = {
      id: crypto.randomUUID(),
      name: trimmed,
      defaultCategoryId: categoryId,
      createdAt: now,
      updatedAt: now,
    };
    setData((prev) => ({ ...prev, merchants: [...prev.merchants, created] }));
    return created.id;
  }, [data.merchants]);

  const saveTransaction = useCallback((tx: Transaction, isEdit: boolean) => {
    setData((prev) => ({
      ...prev,
      transactions: isEdit
        ? prev.transactions.map((item) => (item.id === tx.id ? tx : item))
        : [tx, ...prev.transactions],
    }));
  }, []);

  const saveEntries = useCallback((txs: Transaction[]) => {
    // 轉帳的兩端在同一次狀態更新內寫入，編輯時以原 ID 取代。
    const ids = new Set(txs.map((tx) => tx.id));
    setData((prev) => ({
      ...prev,
      transactions: [...txs, ...prev.transactions.filter((tx) => !ids.has(tx.id))],
    }));
  }, []);

  const deleteTransactions = useCallback((ids: string[]) => {
    const idSet = new Set(ids);
    setData((prev) => {
      // 起始交易刪除後，同步清除舊版帳戶的起始持股快照，避免餘額回彈。
      const starts = new Set(prev.transactions.filter(t => idSet.has(t.id) && t.kind === 'startingValue')
        .map(t => t.accountId));
      return {
        ...prev,
        accounts: starts.size ? prev.accounts.map(a => starts.has(a.id) ? { ...a, quantity: undefined } : a) : prev.accounts,
        transactions: prev.transactions.filter((t) => !idSet.has(t.id)),
      };
    });
  }, []);

  /** 第 21 章：合併式還原（新增或更新同 ID 紀錄，不刪除既有資料） */
  const mergeRestoreBackup = useCallback((incoming: LedgerStoreData) => {
    validateBackup(incoming, data.accounts);
    const mergeById = <T extends { id: string }>(existing: T[], next: T[] = []): T[] => {
      const map = new Map<string, T>();
      existing.forEach((item) => map.set(item.id, item));
      next.forEach((item) => map.set(item.id, item));
      return Array.from(map.values());
    };
    setData((prev) => ({
      version: prev.version,
      settings: {
        ...prev.settings,
        ...incoming.settings,
        exchangeRatesToPrimary: {
          ...prev.settings.exchangeRatesToPrimary,
          ...incoming.settings?.exchangeRatesToPrimary,
        },
      },
      accounts: mergeById(prev.accounts, incoming.accounts),
      transactions: mergeById(prev.transactions, incoming.transactions),
      categories: mergeById(prev.categories, incoming.categories),
      merchants: mergeById(prev.merchants, incoming.merchants),
      budgets: mergeById(prev.budgets, incoming.budgets),
      goals: mergeById(prev.goals, incoming.goals),
      recurrings: mergeById(prev.recurrings, incoming.recurrings),
    }));
  }, [data.accounts]);

  return {
    data,
    updateSettings,
    addAccountWithStartingTx,
    updateAccount,
    deleteAccountCascade,
    upsertMerchant,
    saveTransaction,
    saveEntries,
    readError: initial.readError,
    writeFailed,
    deleteTransactions,
    mergeRestoreBackup,
  };
}
