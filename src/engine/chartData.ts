import Decimal from 'decimal.js';
import type { Account, LedgerStoreData, Transaction } from '../models/types';
import { accountBalance, getExchangeRate, isTickerAccount } from './financeEngine';
import { addDays, dayCount, type DateRange } from './periods';
import type { TransactionDay } from './transactionList';

export type Metric = 'netWorth' | 'totalAssets' | 'liabilities';
export type Portion = { id: string; name: string; value: Decimal; color: string };

const zero = new Decimal(0);
const midnight = (d: Date) => new Date(d).setHours(0, 0, 0, 0);

function factor(a: Account, metric: Metric) {
  if (a.isArchived && !a.countInTotals) return 0;
  if (a.group === 'liability') return metric === 'netWorth' ? -1 : Number(metric === 'liabilities');
  return Number(metric !== 'liabilities');
}

export function accountPortions(data: LedgerStoreData, metric: Metric, byCurrency: boolean, end: Date) {
  const { primaryCurrency, exchangeRatesToPrimary } = data.settings;
  const entries = new Map<string, Portion & { accounts: Account[] }>();
  for (const a of data.accounts) {
    const sign = factor(a, metric);
    if (!sign) continue;
    const id = byCurrency ? a.currency : a.categoryId;
    const name = byCurrency ? a.currency : data.categories.find(c => c.id === id)?.name ?? '未分類';
    const item = entries.get(id) ?? { id, name, value: zero, color: a.iconColor, accounts: [] as Account[] };
    const amount = accountBalance(a, data.transactions, end);
    const rate = getExchangeRate(a.currency, primaryCurrency, exchangeRatesToPrimary);
    item.value = item.value.plus(amount.times(rate).times(sign));
    item.accounts.push(a);
    entries.set(id, item);
  }
  return Array.from(entries.values()).sort((a,b) => b.value.abs().cmp(a.value.abs()));
}

// 先依事件累加帳戶變化，查詢任一日餘額時只需搜尋有變動的日期。
// 以目前匯率與最近一次市價估算過去持有部位，未下載歷史行情。
export function balanceHistory(data: LedgerStoreData, metric: Metric) {
  const byAccount = new Map<string, Transaction[]>();
  for (const row of data.transactions) {
    const history = byAccount.get(row.accountId) ?? [];
    history.push(row);
    byAccount.set(row.accountId, history);
  }

  const { primaryCurrency, exchangeRatesToPrimary } = data.settings;
  const values = new Map<number, Decimal>();
  const initial = new Map<number, Decimal>();
  for (const account of data.accounts) {
    const sign = factor(account, metric);
    if (!sign) continue;
    const rate = getExchangeRate(account.currency, primaryCurrency, exchangeRatesToPrimary).times(sign);
    const rows = byAccount.get(account.id) ?? [];
    const ticker = isTickerAccount(account);
    const own = ticker ? { ...account, quantity: undefined } : account;
    let snapshotStart = midnight(new Date(account.balanceDate));
    let quantityStart = Infinity;
    function add(at: number, amount: Decimal, opening: boolean) {
      if (!Number.isFinite(at)) return;
      values.set(at, (values.get(at) ?? zero).plus(amount));
      if (opening) initial.set(at, (initial.get(at) ?? zero).plus(amount));
    }
    for (const row of rows) {
      const day = midnight(new Date(row.dateTime));
      if (ticker) {
        snapshotStart = Math.min(snapshotStart, day);
        if (row.quantity || (row.unitPrice && new Decimal(row.unitPrice).gt(0))) {
          quantityStart = Math.min(quantityStart, day);
        }
      }
      add(day, accountBalance(own, [row]).times(rate), row.kind === 'startingValue');
    }
    // 舊版只有持股快照時，沿用快照至第一筆有股數的交易。
    if (ticker && account.quantity && snapshotStart < quantityStart) {
      const snapshot = accountBalance(account, []).times(rate);
      add(snapshotStart, snapshot, true);
      add(quantityStart, snapshot.negated(), true);
    }
  }

  const times = Array.from(values.keys()).sort((a,b) => a-b);
  let cumulative = zero;
  const closing = times.map(t => (cumulative = cumulative.plus(values.get(t)!)));
  function balanceAt(date: Date) {
    const day = midnight(date);
    let low = 0;
    let high = times.length;
    while (low < high) {
      const pivot = (low + high) >>> 1;
      if (times[pivot] > day) high = pivot;
      else low = pivot + 1;
    }
    return closing[low - 1] ?? zero;
  }
  return {
    balanceAt,
    openingAt: (date: Date) => balanceAt(addDays(date, -1)).plus(initial.get(midnight(date)) ?? zero),
    first: times.length ? new Date(times[0]) : undefined,
  };
}

// 每一欄包含完整的本地日曆日。期間很長時合併相鄰日，總和不因取樣而減少。
export function flowBuckets(days: TransactionDay[], { start, end }: DateRange) {
  const length = dayCount(start, end);
  const count = Math.min(31, length);
  const buckets = Array.from({ length: count }, (_, i) => ({
    start: addDays(start, Math.ceil(i * length / count)),
    end: addDays(start, Math.ceil((i + 1) * length / count) - 1),
    income: zero, expense: zero,
  }));
  for (const day of days) {
    if (day.date < start || day.date > end) continue;
    const index = Math.floor((dayCount(start, day.date) - 1) * count / length);
    buckets[index].income = buckets[index].income.plus(day.income);
    buckets[index].expense = buckets[index].expense.plus(day.expense);
  }
  return buckets;
}

export function categoryPortions(days: TransactionDay[], direction: 'increase' | 'decrease') {
  const entries = new Map<string, Portion & { ids: string[] }>();
  for (const day of days) {
    for (const row of day.rows) {
      if (row.tx.kind !== direction || !row.flowAmount) continue;
      const id = row.tx.subcategoryId ?? row.tx.categoryId ?? '';
      const item = entries.get(id) ?? { id, name: row.category || '未分類', value: zero, color: '', ids: [] as string[] };
      item.value = item.value.plus(row.flowAmount);
      item.ids.push(row.tx.id);
      entries.set(id, item);
    }
  }
  return Array.from(entries.values()).sort((a,b) => b.value.cmp(a.value));
}
