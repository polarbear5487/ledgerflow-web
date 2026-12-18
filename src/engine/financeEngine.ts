import Decimal from 'decimal.js';
import type { Account, Budget, Transaction } from '../models/types';

// MARK: - 1. Decimal 四則運算解析器（Shunting-Yard，先乘除後加減）

type Token =
  | { type: 'num'; value: Decimal }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' };

export function evaluateExpression(raw: string): Decimal {
  const cleaned = raw
    .replace(/,/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  if (!cleaned) {
    throw new Error('算式不可為空');
  }

  const tokens: Token[] = [];
  let i = 0;

  while (i < cleaned.length) {
    const ch = cleaned[i];
    const prev = tokens[tokens.length - 1];
    const isUnaryMinus = ch === '-' && (!prev || prev.type === 'op' || prev.type === 'lparen');

    if (/[0-9.]/.test(ch) || isUnaryMinus) {
      let numStr = '';
      if (isUnaryMinus) {
        numStr += '-';
        i += 1;
      }
      let dotCount = 0;
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        if (cleaned[i] === '.') dotCount += 1;
        if (dotCount > 1) throw new Error('無效的小數點');
        numStr += cleaned[i];
        i += 1;
      }
      if (!numStr || numStr === '-' || numStr === '.' || numStr === '-.') {
        throw new Error('無效數字');
      }
      tokens.push({ type: 'num', value: new Decimal(numStr) });
    } else if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
    } else if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
    } else if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
    } else {
      throw new Error(`不支援的字元: ${ch}`);
    }
  }

  const prec = (op: '+' | '-' | '*' | '/') => (op === '*' || op === '/' ? 2 : 1);
  const output: Token[] = [];
  const stack: Token[] = [];

  for (const token of tokens) {
    if (token.type === 'num') {
      output.push(token);
    } else if (token.type === 'op') {
      while (stack.length > 0) {
        const top = stack[stack.length - 1];
        if (top.type === 'op' && prec(top.value) >= prec(token.value)) {
          output.push(stack.pop()!);
        } else {
          break;
        }
      }
      stack.push(token);
    } else if (token.type === 'lparen') {
      stack.push(token);
    } else if (token.type === 'rparen') {
      let matched = false;
      while (stack.length > 0) {
        const top = stack.pop()!;
        if (top.type === 'lparen') {
          matched = true;
          break;
        }
        output.push(top);
      }
      if (!matched) throw new Error('括號未閉合');
    }
  }

  while (stack.length > 0) {
    const top = stack.pop()!;
    if (top.type === 'lparen') throw new Error('括號未閉合');
    output.push(top);
  }

  const evalStack: Decimal[] = [];
  for (const token of output) {
    if (token.type === 'num') {
      evalStack.push(token.value);
    } else if (token.type === 'op') {
      if (evalStack.length < 2) throw new Error('算式不完整');
      const rhs = evalStack.pop()!;
      const lhs = evalStack.pop()!;
      if (token.value === '+') evalStack.push(lhs.plus(rhs));
      else if (token.value === '-') evalStack.push(lhs.minus(rhs));
      else if (token.value === '*') evalStack.push(lhs.times(rhs));
      else if (token.value === '/') {
        if (rhs.isZero()) throw new Error('不可除以零');
        evalStack.push(lhs.div(rhs));
      }
    }
  }

  if (evalStack.length !== 1) throw new Error('算式格式錯誤');
  return evalStack[0];
}

// MARK: - 2. 匯率與金額格式化

export function getExchangeRate(
  from: string,
  to: string,
  ratesToPrimary: Record<string, string>
): Decimal {
  const src = from.toUpperCase();
  const dst = to.toUpperCase();
  if (src === dst) return new Decimal(1);
  const srcToPrimary = new Decimal(ratesToPrimary[src] ?? '1');
  const dstToPrimary = new Decimal(ratesToPrimary[dst] ?? '1');
  if (dstToPrimary.isZero()) return new Decimal(1);
  return srcToPrimary.div(dstToPrimary);
}

