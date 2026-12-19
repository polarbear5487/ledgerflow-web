import { describe, expect, it } from 'vitest';
import type { LedgerStoreData, Transaction } from '../models/types';
import { comparePeriods } from './insights';
import { monthRange } from './periods';

const now = new Date(2026, 11, 19);
const current = monthRange(now, 25);
const previous = monthRange(now, 25, -1);
function expense(id: string, date: Date, patch: Partial<Transaction> = {}): Transaction {
  const dateTime = date.toISOString();
  return {
    id, accountId: 'a', kind: 'decrease', categoryId: 'food', note: '', countInBudget: false,
    amount: '10', accountAmount: '10', currency: 'TWD', primaryAmount: '10', exchangeRateSnapshot: '1',
    dateTime, createdAt: dateTime, updatedAt: dateTime, ...patch,
  };
}
const data: LedgerStoreData = {
  version: 1, accounts: [], merchants: [], categories: [], goals: [], recurrings: [], budgets: [],
  transactions: [
    expense('before', previous.end),
    expense('first', current.start),
    expense('last', current.end, { currency: 'USD', primaryAmount: '325', exchangeRateSnapshot: '32.5' }),
    expense('outside', new Date(2026, 11, 25)),
    expense('transfer', now, { kind: 'transfer' }),
    expense('other', now, { categoryId: 'bus', countInBudget: true }),
    expense('income', now, { kind: 'increase' }),
  ],
  settings: { primaryCurrency: 'TWD', monthStartDay: 25, periodMode: 'calendar', hidePercentages: false,
    isProUnlocked: true, exchangeRatesToPrimary: { TWD: '1', USD: '32.5' } },
};

describe('每月 25 日結算的洞察', () => {
  it('計入未列入預算的消費，轉帳和下期第一天均不計入', () => {
    const { totals: [thisMonth, lastMonth] } = comparePeriods(data, current, previous, false, 'account');
    expect(thisMonth.ids).toEqual(['first', 'last', 'other']);
    expect(thisMonth.buckets).toHaveLength(30);
    expect(thisMonth.buckets[0].toString()).toBe('10');
    expect(thisMonth.buckets[29].toString()).toBe('345');
    expect(lastMonth.ids).toEqual(['before']);
    expect(comparePeriods(data, current, previous, true, 'merchant').totals[0].ids).toEqual(['income']);
  });

  it('點分類時，兩期交易清單及累計金額都與該列一致', () => {
    const { rows, totals } = comparePeriods(data, current, previous, false, 'category', 'food');
    expect(totals.map(t => t.ids)).toEqual([['first', 'last'], ['before']]);
    const row = rows.find(r => r.key === 'food')!;
    expect(row.values.map(v => v.toString())).toEqual(['335', '10']);
    expect(totals.map(t => t.amount)).toEqual(row.values);
  });
});
