import { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  Banknote, ChartLine, ChartPie, Coins, ChartNoAxesCombined, ChevronDown, ChevronRight, CirclePlus, CreditCard, Eye, EyeOff,
  House, Landmark, Plus, Settings, Wallet, type LucideIcon,
} from 'lucide-react';
import type { Account, LedgerStoreData } from '../models/types';
import { accountBalance, formatMoney, netWorthSummary } from '../engine/financeEngine';
import { AccountIcon } from './AccountIcon';
import { BalancePlot, ChartTabs, Distribution, percentage } from './LedgerCharts';
import { PeriodSelector, usePeriod } from './PeriodSelector';
import { accountPortions, balanceHistory, type Metric } from '../engine/chartData';
import { endOfDay } from '../engine/periods';
import './home.css';

export type Preset = Pick<Account, 'name' | 'icon' | 'iconColor' | 'categoryId' | 'group'>;
const examples: (Preset & { description: string })[] = [
  { name:'現金', description:'口袋裡的零錢和鈔票', group:'liquid', icon:'banknote', iconColor:'#36be7c', categoryId:'acc-cat-0' },
  { name:'銀行帳戶', description:'活存、薪轉或儲蓄帳戶', group:'liquid', icon:'bank', iconColor:'#299af6', categoryId:'acc-cat-1' },
  { name:'信用卡', description:'追蹤尚未繳清的卡費', group:'liability', icon:'creditcard', iconColor:'#f36789', categoryId:'acc-cat-2' },
];

type Props = {
  data: LedgerStoreData;
  masked: boolean;
  onMask: () => void;
  onSettings: () => void;
  onAccount: (id: string) => void;
  onCreate: (preset?: Preset) => void;
};

export function IconCluster({ Icon, color, icons }: {
  Icon: LucideIcon; color: string; icons: [LucideIcon, string][];
}) {
  return (
    <div className="icon-cluster" aria-hidden="true">
      <div className="cluster-center" style={{ backgroundColor: color, boxShadow: '0 10px 66px 13px ' + color + '65' }}>
        <Icon size={37} strokeWidth={2.4} />
      </div>
      {icons.map(([Glyph, tint], i) =>
        <span key={i} style={{ backgroundColor:tint }}><Glyph size={24} strokeWidth={2.4} /></span>)}
    </div>
  );
}

function FirstAccount({ onCreate }: Pick<Props, 'onCreate'>) {
  return <>
    <section className="first-account">
      <IconCluster Icon={Wallet} color="#0a84ff"
        icons={[[Banknote,'#32be79'],[CreditCard,'#f66582'],[Landmark,'#38ade3'],[House,'#ff9709'],[ChartNoAxesCombined,'#ad5be0']]} />
      <h2>建立你的第一個帳戶</h2>
      <p>從現金或銀行存款開始，<br />記下每筆收支，掌握淨資產變化。</p>
      <button className="primary-action" onClick={() => onCreate()} type="button">
        <CirclePlus fill="white" color="#087cef" size={26} strokeWidth={2.5} />新增帳戶
      </button>
    </section>
    <h2 className="group-heading">常用帳戶</h2>
    <div className="home-list">
      {examples.map(item => (
        <button key={item.icon} type="button" onClick={() => onCreate(item)}>
          <AccountIcon color={item.iconColor} icon={item.icon} />
          <span><strong>{item.name}</strong><small>{item.description}</small></span>
          <ChevronRight size={18} />
        </button>
      ))}
    </div>
  </>;
}

const metrics = { netWorth:'淨資產', totalAssets:'總資產', liabilities:'總負債' };
type Chart = 'history' | 'category' | 'currency';
const charts = [
  { id: 'history' as const, label: '餘額走勢', Icon: ChartLine },
  { id: 'category' as const, label: '帳戶分類分布', Icon: ChartPie },
  { id: 'currency' as const, label: '幣別分布', Icon: Coins },
];
const groups = { liquid:'流動資產', nonLiquid:'非流動資產', liability:'負債', archived:'已封存' };