interface ExchangeContext {
  primaryCurrency: string;
  ratesToPrimary: Record<string, string>;
}

function baseRate(currency: string, ctx: ExchangeContext): Decimal {
  const value = ctx.ratesToPrimary[currency];
  if (value === undefined && currency === ctx.primaryCurrency) return new Decimal(1);
  if (value && /^\d*\.?\d+([eE][+-]?\d+)?$/.test(value)) {
    const rate = new Decimal(value);
    if (rate.isFinite() && rate.gt(0)) return rate;
  }
  throw new Error('找不到有效的 ' + currency + ' 匯率');
}

export function convertAmount(amount: Decimal, from: string, to: string, ctx: ExchangeContext): Decimal {
  // 先乘後除，避免 300 × (1 ÷ 30) 因循環小數而少算。
  if (from === to) return amount;
  return amount.times(baseRate(from, ctx)).div(baseRate(to, ctx));
}

export function formatMoney(value: Decimal | string, currency: string, masked = false): string {
  if (masked) return '••••••';
  const dec = value instanceof Decimal ? value : new Decimal(value || '0');
  const fractionDigits = currency === 'TWD' || currency === 'JPY' ? 0 : 2;
  const rounded = dec.toDecimalPlaces(fractionDigits);
  const sign = rounded.lt(0) ? '-' : '';
  const [integer, fraction] = rounded.abs().toFixed(fractionDigits).split('.');
  try {
    // 用整數進行分組，避免 Number 轉型捨去大額交易的個位數或小數。
    const units = BigInt(integer);
    if (currency === 'TWD') return sign + 'NT$' + units.toLocaleString('zh-TW');
    const formatter = new Intl.NumberFormat('zh-TW', {
      style: 'currency',
      currency,
      maximumFractionDigits: fractionDigits,
      minimumFractionDigits: fractionDigits,
    });
    return sign + formatter.formatToParts(units)
      .map((part) => part.type === 'fraction' ? fraction : part.value)
      .join('');
  } catch {
    return `${currency} ${dec.toFixed(fractionDigits)}`;
  }
}

export function isTickerAccount(account: Account): boolean {
  return Boolean(account.tickerSymbol && account.tickerSymbol.trim().length > 0);
}

// MARK: - 3. 帳戶餘額、Ticker 損益與淨資產彙總

export function tickerQuantity(account: Account, transactions: Transaction[]): Decimal {
  let hasQuantityHistory = false;
  const derived = transactions.reduce((qty, tx) => {
    let txQty = new Decimal(0);
    if (tx.quantity) {
      txQty = new Decimal(tx.quantity);
    } else if (tx.unitPrice && new Decimal(tx.unitPrice).gt(0)) {
      txQty = new Decimal(tx.accountAmount).div(new Decimal(tx.unitPrice));
    } else {
      return qty;
    }
    hasQuantityHistory = true;

    if (tx.kind === 'startingValue' || tx.kind === 'increase' || tx.kind === 'adjustment') {
      return qty.plus(txQty);
    }
    if (tx.kind === 'decrease') {
      return qty.minus(txQty);
    }
    if (tx.kind === 'transfer') {
      return tx.transferRole === 'incoming' ? qty.plus(txQty) : qty.minus(txQty);
    }
    return qty;
  }, new Decimal(0));

  // 舊帳戶若只有持股快照才採用它。交易結算為零表示已賣清。
  if (!hasQuantityHistory && account.quantity) {
    return new Decimal(account.quantity);
  }
  return derived;
}

