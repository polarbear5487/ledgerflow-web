import { describe, expect, it } from 'vitest';
import type { Account } from '../models/types';
import { formatMoney } from './financeEngine';
import { buildTransactions, type TransactionDraft } from './transactionDraft';

const dateTime = '2026-12-18T16:40:00.000Z';
const cash: Account = {
  id: 'a1', group: 'liquid', categoryId: 'cash', name: '現金', icon: 'wallet', iconColor: '#000',
  currency: 'TWD', balanceDate: dateTime, isArchived: false, countInTotals: true,
  sortOrder: 0, createdAt: dateTime, updatedAt: dateTime,
};
const bank = { ...cash, id: 'a2', name: '美元', currency: 'USD' };
const stock = { ...cash, id: 'a3', name: '股票', tickerSymbol: 'TEST' };
const draft: TransactionDraft = {
  account: cash, kind: 'decrease', currency: 'TWD', expression: '100+50×2',
  percentMode: false, unitPrice: '', note: ' 餐廳 ', dateTime, countInBudget: true,
};
const ctx = { primaryCurrency: 'TWD', ratesToPrimary: { TWD: '1', USD: '32.5' }, transactions: [] };
const changedRates = { TWD: '1', USD: '30' };
const transfer: TransactionDraft = { ...draft, kind: 'transfer', destination: bank, expression: '650' };

describe('新增與編輯交易', () => {
  it('計算算式，保留分類、商家與計入預算選擇', () => {
    const [tx] = buildTransactions({ ...draft, categoryId: 'food', merchantId: 'm1' }, ctx);
    expect(tx).toMatchObject({
      kind: 'decrease', amount: '200', accountAmount: '200', note: '餐廳',
      categoryId: 'food', merchantId: 'm1', dateTime, countInBudget: true,
    });
    const [income] = buildTransactions({ ...draft, kind: 'increase', countInBudget: false }, ctx);
    expect(income).toMatchObject({ kind: 'increase', countInBudget: false });
  });

  it('只改備註不重算歷史匯率或丟掉附件', () => {
    const usd = { ...draft, expression: '1.23', currency: 'USD' };
    const [tx] = buildTransactions(usd, ctx);
    const editing = { ...tx, placeId: 'p1', receiptId: 'r1', recurringId: 's1' };
    const [result] = buildTransactions({ ...usd, note: '更新' }, { ...ctx, editing, ratesToPrimary: changedRates });
    expect(result).toMatchObject({
      id: tx.id, amount: '1.23', accountAmount: '39.975', primaryAmount: '39.975',
      exchangeRateSnapshot: '32.5', note: '更新', placeId: 'p1', receiptId: 'r1', recurringId: 's1',
    });
  });

  it('百分比未變就使用原金額，改百分比時排除原交易', () => {
    const [start] = buildTransactions({ ...draft, kind: 'startingValue', expression: '1000' }, ctx);
    const percent = { ...draft, percentMode: true, expression: '10' };
    const [editing] = buildTransactions(percent, { ...ctx, transactions: [start] });
    const [later] = buildTransactions({ ...draft, kind: 'increase' }, ctx);
    const context = { ...ctx, transactions: [start, editing, later], editing };
    const [same] = buildTransactions({ ...percent, note: '新備註' }, context);
    expect(same).toMatchObject({ amount: '100', percentChange: '10' });
    const [changed] = buildTransactions({ ...percent, expression: '20' }, context);
    expect(changed).toMatchObject({ amount: '240', percentChange: '20' });
    expect(() => buildTransactions({ ...percent, currency: 'USD' }, context)).toThrow(/原幣/);
    expect(() => buildTransactions(percent, ctx)).toThrow(/餘額/);
  });

  it('只改舊版外幣百分比紀錄的備註時，保留當時帳戶幣別和匯率', () => {
    const [original] = buildTransactions({ ...draft, expression: '10', currency: 'USD' }, ctx);
    const editing = { ...original, percentChange: '10' };
    const [result] = buildTransactions({ ...draft, expression: '10', percentMode: true, note: '補記' },
      { ...ctx, editing, transactions: [editing], ratesToPrimary: changedRates });
    expect(result).toMatchObject({
      amount: '10', currency: 'USD', accountAmount: '325', exchangeRateSnapshot: '32.5', note: '補記',
    });
  });

  it.each(['startingValue', 'adjustment'] as const)('%s 保留正負和原帳戶', (kind) => {
    const negative = { ...draft, kind, expression: '-300' };
    const [editing] = buildTransactions(negative, ctx);
    const [result] = buildTransactions({ ...negative, note: '估值' }, { ...ctx, editing });
    expect(result).toMatchObject({ amount: '-300', accountAmount: '-300', primaryAmount: '-300', countInBudget: false });
    expect(() => buildTransactions({ ...negative, account: bank }, { ...ctx, editing })).toThrow(/帳戶/);
  });

  it('股票買賣依正單價換算數量', () => {
    const buy: TransactionDraft = { ...draft, account: stock, kind: 'increase', unitPrice: '32' };
    expect(buildTransactions(buy, ctx)[0]).toMatchObject({ quantity: '6.25', unitPrice: '32' });
    expect(() => buildTransactions({ ...buy, unitPrice: '0' }, ctx)).toThrow(/單價/);
    expect(() => buildTransactions({ ...buy, unitPrice: '' }, ctx)).toThrow(/單價/);
  });

  it('拒絕非正收支、無效日期和無效匯率', () => {
    for (const expression of ['0', '-1', '1÷0', '1+']) {
      expect(() => buildTransactions({ ...draft, expression }, ctx)).toThrow();
    }
    expect(() => buildTransactions({ ...draft, dateTime: '' }, ctx)).toThrow(/日期/);
    expect(() => buildTransactions({ ...draft, currency: 'JPY' }, ctx)).toThrow(/匯率/);
  });
});

