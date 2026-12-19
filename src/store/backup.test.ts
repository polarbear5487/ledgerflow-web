import { describe, expect, it } from 'vitest';
import type { Account, Transaction } from '../models/types';
import { validateBackup } from './backup';

const dateTime = '2026-12-19T00:00:00.000Z';
const account: Account = {
  id: 'debt', group: 'liability', categoryId: 'acc-cat-10', name: '貸款',
  icon: 'wallet', iconColor: '#000000', currency: 'TWD', balanceDate: dateTime,
  isArchived: false, countInTotals: true, sortOrder: 0, createdAt: dateTime, updatedAt: dateTime,
};
const tx: Transaction = {
  id: 'tx1', accountId: account.id, kind: 'transfer', transferRole: 'incoming', transferPairId: 'pair1',
  amount: '100', accountAmount: '100', primaryAmount: '100', currency: 'TWD', exchangeRateSnapshot: '1',
  dateTime, note: '', countInBudget: false, createdAt: dateTime, updatedAt: dateTime,
};
const backup = {
  version: 1, accounts: [account], transactions: [tx],
  categories: [], merchants: [], budgets: [], goals: [], recurrings: [],
};
const settings = {
  primaryCurrency: 'TWD', periodMode: 'calendar', hidePercentages: false, isProUnlocked: true,
  exchangeRatesToPrimary: { TWD: '1', USD: '32.5' },
};

describe('v1 帳本合併前驗證', () => {
  it('接受沒有主題設定、僅留單邊且負債金額為正的舊轉帳', () => {
    expect(() => validateBackup({ ...backup, settings }, [])).not.toThrow();
  });

  it('允許略過設定並引用本機已有的帳戶，拒絕找不到帳戶的交易', () => {
    const partial = { ...backup, accounts: [] };
    expect(() => validateBackup(partial, [account])).not.toThrow();
    expect(() => validateBackup(partial, [])).toThrow();
  });

  it.each([
    ['只有 ID 的交易', { transactions: [{ id: 'tx1' }] }],
    ['只有 ID 的帳戶', { accounts: [{ id: account.id }] }],
    ['帳戶 ID 重複', { accounts: [account, account] }],
    ['交易 ID 重複', { transactions: [tx, tx] }],
    ['起始日過小', { settings: { ...settings, monthStartDay: 0 } }],
    ['起始日過大', { settings: { ...settings, monthStartDay: 32 } }],
    ['無效的觸覺回饋', { settings: { ...settings, haptics: 'true' } }],
    ['不完整的預算', { budgets: [{ id: 'b' }] }],
    ['目標金額為零', { goals: [{ id: 'g', name: '房屋', targetAmount: '0', startDate: '2026-12-19', trackBasis: 'totalNetWorth' }] }],
    ['定期交易負百分比', { recurrings: [{ id: 'r', accountId: 'debt', amount: '10', percentChange: '-1',
      startDate: '2026-12-19', direction: 'decrease', frequency: 'monthly', note: '' }] }],
    ['零匯率', { settings: { ...settings, exchangeRatesToPrimary: { TWD: '1', USD: '0' } } }],
  ])('拒絕%s', (_, patch) => {
    expect(() => validateBackup({ ...backup, ...patch }, [account])).toThrow();
  });

  it.each([
    { amount: 'NaN' }, { accountAmount: 'Infinity' }, { primaryAmount: 100 },
    { amount: '-1' },
    { dateTime: 'not-a-date' }, { exchangeRateSnapshot: '-1' },
  ])('拒絕無效的交易欄位 %j', patch => {
    expect(() => validateBackup({ ...backup, transactions: [{ ...tx, ...patch }] }, [])).toThrow();
  });
});
