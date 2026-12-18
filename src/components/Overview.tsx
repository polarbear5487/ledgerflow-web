import { useState } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowDown, ArrowUp, Banknote, CalendarClock, Car, ChartBar, Clapperboard, CreditCard,
  Flag, House, ListChecks, Plane, Repeat, ShoppingCart, Star, Target, Utensils, type LucideIcon,
} from 'lucide-react';
import type { LedgerStoreData } from '../models/types';
import { formatMoney, getExchangeRate } from '../engine/financeEngine';
import { IconCluster } from './HomeView';
import { categoryVisual } from './categoryIcons';

type Plan = {
  name: string; title: string; description: string; Icon: LucideIcon; color: string;
  icons: [LucideIcon,string][];
};
const plans: Plan[] = [
  { name:'預算', title:'掌握每一類支出', description:'為日常開銷設定上限，追蹤可用額度。', Icon:ListChecks, color:'#ff990b',
    icons:[[Clapperboard,'#b663cf'],[Car,'#2487f2'],[Plane,'#3daeb9'],[Utensils,'#50c270'],[ShoppingCart,'#ff9f12']] },
  { name:'定期', title:'讓固定收支自動入帳', description:'為薪水、房租和訂閱安排入帳日期。', Icon:Repeat, color:'#1986ff',
    icons:[[Banknote,'#35bd89'],[CreditCard,'#e2646d'],[House,'#ed9e28'],[Repeat,'#2288f5'],[CalendarClock,'#b264db']] },
  { name:'目標', title:'為下一個目標存錢', description:'從緊急預備金到買房，追蹤儲蓄進度。', Icon:Target, color:'#37a9de',
    icons:[[Flag,'#40b2ea'],[Star,'#f5c321'],[House,'#a261d1'],[Car,'#ff9914'],[Banknote,'#42bc6d']] },
];

export function PlanView() {
  const [plan, setPlan] = useState(plans[0]);
  return <>
    <div className="segment mt-2">
      {plans.map(p => <button type="button" key={p.name} aria-pressed={p === plan} onClick={() => setPlan(p)}>{p.name}</button>)}
    </div>
    <div className="first-account plan-intro">
      <IconCluster {...plan} />
      <h2>{plan.title}</h2><p>{plan.description}</p>
      <small>{plan.name}功能尚未開放</small>
    </div>
  </>;
}

