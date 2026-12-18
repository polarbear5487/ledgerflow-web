import Decimal from 'decimal.js';
import { SUPPORTED_CURRENCIES, type Account, type LedgerStoreData } from '../models/types';

const currencies = new Set<string>(SUPPORTED_CURRENCIES);
const text = (s: unknown) => typeof s === 'string' && s.trim().length > 0;
const date = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) && Number.isFinite(Date.parse(s));

function decimal(s: unknown, positive = false): boolean {
  if (typeof s !== 'string' || !/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) return false;
  const value = new Decimal(s);
  return value.isFinite() && (!positive || value.gt(0));
}

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error('備份格式錯誤');
}

/** 合併會覆蓋相同 ID 的紀錄。先驗證整批資料，避免部分還原或寫入不完整的金額。 */
export function validateBackup(incoming: unknown, existingAccounts: Account[]): void {
  const data = incoming as Partial<LedgerStoreData>;
  check(Array.isArray(data?.accounts) && (data.version === undefined || data.version === 1));
  for (const rows of [data.accounts, data.transactions, data.categories, data.merchants,
    data.budgets, data.goals, data.recurrings]) {
    if (rows === undefined) continue;
    check(Array.isArray(rows));
    const ids = new Set<string>();
    for (const item of rows) {
      check(item && text(item.id) && !ids.has(item.id));
      ids.add(item.id);
    }
  }

  const settings = data.settings;
  if (settings !== undefined) {
    check(settings && typeof settings === 'object' && !Array.isArray(settings));
    if (settings.primaryCurrency !== undefined) check(currencies.has(settings.primaryCurrency));
    if (settings.theme !== undefined) check(['light', 'dark'].includes(settings.theme));
    if (settings.periodMode !== undefined) check(['calendar', 'last'].includes(settings.periodMode));
    if (settings.isProUnlocked !== undefined) check(typeof settings.isProUnlocked === 'boolean');
    if (settings.hidePercentages !== undefined) check(typeof settings.hidePercentages === 'boolean');
    const rates = settings.exchangeRatesToPrimary;
    if (rates !== undefined) {
      check(rates && typeof rates === 'object' && !Array.isArray(rates));
      for (const [code, value] of Object.entries(rates)) check(currencies.has(code) && decimal(value, true));
    }
  }

  const accounts = new Set(existingAccounts.map(a => a.id));
  for (const a of data.accounts) {
    check(text(a.name) && currencies.has(a.currency) && ['liquid', 'nonLiquid', 'liability'].includes(a.group));
    check(text(a.categoryId) && text(a.icon) && text(a.iconColor) && date(a.balanceDate));
    check(typeof a.isArchived === 'boolean' && typeof a.countInTotals === 'boolean' && Number.isFinite(a.sortOrder));
    if (a.tickerSymbol !== undefined) check(typeof a.tickerSymbol === 'string');
    for (const value of [a.purchasePrice, a.latestMarketPrice, a.quantity]) {
      if (value !== undefined) check(decimal(value));
    }
    accounts.add(a.id);
  }
  for (const tx of data.transactions ?? []) {
    check(accounts.has(tx.accountId) && currencies.has(tx.currency) && date(tx.dateTime));
    check(['increase', 'decrease', 'startingValue', 'adjustment', 'transfer'].includes(tx.kind));
    check(typeof tx.note === 'string' && typeof tx.countInBudget === 'boolean');
    check(decimal(tx.amount) && decimal(tx.accountAmount) && decimal(tx.primaryAmount) && decimal(tx.exchangeRateSnapshot, true));
    if (tx.kind === 'increase' || tx.kind === 'decrease' || tx.kind === 'transfer') {
      check(new Decimal(tx.amount).gte(0) && new Decimal(tx.primaryAmount).gte(0));
      if (tx.kind !== 'transfer') check(new Decimal(tx.accountAmount).gte(0));
    }
    for (const value of [tx.unitPrice, tx.quantity, tx.percentChange]) {
      if (value !== undefined) check(decimal(value));
    }
    // 舊版負債轉帳的帳戶金額可能為正，也可能有使用者刻意保留的單邊紀錄。
    if (tx.kind === 'transfer') {
      check((tx.transferRole === 'incoming' || tx.transferRole === 'outgoing') && text(tx.transferPairId));
    }
  }
  for (const c of data.categories ?? []) check(text(c.name) && ['account', 'transaction'].includes(c.scope));
  for (const m of data.merchants ?? []) check(text(m.name));
  for (const b of data.budgets ?? []) check(text(b.name) && decimal(b.limitAmount) && currencies.has(b.currency));
  for (const g of data.goals ?? []) check(text(g.name) && decimal(g.targetAmount) && date(g.startDate));
  for (const r of data.recurrings ?? []) check(text(r.accountId) && decimal(r.amount) && date(r.startDate));
}
