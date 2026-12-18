import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import type { Account, Transaction } from '../models/types';
import { accountBalance, createTransferPair, netWorthSummary, tickerQuantity } from './financeEngine';

const dateTime = '2026-12-19T00:00:00.000Z';
const cash: Account = {
  id: 'cash', group: 'liquid', name: '現金', categoryId: 'cash', currency: 'TWD',
  icon: 'wallet', iconColor: '#000', balanceDate: dateTime, isArchived: false,
  countInTotals: true, sortOrder: 0, createdAt: dateTime, updatedAt: dateTime,
};
const debt: Account = { ...cash, id: 'debt', group: 'liability', name: '貸款' };
const stock: Account = { ...cash, id: 'stock', tickerSymbol: 'TEST', quantity: '10', purchasePrice: '100' };

function opening(account: Account, amount: string): Transaction {
  return {
    id: account.id, accountId: account.id, kind: 'startingValue', amount, currency: account.currency,
    accountAmount: amount, primaryAmount: amount, exchangeRateSnapshot: '1', note: '',
    dateTime, countInBudget: false, createdAt: dateTime, updatedAt: dateTime,
  };
}

const repayment = {
  source: cash, destination: debt, sourceAmount: new Decimal(100), destinationAmount: new Decimal(100),
  primaryCurrency: 'TWD', ratesToPrimary: { TWD: '1' }, dateTime, note: '',
};

describe('轉帳與帳戶餘額', () => {
  it.each([
    { source: cash, destination: debt, assets: '900', liabilities: '200' },
    { source: debt, destination: cash, assets: '1100', liabilities: '400' },
  ])('$source.name 轉至 $destination.name，淨資產維持不變', ({ source, destination, assets, liabilities }) => {
    const pair = createTransferPair({ ...repayment, source, destination });
    expect(pair.find(t => t.accountId === debt.id)).toMatchObject({ amount: '100', accountAmount: '-100' });
    const transactions = [opening(cash, '1000'), opening(debt, '300'), ...pair];
    const totals = netWorthSummary([cash, debt], transactions, 'TWD', repayment.ratesToPrimary);
    expect(totals.totalAssets.toString()).toBe(assets);
    expect(totals.liabilities.toString()).toBe(liabilities);
    expect(totals.netWorth.toString()).toBe('700');
  });

  it('仍依舊版轉帳的帳戶金額計算負債', () => {
    const [, incoming] = createTransferPair(repayment);
    const legacy = { ...incoming, accountAmount: '100' };
    expect(accountBalance(debt, [opening(debt, '300'), legacy]).toString()).toBe('400');
  });

  it('禁止從投資標的轉出或轉入', () => {
    expect(() => createTransferPair({ ...repayment, source: stock })).toThrow();
    expect(() => createTransferPair({ ...repayment, destination: stock })).toThrow();
  });

  it.each(['0', '-1', 'NaN', 'Infinity'])('拒絕任一方的無效金額 %s', value => {
    const amount = new Decimal(value);
    expect(() => createTransferPair({ ...repayment, sourceAmount: amount })).toThrow();
    expect(() => createTransferPair({ ...repayment, destinationAmount: amount })).toThrow();
  });
});

it('無交易時使用帳戶持股，全部賣出後數量與市值都歸零', () => {
  expect(tickerQuantity(stock, []).toString()).toBe('10');
  expect(accountBalance(stock, []).toString()).toBe('1000');
  const start = { ...opening(stock, '1000'), quantity: '10' };
  const sale: Transaction = { ...start, id: 'sale', kind: 'decrease' };
  expect(tickerQuantity(stock, [start, sale]).isZero()).toBe(true);
  expect(accountBalance(stock, [start, sale]).isZero()).toBe(true);
});
