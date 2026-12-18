import { describe, expect, it } from 'vitest';
import { transactionList } from './transactionList';
import type { LedgerStoreData, Transaction } from '../models/types';

const createdAt = new Date(2026, 11, 19, 0, 15).toISOString();
const timestamps = { createdAt, updatedAt: createdAt };

function transaction(id: string, kind: Transaction['kind'], amount: string, overrides: Partial<Transaction> = {}): Transaction {
  return {
    id, kind, accountId: 'cash', amount, currency: 'TWD', accountAmount: amount, primaryAmount: amount,
    exchangeRateSnapshot: '1', note: '', dateTime: createdAt, countInBudget: false, ...timestamps, ...overrides,
  };
}

const ledger: LedgerStoreData = {
  version: 1,
  settings: {
    primaryCurrency: 'TWD', exchangeRatesToPrimary: { TWD: '1', USD: '32.5' },
    periodMode: 'calendar', hidePercentages: false, isProUnlocked: true,
  },
  accounts: [{
    id: 'cash', name: '錢包', currency: 'TWD', group: 'liquid', categoryId: 'cash-cat', icon: 'banknote',
    iconColor: '#333', balanceDate: createdAt, isArchived: false, countInTotals: true, sortOrder: 0, ...timestamps,
  }],
  categories: [{ id: 'food', name: '餐飲', scope: 'transaction', sortOrder: 0, ...timestamps }],
  merchants: [{ id: 'cafe', name: 'Cafe', ...timestamps }],
  budgets: [], goals: [], recurrings: [],
  transactions: [
    transaction('a', 'startingValue', '8000'),
    transaction('b', 'adjustment', '-500'),
    transaction('c', 'transfer', '100', { transferRole: 'incoming' }),
    transaction('d', 'decrease', '2690', { merchantId: 'cafe', categoryId: 'food', note: '聚餐' }),
    transaction('e', 'increase', '100', { currency: 'USD', dateTime: new Date(2026, 11, 18, 23, 30).toISOString() }),
  ],
};

describe('交易清單', () => {
  it('按本地日期分組，起始、調整與轉帳只列入明細', () => {
    const result = transactionList(ledger, {}, false);
    expect(result.days.map(day => [day.date.getDate(), day.rows.length, day.net.toString()]))
      .toEqual([[19, 4, '-2690'], [18, 1, '3250']]);
    expect(result.net.toString()).toBe('560');
    const usd = { ...ledger, settings: { ...ledger.settings, primaryCurrency: 'USD' } };
    expect(transactionList(usd, {}, false).income.toString()).toBe('100');
  });

  it('搜尋會套用現有篩選，遮蔽模式不回應金額查詢', () => {
    for (const query of ['餐飲', 'caFE', '聚餐', '錢包', '269', '2,690']) {
      const result = transactionList(ledger, { query, kind: 'decrease' }, false);
      expect(result.days[0].rows[0].tx.id).toBe('d');
      expect(result.net.toString()).toBe('-2690');
    }
    expect(transactionList(ledger, { query: '269' }, true).count).toBe(0);
    expect(transactionList(ledger, { query: 'caFE', kind: 'increase' }, false).count).toBe(0);
  });
});
