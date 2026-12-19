import Decimal from 'decimal.js';
import type { Budget, LedgerStoreData } from '../models/types';
import { evaluateBudget } from './financeEngine';
import { monthRange } from './periods';
import { upcomingTransactions } from './recurring';

const dayIndex = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;

export function followsDefaultDay(budget: Budget) {
  // 舊帳本若已指定非一號的重置日，保留原來的規則。
  return budget.followMonthStart ?? (budget.resetDay === 1);
}

export function budgetRange(budget: Budget, now: Date, monthStartDay = 1) {
  const { resetPeriod, resetDay } = budget;
  if (resetPeriod === 'custom' && budget.startDate && budget.endDate) {
    const start = new Date(budget.startDate.slice(0, 10) + 'T00:00:00');
    const end = new Date(budget.endDate.slice(0, 10) + 'T23:59:59.999');
    if (start <= end) return { start, end };
  }
  if (resetPeriod === 'weekly') {
    const delta = (now.getDay() + 7 - resetDay) % 7;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - delta);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7, 0, 0, 0, -1);
    return { start, end };
  }
  if (resetPeriod === 'yearly') {
    const month = Number(budget.startDate?.slice(5, 7) || 1) - 1;
    const anchor = (year: number) =>
      new Date(year, month, Math.min(resetDay, new Date(year, month + 1, 0).getDate()));
    const year = now.getFullYear();
    const from = now < anchor(year) ? year - 1 : year;
    return { start: anchor(from), end: new Date(anchor(from + 1).getTime() - 1) };
  }
  return monthRange(now, followsDefaultDay(budget) ? monthStartDay : resetDay);
}

export function budgetSummary(data: LedgerStoreData, budget: Budget, now = new Date()) {
  const { start, end } = budgetRange(budget, now, data.settings.monthStartDay);
  const phase = budget.isPaused ? 'paused' : now < start ? 'before' : now > end ? 'after' : 'active';
  const accounts = Object.fromEntries(data.accounts.map(a => [a.id, a]));
  const rates = data.settings.exchangeRatesToPrimary;
  // 舊交易與商家批次改類可能只保存子分類 ID，納入或排除父分類時一併處理。
  const expand = (ids: string[]) => ids.length
    ? [...ids, ...data.categories.filter(c => c.parentId && ids.includes(c.parentId)).map(c => c.id)]
    : ids;
  const filters = { ...budget, filterCategoryIds: expand(budget.filterCategoryIds),
    excludeCategoryIds: expand(budget.excludeCategoryIds) };
  // 預覽也要套用同一套帳戶、類別、商家、封存與計入預算規則。
  const preview = budget.includeUpcoming && !budget.isPaused && now < end && data.recurrings.length
    ? upcomingTransactions(data, end, now) : [];
  const upcomingAmount = preview.length
    ? evaluateBudget(filters, preview, accounts, rates, start, end, now).used : new Decimal(0);
  const status = evaluateBudget(filters, data.transactions, accounts, rates, start, end, now, upcomingAmount);
  const { used, remaining } = status;
  const limit = new Decimal(budget.limitAmount);
  // 依當地日曆計算，起迄日皆計入，跨夏令時間仍以完整日數計。
  const today = dayIndex(now);
  const daysElapsed = Math.max(0, Math.min(dayIndex(end), today) - dayIndex(start) + 1);
  const daysRemaining = Math.max(0, dayIndex(end) - Math.max(dayIndex(start), today) + 1);
  const dailyAverage = used.minus(upcomingAmount).div(Math.max(daysElapsed, 1));
  const dailyAvailable = daysRemaining ? Decimal.max(0, remaining).div(daysRemaining) : new Decimal(0);
  const projected = used.plus(dailyAverage.times(Math.max(0, daysRemaining - 1)));
  const percent = limit.gt(0) ? Decimal.min(100, used.times(100).div(limit)) : new Decimal(0);

  return {
    start, end, phase, used, remaining, upcomingAmount, daysElapsed, daysRemaining,
    dailyAverage, dailyAvailable, projected, percent, projectedOverspend: projected.gt(limit),
    triggeredThresholds: phase === 'active' ? status.triggeredThresholds : [],
  };
}
