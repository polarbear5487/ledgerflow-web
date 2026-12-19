import Decimal from 'decimal.js';
import type { Account, LedgerStoreData, RecurringTransaction, Transaction } from '../models/types';
import { accountBalance, convertAmount, isTickerAccount } from './financeEngine';
import { addDays, localDay as dayKey } from './periods';

export { addDays, dayKey };

type Rule = RecurringTransaction;
type Interval = { days: number } | { months: number };

function interval(rule: Rule): Interval | undefined {
  switch (rule.frequency) {
    case 'daily': return { days: 1 };
    case 'weekly': return { days: 7 };
    case 'biweekly': return { days: 14 };
    case 'monthly': return { months: 1 };
    case 'quarterly': return { months: 3 };
    case 'yearly': return { months: 12 };
    case 'biennial': return { months: 24 };
    case 'custom': {
      const n = rule.customInterval;
      if (!Number.isSafeInteger(n) || n < 1) return;
      switch (rule.customUnit ?? 'day') {
        case 'day': return { days: n };
        case 'week': return { days: n * 7 };
        case 'month': return { months: n };
        case 'year': return { months: n * 12 };
      }
    }
  }
}

export function monthlyEquivalent(rule: Rule, value: Decimal): Decimal {
  const period = interval(rule);
  if (!period) return new Decimal(0);
  return 'days' in period
    ? value.times('365.2425').div(period.days).div(12)
    : value.div(period.months);
}

// YYYY-MM-DD 在裝置的本地日曆中運算，不交給會將純日期解讀為 UTC 的 Date.parse。
export function parseDay(value: string): Date | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) return;
  const d = new Date(value.length === 10 ? value + 'T00:00:00' : value);
  if (!Number.isFinite(d.getTime()) || (value.length === 10 && dayKey(d) !== value)) return;
  return addDays(d, 0);
}

function dayNumber(d: Date) {
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
}

// 從首期直接計算第 n 期，月底遇短月退至最後一天，下個月仍依原始日號。
function* occurrences(rule: Rule, from: Date, through: Date): Generator<Date> {
  if (rule.isPaused) return;
  const step = interval(rule);
  const start = parseDay(rule.startDate);
  const end = rule.endDate ? parseDay(rule.endDate) : through;
  const last = rule.lastMaterializedDate && parseDay(rule.lastMaterializedDate);
  if (!step || !start || !end || (rule.lastMaterializedDate && !last)) return;
  const min = last && last >= from ? addDays(last, 1) : from;
  const max = end < through ? end : through;
  const y = start.getFullYear(), m = start.getMonth(), day = start.getDate();
  const skip = 'days' in step
    ? (dayNumber(min) - dayNumber(start)) / step.days
    : ((min.getFullYear() - y) * 12 + min.getMonth() - m) / step.months;
  for (let i = Math.max(0, Math.floor(skip)); ; i++) {
    let date: Date;
    if ('days' in step) {
      date = addDays(start, step.days * i);
    } else {
      const month = m + i * step.months;
      const lastDay = new Date(y, month + 1, 0).getDate();
      date = new Date(y, month, Math.min(day, lastDay));
    }
    if (!(date <= max)) return;
    if (date >= min) yield date;
  }
}

export function nextOccurrence(rule: Rule, from: Date): Date | undefined {
  return occurrences(rule, addDays(from, 0), new Date(9999, 11, 31)).next().value;
}

function occurrenceId(ruleId: string, key: string) {
  return 'rec:' + ruleId + ':' + key;
}

type Pending = { rule: Rule; account: Account; date: Date; key: string; value: Decimal; rate: string };