export function accountBalance(account: Account, transactions: Transaction[], asOf?: Date): Decimal {
  const filtered = transactions.filter((tx) => {
    if (tx.accountId !== account.id) return false;
    if (asOf && new Date(tx.dateTime).getTime() > asOf.getTime()) return false;
    return true;
  });

  if (isTickerAccount(account)) {
    if (asOf && !filtered.length && new Date(account.balanceDate) > asOf) return new Decimal(0);
    const qty = tickerQuantity(account, filtered);
    const price = new Decimal(account.latestMarketPrice ?? account.purchasePrice ?? '0');
    return qty.times(price);
  }

  return filtered.reduce((acc, tx) => {
    const amt = new Decimal(tx.accountAmount);
    switch (tx.kind) {
      case 'startingValue':
      case 'increase':
      case 'adjustment':
        return acc.plus(amt);
      case 'decrease':
        return acc.minus(amt);
      case 'transfer':
        return tx.transferRole === 'incoming' ? acc.plus(amt) : acc.minus(amt);
      default:
        return acc;
    }
  }, new Decimal(0));
}

export interface TickerPerformance {
  totalQuantity: Decimal;
  averageBuyPrice: Decimal;
  marketValue: Decimal;
  unrealizedPnL: Decimal;
  returnRatePercent: Decimal;
  isStaleOrOffline: boolean;
}

export function tickerPerformance(
  account: Account,
  transactions: Transaction[],
  now = new Date()
): TickerPerformance | null {
  if (!isTickerAccount(account)) return null;
  const accountTxs = transactions.filter((t) => t.accountId === account.id);

  let totalBuyCost = new Decimal(0);
  let totalBuyQty = new Decimal(0);

  for (const tx of accountTxs) {
    if (tx.kind === 'startingValue' || tx.kind === 'increase') {
      const qty = tx.quantity
        ? new Decimal(tx.quantity)
        : tx.unitPrice && new Decimal(tx.unitPrice).gt(0)
          ? new Decimal(tx.accountAmount).div(new Decimal(tx.unitPrice))
          : new Decimal(0);
      totalBuyCost = totalBuyCost.plus(tx.accountAmount);
      totalBuyQty = totalBuyQty.plus(qty);
    }
  }

  const currentQty = tickerQuantity(account, accountTxs);
  const avgBuy = totalBuyQty.gt(0)
    ? totalBuyCost.div(totalBuyQty)
    : new Decimal(account.purchasePrice ?? '0');
  const marketPrice = new Decimal(account.latestMarketPrice ?? avgBuy.toString());
  const marketValue = currentQty.times(marketPrice);
  const costBasis = currentQty.times(avgBuy);
  const unrealizedPnL = marketValue.minus(costBasis);
  const returnRatePercent = costBasis.gt(0) ? unrealizedPnL.div(costBasis).times(100) : new Decimal(0);

  const isStaleOrOffline = account.marketPriceUpdatedAt
    ? now.getTime() - new Date(account.marketPriceUpdatedAt).getTime() > 5 * 60 * 1000
    : true;

  return {
    totalQuantity: currentQty,
    averageBuyPrice: avgBuy,
    marketValue,
    unrealizedPnL,
    returnRatePercent,
    isStaleOrOffline,
  };
}

export interface NetWorthSummary {
  liquidAssets: Decimal;
  nonLiquidAssets: Decimal;
  liabilities: Decimal;
  totalAssets: Decimal;
  netWorth: Decimal;
}

export function netWorthSummary(
  accounts: Account[],
  transactions: Transaction[],
  primaryCurrency: string,
  ratesToPrimary: Record<string, string>,
  asOf?: Date
): NetWorthSummary {
  let liquid = new Decimal(0);
  let nonLiquid = new Decimal(0);
  let liabilities = new Decimal(0);

  for (const account of accounts) {
    if (account.isArchived && !account.countInTotals) continue;
    const raw = accountBalance(account, transactions, asOf);
    const rate = getExchangeRate(account.currency, primaryCurrency, ratesToPrimary);
    const converted = raw.times(rate);

    if (account.group === 'liquid') liquid = liquid.plus(converted);
    else if (account.group === 'nonLiquid') nonLiquid = nonLiquid.plus(converted);
    else liabilities = liabilities.plus(converted);
  }

  const totalAssets = liquid.plus(nonLiquid);
  return {
    liquidAssets: liquid,
    nonLiquidAssets: nonLiquid,
    liabilities,
    totalAssets,
    netWorth: totalAssets.minus(liabilities),
  };
}

