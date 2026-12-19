import { describe, expect, it } from 'vitest';
import { dayCount, localDay, monthRange, periodRange, type DateRange } from './periods';

const keys = (r: DateRange) => [localDay(r.start),localDay(r.end)];
describe('自訂會計月', () => {
  it.each([
    ['2026-12-19', 20, '2026-11-20','2026-12-19'],
    ['2026-12-20', 20, '2026-12-20','2027-01-19'],
    ['2027-01-01', 31, '2026-12-31','2027-01-30'],
    ['2028-02-28', 31, '2028-01-31','2028-02-28'],
    ['2028-02-29', 31, '2028-02-29','2028-03-30'],
    ['2027-03-31', 31, '2027-03-31','2027-04-29'],
    ['2026-12-19', 1, '2026-12-01','2026-12-31'],
  ] as const)('%s 的 %s 號起始日', (day, startDay, from, to) => {
    const date = new Date(day + 'T12:10:00');
    const r = monthRange(date,startDay);
    expect(keys(r)).toEqual([from,to]);
    expect(monthRange(date,startDay,1).start.getTime() - r.end.getTime()).toBe(1);
    expect(r.start.getTime() - monthRange(date,startDay,-1).end.getTime()).toBe(1);
  });
  it('會計季、年與月份對齊，往回推算保留完整 30 天', () => {
    const now = new Date(2027,0,12);
    const all = monthRange(now,20);
    expect(keys(periodRange('quarter', now, 'calendar',20,0,all))).toEqual(['2026-10-20','2027-01-19']);
    expect(keys(periodRange('year', now, 'calendar',20,0,all))).toEqual(['2026-01-20','2027-01-19']);
    const last = periodRange('month',now,'last',20,0,all);
    expect(dayCount(last.start,last.end)).toBe(30);
    expect(keys(last)).toEqual(['2026-12-14','2027-01-12']);
  });
});
