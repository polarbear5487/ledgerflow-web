import { describe, expect, it } from 'vitest';
import Decimal from 'decimal.js';
import type { Account, LedgerStoreData, RecurringTransaction, Transaction } from '../models/types';
import { accountBalance } from './financeEngine';
import { dayKey, materializeRecurring, monthlyEquivalent, nextOccurrence, upcomingTransactions } from './recurring';

const createdAt = new Date(2023, 0, 1, 12).toISOString();
const stamp = { createdAt, updatedAt: createdAt };
const cash: Account = {
  id: 'a', group: 'liquid', name: '現金', currency: 'TWD', categoryId: 'cash', icon: 'banknote',
  iconColor: '#ccc', sortOrder: 0, isArchived: false, countInTotals: true, balanceDate: createdAt, ...stamp,
};
const initial: Transaction = {
  id: 'initial', accountId: 'a', kind: 'startingValue', amount: '1000', accountAmount: '1000',
  currency: 'TWD', primaryAmount: '1000', exchangeRateSnapshot: '1', dateTime: createdAt,
  note: '', countInBudget: false, ...stamp,
};
const monthly: RecurringTransaction = {
  id: 'rent', name: '房租', frequency: 'monthly', customInterval: 1, direction: 'decrease', amount: '50',
  accountId: 'a', startDate: '2024-01-31', note: '租金', ...stamp,
};
const ledger: LedgerStoreData = {
  version: 1, accounts: [cash], transactions: [initial], recurrings: [monthly],
  settings: { primaryCurrency: 'TWD', periodMode: 'calendar', exchangeRatesToPrimary: { TWD: '1', USD: '32.5' },
    hidePercentages: false, isProUnlocked: true },
  budgets: [], goals: [], categories: [], merchants: [],
};
const dates = (txs: Transaction[]) => txs.filter(t => t.recurringId).map(t => dayKey(new Date(t.dateTime)));

describe('定期交易的本機日曆', () => {
  it('1/31 遇閏年二月縮至月底，三月恢復 31 日，結束當天仍入帳', () => {
    const data = { ...ledger, recurrings: [{ ...monthly, endDate: '2024-03-31' }] };
    const result = materializeRecurring(data, new Date(2024, 6, 1));
    expect(dates(result.transactions)).toEqual(['2024-03-31', '2024-02-29', '2024-01-31']);
    expect(result.recurrings[0].lastMaterializedDate).toBe('2024-03-31');
    expect(nextOccurrence(result.recurrings[0], new Date(2024, 6, 1))).toBeUndefined();
    expect(accountBalance(cash, result.transactions).toString()).toBe('850');
    expect(data.transactions).toEqual([initial]);
  });

  it.each([
    ['daily', '2024-02-01'], ['weekly', '2024-02-07'], ['biweekly', '2024-02-14'],
    ['monthly', '2024-02-29'], ['quarterly', '2024-04-30'], ['yearly', '2025-01-31'], ['biennial', '2026-01-31'],
  ] as const)('排程 %s', (frequency, expected) => {
    expect(dayKey(nextOccurrence({ ...monthly, frequency }, new Date(2024, 1, 1))!)).toEqual(expected);
  });

  it.each([
    ['day', '2024-02-03'], ['week', '2024-02-21'], ['month', '2024-04-30'], ['year', '2027-01-31'],
  ] as const)('支援每三個 %s', (customUnit, expected) => {
    const item = { ...monthly, frequency: 'custom' as const, customInterval: 3, customUnit };
    expect(dayKey(nextOccurrence(item, new Date(2024, 1, 1))!)).toBe(expected);
  });

  it('支援多年排程，跳過已過去的期數且保留閏日', () => {
    const item = { ...monthly, frequency: 'yearly' as const, startDate: '2000-02-29' };
    expect(nextOccurrence(item, new Date(2027, 1, 27))).toEqual(new Date(2027, 1, 28));
    expect(nextOccurrence(item, new Date(2027, 2, 1))).toEqual(new Date(2028, 1, 29));
    expect(monthlyEquivalent(item, new Decimal(1200)).toString()).toBe('100');
  });
});

