import Decimal from 'decimal.js';
import type { Account, Transaction } from '../models/types';
import {
  accountBalance,
  convertAmount,
  createTransferPair,
  evaluateExpression,
  findPairedTransaction,
  isTickerAccount,
} from './financeEngine';

export interface TransactionDraft {
  account: Account;
  kind: Transaction['kind'];
  destination?: Account;
  currency: string;
  expression: string;
  percentMode: boolean;
  unitPrice: string;
  categoryId?: string;
  merchantId?: string;
  note: string;
  dateTime: string;
  countInBudget: boolean;
}

interface DraftContext {
  transactions: Transaction[];
  primaryCurrency: string;
  ratesToPrimary: Record<string, string>;
  editing?: Transaction;
}

function moneyFields(amount: Decimal, draft: TransactionDraft, ctx: DraftContext) {
  const primaryRate = convertAmount(new Decimal(1), draft.currency, ctx.primaryCurrency, ctx);
  return {
    amount: amount.toString(),
    currency: draft.currency,
    accountAmount: convertAmount(amount, draft.currency, draft.account.currency, ctx).toString(),
    primaryAmount: convertAmount(amount, draft.currency, ctx.primaryCurrency, ctx).toString(),
    exchangeRateSnapshot: primaryRate.toString(),
  };
}

function buildTransfer(draft: TransactionDraft, ctx: DraftContext, amount: Decimal): Transaction[] {
  const { account, destination, dateTime } = draft;
  const { editing, transactions, primaryCurrency, ratesToPrimary } = ctx;
  const note = draft.note.trim();
  const updatedAt = new Date().toISOString();
  const paired = editing && findPairedTransaction(editing, transactions);

  // 使用者可能曾選擇「僅刪除此筆」。保留剩下的轉帳方向，不重新建立另一筆。
  if (editing && !paired) {
    if (destination || editing.accountId !== account.id || draft.currency !== editing.currency) {
      throw new Error('單邊轉帳不可更換帳戶或幣別');
    }
    const tx = { ...editing, note, dateTime, updatedAt, countInBudget: false };
    if (!amount.eq(editing.amount)) {
      if (isTickerAccount(account)) throw new Error('投資標的帳戶無法直接轉帳');
      Object.assign(tx, moneyFields(amount, draft, ctx));
      if (new Decimal(editing.accountAmount).lt(0)) {
        tx.accountAmount = new Decimal(tx.accountAmount).negated().toString();
      }
    }
    return [tx];
  }

  if (!destination) throw new Error('請選擇轉入帳戶');
  if (account.id === destination.id) throw new Error('轉出與轉入帳戶不可相同');
  if (draft.currency !== account.currency) throw new Error('轉帳請使用轉出帳戶幣別');
  const outgoing = editing?.transferRole === 'outgoing' ? editing : paired;
  const incoming = editing?.transferRole === 'incoming' ? editing : paired;
  if (outgoing && incoming) {
    if (outgoing.transferRole !== 'outgoing' || incoming.transferRole !== 'incoming') {
      throw new Error('轉帳配對方向錯誤');
    }
    if (outgoing.accountId === account.id && incoming.accountId === destination.id &&
        outgoing.currency === draft.currency && amount.eq(outgoing.amount)) {
      return [outgoing, incoming].map((tx) => ({ ...tx, note, dateTime, updatedAt, countInBudget: false }));
    }
  }
  const pair = createTransferPair({
    source: account,
    destination,
    sourceAmount: amount,
    destinationAmount: convertAmount(amount, account.currency, destination.currency, ctx),
    primaryCurrency,
    ratesToPrimary,
    note,
    dateTime,
  });
  if (!outgoing || !incoming) return pair;

  return [outgoing, incoming].map((original, i) => ({
    ...original,
    ...pair[i],
    id: original.id,
    transferPairId: original.transferPairId,
    createdAt: original.createdAt,
  }));
}

// 預覽與儲存採用相同的金額。舊版百分比交易可能曾以非帳戶幣別入帳。
export function resolveFlowAmounts(draft: TransactionDraft, ctx: DraftContext, value: Decimal) {
  const { account, currency, percentMode } = draft;
  const { editing } = ctx;
  if (editing && editing.accountId === account.id &&
    (percentMode
      ? editing.percentChange !== undefined && value.eq(editing.percentChange)
      : currency === editing.currency && editing.percentChange === undefined && value.eq(editing.amount))) {
    return editing;
  }
  if (!percentMode) return moneyFields(value, draft, ctx);
  const others = ctx.transactions.filter((tx) => tx.id !== editing?.id);
  const amount = accountBalance(account, others).abs().times(value).div(100);
  if (amount.isZero()) throw new Error('帳戶餘額為零，請直接輸入金額');
  return moneyFields(amount, draft, ctx);
}

export function buildTransactions(draft: TransactionDraft, ctx: DraftContext): Transaction[] {
  const { account, kind, currency, percentMode, dateTime } = draft;
  const { editing } = ctx;
  const isFlow = kind === 'increase' || kind === 'decrease';
  if (editing && editing.kind !== kind &&
      !(isFlow && (editing.kind === 'increase' || editing.kind === 'decrease'))) {
    throw new Error('此交易無法變更類型');
  }
  if (editing && (kind === 'startingValue' || kind === 'adjustment') && editing.accountId !== account.id) {
    throw new Error('起始值或估值調整不可移至其他帳戶');
  }
  if (!Number.isFinite(Date.parse(dateTime))) throw new Error('請選擇有效的交易日期');
  if (percentMode && (!isFlow || currency !== account.currency)) {
    throw new Error('百分比限用於帳戶原幣的收入或支出');
  }
  const value = evaluateExpression(draft.expression);
  if (!value.isFinite() || ((isFlow || kind === 'transfer') && value.lte(0))) {
    throw new Error('請輸入大於 0 的金額');
  }
  if (kind === 'transfer') return buildTransfer(draft, ctx, value);

  const now = new Date().toISOString();
  const amounts = resolveFlowAmounts(draft, ctx, value);

  let unitPrice: string | undefined;
  let quantity: string | undefined;
  if (isTickerAccount(account)) {
    const raw = draft.unitPrice.trim();
    if (amounts === editing && raw === (editing.unitPrice ?? '')) {
      unitPrice = editing.unitPrice;
      quantity = editing.quantity;
    } else {
      if (!raw) throw new Error('請輸入成交單價');
      const price = evaluateExpression(raw);
      if (!price.isFinite() || price.lte(0)) throw new Error('成交單價必須大於 0');
      unitPrice = price.toString();
      quantity = new Decimal(amounts.accountAmount).div(price).toString();
    }
  }

  return [{
    ...editing,
    ...amounts,
    id: editing?.id ?? crypto.randomUUID(),
    accountId: account.id,
    kind,
    percentChange: percentMode ? value.toString() : undefined,
    unitPrice,
    quantity,
    categoryId: draft.categoryId,
    subcategoryId: editing?.categoryId === draft.categoryId ? editing?.subcategoryId : undefined,
    merchantId: draft.merchantId,
    note: draft.note.trim(),
    dateTime,
    countInBudget: isFlow && draft.countInBudget,
    createdAt: editing?.createdAt ?? now,
    updatedAt: now,
  }];
}