// MARK: - 4. 預算排除規則引擎（第 8 章）

export type BudgetThreshold = '50%' | '25%' | '10%' | '5%' | 'overspent';

export interface BudgetStatus {
  used: Decimal;
  remaining: Decimal;
  daysElapsed: number;
  daysRemaining: number;
  dailyAvailable: Decimal;
  dailyAverage: Decimal;
  projectedOverspend: boolean;
  triggeredThresholds: BudgetThreshold[];
}

export function shouldIncludeInBudget(
  tx: Transaction,
  account: Account,
  budget: Budget,
  periodStart: Date,
  periodEnd: Date
): boolean {
  if (budget.isPaused) return false;
  const txTime = new Date(tx.dateTime).getTime();
  if (txTime < periodStart.getTime() || txTime > periodEnd.getTime()) return false;

  // 規則 1：交易關閉計入預算
  if (!tx.countInBudget) return false;
  // 規則 2：所屬帳戶已封存
  if (account.isArchived) return false;
  // 規則 3：轉帳永不計入預算
  if (tx.kind !== 'decrease' && tx.kind !== 'increase') return false;

  if (budget.direction === 'expenses' && tx.kind !== 'decrease') return false;
  if (budget.direction === 'income' && tx.kind !== 'increase') return false;

  // 規則 4：帳戶範圍與篩選／排除清單
  if (budget.scopeType === 'accountType' && account.group !== budget.scopeAccountGroup) return false;
  if (budget.scopeType === 'accountCategory' && account.categoryId !== budget.scopeAccountCategoryId) return false;
  if (budget.scopeType === 'specificAccount' && account.id !== budget.scopeAccountId) return false;

  if (budget.excludeAccountIds.includes(account.id)) return false;
  if (tx.categoryId && budget.excludeCategoryIds.includes(tx.categoryId)) return false;
  if (tx.subcategoryId && budget.excludeCategoryIds.includes(tx.subcategoryId)) return false;
  if (tx.merchantId && budget.excludeMerchantIds.includes(tx.merchantId)) return false;

  if (budget.filterCategoryIds.length > 0) {
    const hitParent = tx.categoryId ? budget.filterCategoryIds.includes(tx.categoryId) : false;
    const hitSub = tx.subcategoryId ? budget.filterCategoryIds.includes(tx.subcategoryId) : false;
    if (!hitParent && !hitSub) return false;
  }
  if (budget.filterMerchantIds.length > 0) {
    if (!tx.merchantId || !budget.filterMerchantIds.includes(tx.merchantId)) return false;
  }

  return true;
}

export function evaluateBudget(
  budget: Budget,
  transactions: Transaction[],
  accountsById: Record<string, Account>,
  ratesToPrimary: Record<string, string>,
  periodStart: Date,
  periodEnd: Date,
  today = new Date(),
  upcomingAmount = new Decimal(0)
): BudgetStatus {
  let used = new Decimal(0);

  for (const tx of transactions) {
    const acc = accountsById[tx.accountId];
    if (!acc) continue;
    if (shouldIncludeInBudget(tx, acc, budget, periodStart, periodEnd)) {
      const rate = getExchangeRate(tx.currency, budget.currency, ratesToPrimary);
      used = used.plus(new Decimal(tx.amount).times(rate));
    }
  }

  if (budget.includeUpcoming) {
    used = used.plus(upcomingAmount);
  }

  const limit = new Decimal(budget.limitAmount);
  const remaining = limit.minus(used);
  const dayMs = 24 * 60 * 60 * 1000;
  const clampedToday = Math.min(Math.max(today.getTime(), periodStart.getTime()), periodEnd.getTime());
  const daysElapsed = Math.max(1, Math.round((clampedToday - periodStart.getTime()) / dayMs));
  const daysRemaining = Math.max(1, Math.round((periodEnd.getTime() - clampedToday) / dayMs));

  const dailyAvailable = remaining.div(daysRemaining);
  const dailyAverage = used.div(daysElapsed);
  const projectedOverspend = dailyAverage.gt(dailyAvailable) || remaining.lt(0);

  const triggeredThresholds: BudgetThreshold[] = [];
  if (limit.gt(0) && budget.notifyEnabled && !budget.isPaused) {
    const ratio = remaining.div(limit);
    if (ratio.lte('0.50')) triggeredThresholds.push('50%');
    if (ratio.lte('0.25')) triggeredThresholds.push('25%');
    if (ratio.lte('0.10')) triggeredThresholds.push('10%');
    if (ratio.lte('0.05')) triggeredThresholds.push('5%');
    if (remaining.lt(0)) triggeredThresholds.push('overspent');
  }

  return {
    used,
    remaining,
    daysElapsed,
    daysRemaining,
    dailyAvailable,
    dailyAverage,
    projectedOverspend,
    triggeredThresholds,
  };
}

