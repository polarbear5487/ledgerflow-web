import Decimal from 'decimal.js';
import type { LedgerStoreData } from '../models/types';
import { getExchangeRate } from './financeEngine';
import { dayCount, type DateRange } from './periods';

export type Dimension = 'category'|'account'|'merchant';

function series(range: DateRange) {
  return {
    ids: [] as string[],
    amount: new Decimal(0),
    // Preserve the daily trace for normal accounting periods. Bound very long custom ranges.
    buckets: Array.from({ length: Math.min(366, dayCount(range.start, range.end)) }, () => new Decimal(0)),
  };
}

export function comparePeriods(data:LedgerStoreData, current:DateRange, previous:DateRange,
  income:boolean, dimension:Dimension, selected?:string) {
  const { primaryCurrency, exchangeRatesToPrimary } = data.settings;
  const accounts = new Map(data.accounts.map(a => [a.id,a.name]));
  const merchants = new Map(data.merchants.map(m => [m.id,m.name]));
  const categories = new Map(data.categories.map(c => [c.id,c]));
  const ranges = [current,previous];
  const totals = ranges.map(series);
  const rows = new Map<string,{ key:string; name:string; values:Decimal[] }>();
  for (const t of data.transactions) {
    if (t.kind !== (income ? 'increase' : 'decrease')) continue;
    const date = new Date(t.dateTime);
    const category = categories.get(t.subcategoryId ?? t.categoryId ?? '');
    const parent = categories.get(category?.parentId ?? (t.subcategoryId ? t.categoryId : '') ?? '');
    const key = dimension === 'account' ? t.accountId : dimension === 'merchant' ? t.merchantId ?? '' :
      t.subcategoryId ?? t.categoryId ?? '';
    const name = dimension === 'account' ? accounts.get(key) ?? '原帳戶' :
      dimension === 'merchant' ? merchants.get(key) ?? '未指定商家' :
      (parent ? parent.name + ' › ' : '') + (category?.name ?? '未分類');
    ranges.forEach((range, i) => {
      if (!(date >= range.start && date <= range.end)) return;
      const value = getExchangeRate(t.currency, primaryCurrency, exchangeRatesToPrimary).times(t.amount);
      const row = rows.get(key) ?? { key, name, values:[new Decimal(0),new Decimal(0)] };
      row.values[i] = row.values[i].plus(value);
      rows.set(key,row);
      if (selected !== undefined && selected !== key) return;
      const total = totals[i];
      total.ids.push(t.id);
      total.amount = total.amount.plus(value);
      const index = Math.floor((dayCount(range.start,date) - 1) * total.buckets.length / dayCount(range.start,range.end));
      total.buckets[index] = total.buckets[index].plus(value);
    });
  }
  for (const total of totals) {
    for (let i=1; i<total.buckets.length; i++) total.buckets[i] = total.buckets[i].plus(total.buckets[i-1]);
  }
  const change = (v:Decimal[]) => v[0].minus(v[1]).abs();
  const sorted = [...rows.values()].sort((a,b) => change(b.values).cmp(change(a.values)));
  return { totals, rows:sorted, title:selected === undefined ? undefined : rows.get(selected)?.name };
}
