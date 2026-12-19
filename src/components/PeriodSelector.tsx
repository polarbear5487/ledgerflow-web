import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import type { LedgerStoreData } from '../models/types';
import { addDays, endOfDay, localDay, periodRange, rangeLabel, type DateRange, type PeriodKind } from '../engine/periods';
import './periods.css';

export function usePeriod(data: LedgerStoreData, initial: PeriodKind, custom?: DateRange) {
  const [kind, setKind] = useState(initial);
  const [manual, setManual] = useState(custom);
  const [offset, setOffset] = useState(0);
  const today = localDay(new Date());
  const all = useMemo(() => {
    let start = new Date(today + 'T00:00:00');
    let end = endOfDay(start);
    for (const tx of data.transactions) {
      const date = new Date(tx.dateTime);
      if (date < start) start = addDays(date, 0);
      if (date > end) end = endOfDay(date);
    }
    return { start, end };
  }, [today, data.transactions]);
  const { periodMode, monthStartDay = 1 } = data.settings;
  const calculate = (shift: number) => periodRange(kind, new Date(today + 'T00:00:00'), periodMode,
    monthStartDay, shift, all, manual);
  const current = calculate(offset);
  function reset(next: PeriodKind = initial, range?: DateRange) {
    setManual(range ?? custom);
    setKind(next);
    setOffset(0);
  }
  return { ...current, kind, previous: calculate(offset - 1), reset, offset, periodMode,
    move: (n: number) => setOffset(old => old + n) };
}

const labels = { day: '日', week: '週', month: '月', quarter: '季', year: '年', all: '全部', custom: '自訂期間' };
export function DateInputs({ range, onChange, label }: {
  range: DateRange; onChange: (next: DateRange) => void; label: string;
}) {
  function change(key: 'start'|'end', value: string) {
    const d = new Date(value + 'T00:00:00');
    if (!Number.isFinite(d.getTime())) return;
    const start = key === 'start' || d < range.start ? d : range.start;
    const end = key === 'end' || d > range.end ? endOfDay(d) : range.end;
    onChange({start, end});
  }
  return <div className="lf-date-fields">
    <input aria-label={label + '開始日期'} type="date" value={localDay(range.start)} onChange={e => change('start', e.target.value)} />
    <span>–</span>
    <input aria-label={label + '結束日期'} type="date" value={localDay(range.end)} onChange={e => change('end', e.target.value)} />
  </div>;
}

export function PeriodSelector({ period: p, compare = false }: { period: ReturnType<typeof usePeriod>; compare?: boolean }) {
  const kinds: PeriodKind[] = compare ? ['week','month','quarter','year','custom'] : ['day','week','month','year','all','custom'];
  return <div className="lf-period">
    <div className="lf-period-head">
      {p.kind !== 'all' && <button type="button" aria-label="上一期" onClick={() => p.move(-1)}><ChevronLeft /></button>}
      <button type="button" aria-label="回到本期" disabled={!p.offset} onClick={() => p.move(-p.offset)}>
        {rangeLabel(p)}
      </button>
      {p.kind !== 'all' && <button type="button" aria-label="下一期" onClick={() => p.move(1)}><ChevronRight /></button>}
    </div>
    <div role="group" aria-label="期間" className="lf-period-pills">
      {kinds.map(kind => <button key={kind} type="button" aria-label={labels[kind]} aria-pressed={kind === p.kind}
        onClick={() => kind === 'custom' ? p.reset(kind, {start:p.start,end:p.end}) : p.reset(kind)}>
        {kind === 'custom' ? <CalendarDays size={18} /> : labels[kind]}
      </button>)}
    </div>
    {p.kind === 'custom' && <DateInputs label="本期" range={p} onChange={r => p.reset('custom', r)} />}
  </div>;
}
