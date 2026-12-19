import Decimal from 'decimal.js';
import { getExchangeRate, matchesAmountPrefix } from './financeEngine';
import type { Account, AccountGroup, LedgerStoreData, Transaction } from '../models/types';

export interface ListFilters {
  accountId?: string;
  accountGroup?: AccountGroup;
  kind?: string;
  categoryId?: string;
  merchantId?: string;
  start?: Date;
  end?: Date;
  ids?: string[];
  query?: string;
}

export interface ListRow {
  tx: Transaction;
  account?: Account;
  category?: string;
  title: string;
  detail: string;
  kindLabel: string;
  flowAmount?: Decimal;
}

export interface TransactionDay {
  date: Date;
  rows: ListRow[];
  income: Decimal;
  expense: Decimal;
  net: Decimal;
}

function describe(tx: Transaction, account?: Account) {
  switch (tx.kind) {
    case 'increase': return account?.group === 'liability' ? '新增債務' : '收入';
    case 'decrease': return account?.group === 'liability' ? '還款' : '支出';
    case 'transfer': return tx.transferRole === 'incoming' ? '轉入' : '轉出';
    case 'startingValue': return '起始餘額';
    case 'adjustment': return '估值調整';
  }
}

export function transactionList(data: LedgerStoreData, filters: ListFilters, masked: boolean) {
  const accounts = new Map(data.accounts.map(a => [a.id, a]));
  const categories = new Map(data.categories.map(c => [c.id, c]));
  const merchants = new Map(data.merchants.map(m => [m.id, m.name]));
  const { primaryCurrency, exchangeRatesToPrimary } = data.settings;
  const query = filters.query?.trim().normalize('NFKC').toLowerCase();
  const days = new Map<number, TransactionDay>();
  let income = new Decimal(0);
  let expense = new Decimal(0);
  let count = 0;

  const ids = filters.ids && new Set(filters.ids);
  const transactions = data.transactions.filter(tx => {
    if (ids && !ids.has(tx.id)) return false;
    const time = Date.parse(tx.dateTime);
    if (filters.start && time < filters.start.getTime()) return false;
    if (filters.end && time > filters.end.getTime()) return false;
    return (!filters.accountId || tx.accountId === filters.accountId) &&
      (!filters.accountGroup || accounts.get(tx.accountId)?.group === filters.accountGroup) &&
      (!filters.merchantId || tx.merchantId === filters.merchantId) &&
      (!filters.kind || tx.kind === filters.kind) &&
      (!filters.categoryId || tx.categoryId === filters.categoryId || tx.subcategoryId === filters.categoryId ||
        (!!tx.categoryId && categories.get(tx.categoryId)?.parentId === filters.categoryId));
  }).sort((a, b) => Date.parse(b.dateTime) - Date.parse(a.dateTime));

  for (const tx of transactions) {
    const account = accounts.get(tx.accountId);
    const category = tx.categoryId ? categories.get(tx.categoryId)?.name : undefined;
    const subcategory = tx.subcategoryId ? categories.get(tx.subcategoryId)?.name : undefined;
    const merchant = tx.merchantId ? merchants.get(tx.merchantId) : undefined;
    const kindLabel = describe(tx, account);
    if (query && ![merchant, tx.note, tx.placeName, category, subcategory, account?.name, kindLabel].some(
      text => text?.normalize('NFKC').toLowerCase().includes(query)
    ) && (masked || !matchesAmountPrefix(tx.amount, query))) continue;

    const date = new Date(tx.dateTime);
    const key = date.setHours(0, 0, 0, 0);
    let day = days.get(key);
    if (!day) {
      day = { date, rows: [], net: new Decimal(0), income: new Decimal(0), expense: new Decimal(0) };
      days.set(key, day);
    }

    // 只彙總實際收支。交易以原幣顯示，摘要依目前選定的主幣別換算。
    const isFlow = tx.kind === 'increase' || tx.kind === 'decrease';
    const amount = isFlow ? getExchangeRate(tx.currency, primaryCurrency, exchangeRatesToPrimary).times(tx.amount) : undefined;
    if (amount) {
      if (tx.kind === 'increase') {
        income = income.plus(amount);
        day.income = day.income.plus(amount);
        day.net = day.net.plus(amount);
      } else {
        expense = expense.plus(amount);
        day.expense = day.expense.plus(amount);
        day.net = day.net.minus(amount);
      }
    }

    const name = subcategory || category;
    const title = isFlow ? merchant || name || tx.note || kindLabel : kindLabel;
    const detail = [
      account?.name,
      isFlow && account?.group === 'liability' && title !== kindLabel && kindLabel,
      merchant && name,
      tx.placeName,
      tx.note !== title && tx.note,
    ].filter(Boolean).join(' · ');
    day.rows.push({ tx, account, category: name, title, detail, kindLabel, flowAmount: amount });
    count++;
  }

  return { days: Array.from(days.values()), count, income, expense, net: income.minus(expense) };
}
