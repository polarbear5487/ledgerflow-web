import Decimal from 'decimal.js';
import type { Category, CategoryScope, LedgerStoreData, Transaction } from '../models/types';
import { getExchangeRate } from './financeEngine';

export type ManagementPatch = Partial<Pick<LedgerStoreData,
  'categories' | 'accounts' | 'transactions' | 'merchants' | 'budgets' | 'recurrings'>>;

const labelKey = (value: string) => value.trim().normalize('NFKC').toLowerCase();

export function saveCategory(categories: Category[], scope: CategoryScope, name: string, parentId?: string, id?: string) {
  const existing = categories.find(c => id && c.id === id && c.scope === scope);
  if (!name.trim()) throw new Error('請輸入分類名稱');
  if (id && !existing) throw new Error('找不到原分類');
  if (categories.some(c => c.scope === scope && c.id !== id && labelKey(c.name) === labelKey(name))) {
    throw new Error('這個分類名稱已使用');
  }
  if (parentId && (!categories.some(c => c.scope === scope && c.id === parentId && !c.parentId) ||
      parentId === id || (id && categories.some(c => c.parentId === id)))) {
    throw new Error('有子分類的分類不能移到其他分類之下');
  }
  const now = new Date().toISOString();
  const item: Category = {
    id: existing?.id ?? crypto.randomUUID(), parentId, scope, name: name.trim(),
    sortOrder: existing?.sortOrder ?? categories.length, createdAt: existing?.createdAt ?? now, updatedAt: now,
  };
  const next = existing ? categories.map(c => c.id === id ? item : c) : [...categories, item];
  return groupCategories(next);
}

function groupCategories(items: Category[]) {
  const children = new Map<string, Category[]>();
  for (const c of items) {
    if (!c.parentId) continue;
    if (!children.has(c.parentId)) children.set(c.parentId, []);
    children.get(c.parentId)!.push(c);
  }
  const roots = items.filter(c => !c.parentId || !items.some(p => p.id === c.parentId && !p.parentId));
  return roots.flatMap(c => [c, ...(c.parentId ? [] : children.get(c.id) ?? [])])
    .map((c, sortOrder) => ({ ...c, sortOrder }));
}

export function moveCategory(categories: Category[], id: string, toId: string) {
  const from = categories.findIndex(c => c.id === id);
  const to = categories.findIndex(c => c.id === toId);
  if (from < 0 || to < 0 || from === to || categories[from].scope !== categories[to].scope ||
      categories[from].parentId !== categories[to].parentId) return categories;
  const result = [...categories];
  const [source] = result.splice(from, 1);
  result.splice(to, 0, source);
  return groupCategories(result);
}

/** 子分類升為主分類，已有交易保留。預算移除最後一個篩選條件時先暫停，以免不小心擴大範圍。 */
export function removeCategory(data: LedgerStoreData, id: string, target?: string): ManagementPatch {
  const original = data.categories.find(c => c.id === id);
  if (!original || (target && (target === id || !data.categories.some(c => c.id === target && c.scope === original.scope)))) {
    throw new Error('請選擇有效的替代分類');
  }
  const now = new Date().toISOString();
  const categories = groupCategories(data.categories.filter(c => c.id !== id)
    .map(c => c.parentId === id ? { ...c, parentId: undefined, updatedAt: now } : c));
  if (original.scope === 'account') {
    if (!categories.some(c => c.scope === 'account')) throw new Error('請保留至少一個帳戶分類');
    if (!target && (data.accounts.some(a => a.categoryId === id) || data.budgets.some(b => b.scopeAccountCategoryId === id))) {
      throw new Error('請選擇移入的帳戶分類');
    }
    return {
      categories,
      accounts: data.accounts.map(a => a.categoryId === id && target ? { ...a, categoryId: target, updatedAt: now } : a),
      budgets: data.budgets.map(b => b.scopeAccountCategoryId === id ? { ...b, scopeAccountCategoryId: target, updatedAt: now } : b),
    };
  }
  const replace = (ids: string[]) => [...new Set(ids.flatMap(key => key === id ? target ? [target] : [] : [key]))];
  return {
    categories,
    transactions: data.transactions.map(t => {
      if (t.categoryId !== id && t.subcategoryId !== id) return t;
      const categoryId = t.subcategoryId && t.subcategoryId !== id ? t.subcategoryId : target;
      return { ...t, categoryId, subcategoryId: undefined, updatedAt: now };
    }),
    merchants: data.merchants.map(m => m.defaultCategoryId === id ? { ...m, defaultCategoryId: target, updatedAt: now } : m),
    recurrings: data.recurrings.map(r => r.categoryId === id ? { ...r, categoryId: target, updatedAt: now } : r),
    budgets: data.budgets.map(b => {
      if (!b.filterCategoryIds.includes(id) && !b.excludeCategoryIds.includes(id)) return b;
      const filterCategoryIds = replace(b.filterCategoryIds);
      const excludeCategoryIds = replace(b.excludeCategoryIds);
      const paused = (!target && (b.excludeCategoryIds.includes(id) || !filterCategoryIds.length)) ||
        filterCategoryIds.some(key => excludeCategoryIds.includes(key));
      return { ...b, filterCategoryIds, excludeCategoryIds, isPaused: paused || b.isPaused, updatedAt: now };
    }),
  };
}

