import { useState } from 'react';
import Decimal from 'decimal.js';
import { ArrowDown, ArrowUp, Banknote, ChartBar, ChevronRight, Store, X } from 'lucide-react';
import type { LedgerStoreData } from '../models/types';
import { formatMoney } from '../engine/financeEngine';
import { comparePeriods, type Dimension } from '../engine/insights';
import { dayCount, localDay, rangeLabel, type DateRange } from '../engine/periods';
import type { ListFilters } from '../engine/transactionList';
import { categoryVisual } from './categoryIcons';
import { DateInputs, PeriodSelector, usePeriod } from './PeriodSelector';
import './insights.css';

type Props = { data: LedgerStoreData; masked:boolean; onAdd:()=>void; onShow:(filters:ListFilters)=>void };
const views = { category:'交易分類', account:'帳戶', merchant:'商家' };

export function InsightsView({ data, masked, onAdd, onShow }:Props) {
  const [income, setIncome] = useState(false);
  const [view, setView] = useState<Dimension>('category');
  const [detail,setDetail] = useState<{key:string; context:string}>();
  const [comparison,setComparison] = useState<DateRange>();
  const period = usePeriod(data,'week');
  const prior = period.kind === 'custom' && comparison ? comparison : period.previous;
  const context = [view,income,localDay(period.start),localDay(period.end),localDay(prior.start),localDay(prior.end)].join(':');
  const active = detail?.context === context ? detail.key : undefined;
  const { totals, rows, title } = comparePeriods(data,period,prior,income,view,active);
  const money = (v: Decimal) => formatMoney(v,data.settings.primaryCurrency,masked);
  const delta = (a:Decimal,b:Decimal) => {
    const diff = a.minus(b);
    const percent = b.isZero() || data.settings.hidePercentages ? '' :
      ' (' + diff.abs().div(b).times(100).toDecimalPlaces(1) + '%)';
    const color = masked || diff.isZero() ? 'var(--muted)' : diff.gt(0) === income ? 'var(--green)' : 'var(--red)';
    return <span style={{color}} className="lf-change">{!masked && !diff.isZero() &&
      (diff.gt(0) ? <ArrowUp size={16}/> : <ArrowDown size={16}/>)}
      {masked ? '••••••' : diff.isZero() ? '持平' : money(diff.abs()) + percent}</span>;
  };
  const [current,previous] = totals;
  const max = Decimal.max(current.amount,previous.amount,1);
  const points = (items:Decimal[]) => {
    const values = items.length === 1 ? [items[0], items[0]] : items;
    return values.map((v,i) => {
      const x = 288 * i / (values.length-1);
      return x + ',' + (122-v.div(max).toNumber()*110);
    }).join(' ');
  };
  const length = dayCount(period.start,period.end);
  const weekly = length === 7;
  const ticks = weekly ? 7 : Math.min(5, length);
  const label = (index:number) => {
    const d = new Date(period.start);
    d.setDate(d.getDate()+Math.round(index*(length-1)/Math.max(1, ticks-1)));
    return weekly ? '週'+'日一二三四五六'[d.getDay()] : (d.getMonth()+1)+'/'+d.getDate();
  };
  const displayRows = active === undefined ? rows : rows.filter(row => row.key === active);
  function show(i:number) {
    const range = i ? prior : period;
    onShow({ ids:totals[i].ids, start:range.start, end:range.end, kind:income ? 'increase':'decrease' });
  }
  return <section className="insights">
    <div className="segment my-2 mx-auto w-fit">
      {['支出','收入'].map((text,i) => <button type="button" key={text} aria-pressed={income === !!i}
        onClick={() => { setIncome(!!i); setDetail(undefined); }}>{text}</button>)}
    </div>
    <div className="insight-card card-surface">
      {title && <button className="lf-detail-close" type="button" onClick={() => setDetail(undefined)}>
        {title}<X size={18}/> </button>}
      <h1>{money(current.amount)}</h1>
      {delta(current.amount,previous.amount)}
      <PeriodSelector period={period} compare/>
      {period.kind === 'custom' && <><p className="text-sm mt-3">對比期間</p>
        <DateInputs label="對比" range={prior} onChange={setComparison}/></>}
      {!masked && rows.length>0 && <>
        <p className="chart-legend">本期累計　<span>上期累計</span></p>
        <svg viewBox="-15 0 318 154" className="w-full" role="img" aria-label="本期與上期的累計金額走勢">
          {[12,67,122].map(y => <path key={y} d={'M0 '+y+'h288'} stroke="var(--line)" />)}
          <polyline points={points(previous.buckets)} stroke="var(--faint)" fill="none" strokeDasharray="5 4" strokeWidth="3"/>
          <polyline points={points(current.buckets)} stroke="#32c97c" strokeLinejoin="round" fill="none" strokeWidth="3.5"/>
          <circle cx="288" cy={122-current.amount.div(max).toNumber()*110} r="5" fill="#32c97c"/>
          {Array.from({length:ticks},(_,i) =>
            <text key={i} x={ticks === 1 ? 144 : 288*i/(ticks-1)} y="146" textAnchor="middle" fontSize="10" fill="var(--muted)">{label(i)}</text>)}
        </svg>
      </>}
      <p className="text-sm mt-3">上期 {rangeLabel(prior)}　{money(previous.amount)}</p>
      {active !== undefined && <div className="lf-insight-actions">{totals.map(({ids},i) =>
        <button key={i} type="button" disabled={!ids.length} onClick={() => show(i)}>
          查看{i ? '上' : '本'}期交易（{ids.length}）
        </button>)}</div>}
    </div>
    <div className="segment my-4">
      {(Object.keys(views) as Dimension[]).map(key =>
        <button key={key} type="button" aria-pressed={view===key}
          onClick={() => {setView(key); setDetail(undefined);}}>{views[key]}</button>)}
    </div>
    <div className="home-list">
      {displayRows.map(({ key,name,values }) => {
        const { Icon,color } = view==='category' ? categoryVisual(name) :
          {Icon:view==='merchant'?Store:Banknote,color:'#478ae6'};
        return <button type="button" className="comparison" key={key} aria-expanded={active === key}
          onClick={() => { setDetail(active===key ? undefined : {key,context}); window.scrollTo(0,0); }}>
          <i style={{background:color}}><Icon size={21}/></i>
          <span><strong>{name}</strong><small>上期 {money(values[1])}</small></span>
          <b>{money(values[0])}{delta(values[0],values[1])}</b><ChevronRight size={16}/>
        </button>;
      })}
      {!rows.length && <div className="tx-empty">
        <ChartBar/><p>這兩期還沒有{income ? '收入' : '支出'}紀錄</p>
        <button type="button" onClick={onAdd}>新增交易</button>
      </div>}
    </div>
  </section>;
}
