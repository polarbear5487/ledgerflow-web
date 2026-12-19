import type { PeriodMode } from '../models/types';

export type PeriodKind = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'all' | 'custom';
export type DateRange = { start: Date; end: Date };

export function localDay(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

export function addDays(date: Date, n: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

export const endOfDay = (date: Date) => new Date(addDays(date, 1).getTime() - 1);

const dayIndex = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
export function dayCount(start: Date, end: Date) {
  return dayIndex(end) - dayIndex(start) + 1;
}

// 永遠從原始起始日算每月邊界，避免二月底的短月永久改變之後的週期。
function anchor(year: number, month: number, day: number) {
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(last, day));
}

export function monthRange(date: Date, day = 1, offset = 0): DateRange {
  if (!Number.isInteger(day) || day < 1 || day > 31) day = 1;
  const y = date.getFullYear(), m = date.getMonth();
  const index = m + offset - (date < anchor(y, m, day) ? 1 : 0);
  return { start: anchor(y, index, day), end: new Date(anchor(y, index + 1, day).getTime() - 1) };
}

export function periodRange(kind: PeriodKind, now: Date, mode: PeriodMode, day: number, offset: number,
  all: DateRange, custom?: DateRange): DateRange {
  if (kind === 'all') return all;
  if (kind === 'custom' && custom) {
    const shift = dayCount(custom.start, custom.end) * offset;
    return { start: addDays(custom.start, shift), end: endOfDay(addDays(custom.end, shift)) };
  }
  if (mode === 'last' || kind === 'day') {
    const length = kind === 'year' ? 365 : kind === 'quarter' ? 90 : kind === 'month' ? 30 : kind === 'week' ? 7 : 1;
    const end = endOfDay(addDays(now, offset * length));
    return { start: addDays(end, 1 - length), end };
  }
  if (kind === 'week') {
    const start = addDays(now, 7 * offset - now.getDay());
    return { start, end: endOfDay(addDays(start, 6)) };
  }
  // 會計季、年也沿用每月的邊界。例如 1/5 在 10 日起算時屬於上一年度。
  const length = kind === 'year' ? 12 : kind === 'quarter' ? 3 : 1;
  const current = monthRange(now, day);
  const shift = offset * length - current.start.getMonth() % length;
  return { start: monthRange(now, day, shift).start, end: monthRange(now, day, shift + length - 1).end };
}

export function rangeLabel({ start, end }: DateRange) {
  const year = start.getFullYear() !== end.getFullYear() || start.getFullYear() !== new Date().getFullYear();
  const label = (v: Date) => (year ? v.getFullYear() + '/' : '') + (v.getMonth() + 1) + '/' + v.getDate();
  return dayCount(start, end) === 1 ? label(start) : label(start) + ' – ' + label(end);
}