describe('定期交易預估與實際入帳', () => {
  it('純預覽從明天起，不更改游標，當日入帳不重複', () => {
    const jan = new Date(2024, 0, 31);
    const actual = materializeRecurring(ledger, jan);
    expect(materializeRecurring(actual, jan)).toBe(actual);
    const preview = upcomingTransactions(actual, new Date(2024, 2, 31), jan);
    expect(dates(preview)).toEqual(['2024-02-29', '2024-03-31']);
    expect(actual.recurrings[0].lastMaterializedDate).toBe('2024-01-31');
    const feb = materializeRecurring(actual, new Date(2024, 1, 29));
    expect(feb.transactions[0].id).toBe(preview[0].id);
    expect(feb.transactions[0]).toMatchObject({ note: '租金', recurringId: monthly.id, countInBudget: true });
  });

  it('刪除單次不再補記，已手動改期的交易也不會佔掉下一期', () => {
    const jan = new Date(2024, 0, 31);
    const actual = materializeRecurring(ledger, jan);
    const deleted = { ...actual, transactions: [initial] };
    expect(materializeRecurring(deleted, jan)).toBe(deleted);
    const moved = { ...actual.transactions[0], dateTime: new Date(2024, 1, 29).toISOString() };
    const feb = materializeRecurring({ ...ledger, transactions: [moved, initial] }, new Date(2024, 1, 29));
    expect(feb.transactions).toHaveLength(3);
    expect(feb.transactions[0].id).not.toBe(moved.id);
    const imported = { ...actual.transactions[0], id: 'legacy' };
    expect(materializeRecurring({ ...ledger, transactions: [imported] }, jan).transactions).toEqual([imported]);
  });

  it('每次按入帳當時的餘額計算百分比，忽略未來手動交易且依序處理其他排程', () => {
    const rent = { ...monthly, percentChange: '10', amount: '0' };
    const salary = { ...monthly, id: 'salary', direction: 'increase' as const, startDate: '2024-02-10', amount: '100' };
    const future = { ...initial, id: 'future', dateTime: new Date(2026, 0, 1).toISOString() };
    const data = { ...ledger, recurrings: [rent, salary], transactions: [initial, future] };
    const result = materializeRecurring(data, new Date(2024, 1, 29));
    expect(result.transactions.slice(0, 3).map(t => t.amount)).toEqual(['100', '100', '100']);
    expect(dates(result.transactions)).toEqual(['2024-02-29', '2024-02-10', '2024-01-31']);
    const next = upcomingTransactions({ ...data, recurrings: [rent] }, new Date(2024, 1, 29), new Date(2024, 0, 20));
    expect(next.map(t => t.amount)).toEqual(['100', '90']);
  });

  it('匯率、商家與子分類入帳欄位齊全', () => {
    const data = { ...ledger, accounts: [{ ...cash, currency: 'USD' }],
      categories: [{ id: 'sub', name: '房租', parentId: 'house', scope: 'transaction' as const, sortOrder: 0, ...stamp }],
      recurrings: [{ ...monthly, categoryId: 'sub', merchantId: 'landlord', countInBudget: false }] };
    const result = materializeRecurring(data, new Date(2024, 0, 31));
    expect(result.transactions[0]).toMatchObject({ categoryId: 'house', subcategoryId: 'sub', merchantId: 'landlord',
      primaryAmount: '1625', exchangeRateSnapshot: '32.5', countInBudget: false, currency: 'USD' });
  });

  it('跳過暫停、封存、投資標的或無效排程，無變更時保持同一物件', () => {
    const accounts = [cash, { ...cash, id: 'b', isArchived: true }, { ...cash, id: 'c', tickerSymbol: '2330.TW' }];
    const data = { ...ledger, accounts, recurrings: [{ ...monthly, isPaused: true }, { ...monthly, accountId: 'b' },
      { ...monthly, accountId: 'c' }, { ...monthly, amount: 'NaN' },
      { ...monthly, frequency: 'custom' as const, customInterval: 0 }, { ...monthly, startDate: '2024-02-30' }] };
    expect(materializeRecurring(data, new Date(2024, 2, 1))).toBe(data);
  });
});
