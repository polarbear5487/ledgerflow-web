import Decimal from 'decimal.js';
import type { Goal, LedgerStoreData } from '../models/types';
import { accountBalance, convertAmount, netWorthSummary } from './financeEngine';
import { addDays, dayCount, monthRange } from './periods';

const zero = new Decimal(0);

// A date-only value is a local calendar date. Retain compatibility with older ISO timestamps.
export function goalDate(value: string) {
  const date = new Date(value.length === 10 ? value + 'T00:00:00' : value);
  date.setHours(0, 0, 0, 0);
  return date;
}

function monthIndex(day: Date, monthStartDay: number) {
  const { start } = monthRange(day, monthStartDay);
  return start.getFullYear() * 12 + start.getMonth();
}

function goalValue(data: LedgerStoreData, goal: Goal, at: Date) {
  const { accounts, transactions, settings } = data;
  const currency = goal.currency ?? settings.primaryCurrency;
  const rates = settings.exchangeRatesToPrimary;
  if (goal.trackBasis === 'totalNetWorth') {
    return netWorthSummary(accounts, transactions, currency, rates, at).netWorth;
  }
  const account = accounts.find(item => item.id === goal.accountId);
  if (!account) return undefined;
  return convertAmount(accountBalance(account, transactions, at), account.currency, currency, {
    primaryCurrency: settings.primaryCurrency, ratesToPrimary: rates,
  });
}

export function goalProgress(data: LedgerStoreData, goal: Goal, now = new Date()) {
  const start = goalDate(goal.startDate);
  const target = new Decimal(goal.targetAmount);
  const started = start <= now;
  const current = goalValue(data, goal, now);
  const available = current !== undefined;
  const value = started && available ? current : zero;
  const remaining = Decimal.max(0, target.minus(value));
  const completed = started && available && target.gt(0) && remaining.isZero();
  // Round down so the progress display never says 100% before the target is reached.
  const percent = target.gt(0) ? value.div(target).times(100).clamp(0, 100).floor().toNumber() : 0;
  return { value, remaining, percent, completed, started, available };
}

export function goalDetails(data: LedgerStoreData, goal: Goal, now = new Date()) {
  const progress = goalProgress(data, goal, now);
  const { started, available, completed, remaining, value } = progress;
  const start = goalDate(goal.startDate);
  const deadline = goal.targetDate ? goalDate(goal.targetDate) : undefined;
  const first = started ? now : start;
  const resetDay = data.settings.monthStartDay ?? 1;
  const days = deadline ? Math.max(0, dayCount(first, deadline)) : 0;
  const months = days && deadline ? monthIndex(deadline, resetDay) - monthIndex(first, resetDay) + 1 : 0;
  const digits = ['TWD', 'JPY'].includes(goal.currency ?? data.settings.primaryCurrency) ? 0 : 2;
  const needed = (n: number) => n && available ? remaining.div(n).toDecimalPlaces(digits, Decimal.ROUND_CEIL) : undefined;

  // Sample the closing balance on up to 30 days. Only today's balance is used on the last point.
  const elapsed = started ? dayCount(start, now) - 1 : 0;
  const steps = Math.min(29, elapsed);
  const history: Decimal[] = [];
  if (available && started) {
    for (let i = 0; i < steps; i++) {
      const end = addDays(start, Math.round(elapsed * i / steps) + 1);
      end.setMilliseconds(-1);
      history.push(goalValue(data, goal, end)!);
    }
    history.push(value);
  }
  // The opening balance is not income. Estimate from growth since the first day's close.
  const pace = elapsed && available ? value.minus(history[0]).div(elapsed) : zero;
  let estimate: Date | undefined;
  if (!completed && pace.gt(0)) {
    const date = addDays(now, remaining.div(pace).ceil().toNumber());
    if (Number.isFinite(date.getTime()) && date.getFullYear() <= 9999) estimate = date;
  }
  return { ...progress, history, pace, estimate, days, months, daily: needed(days), monthly: needed(months) };
}

// Completion follows the live balance, including corrections to previously entered transactions.
export function syncGoals(data: LedgerStoreData, now: Date): LedgerStoreData {
  if (!data.goals.length) return data;
  let changed = false;
  const goals = data.goals.map(goal => {
    const { completed } = goalProgress(data, goal, now);
    if (completed === goal.isCompleted) return goal;
    changed = true;
    const updatedAt = now.toISOString();
    return { ...goal, isCompleted: completed, updatedAt, completedAt: completed ? updatedAt : undefined };
  });
  return changed ? { ...data, goals } : data;
}