export function InsightsView({ data, masked, onAdd }: { data: LedgerStoreData; masked: boolean; onAdd: () => void }) {
  const [income, setIncome] = useState(false);
  const [byAccount, setByAccount] = useState(false);
  const { primaryCurrency, exchangeRatesToPrimary } = data.settings;
  const money = (n:Decimal) => formatMoney(n,primaryCurrency,masked);
  const start = new Date();
  start.setHours(0,0,0,0);
  start.setDate(start.getDate() - (data.settings.periodMode === 'last' ? 6 : start.getDay()));
  const offset = (i: number) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
  const days = Array.from({length:15},(_,i) => offset(i - 7));
  const values = days.slice(1).map(() => new Decimal(0));
  const totals = new Map<string, {name:string; current:Decimal; previous:Decimal}>();
  for (const tx of data.transactions) {
    if (tx.kind !== (income ? 'increase' : 'decrease')) continue;
    const dt = new Date(tx.dateTime);
    const index = values.findIndex((_,i) => dt >= days[i] && dt < days[i+1]);
    if (index < 0) continue;
    const amount = getExchangeRate(tx.currency,primaryCurrency,exchangeRatesToPrimary).times(tx.amount);
    values[index] = values[index].plus(amount);
    const key = byAccount ? tx.accountId : tx.categoryId ?? '';
    const name = (byAccount ? data.accounts : data.categories).find(item => item.id === key)?.name ?? '未分類';
    const row = totals.get(key) ?? { name, current:new Decimal(0), previous:new Decimal(0) };
    const field = index >= 7 ? 'current' : 'previous';
    row[field] = row[field].plus(amount);
    totals.set(key,row);
  }
  const accumulate = (v: Decimal[]) => v.map((_, i) => Decimal.sum(...v.slice(0, i+1)));
  const prior = accumulate(values.slice(0, 7));
  const current = accumulate(values.slice(7));
  const diff = current[6].minus(prior[6]);
  const color = diff.isZero() ? 'var(--muted)' : diff.isPositive() === income ? 'var(--green)' : 'var(--red)';
  const maximum = Decimal.max(prior[6],current[6],1);
  const points = (series:Decimal[]) => series.map((v,i) => (i*48) + ',' + (122 - v.div(maximum).toNumber()*110));
  const label = (date:Date) => (date.getMonth()+1) + '/' + date.getDate();
  const series = points(current);
  return <section className="insights">
    <div className="segment my-2 mx-auto w-fit">
      <button type="button" aria-pressed={!income} onClick={() => setIncome(false)}>支出</button>
      <button type="button" aria-pressed={income} onClick={() => setIncome(true)}>收入</button>
    </div>
    <div className="insight-card card-surface">
      <small>{data.settings.periodMode === 'last' ? '近 7 天' : '本週'} · {label(start)} – {label(offset(6))}</small>
      <h1>{money(current[6])}</h1>
      <div className="flex items-center gap-1 font-semibold" style={{color}}>
        {!diff.isZero() && (diff.gt(0) ? <ArrowUp size={18} /> : <ArrowDown size={18} />)}
        {masked ? '••••••' : diff.isZero() ? '與前一週相同' :
          money(diff.abs()) + (prior[6].isZero() ? '' : ' (' + diff.abs().div(prior[6]).times(100).toDecimalPlaces(1) + '%)')}
      </div>
      {!masked && totals.size > 0 && <>
        <p className="chart-legend">本期累計　 <span>前一週</span></p>
        <svg viewBox="-8 0 304 154" className="w-full" role="img" aria-label="連續兩週的每日累計金額">
          {[12,67,122].map(y => <path key={y} d={'M0 ' + y + 'h288'} stroke="var(--line)" />)}
          <polyline points={points(prior).join(' ')} stroke="var(--faint)" fill="none" strokeDasharray="5 4" strokeWidth="3" />
          <polyline points={series.join(' ')} stroke="#32c97c" strokeLinejoin="round" fill="none" strokeWidth="3.5" />
          {series.map((point, i) => <g key={i}>
            <circle cx={48*i} cy={point.split(',')[1]} r={i===6?5:2} fill="#32c97c" />
            <text x={48*i} y="146" textAnchor="middle" fontSize="11" fill="var(--muted)">{'日一二三四五六'[days[i+7].getDay()]}</text>
          </g>)}
        </svg>
      </>}
      <p className="text-sm mt-4">前一週 {label(offset(-7))} – {label(offset(-1))}　{money(prior[6])}</p>
    </div>
    <div className="segment my-4">
      <button type="button" aria-pressed={!byAccount} onClick={() => setByAccount(false)}>交易分類</button>
      <button type="button" aria-pressed={byAccount} onClick={() => setByAccount(true)}>帳戶</button>
    </div>
    <div className="home-list">
      {Array.from(totals).map(([key, row]) => {
        const {Icon, color} = byAccount ? {Icon:Banknote,color:'#478ae6'} : categoryVisual(row.name);
        return <div className="comparison" key={key}>
          <i style={{background:color}}><Icon size={21}/></i>
          <span><strong>{row.name}</strong><small>前一週 {money(row.previous)}</small></span>
          <b>{money(row.current)}</b>
        </div>;
      })}
      {!totals.size && <div className="tx-empty">
        <ChartBar /><p>這兩週還沒有{income ? '收入' : '支出'}紀錄</p>
        <button type="button" onClick={onAdd}>新增交易</button>
      </div>}
    </div>
  </section>;
}
