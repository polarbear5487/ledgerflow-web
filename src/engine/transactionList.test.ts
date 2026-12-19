import { describe, expect, it } from 'vitest';
import { transactionList } from './transactionList';
import { accountPortions, balanceHistory, categoryPortions, flowBuckets } from './chartData';
import { netWorthSummary } from './financeEngine';
import { addDays, endOfDay } from './periods';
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

describe('首頁與交易圖表', () => {
  it('每日折線與圓環加總對應當日結餘，包含外幣持股、負債並排除封存帳戶', () => {
    const cash = ledger.accounts[0];
    const data: LedgerStoreData = {
      ...ledger,
      accounts: [...ledger.accounts,
        { ...cash, id: 'debt', group: 'liability' },
        { ...cash, id: 'hidden', isArchived: true, countInTotals: false },
        { ...cash, id: 'stock', currency: 'USD', tickerSymbol: 'TEST', quantity: '2', latestMarketPrice: '10' },
      ],
      transactions: [...ledger.transactions,
        transaction('f', 'startingValue', '100', { accountId: 'debt' }),
        transaction('g', 'startingValue', '3000', { accountId: 'hidden' }),
      ],
    };
    const first = new Date(2026, 11, 18);
    for (const metric of ['netWorth', 'totalAssets', 'liabilities'] as const) {
      const history = balanceHistory(data, metric);
      for (const day of [first, addDays(first, 1), addDays(first, 2)]) {
        const end = endOfDay(day);
        const expected = netWorthSummary(data.accounts, data.transactions, 'TWD', data.settings.exchangeRatesToPrimary, end);
        expect(history.balanceAt(day).eq(expected[metric])).toBe(true);
        for (const currency of [true, false]) {
          const portions = accountPortions(data, metric, currency, end);
          expect(portions.reduce((sum, item) => sum + item.value.toNumber(), 0)).toBe(expected[metric].toNumber());
        }
      }
    }
    expect(balanceHistory(data, 'netWorth').openingAt(addDays(first, 1)).toString()).toBe('8650');
  });

  it('全年長條圖合併相鄰日期，不重複或遺漏跨日與邊界交易', () => {
    const start = new Date(2026, 0, 1);
    const end = endOfDay(new Date(2026, 11, 31));
    const data = { ...ledger, transactions: [...ledger.transactions,
      transaction('f', 'increase', '50', { dateTime: start.toISOString() }),
      transaction('g', 'decrease', '80', { dateTime: end.toISOString() }),
      transaction('h', 'decrease', '95', { dateTime: addDays(start, -1).toISOString() }),
    ] };
    const bars = flowBuckets(transactionList(data, {}, false).days, { start, end });
    expect(bars).toHaveLength(31);
    expect(bars[0].income.toString()).toBe('50');
    expect(bars[30].expense.toString()).toBe('80');
    expect(bars.reduce((sum, bar) => sum + bar.income.toNumber(), 0)).toBe(3300);
    expect(bars.reduce((sum, bar) => sum + bar.expense.toNumber(), 0)).toBe(2770);
    for (let i = 1; i < bars.length; i++) expect(bars[i].start).toEqual(addDays(bars[i - 1].end, 1));
  });

  it('圓環下鑽只顯示符合地點、商家、父分類及方向的該組明細', () => {
    const data: LedgerStoreData = { ...ledger,
      categories: [...ledger.categories, { ...ledger.categories[0], id: 'tea', parentId: 'food', name: '茶飲' }],
      transactions: [...ledger.transactions,
        transaction('f', 'decrease', '75', { categoryId: 'tea', merchantId: 'cafe', placeName: '台北' }),
        transaction('g', 'increase', '25', { categoryId: 'tea', merchantId: 'cafe', placeName: '台北' }),
        transaction('h', 'decrease', '30', { categoryId: 'tea', merchantId: 'cafe', placeName: '台中' }),
      ],
    };
    const { days } = transactionList(data, { categoryId: 'food', merchantId: 'cafe', query: '台北' }, false);
    const parts = categoryPortions(days, 'decrease');
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ id: 'tea', name: '茶飲', ids: ['f'] });
    const drill = transactionList(data, { ids: parts[0].ids }, false);
    expect(drill.count).toBe(1);
    expect(drill.expense.eq(parts[0].value)).toBe(true);
  });
});