describe('轉帳編輯', () => {
  it('以外幣為主幣別時先乘再除，避免匯率捨入改變轉帳金額', () => {
    const result = buildTransactions({ ...transfer, expression: '300' },
      { ...ctx, primaryCurrency: 'USD', ratesToPrimary: changedRates });
    expect(result.map((tx) => tx.primaryAmount)).toEqual(['10', '10']);
  });

  it('跨幣轉帳可從轉入端修改，雙邊保留原識別碼及日期同步', () => {
    const pair = buildTransactions(transfer, ctx);
    expect(pair).toHaveLength(2);
    expect(pair[0]).toMatchObject({ accountId: cash.id, amount: '650', transferRole: 'outgoing', countInBudget: false });
    expect(pair[1]).toMatchObject({ accountId: bank.id, amount: '20', primaryAmount: '650',
      transferRole: 'incoming', countInBudget: false, transferPairId: pair[0].transferPairId });
    const context = { ...ctx, editing: pair[1], transactions: pair, ratesToPrimary: changedRates };
    const changed = { ...transfer, note: '換匯', dateTime: '2026-12-20T12:30:00.000Z' };
    const same = buildTransactions(changed, context);
    expect(same[1]).toMatchObject({ amount: '20', exchangeRateSnapshot: '32.5', note: '換匯' });
    const edited = buildTransactions({ ...changed, expression: '300' }, context);
    expect(edited.map(t => t.amount)).toEqual(['300', '10']);
    edited.forEach((t, i) => expect(t).toMatchObject({
      id: pair[i].id, transferPairId: pair[i].transferPairId, createdAt: pair[i].createdAt,
      dateTime: changed.dateTime, note: '換匯', countInBudget: false,
    }));
  });

  it('單邊刪除後編輯保留帳戶和轉帳方向，不補建另一邊', () => {
    const [, editing] = buildTransactions(transfer, ctx);
    const context = { ...ctx, editing, transactions: [editing] };
    const orphan = { ...transfer, account: bank, destination: undefined, currency: 'USD', expression: '10' };
    const result = buildTransactions(orphan, context);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: editing.id, accountId: bank.id, transferRole: 'incoming',
      amount: '10', primaryAmount: '325', countInBudget: false });
    expect(() => buildTransactions({ ...orphan, account: cash }, context)).toThrow(/帳戶/);
  });

  it('拒絕未指定轉入帳戶或轉入自身', () => {
    expect(() => buildTransactions({ ...transfer, destination: undefined }, ctx)).toThrow(/轉入帳戶/);
    expect(() => buildTransactions({ ...transfer, destination: cash }, ctx)).toThrow(/相同/);
  });
});

it('金額格式保留大額整數、小數精度及負號', () => {
  expect(formatMoney('1234.5', 'TWD')).toBe('NT$1,235');
  expect(formatMoney('-9007199254740993', 'TWD')).toBe('-NT$9,007,199,254,740,993');
  expect(formatMoney('9007199254740993.005', 'USD')).toContain('9,007,199,254,740,993.01');
  expect(formatMoney('-0.01', 'USD')).toMatch(/^-.+0\.01$/);
  expect(formatMoney('0', 'TWD', true)).toBe('••••••');
});
