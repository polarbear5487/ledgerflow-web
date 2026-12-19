import { useId, useState, type ReactNode } from 'react';
import Decimal from 'decimal.js';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { formatMoney } from '../engine/financeEngine';
import { addDays, dayCount, rangeLabel, type DateRange } from '../engine/periods';
import { flowBuckets, type Portion } from '../engine/chartData';
import type { TransactionDay } from '../engine/transactionList';
import './ledgerCharts.css';

export function ChartTabs<T extends string>({ items, value, onChange }: {
  items: { id: T; label: string; Icon: LucideIcon }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return <div className="lf-chart-tabs" role="group" aria-label="圖表">
    {items.map(({ id, label, Icon }) => (
      <button key={id} type="button" aria-label={label} title={label} aria-pressed={value === id} onClick={() => onChange(id)}>
        <Icon size={20} strokeWidth={2.5} />
      </button>
    ))}
  </div>;
}

export function percentage(amount: Decimal, base: Decimal) {
  return base.isZero() ? '' : amount.div(base.abs()).times(100).toDecimalPlaces(2).toFixed() + '%';
}

const palette = ['#408aff','#ff9945','#be70e0','#3dc495','#f46c7e','#4bb1db','#6a68d8','#e1b027'];

export function Distribution<T extends Portion>({ entries, currency, title, hidePercent, onSelect }: {
  entries: T[]; currency: string; title: string; hidePercent: boolean; onSelect: (entry: T) => void;
}) {
  const sum = entries.reduce((total, item) => total.plus(item.value.abs()), new Decimal(0));
  if (sum.isZero()) return <p className="lf-chart-empty">這段期間沒有可顯示的{title}</p>;
  let position = 0;
  const colors = new Set<string>();
  const slices = entries.filter(e => !e.value.isZero()).map((entry, i) => {
    const color = entry.color && !colors.has(entry.color) ? entry.color : palette.find(c => !colors.has(c)) ?? palette[i % palette.length];
    colors.add(color);
    const percent = entry.value.abs().times(100).div(sum);
    const offset = position;
    position += percent.toNumber();
    return { entry, color, percent, offset };
  });
  return <>
    <div className="lf-chart-distribution">
      <svg viewBox="0 0 120 120" aria-label={title} role="img">
        {slices.map(({ entry, color, percent, offset }) => (
          <circle key={entry.id} fill="none" r="45" cx="60" cy="60" strokeWidth="27" pathLength="100" stroke={color}
            strokeDasharray={percent.toNumber() + ' 100'} strokeDashoffset={-offset} transform="rotate(-90 60 60)"
            onClick={() => onSelect(entry)}><title>{entry.name + ' ' + formatMoney(entry.value, currency)}</title></circle>
        ))}
      </svg>
      <div className="lf-chart-legend">
        {slices.map(({ entry, color, percent }) => (
          <button key={entry.id} type="button" onClick={() => onSelect(entry)}>
            <i style={{ background: color }} />
            <span><b>{entry.name}</b><small>{formatMoney(entry.value, currency)}</small></span>
            {!hidePercent && <small>{percent.toDecimalPlaces(1).toFixed()}%</small>}
            <ChevronRight size={14} />
          </button>
        ))}
      </div>
    </div>
    {entries.some(e => e.value.lt(0)) && <small className="lf-chart-note">圓環按各項金額的絕對值分配</small>}
  </>;
}

function compact(value: Decimal, currency: string) {
  const abs = value.abs();
  const unit = abs.gte(1e12) ? '兆' : abs.gte(1e8) ? '億' : abs.gte(1e4) ? '萬' : '';
  const divisor = unit === '兆' ? 1e12 : unit === '億' ? 1e8 : unit ? 1e4 : 1;
  const n = value.div(divisor).toDecimalPlaces(unit ? 1 : 2).toFixed();
  return (currency === 'TWD' ? 'NT$' : currency + ' ') + n + unit;
}

const shortDay = (day: Date) => (day.getMonth() + 1) + '/' + day.getDate();
const width = 250;
const height = 128;

function Plot({ count, ticks, min, max, currency, readout, children }: {
  count: number;
  ticks: { label: string; x: number }[];
  min: Decimal;
  max: Decimal;
  currency: string;
  readout: (i: number) => string;
  children: (index?: number) => ReactNode;
}) {
  const [cursor, setCursor] = useState<number>();
  const index = cursor === undefined ? undefined : Math.min(cursor, count - 1);
  return <div className="lf-chart-plot">
    <div className="lf-chart-readout" aria-live="polite">{index !== undefined && readout(index)}</div>
    <div className="lf-chart-canvas">
      <svg viewBox={'0 0 ' + width + ' ' + height} preserveAspectRatio="none" aria-hidden="true">
        {[0, height / 2, height].map(y => (
          <line key={y} x1={0} y1={y} x2={width} y2={y} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
        ))}
        {children(index)}
      </svg>
      <small className="lf-chart-max">{compact(max, currency)}</small>
      <small className="lf-chart-min">{compact(min, currency)}</small>
      {ticks.map(({ label, x }, i) =>
        <small key={i} className="lf-chart-tick" style={{ left: x * 100 / width + '%' }}>{label}</small>)}
      <input type="range" aria-label="查看圖表數值" min={0} max={Math.max(1, count - 1)} step={1}
        value={index ?? count - 1} aria-valuetext={readout(index ?? count - 1)}
        onPointerDown={() => setCursor(index ?? count - 1)}
        onChange={e => setCursor(Number(e.currentTarget.value))}
        onKeyDown={e => { if (e.key === 'Escape') setCursor(undefined); }}
        onBlur={() => setCursor(undefined)} />
    </div>
  </div>;
}

const tickIndices = (length: number) => {
  const ticks = Math.min(4, length);
  return Array.from({ length: ticks }, (_, i) => Math.round(i * (length - 1) / Math.max(1, ticks - 1)));
};

export function BalancePlot({ range, balanceAt, currency }: {
  range: DateRange; balanceAt: (date: Date) => Decimal; currency: string;
}) {
  const gradient = useId().replace(/:/g, '');
  const count = dayCount(range.start, range.end);
  if (count < 1) return <p className="lf-chart-empty">這段期間尚無餘額紀錄</p>;
  const valueAt = (i: number) => balanceAt(addDays(range.start, i));
  const last = count - 1;
  const samples = Math.min(366, count);
  const points = Array.from({ length: samples }, (_, i) => {
    const day = Math.round(i * last / Math.max(1, samples - 1));
    return { day, value: valueAt(day) };
  });
  const high = Decimal.max(...points.map(p => p.value));
  const low = Decimal.min(...points.map(p => p.value));
  const spread = high.minus(low);
  const margin = spread.isZero() ? Decimal.max(1, low.abs().times(.05)) : spread.times(.08);
  const max = high.plus(margin);
  const min = low.minus(margin);
  const x = (day: number) => last ? day / last * width : width / 2;
  const y = (value: Decimal) => max.minus(value).div(max.minus(min)).clamp(0, 1).toNumber() * height;
  const line = points.map(p => x(p.day) + ',' + y(p.value)).join(' ');
  const ticks = tickIndices(count).map(i => ({ label: shortDay(addDays(range.start, i)), x: x(i) }));
  const color = valueAt(last).lt(valueAt(0)) ? '#ef6266' : '#32c17e';
  return <Plot count={count} ticks={ticks} max={max} min={min} currency={currency}
    readout={i => shortDay(addDays(range.start, i)) + '　' + formatMoney(valueAt(i), currency)}>
    {(i = last) => <>
      <defs>
        <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={.18} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      {last > 0 && <>
        <polygon points={'0,' + height + ' ' + line + ' ' + width + ',' + height} fill={'url(#' + gradient + ')'} />
        <polyline points={line} fill="none" stroke={color} strokeWidth={3} strokeLinejoin="round" />
      </>}
      {i !== last && <line x1={x(i)} y1="0" x2={x(i)} y2={height} stroke="var(--muted)" strokeDasharray="3 4" />}
      <circle cx={x(i)} cy={y(valueAt(i))} fill={color} r={5} stroke={color} strokeWidth={7} strokeOpacity={.18} />
    </>}
  </Plot>;
}

export function FlowPlot({ range, days, currency }: {
  range: DateRange; days: TransactionDay[]; currency: string;
}) {
  const bars = flowBuckets(days, range);
  const max = Decimal.max(0, ...bars.map(d => d.income));
  const min = Decimal.max(0, ...bars.map(d => d.expense)).negated();
  const span = max.minus(min);
  if (span.isZero()) return <p className="lf-chart-empty">這段期間沒有收支紀錄</p>;
  const block = width / bars.length;
  const size = Math.min(26, block * .72);
  const valueHeight = (value: Decimal) => value.div(span).toNumber() * height;
  const zero = valueHeight(max);
  const x = (i: number) => block * (i + .5);
  const ticks = tickIndices(bars.length).map(i => ({ label: shortDay(bars[i].start), x: x(i) }));
  return <Plot count={bars.length} ticks={ticks} max={max} min={min} currency={currency}
    readout={i => rangeLabel(bars[i]) + '　↑ ' + formatMoney(bars[i].income, currency) +
      '　↓ ' + formatMoney(bars[i].expense, currency)}>
    {index => <>
      <line x1={0} y1={zero} x2={width} y2={zero} stroke="var(--faint)" />
      {bars.map(({ income, expense }, i) => <g key={i} opacity={index === undefined || index === i ? 1 : .4}>
        <rect x={x(i) - size / 2} y={zero - valueHeight(income)} width={size} height={valueHeight(income)} rx={2.6} fill="#42c986" />
        <rect x={x(i) - size / 2} y={zero} width={size} height={valueHeight(expense)} rx={2.6} fill="#ef7476" />
      </g>)}
    </>}
  </Plot>;
}