export function HomeView({ data, masked, onMask, onSettings, onAccount, onCreate }: Props) {
  const [metric, setMetric] = useState<Metric>('netWorth');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const { accounts, transactions, settings } = data;
  const { primaryCurrency, exchangeRatesToPrimary } = settings;
  const [chart, setChart] = useState<Chart>('history');
  const [selected, setSelected] = useState<string>();
  const period = usePeriod(data, 'month');
  const today = endOfDay(new Date());
  const end = period.start <= today && period.end > today && period.kind !== 'all' ? today : period.end;
  const history = useMemo(() => balanceHistory(data, metric), [data, metric]);
  const summary = useMemo(() => netWorthSummary(accounts, transactions, primaryCurrency, exchangeRatesToPrimary, end),
    [accounts, transactions, settings, end.getTime()]);
  const portions = useMemo(() => chart === 'history' ? [] : accountPortions(data, metric, chart === 'currency', end),
    [data, metric, chart, end.getTime()]);
  const active = portions.find(item => item.id === selected);
  const start = history.first && history.first > period.start ? history.first : period.start;
  const opening = history.openingAt(start);
  const change = summary[metric].minus(opening);
  const percent = !settings.hidePercentages && percentage(change.abs(), opening);
  const positive = change.gt(0);
  const favorable = (metric === 'liabilities') !== positive;
  const changeMetric = (metric: Metric) => { setMetric(metric); setSelected(undefined); };
  const money = (value: Decimal, currency = primaryCurrency) => formatMoney(value, currency, masked);
  const byCategory = new Map<string, Account[]>();
  for (const account of accounts) {
    const id = account.isArchived ? 'archived' : account.group + '/' + account.categoryId;
    const group = byCategory.get(id) ?? [];
    group.push(account);
    byCategory.set(id, group);
  }
  return <>
    <header className="topbar">
      <button type="button" aria-label="開啟設定" onClick={onSettings}><Settings size={23} /></button>
      {accounts.length ? <label className="metric-toggle">{metrics[metric]} <ChevronDown size={17} />
        <select aria-label="首頁指標" value={metric} onChange={e => changeMetric(e.target.value as Metric)}>
          {Object.entries(metrics).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label> : <h1>LedgerFlow</h1>}
      <button type="button" aria-label="新增帳戶" onClick={() => onCreate()}><Plus size={26} /></button>
    </header>
    {!accounts.length ? <FirstAccount onCreate={onCreate} /> : <>
      <section className="home-summary card-surface">
        <button type="button" aria-label={masked ? '顯示金額' : '隱藏金額'} onClick={onMask}>
          <strong>{money(summary[metric])}</strong>
          {masked ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
        {!masked && <>
          {start <= end && <div className="home-movement" style={{
            color: change.isZero() ? 'var(--muted)' : favorable ? 'var(--green)' : 'var(--red)',
          }}>
            {change.isZero() ? '本期無變動' : (positive ? '↑ ' : '↓ ') + money(change.abs()) + (percent ? ' (' + percent + ')' : '')}
          </div>}
          <ChartTabs items={charts} value={chart} onChange={next => { setChart(next); setSelected(undefined); }} />
          {chart === 'history' ? <>
            <BalancePlot key={start.getTime() + '-' + end.getTime() + metric} range={{ start, end }}
              balanceAt={history.balanceAt} currency={primaryCurrency} />
            {accounts.some(a => a.tickerSymbol || a.currency !== primaryCurrency) &&
              <small className="lf-chart-note">歷史餘額依最新市價與帳本匯率估算</small>}
          </> : <>
            <Distribution entries={portions} currency={primaryCurrency} hidePercent={settings.hidePercentages}
              title={chart === 'category' ? '帳戶分類' : '幣別分布'}
              onSelect={entry => setSelected(entry.id === selected ? undefined : entry.id)} />
            {active && <div className="home-slice">
              <p>{active.name} · {money(active.value)}</p>
              {active.accounts.map(a => <button key={a.id} type="button" onClick={() => onAccount(a.id)}>
                <span>{a.name}</span><b>{money(accountBalance(a, transactions, end), a.currency)}</b><ChevronRight size={15} />
              </button>)}
            </div>}
          </>}
          <PeriodSelector period={period} />
        </>}
        <div className="home-totals">
          {Object.entries(metrics).filter(([id]) => id !== metric).map(([key, label]) => (
            <button key={key} type="button" onClick={() => changeMetric(key as Metric)}>
              <span>{label}</span><b>{money(summary[key as Metric])}</b>
            </button>
          ))}
        </div>
      </section>
      {Object.entries(groups).map(([group, title]) => {
        const entries = [...byCategory].filter(([key]) => key.split('/')[0] === group);
        if (!entries.length) return null;
        return <section key={group}>
          <h2 className="group-heading">{title}</h2>
          <div className="home-list">
            {entries.map(([id, items]) => {
              const open = !collapsed.includes(id);
              const category = data.categories.find(c => c.id === items[0].categoryId)?.name;
              return <div key={id} className="home-category">
                <button type="button" aria-expanded={open}
                  onClick={() => setCollapsed(open ? [...collapsed, id] : collapsed.filter(k => k !== id))}>
                  <span>{group === 'archived' ? '封存帳戶' : category ?? '其他'} · {items.length} 個帳戶</span>
                  {!masked && group !== 'archived' && <b>{money(netWorthSummary(items, transactions, primaryCurrency,
                    exchangeRatesToPrimary, end)[group === 'liability' ? 'liabilities' : 'totalAssets'])}</b>}
                  {open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                </button>
                {open && items.map(a => (
                  <button key={a.id} type="button" onClick={() => onAccount(a.id)}>
                    <AccountIcon icon={a.icon} color={a.iconColor} />
                    <span><strong>{a.name}</strong>
                      <small>{a.isArchived ? a.countInTotals ? '計入總額' : '不計總額' : a.tickerSymbol || a.currency}</small>
                    </span>
                    <b>{money(accountBalance(a, transactions, end), a.currency)}</b><ChevronRight size={17} />
                  </button>
                ))}
              </div>;
            })}
          </div>
        </section>;
      })}
    </>}
  </>;
}
