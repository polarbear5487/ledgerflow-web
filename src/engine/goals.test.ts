import { describe, expect, it } from 'vitest';
import type { Account, Goal, LedgerStoreData, Transaction } from '../models/types';
import { goalDetails, goalProgress, syncGoals } from './goals';

const now = new Date(2026, 11, 19, 12);
const start = new Date(2026, 11, 9).toISOString();
const dates = { createdAt: start, updatedAt: start };
const cash: Account = {
  id: 'cash', name: '存款', group: 'liquid', categoryId: 'cash', icon: 'wallet', iconColor: '#000',
  currency: 'TWD', balanceDate: start, isArchived: false, countInTotals: true, sortOrder: 0, ...dates,
};
const goal: Goal = {
  id: 'savings', name: '緊急預備金', targetAmount: '2000', currency: 'TWD',
  trackBasis: 'totalNetWorth', startDate: '2026-12-09', targetDate: '2026-12-28',
  isCompleted: false, ...dates,
};
const tx: Transaction = {
  id: 'initial', accountId: cash.id, amount: '500', currency: 'TWD', accountAmount: '500',
  primaryAmount: '500', exchangeRateSnapshot: '1', kind: 'startingValue',
  note: '', dateTime: start, countInBudget: false, ...dates,
};
const ledger: LedgerStoreData = {
  version: 1, settings: {
    primaryCurrency: 'TWD', exchangeRatesToPrimary: { TWD: '1', USD: '32.5' },
    periodMode: 'calendar', monthStartDay: 25, isProUnlocked: true, hidePercentages: false,
  },
  accounts: [cash], transactions: [tx, { ...tx, id: 'salary', dateTime: now.toISOString(), kind: 'increase' }],
  categories: [], merchants: [], budgets: [], recurrings: [], goals: [goal],
};

describe('儲蓄目標', () => {
  it('依當地日期計算日數和自訂帳務月份，依淨增額估計達標日', () => {
    const details = goalDetails(ledger, goal, now);
    expect(details).toMatchObject({ days: 10, months: 2, percent: 50, completed: false });
    expect(details.daily?.toString()).toBe('100');
    expect(details.monthly?.toString()).toBe('500');
    expect(details.pace.toString()).toBe('50');
    expect(details.estimate).toEqual(new Date(2027, 0, 8));
    expect(details.history[0].toString()).toBe('500');
    expect(details.history[details.history.length - 1].toString()).toBe('1000');
  });

  it('淨資產扣除負債，指定帳戶僅以該帳戶餘額換算，切換主幣後不重設目標幣別', () => {
    const usd = { ...cash, id: 'usd', currency: 'USD' };
    const data: LedgerStoreData = {
      ...ledger, settings: { ...ledger.settings, primaryCurrency: 'USD' },
      accounts: [cash, usd, { ...cash, id: 'loan', group: 'liability' }],
      transactions: [...ledger.transactions, { ...tx, id: 'loan', accountId: 'loan' },
        { ...tx, id: 'usd', currency: 'USD', accountId: 'usd', accountAmount: '20' }],
    };
    expect(goalProgress(data, goal, now).value.toString()).toBe('1150');
    const single: Goal = { ...goal, trackBasis: 'specificAccount', accountId: usd.id };
    expect(goalProgress(data, single, now).value.toString()).toBe('650');
    expect(goalProgress(ledger, single, now)).toMatchObject({ available: false, completed: false });
  });

  it('達標標記可重複執行，不提前四捨五入，修正交易後反映新餘額', () => {
    const near = { ...goal, targetAmount: '1000.01' };
    expect(goalProgress(ledger, near, now)).toMatchObject({ percent: 99, completed: false });
    expect(syncGoals(ledger, now)).toBe(ledger);
    const data = syncGoals({ ...ledger, goals: [{ ...goal, targetAmount: '1000' }] }, now);
    expect(data.goals[0]).toMatchObject({ isCompleted: true, completedAt: now.toISOString() });
    expect(syncGoals(data, now)).toBe(data);
    expect(syncGoals({ ...data, transactions: [tx] }, now).goals[0].isCompleted).toBe(false);
    expect(ledger.goals[0].isCompleted).toBe(false);
  });

  it('不提前計入未來入帳或未開始的目標，也不在期限過後除以零', () => {
    const future = { ...tx, id: 'future', dateTime: new Date(2026, 11, 20).toISOString() };
    const data = { ...ledger, transactions: [...ledger.transactions, future] };
    expect(goalProgress(data, goal, now).value.toString()).toBe('1000');
    const scheduled = { ...goal, startDate: '2026-12-20', targetAmount: '100' };
    expect(goalDetails(data, scheduled, now)).toMatchObject({ started: false, completed: false, history: [] });
    const overdue = { ...goal, targetDate: '2026-12-18' };
    expect(goalDetails(ledger, overdue, now)).toMatchObject({ days: 0, daily: undefined, monthly: undefined });
    const noDate = { ...goal, startDate: '2026-12-19', targetDate: undefined };
    expect(goalDetails(data, noDate, now)).toMatchObject({ estimate: undefined, daily: undefined });
  });
});
