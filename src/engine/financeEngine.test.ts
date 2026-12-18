import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import {
  createTransferPair,
  evaluateBudget,
  evaluateExpression,
  matchesAmountPrefix,
  netWorthSummary,
} from './financeEngine';
import type { Account, Budget, Transaction } from '../models/types';

const now = '2026-12-21T12:00:00.000Z';

describe('Phase 1 Core Finance Engine', () => {
  it('計算機鍵盤遵守先乘除後加減（100+50*2 = 200）', () => {
    expect(evaluateExpression('100+50*2').toString()).toBe('200');
    expect(evaluateExpression('100+50×2').toString()).toBe('200');
    expect(evaluateExpression('(100+50)*2').toString()).toBe('300');
    expect(evaluateExpression('1,000÷4+50').toString()).toBe('300');
  });

  it('跨幣別淨資產 = 流動 + 非流動 - 負債，且排除不計總額的封存帳戶', () => {
    const accounts: Account[] = [
      { id: 'a1', group: 'liquid', categoryId: 'c1', name: '台幣現金', icon: 'wallet', iconColor: '#0A84FF', currency: 'TWD', balanceDate: now, isArchived: false, countInTotals: true, sortOrder: 0, createdAt: now, updatedAt: now },
      { id: 'a2', group: 'liquid', categoryId: 'c1', name: '美股現金', icon: 'trending', iconColor: '#34C759', currency: 'USD', balanceDate: now, isArchived: false, countInTotals: true, sortOrder: 1, createdAt: now, updatedAt: now },
      { id: 'a3', group: 'liability', categoryId: 'c2', name: '信用卡', icon: 'card', iconColor: '#FF3B30', currency: 'TWD', balanceDate: now, isArchived: false, countInTotals: true, sortOrder: 2, createdAt: now, updatedAt: now },
      { id: 'a4', group: 'nonLiquid', categoryId: 'c3', name: '舊車', icon: 'car', iconColor: '#FF9500', currency: 'TWD', balanceDate: now, isArchived: true, countInTotals: false, sortOrder: 3, createdAt: now, updatedAt: now },
    ];
    const txs: Transaction[] = [
      { id: 't1', accountId: 'a1', kind: 'startingValue', amount: '50000', currency: 'TWD', accountAmount: '50000', primaryAmount: '50000', exchangeRateSnapshot: '1', note: '', dateTime: now, countInBudget: false, createdAt: now, updatedAt: now },
      { id: 't2', accountId: 'a2', kind: 'startingValue', amount: '1000', currency: 'USD', accountAmount: '1000', primaryAmount: '32000', exchangeRateSnapshot: '32', note: '', dateTime: now, countInBudget: false, createdAt: now, updatedAt: now },
      { id: 't3', accountId: 'a3', kind: 'startingValue', amount: '12000', currency: 'TWD', accountAmount: '12000', primaryAmount: '12000', exchangeRateSnapshot: '1', note: '', dateTime: now, countInBudget: false, createdAt: now, updatedAt: now },
      { id: 't4', accountId: 'a4', kind: 'startingValue', amount: '300000', currency: 'TWD', accountAmount: '300000', primaryAmount: '300000', exchangeRateSnapshot: '1', note: '', dateTime: now, countInBudget: false, createdAt: now, updatedAt: now },
    ];

    const summary = netWorthSummary(accounts, txs, 'TWD', { TWD: '1', USD: '32' });
    expect(summary.totalAssets.toString()).toBe('82000');
    expect(summary.liabilities.toString()).toBe('12000');
    expect(summary.netWorth.toString()).toBe('70000');
  });

  it('預算排除規則與規格驗收例子（月預算 10,000、已用 6,000、剩 10 天）', () => {
    const activeAcc: Account = { id: 'a1', group: 'liquid', categoryId: 'c1', name: '日常', icon: 'wallet', iconColor: '#0A84FF', currency: 'TWD', balanceDate: now, isArchived: false, countInTotals: true, sortOrder: 0, createdAt: now, updatedAt: now };
    const archivedAcc: Account = { id: 'a2', group: 'liquid', categoryId: 'c1', name: '封存', icon: 'wallet', iconColor: '#0A84FF', currency: 'TWD', balanceDate: now, isArchived: true, countInTotals: true, sortOrder: 1, createdAt: now, updatedAt: now };
    const budget: Budget = {
      id: 'b1', name: '本月支出', limitAmount: '10000', currency: 'TWD', direction: 'expenses',
      resetPeriod: 'monthly', resetDay: 1, scopeType: 'allAccounts',
      filterCategoryIds: [], filterMerchantIds: [], excludeAccountIds: [], excludeCategoryIds: [], excludeMerchantIds: [],
      notifyEnabled: true, isPaused: false, includeUpcoming: false, sortOrder: 0, createdAt: now, updatedAt: now,
    };

    const [outTx, inTx] = createTransferPair({
      source: activeAcc, destination: archivedAcc, sourceAmount: new Decimal(5000), destinationAmount: new Decimal(5000),
      primaryCurrency: 'TWD', ratesToPrimary: { TWD: '1' }, dateTime: now, note: '轉帳',
    });

    const txs: Transaction[] = [
      { id: 't1', accountId: 'a1', kind: 'decrease', amount: '6000', currency: 'TWD', accountAmount: '6000', primaryAmount: '6000', exchangeRateSnapshot: '1', note: '正常支出', dateTime: now, countInBudget: true, createdAt: now, updatedAt: now },
      { id: 't2', accountId: 'a1', kind: 'decrease', amount: '2000', currency: 'TWD', accountAmount: '2000', primaryAmount: '2000', exchangeRateSnapshot: '1', note: '不計預算', dateTime: now, countInBudget: false, createdAt: now, updatedAt: now },
      { id: 't3', accountId: 'a2', kind: 'decrease', amount: '3000', currency: 'TWD', accountAmount: '3000', primaryAmount: '3000', exchangeRateSnapshot: '1', note: '封存帳戶支出', dateTime: now, countInBudget: true, createdAt: now, updatedAt: now },
      outTx,
      inTx,
    ];

    const status = evaluateBudget(
      budget,
      txs,
      { a1: activeAcc, a2: archivedAcc },
      { TWD: '1' },
      new Date('2026-12-01T00:00:00.000Z'),
      new Date('2026-12-31T00:00:00.000Z'),
      new Date('2026-12-21T00:00:00.000Z')
    );

    expect(status.used.toString()).toBe('6000');
    expect(status.remaining.toString()).toBe('4000');
    expect(status.dailyAvailable.toString()).toBe('400');
    expect(status.dailyAverage.toString()).toBe('300');
    expect(status.projectedOverspend).toBe(false);
    expect(status.triggeredThresholds).toContain('50%');
  });

  it('金額前綴搜尋 269 命中 269 / 2690 / 26900', () => {
    expect(matchesAmountPrefix('269', '269')).toBe(true);
    expect(matchesAmountPrefix('2690', '269')).toBe(true);
    expect(matchesAmountPrefix('26900', '269')).toBe(true);
    expect(matchesAmountPrefix('1269', '269')).toBe(false);
  });
});
