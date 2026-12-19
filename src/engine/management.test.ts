import { describe, expect, it } from 'vitest';
import Decimal from 'decimal.js';
import type { Category, LedgerStoreData, Transaction } from '../models/types';
import { changeMerchant, interestTotal, merchantSummary, moveCategory, removeCategory, saveCategory, tipTotal, transactionCsv } from './management';

const today = new Date(2026, 11, 19, 12, 30);
const when = new Date(2026, 11, 19, 18, 45).toISOString();
const timestamps = { createdAt: when, updatedAt: when };
const categories: Category[] = [
  { id: 'cash', name: '現金', scope: 'account', sortOrder: 0, ...timestamps },
  { id: 'food', name: '餐飲', scope: 'transaction', sortOrder: 1, ...timestamps },
  { id: 'fruit', name: '水果', scope: 'transaction', sortOrder: 2, parentId: 'food', ...timestamps },
  { id: 'other', name: '其他', scope: 'transaction', sortOrder: 3, ...timestamps },
];
const tx: Transaction = {
  id: 't1', accountId: 'a', kind: 'decrease', amount: '230.25', currency: 'TWD',
  primaryAmount: '230.25', accountAmount: '230.25', exchangeRateSnapshot: '1', categoryId: 'fruit',
  merchantId: 'm', note: '晚餐', dateTime: when, countInBudget: true, ...timestamps,
};
const ledger: LedgerStoreData = {
  version: 1, categories,
  settings: { primaryCurrency: 'TWD', periodMode: 'calendar', hidePercentages: false, isProUnlocked: true, exchangeRatesToPrimary: { TWD: '1', USD: '32' } },
  accounts: [{ id: 'a', name: '錢包', categoryId: 'cash', group: 'liquid', currency: 'TWD', balanceDate: when, ...timestamps,
    icon: 'bank', iconColor: '#ddd', isArchived: false, countInTotals: true, sortOrder: 1 }],
  transactions: [tx, { ...tx, id: 't2', dateTime: new Date(2026, 11, 20).toISOString(), amount: '500' }],
  merchants: [{ id: 'm', name: '小店', defaultCategoryId: 'fruit', ...timestamps }],
  budgets: [{ id: 'b', name: '飲食', limitAmount: '300', currency: 'TWD', direction: 'expenses', resetPeriod: 'monthly',
    resetDay: 1, scopeType: 'allAccounts', filterCategoryIds: ['fruit'], filterMerchantIds: [], excludeAccountIds: [],
    excludeCategoryIds: [], excludeMerchantIds: [], notifyEnabled: true, isPaused: false, includeUpcoming: false, sortOrder: 1, ...timestamps }],
  recurrings: [{ id: 'r', frequency: 'monthly', accountId: 'a', amount: '30', direction: 'decrease', note: '', startDate: when,
    categoryId: 'fruit', customInterval: 1, ...timestamps }],
  goals: [],
};

describe('分類與商家管理', () => {
  it('拖移同層分類會攜帶子分類，新增可掛在主分類', () => {
    const moved = moveCategory(categories, 'food', 'other');
    expect(moved.map(c => c.id)).toEqual(['cash', 'other', 'food', 'fruit']);
    const saved = saveCategory(moved, 'transaction', '  蔬菜 ', 'food');
    expect(saved[saved.length - 1]).toMatchObject({ name: '蔬菜', parentId: 'food' });
    expect(moveCategory(saved, 'fruit', 'cash')).toBe(saved);
  });
  it('拒絕無效層級、同名和刪除僅剩的帳戶分類', () => {
    expect(() => saveCategory(categories, 'transaction', '水果')).toThrow();
    expect(() => saveCategory(categories, 'transaction', '水果攤', 'fruit')).toThrow();
    expect(() => saveCategory(categories, 'transaction', '餐飲', 'other', 'food')).toThrow();
    expect(() => removeCategory(ledger, 'cash')).toThrow();
  });
  it('刪除主分類保留其子分類。刪除子分類會同步移轉交易與計畫', () => {
    expect(removeCategory(ledger, 'food').categories?.find(c => c.id === 'fruit')?.parentId).toBeUndefined();
    const patch = removeCategory(ledger, 'fruit', 'other');
    expect(patch.transactions?.map(t => t.categoryId)).toEqual(['other', 'other']);
    expect(patch.budgets?.[0]).toMatchObject({ filterCategoryIds: ['other'], isPaused: false });
    expect(patch.recurrings?.[0].categoryId).toBe('other');
    expect(patch.merchants?.[0].defaultCategoryId).toBe('other');
    expect(ledger.transactions[0].categoryId).toBe('fruit');
  });
  it('最後一個篩選條件移除時暫停預算，決不移除交易', () => {
    const result = removeCategory(ledger, 'fruit');
    expect(result.transactions).toHaveLength(ledger.transactions.length);
    expect(result.transactions?.[0].categoryId).toBeUndefined();
    expect(result.budgets?.[0]).toMatchObject({ filterCategoryIds: [], isPaused: true });
  });
  it('商家改名不動交易，調整預設分類才回寫', () => {
    expect(changeMerchant(ledger, 'm', '新商家', 'fruit').transactions).toBeUndefined();
    const patch = changeMerchant(ledger, 'm', '新商家', 'other');
    expect(patch.merchants?.[0]).toMatchObject({ name: '新商家', defaultCategoryId: 'other' });
    expect(patch.transactions?.map(t => t.categoryId)).toEqual(['other', 'other']);
    expect(merchantSummary(ledger, 'expense')[0].spent.toString()).toBe('730.25');
  });
});

describe('交易 CSV 匯出', () => {
  it('依本地日期保留今天整天，14 欄有正負號、時間與分類層級', () => {
    const rows = transactionCsv(ledger, today, 'zh-TW').trim().split('\r\n');
    expect(rows).toHaveLength(2);
    expect(rows[0].split(',')).toHaveLength(14);
    expect(rows[1].split(',')).toEqual(['2026-12-19', '18:45:00', '小店', '-230.25', 'TWD', '餐飲 / 水果',
      '錢包', '晚餐', '', '', '', '', '', '是']);
  });
  it('依地區採分號分欄，保護以公式起頭的文字及引號與換行', () => {
    const csv = transactionCsv({ ...ledger, transactions: [{
      ...tx, note: ' =1;"測試"\n說明', latitude: '25.012', longitude: '121.123', placeName: '中山站',
    }] }, today, 'de-DE');
    expect(csv).toContain(';-230,25;');
    expect(csv).toContain(`;"' =1;""測試""\n說明";中山站;`);
    expect(csv).toContain('query=25.012%2C121.123');
  });
});

it('小費均分與單利、年複利試算以十進位運算', () => {
  const total = new Decimal(1000);
  const percent = new Decimal(10);
  expect(tipTotal(total, percent, 2).each.toString()).toBe('550');
  expect(() => tipTotal(total, percent, 0)).toThrow();
  expect(interestTotal(total, percent, 2, 0).interest.toString()).toBe('200');
  expect(interestTotal(total, percent, 2, 1).interest.toString()).toBe('210');
});