// MARK: - 5. 轉帳配對、防呆與金額前綴搜尋

export function createTransferPair(params: {
  source: Account;
  destination: Account;
  sourceAmount: Decimal;
  destinationAmount: Decimal;
  primaryCurrency: string;
  ratesToPrimary: Record<string, string>;
  dateTime: string;
  note: string;
}): [Transaction, Transaction] {
  const { source, destination, sourceAmount, destinationAmount, primaryCurrency, dateTime, note } = params;
  if (source.id === destination.id) {
    throw new Error('轉出與轉入帳戶不可相同');
  }
  if (isTickerAccount(source) || isTickerAccount(destination)) {
    throw new Error('投資標的帳戶無法直接轉帳，請改用買入或賣出');
  }
  if ([sourceAmount, destinationAmount].some((value) => !value.isFinite() || value.lte(0))) {
    throw new Error('轉帳金額必須大於 0');
  }
  const pairId = crypto.randomUUID();
  const now = new Date().toISOString();
  const srcRate = convertAmount(new Decimal(1), source.currency, primaryCurrency, params);
  const dstRate = convertAmount(new Decimal(1), destination.currency, primaryCurrency, params);

  // 負債轉入為還款、轉出為借款。只在新寫入的 accountAmount 反映，不重算舊帳。
  const outgoing: Transaction = {
    id: crypto.randomUUID(),
    accountId: source.id,
    kind: 'transfer',
    transferRole: 'outgoing',
    amount: sourceAmount.toString(),
    currency: source.currency,
    accountAmount: (source.group === 'liability' ? sourceAmount.negated() : sourceAmount).toString(),
    primaryAmount: convertAmount(sourceAmount, source.currency, primaryCurrency, params).toString(),
    exchangeRateSnapshot: srcRate.toString(),
    note,
    dateTime,
    countInBudget: false,
    transferPairId: pairId,
    createdAt: now,
    updatedAt: now,
  };

  const incoming: Transaction = {
    id: crypto.randomUUID(),
    accountId: destination.id,
    kind: 'transfer',
    transferRole: 'incoming',
    amount: destinationAmount.toString(),
    currency: destination.currency,
    accountAmount: (destination.group === 'liability' ? destinationAmount.negated() : destinationAmount).toString(),
    primaryAmount: convertAmount(destinationAmount, destination.currency, primaryCurrency, params).toString(),
    exchangeRateSnapshot: dstRate.toString(),
    note,
    dateTime,
    countInBudget: false,
    transferPairId: pairId,
    createdAt: now,
    updatedAt: now,
  };

  return [outgoing, incoming];
}

export function findPairedTransaction(target: Transaction, all: Transaction[]): Transaction | undefined {
  if (target.kind !== 'transfer' || !target.transferPairId) return undefined;
  return all.find((t) => t.transferPairId === target.transferPairId && t.id !== target.id);
}

export function matchesAmountPrefix(amount: string | Decimal, query: string): boolean {
  const cleanQuery = query.replace(/,/g, '').trim();
  if (!cleanQuery) return false;
  const dec = amount instanceof Decimal ? amount.abs() : new Decimal(amount).abs();
  return dec.toFixed().startsWith(cleanQuery);
}