export function changeMerchant(data: LedgerStoreData, id: string, name: string, categoryId?: string): ManagementPatch {
  const source = data.merchants.find(m => m.id === id);
  if (!source || !name.trim()) throw new Error('請輸入商家名稱');
  if (data.merchants.some(m => m.id !== id && labelKey(m.name) === labelKey(name))) throw new Error('這個商家名稱已使用');
  if (categoryId && !data.categories.some(c => c.id === categoryId && c.scope === 'transaction')) {
    throw new Error('找不到這個交易分類');
  }
  const now = new Date().toISOString();
  const merchants = data.merchants.map(m => m.id === id
    ? { ...m, name: name.trim(), defaultCategoryId: categoryId, updatedAt: now } : m);
  if (source.defaultCategoryId === categoryId) return { merchants };
  return {
    merchants,
    transactions: data.transactions.map(t => t.merchantId === id
      ? { ...t, categoryId, subcategoryId: undefined, updatedAt: now } : t),
  };
}

export function merchantSummary(data: LedgerStoreData, sort: 'name' | 'recent' | 'expense') {
  const { primaryCurrency, exchangeRatesToPrimary } = data.settings;
  const merchants = new Map(data.merchants.map(m => [m.id, { ...m, count: 0, last: 0, spent: new Decimal(0) }]));
  for (const t of data.transactions) {
    const m = t.merchantId && merchants.get(t.merchantId);
    if (!m) continue;
    m.count++;
    m.last = Math.max(m.last, Date.parse(t.dateTime));
    if (t.kind === 'decrease') m.spent = m.spent.plus(getExchangeRate(t.currency, primaryCurrency, exchangeRatesToPrimary).times(t.amount));
  }
  return [...merchants.values()].sort((a, b) =>
    (sort === 'recent' ? b.last - a.last : sort === 'expense' ? b.spent.cmp(a.spent) : 0) || a.name.localeCompare(b.name, 'zh-TW'));
}

export function tipTotal(bill: Decimal, percent: Decimal, people: number) {
  if (!bill.isFinite() || !percent.isFinite() || bill.isNegative() || percent.isNegative() ||
      !Number.isSafeInteger(people) || people < 1) throw new Error('請輸入有效金額、比例與人數');
  const tip = bill.times(percent).div(100);
  const total = bill.plus(tip);
  return { tip, total, each: total.div(people) };
}

export function interestTotal(principal: Decimal, annualRate: Decimal, years: number, frequency: number) {
  if (!principal.isFinite() || !annualRate.isFinite() || principal.isNegative() || annualRate.isNegative() ||
      !Number.isInteger(years) || years <= 0 || years > 100 || ![0, 1, 4, 12].includes(frequency)) {
    throw new Error('請輸入有效本金、年利率與 1 到 100 年的整數年期');
  }
  const rate = annualRate.div(100);
  const growth = frequency ? rate.div(frequency).plus(1).pow(years * frequency) : rate.times(years).plus(1);
  const total = principal.times(growth);
  return { interest: total.minus(principal), total };
}

function mapLink(tx: Transaction) {
  if (!tx.latitude || !tx.longitude || Math.abs(Number(tx.latitude)) > 90 || Math.abs(Number(tx.longitude)) > 180 ||
      !Number.isFinite(Number(tx.latitude)) || !Number.isFinite(Number(tx.longitude))) return '';
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(tx.latitude + ',' + tx.longitude);
}

export function transactionCsv(data: LedgerStoreData, now = new Date(), locale?: string) {
  const decimalComma = new Intl.NumberFormat(locale).formatToParts(1.5).some(p => p.type === 'decimal' && p.value === ',');
  const delimiter = decimalComma ? ';' : ',';
  const number = (n?: string) => n ? new Decimal(n).toFixed().replace('.', decimalComma ? ',' : '.') : '';
  // 用單引號讓試算表把可能的公式視為文字。純數字欄位由 Decimal 產生，不會多加前綴。
  const text = (s = '') => /^[\s\u0000-\u001f]*[=+@\-＝＋＠－]/u.test(s) ? "'" + s : s;
  const row = (cells: string[]) => cells.map(cell => cell.includes(delimiter) || /["\n\r]/.test(cell) ? '"' + cell.replace(/"/g, '""') + '"' : cell).join(delimiter);
  const rows = [row(['日期', '時間', '商家', '金額', '幣別', '分類', '帳戶', '備註', '地點', '地圖連結', 'Ticker 代號', '數量', '價格', '是否計入預算'])];
  const merchants = new Map(data.merchants.map(m => [m.id, m.name]));
  const accounts = new Map(data.accounts.map(a => [a.id, a]));
  const categories = new Map(data.categories.map(c => [c.id, c]));
  const end = new Date(now).setHours(23, 59, 59, 999);
  const pad = (v: number) => String(v).padStart(2, '0');
  const sorted = data.transactions.filter(t => Date.parse(t.dateTime) <= end).sort((a, b) => Date.parse(a.dateTime) - Date.parse(b.dateTime));
  for (const tx of sorted) {
    const date = new Date(tx.dateTime);
    const account = accounts.get(tx.accountId);
    const category = categories.get(tx.subcategoryId ?? tx.categoryId ?? '');
    const parent = category?.parentId && categories.get(category.parentId);
    const label = tx.kind === 'transfer' ? tx.transferRole === 'outgoing' ? '轉出' : '轉入'
      : tx.kind === 'startingValue' ? '起始餘額' : tx.kind === 'adjustment' ? '估值調整'
      : parent ? parent.name + ' / ' + category?.name : category?.name;
    const negative = tx.kind === 'decrease' || (tx.kind === 'transfer' && tx.transferRole === 'outgoing');
    rows.push(row([
      [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-'),
      [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':'),
      text(merchants.get(tx.merchantId ?? '')), number(negative ? new Decimal(tx.amount).negated().toString() : tx.amount),
      text(tx.currency), text(label), text(account?.name), text(tx.note), text(tx.placeName), mapLink(tx),
      text(account?.tickerSymbol), number(tx.quantity), number(tx.unitPrice), tx.countInBudget ? '是' : '否',
    ]));
  }
  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}
