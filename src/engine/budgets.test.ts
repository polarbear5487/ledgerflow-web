import { describe, expect, it } from 'vitest';
import { budgetRange, budgetSummary } from './budgets';
import type { Account, Budget, LedgerStoreData, RecurringTransaction, Transaction } from '../models/types';

const now = new Date(2026, 11, 19, 15, 40);
const iso = now.toISOString();
const stamps = { createdAt: iso, updatedAt: iso };
const cash: Account = {
  id: 'a1', name: '台新', group: 'liquid', categoryId: 'bank', icon: 'bank', iconColor: '#000',
  currency: 'TWD', balanceDate: iso, isArchived: false, countInTotals: true, sortOrder: 0, ...stamps,
};
const food: Transaction = {
  id: 't1', kind: 'decrease', accountId: cash.id, amount: '650', currency: 'TWD', accountAmount: '650',
  primaryAmount: '650', exchangeRateSnapshot: '1', note: '', categoryId: 'food', merchantId: 'shop',
  dateTime: iso, countInBudget: true, ...stamps,
};
const monthly: Budget = {
  id: 'b1', name: '台新', limitAmount: '5', currency: 'TWD', direction: 'expenses', resetPeriod: 'monthly',
  resetDay: 1, scopeType: 'allAccounts', filterCategoryIds: [], filterMerchantIds: [], excludeAccountIds: [],
  excludeCategoryIds: [], excludeMerchantIds: [], notifyEnabled: true, isPaused: false, includeUpcoming: false,
  sortOrder: 0, ...stamps,
};
const data: LedgerStoreData = {
  version: 1, accounts: [cash], transactions: [food], merchants: [], categories: [], budgets: [monthly],
  goals: [], recurrings: [],
  settings: {
    primaryCurrency: 'TWD', periodMode: 'calendar', hidePercentages: false, isProUnlocked: true,
    exchangeRatesToPrimary: { TWD: '1', USD: '32.5' },
  },
};

describe('預算期間與進度', () => {
  it('父分類篩選涵蓋只有子分類代號的交易，排除時也生效', () => {
    const nested: LedgerStoreData = {
      ...data, transactions: [{ ...food, categoryId: 'lunch' }],
      categories: [{ id: 'lunch', name: '午餐', parentId: 'food', scope: 'transaction', sortOrder: 1, ...stamps }],
    };
    expect(budgetSummary(nested, { ...monthly, filterCategoryIds: ['food'] }, now).used.toString()).toBe('650');
    expect(budgetSummary(nested, { ...monthly, excludeCategoryIds: ['food'] }, now).used.toString()).toBe('0');
  });

  it('12/19 時已用 650，超出 645，含今天剩 13 天，日均 34.21', () => {
    const result = budgetSummary(data, monthly, now);
    expect(result.used.toString()).toBe('650');
    expect(result.percent.toString()).toBe('100');
    expect(result.remaining.toString()).toBe('-645');
    expect(result.daysRemaining).toBe(13);
    expect(result.daysElapsed).toBe(19);
    expect(result.dailyAvailable.toString()).toBe('0');
    expect(result.dailyAverage.toFixed(2)).toBe('34.21');
    expect(result.triggeredThresholds).toEqual(['50%', '25%', '10%', '5%', 'overspent']);
  });

  it('每月可跟隨全域起始日或選擇個別重置日，短月夾到月底', () => {
    const changed = { ...data, settings: { ...data.settings, monthStartDay: 25 } };
    const { start, end } = budgetSummary(changed, monthly, now);
    expect(start).toEqual(new Date(2026, 10, 25));
    expect(end).toEqual(new Date(2026, 11, 24, 23, 59, 59, 999));
    const exact = { ...monthly, followMonthStart: false, resetDay: 31 };
    const feb = budgetRange(exact, new Date(2028, 1, 29), 25);
    expect(feb.start).toEqual(new Date(2028, 1, 29));
    expect(feb.end).toEqual(new Date(2028, 2, 30, 23, 59, 59, 999));
    expect(budgetRange(exact, new Date(2028, 2, 31), 25).start).toEqual(new Date(2028, 2, 31));
  });

  it('跨年的週期與自訂單日均包含最後一天全日', () => {
    const week = budgetRange({ ...monthly, resetPeriod: 'weekly', resetDay: 1 }, new Date(2027, 0, 1));
    expect(week.start).toEqual(new Date(2026, 11, 28));
    expect(week.end).toEqual(new Date(2027, 0, 3, 23, 59, 59, 999));
    const year = budgetRange({ ...monthly, resetPeriod: 'yearly', resetDay: 29, startDate: '2000-02-29' }, new Date(2028, 1, 28));
    expect(year.start).toEqual(new Date(2027, 1, 28));
    expect(year.end).toEqual(new Date(2028, 1, 28, 23, 59, 59, 999));
    const oneDay = { ...monthly, resetPeriod: 'custom' as const, startDate: '2026-12-19', endDate: '2026-12-19' };
    const end = budgetSummary(data, oneDay, new Date(2026, 11, 20));
    expect(end.phase).toBe('after');
    expect(end.daysRemaining).toBe(0);
    expect(end.used.toString()).toBe('650');
    expect(end.triggeredThresholds).toEqual([]);
    expect(budgetSummary(data, oneDay, now).daysRemaining).toBe(1);
  });

  it('暫停、轉帳、不計預算與帳戶、分類、商家排除均生效', () => {
    const ledger = { ...data, transactions: [
      food, { ...food, kind: 'transfer' as const }, { ...food, countInBudget: false },
      { ...food, merchantId: 'elsewhere' }, { ...food, categoryId: 'rent' },
    ] };
    const filter: Budget = {
      ...monthly, filterCategoryIds: ['food'], filterMerchantIds: ['shop'],
      scopeType: 'specificAccount', scopeAccountId: cash.id, currency: 'USD', limitAmount: '40',
    };
    const valid = budgetSummary(ledger, filter, now);
    expect(valid.used.toFixed(2)).toBe('20.00');
    expect(valid.triggeredThresholds).toEqual(['50%']);
    for (const patch of [
      { isPaused: true }, { scopeAccountId: 'a2' }, { excludeAccountIds: ['a1'] },
      { excludeCategoryIds: ['food'] }, { excludeMerchantIds: ['shop'] },
    ]) {
      const result = budgetSummary(ledger, { ...filter, ...patch }, now);
      expect(result.used.isZero()).toBe(true);
      expect(result.triggeredThresholds).toEqual([]);
    }
  });

  it('只納入同一篩選範圍的未來定期交易，不影響日均與帳本', () => {
    const rule: RecurringTransaction = {
      id: 'r1', frequency: 'monthly', customInterval: 1, accountId: cash.id, direction: 'decrease',
      amount: '50', categoryId: 'food', note: '餐盒', startDate: '2026-12-20', ...stamps,
    };
    const ledger = { ...data, recurrings: [rule, { ...rule, id: 'r2', categoryId: 'rent' }] };
    const filter = { ...monthly, filterCategoryIds: ['food'], limitAmount: '1000' };
    const actual = budgetSummary(ledger, filter, now);
    const estimated = budgetSummary(ledger, { ...filter, includeUpcoming: true }, now);
    expect(actual.used.toString()).toBe('650');
    expect(estimated.upcomingAmount.toString()).toBe('50');
    expect(estimated.used.toString()).toBe('700');
    expect(estimated.dailyAverage).toEqual(actual.dailyAverage);
    expect(ledger.transactions).toEqual([food]);
  });
});