function generate(data: LedgerStoreData, through: Date, now: Date, preview: boolean) {
  const accounts = new Map(data.accounts.map(a => [a.id, a]));
  const rates = { primaryCurrency: data.settings.primaryCurrency, ratesToPrimary: data.settings.exchangeRatesToPrimary };
  const pending: Pending[] = [];
  const processed = new Map<string, string>();
  const tomorrow = addDays(now, 1);
  const end = addDays(through, 0);
  for (const rule of data.recurrings) {
    const account = accounts.get(rule.accountId);
    if (!account || account.isArchived || isTickerAccount(account) || rule.isPaused) continue;
    if (rule.direction !== 'increase' && rule.direction !== 'decrease') continue;
    const from = preview ? tomorrow : parseDay(rule.startDate);
    if (!from || from > end) continue;
    let value: Decimal, rate: string;
    try {
      value = new Decimal(rule.percentChange ?? rule.amount);
      if (!value.isFinite() || !value.gt(0)) continue;
      rate = convertAmount(new Decimal(1), account.currency, rates.primaryCurrency, rates).toString();
    } catch { continue; } // 舊備份匯率或金額無效時，避免寫入錯誤帳目。
    const created = new Date(rule.createdAt);
    for (const date of occurrences(rule, from, end)) {
      const key = dayKey(date);
      // 今日新建的百分比排程包含今天建立排程之前的收支。
      const timestamp = dayKey(created) === key && created <= now ? created : date;
      pending.push({ rule, account, date: timestamp, key, value, rate });
    }
  }
  const rows: Transaction[] = [];
  if (!pending.length) return { rows, processed };

  const existing = new Set<string>();
  const history: Transaction[] = [];
  const percentAccounts = new Set(pending.filter(r => r.rule.percentChange).map(r => r.account.id));
  for (const tx of data.transactions) {
    existing.add(tx.id);
    // 舊版匯入的交易 ID 可能不是排程鍵。新版即使手動改期，仍認原日期。
    if (tx.recurringId && !tx.id.startsWith('rec:' + tx.recurringId + ':')) {
      existing.add(occurrenceId(tx.recurringId, dayKey(new Date(tx.dateTime))));
    }
    if (percentAccounts.has(tx.accountId)) history.push(tx);
  }
  history.sort((a, b) => Date.parse(a.dateTime) - Date.parse(b.dateTime));
  pending.sort((a, b) => a.date.getTime() - b.date.getTime() || String(a.rule.createdAt).localeCompare(String(b.rule.createdAt))
    || a.rule.id.localeCompare(b.rule.id));

  // 依序掃描歷史交易，計算每期當下的餘額。未來交易不會改變已到期的百分比。
  const balances = new Map<string, Decimal>();
  function apply(tx: Transaction) {
    if (!percentAccounts.has(tx.accountId)) return;
    const current = balances.get(tx.accountId) ?? new Decimal(0);
    balances.set(tx.accountId, current.plus(accountBalance(accounts.get(tx.accountId)!, [tx])));
  }
  let cursor = 0;
  const stamp = now.toISOString();
  for (const { rule, account, date, key, value, rate } of pending) {
    const id = occurrenceId(rule.id, key);
    processed.set(rule.id, key);
    if (existing.has(id)) continue;
    while (cursor < history.length && Date.parse(history[cursor].dateTime) <= date.getTime()) apply(history[cursor++]);
    const amount = rule.percentChange
      ? (balances.get(account.id) ?? new Decimal(0)).abs().times(value).div(100)
      : value;
    if (!amount.isFinite() || amount.isZero()) continue;
    const category = data.categories.find(c => c.id === rule.categoryId);
    const tx: Transaction = {
      id, accountId: account.id, recurringId: rule.id, kind: rule.direction,
      amount: amount.toString(), currency: account.currency, accountAmount: amount.toString(),
      primaryAmount: convertAmount(amount, account.currency, rates.primaryCurrency, rates).toString(),
      exchangeRateSnapshot: rate, percentChange: rule.percentChange,
      dateTime: date.toISOString(), createdAt: stamp, updatedAt: stamp,
      countInBudget: rule.countInBudget ?? true,
      categoryId: category?.parentId ?? rule.categoryId,
      subcategoryId: category?.parentId ? category.id : undefined,
      merchantId: rule.merchantId, note: rule.note || rule.name || '',
    };
    rows.push(tx);
    existing.add(id);
    apply(tx);
  }
  return { rows, processed };
}

/** 到期日當天入帳，即使零餘額或使用者之後刪掉某一期，也不重複補記。 */
export function materializeRecurring(data: LedgerStoreData, now = new Date()): LedgerStoreData {
  const { rows, processed } = generate(data, now, now, false);
  if (!processed.size) return data;
  return {
    ...data,
    transactions: rows.length ? [...rows.reverse(), ...data.transactions] : data.transactions,
    recurrings: data.recurrings.map(rule => processed.has(rule.id)
      ? { ...rule, lastMaterializedDate: processed.get(rule.id), updatedAt: now.toISOString() }
      : rule),
  };
}

/** 預覽從明天到指定日期（含）為止，不修改帳本或排程游標。 */
export function upcomingTransactions(data: LedgerStoreData, through: Date, now = new Date()): Transaction[] {
  return generate(data, through, now, true).rows;
}
