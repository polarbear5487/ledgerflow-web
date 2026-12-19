import { useMemo, useState } from 'react';
import {
  ArrowDown, ArrowDownUp, ArrowLeftRight, ArrowUp, ChevronDown, Equal, Flag,
  ChartColumn, ChartPie, List, Paperclip, Plus, Search, Store, Target, SlidersHorizontal, Tag, Wallet, X, type LucideIcon,
} from 'lucide-react';
import { formatMoney } from '../engine/financeEngine';
import { budgetSummary } from '../engine/budgets';
import { balanceHistory, categoryPortions } from '../engine/chartData';
import { upcomingTransactions } from '../engine/recurring';
import { addDays, dayCount, endOfDay, rangeLabel } from '../engine/periods';
import { PeriodSelector, usePeriod } from './PeriodSelector';
import { ChartTabs, Distribution, FlowPlot, percentage } from './LedgerCharts';
import { transactionList, type ListFilters } from '../engine/transactionList';
import type { Account, LedgerStoreData, Transaction } from '../models/types';
import { AccountIcon } from './AccountIcon';
import { categoryVisual } from './categoryIcons';
import './transactions.css';

interface Props {
  data: LedgerStoreData;
  masked: boolean;
  onEdit: (tx: Transaction) => void;
  onAdd: () => void;
  initialFilters?: ListFilters;
  onOpenPlans?: () => void;
  onOpenRecurring?: () => void;
}

const kinds = [
  { id: 'decrease', name: '支出／還款' },
  { id: 'increase', name: '收入／新增債務' },
  { id: 'transfer', name: '轉帳' },
  { id: 'startingValue', name: '起始餘額' },
  { id: 'adjustment', name: '估值調整' },
];

function Filter({ label, icon: Icon, options, value = '', onChange }: {
  label: string;
  icon: LucideIcon;
  options: { id: string; name: string }[];
  value?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="tx-filter" data-active={!!value}>
      <Icon size={21} /><ChevronDown size={15} strokeWidth={2.7} />
      <select aria-label={`篩選${label}`} value={value} onChange={e => onChange(e.target.value)}>
        <option value="">所有{label}</option>
        {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
  );
}

export function RowIcon({ tx, category, account }: { tx: Transaction; category?: string; account?: Account }) {
  const { Icon, color } =
    tx.kind === 'startingValue' ? { Icon: Flag, color: '#a6a6ad' } :
    tx.kind === 'adjustment' ? { Icon: SlidersHorizontal, color: '#868695' } :
    tx.kind === 'transfer' ? { Icon: ArrowLeftRight, color: '#fa9416' } :
    category ? categoryVisual(category) :
    tx.kind === 'increase' ? { Icon: ArrowUp, color: 'var(--green)' } :
    { Icon: ArrowDown, color: 'var(--red)' };

  return (
    <span className="tx-symbol" style={{ backgroundColor: color }} aria-hidden="true">
      <Icon size={21} strokeWidth={2.4} />
      {account && (
        <span className="tx-badge">
          <AccountIcon icon={account.icon} color={account.iconColor} size="sm" />
        </span>
      )}
    </span>
  );
}

const charts = [
  { id: 'flow' as const, label: '收支長條圖', Icon: ChartColumn },
  { id: 'categories' as const, label: '分類圓餅圖', Icon: ChartPie },
  { id: 'budgets' as const, label: '預算檢視', Icon: Target },
];

const groupFilters = [
  { id: 'group:liquid', name: '流動資產' },
  { id: 'group:nonLiquid', name: '非流動資產' },
  { id: 'group:liability', name: '負債' },
];

function BudgetChart({data, onOpenPlans}: Pick<Props, 'data'|'onOpenPlans'>) {
  return <div className="tx-budgets">
    <p>{data.budgets.length ? '依各預算的當期範圍計算' : '還沒有預算'}</p>
    {data.budgets.map(budget => {
      const status = budgetSummary(data, budget);
      return <div key={budget.id}>
        <b>{budget.name}</b>
        <span>{status.phase === 'paused' ? '已暫停' : formatMoney(status.used, budget.currency) + ' / ' + formatMoney(budget.limitAmount, budget.currency)}</span>
        <progress max={100} value={status.percent.toNumber()} aria-label={budget.name} />
        <small>{rangeLabel(status)}</small>
      </div>;
    })}
    {onOpenPlans && <button type="button" onClick={onOpenPlans}>前往預算</button>}
  </div>;
}

export function TransactionsView({ data, masked, onEdit, onAdd, initialFilters, onOpenPlans, onOpenRecurring }: Props) {
  const [filters, setFilters] = useState<ListFilters>(initialFilters ?? {});
  const [searchOpen, setSearchOpen] = useState(!!initialFilters?.query);
  const [chart, setChart] = useState<typeof charts[number]['id']>('flow');
  const [pieKind, setPieKind] = useState<'increase'|'decrease'>();
  const custom = initialFilters?.start && initialFilters.end ? {start: initialFilters.start, end: initialFilters.end} : undefined;
  const period = usePeriod(data, custom ? 'custom' : 'all', custom);
  const { start, end } = period;
  const { days, count, income, expense, net } = useMemo(
    () => transactionList(data, { ...filters, start, end }, masked), [data, filters, masked, start.getTime(), end.getTime()]
  );
  const upcoming = useMemo(() => {
    if (filters.ids || !data.recurrings.length) return [];
    const through = endOfDay(addDays(new Date(), 30));
    const last = period.kind === 'all' || end > through ? through : end;
    const preview = upcomingTransactions(data, last);
    return transactionList({ ...data, transactions: preview }, { ...filters, start, end: last }, masked).days.reverse();
  }, [data, filters, masked, period.kind, start.getTime(), end.getTime()]);
  const { balanceAt, openingAt, first } = useMemo(() => balanceHistory(data, 'netWorth'), [data]);
  const base = openingAt(first && first > start && first <= end ? first : start);
  const showPercent = !masked && !data.settings.hidePercentages;
  const pies = pieKind ?? (expense.isZero() && income.gt(0) ? 'increase' : 'decrease');
  const parts = chart === 'categories' ? categoryPortions(days, pies).map(item =>
    ({ ...item, color: categoryVisual(item.name).color })) : [];
  const accountSelection = filters.accountGroup ? 'group:' + filters.accountGroup : filters.accountId;
  const elapsed = Math.max(1, dayCount(start, end));
  const currency = data.settings.primaryCurrency;
  const categories = data.categories.filter(c => c.scope === 'transaction');
  const selections = [
    filters.ids && '指定明細',
    groupFilters.find(f => f.id === accountSelection)?.name,
    data.accounts.find(a => a.id === filters.accountId)?.name,
    data.merchants.find(m => m.id === filters.merchantId)?.name,
    kinds.find(k => k.id === filters.kind)?.name,
    categories.find(c => c.id === filters.categoryId)?.name,
  ].filter(Boolean).join(' · ');
  const filtered = !!(selections || filters.query?.trim() || period.kind !== 'all');
  const totals = [
    { label: '流出', Icon: ArrowDown, amount: expense, color: 'var(--red)' },
    { label: '流入', Icon: ArrowUp, amount: income, color: 'var(--green)' },
    { label: '淨額', Icon: Equal, amount: net, color: 'var(--ink)' },
  ].map(item => ({ ...item, text: formatMoney(item.amount, currency, masked) }));

  if (!data.transactions.length && !data.recurrings.length && !filtered) {
    const canRecord = data.accounts.some(a => !a.isArchived);
    return (
      <section className="tx-empty card-surface">
        <List size={32} />
        <h1>還沒有交易</h1>
        <p>{canRecord ? '記下第一筆收入或支出，就可以在這裡查看明細。' : '先建立帳戶，就能開始記帳。'}</p>
        <button type="button" onClick={onAdd}><Plus size={19} />{canRecord ? '新增交易' : '新增帳戶'}</button>
      </section>
    );
  }

  return (
    <section className="tx-view" aria-label="交易">
      <div className="tx-overview card-surface">
        <div className="tx-toolbar">
          <Filter label="帳戶" icon={Wallet} options={[...groupFilters, ...data.accounts]} value={accountSelection}
            onChange={value => {
              const group = groupFilters.some(item => item.id === value);
              setFilters({ ...filters, accountId: group ? undefined : value,
                accountGroup: group ? value.slice(6) as Account['group'] : undefined });
            }} />
          <Filter label="方向" icon={ArrowDownUp} options={kinds} value={filters.kind}
            onChange={kind => setFilters({ ...filters, kind })} />
          <Filter label="分類" icon={Tag} options={categories} value={filters.categoryId}
            onChange={categoryId => setFilters({ ...filters, categoryId })} />
          <Filter label="商家" icon={Store} options={data.merchants} value={filters.merchantId}
            onChange={merchantId => setFilters({ ...filters, merchantId })} />
          <button type="button" className="tx-filter" data-active={searchOpen} aria-expanded={searchOpen}
            aria-label="搜尋交易" onClick={() => {
              setSearchOpen(!searchOpen);
              setFilters({ ...filters, query: '' });
            }}>
            <Search size={21} strokeWidth={2.4} />
          </button>
        </div>
        {searchOpen && (
          <div className="tx-search">
            <Search size={18} />
            <input type="text" aria-label="搜尋關鍵字" autoFocus
              placeholder={masked ? '商家、備註、地點、分類或帳戶' : '商家、備註、地點、分類、帳戶或金額'}
              value={filters.query ?? ''} onChange={e => setFilters({ ...filters, query: e.target.value })} />
            <button type="button" aria-label="關閉搜尋" onClick={() => {
              setSearchOpen(false);
              setFilters({ ...filters, query: '' });
            }}><X size={18} /></button>
          </div>
        )}
        <div className="tx-caption">
          <span aria-live="polite">{filtered ? '篩選結果' : '全部交易'} · {count} 筆{selections && ` · ${selections}`}</span>
          {filtered ? (
            <button type="button" onClick={() => { setFilters({}); period.reset('all'); setPieKind(undefined); }}>清除篩選</button>
          ) : <span>{currency}</span>}
        </div>
        {!masked && <ChartTabs items={charts} value={chart} onChange={setChart} />}
        {count > 0 && (chart === 'flow' || masked) && (
          <div className="tx-totals" data-long={totals.some(t => t.text.length > 10)}>
            {totals.map(({ label, Icon, text, color, amount }) => (
              <div key={label}>
                <span><Icon color={color} size={15} strokeWidth={2.8} />{label}</span>
                <strong style={{ color }}>{text}</strong>
                {showPercent && !base.isZero() && <small title="占期初淨資產" style={{ color }}>{percentage(amount, base)}</small>}
                {!masked && <small>日均 {formatMoney(amount.div(elapsed), currency)}</small>}
              </div>
            ))}
          </div>
        )}
        {!masked && chart === 'flow' && count > 0 && <>
          <FlowPlot key={start.getTime() + '-' + end.getTime()} range={period} days={days} currency={currency} />
          {showPercent && !base.isZero() && <small className="lf-chart-note">百分比以期初淨資產為基準</small>}
        </>}
        {!masked && chart === 'categories' && <>
          <div className="segment tx-pie-kind">
            <button type="button" aria-pressed={pies === 'decrease'} onClick={() => setPieKind('decrease')}>支出</button>
            <button type="button" aria-pressed={pies === 'increase'} onClick={() => setPieKind('increase')}>收入</button>
          </div>
          <Distribution entries={parts} currency={currency} title={pies === 'decrease' ? '支出' : '收入'}
            hidePercent={!showPercent} onSelect={entry => {
              setFilters({ ...filters, ids: entry.ids, kind: pies });
              setChart('flow');
            }} />
        </>}
        {!masked && chart === 'budgets' && <BudgetChart data={data} onOpenPlans={onOpenPlans} />}
        <PeriodSelector period={period} />
      </div>
      {upcoming.length > 0 && <section className="tx-upcoming">
        <h2 className="group-heading">即將到來 · 30 天內
          {onOpenRecurring && <button type="button" onClick={onOpenRecurring}>管理定期</button>}
        </h2>
        <div className="tx-rows">
          {upcoming.map(({date, rows}) => rows.map(({tx, account, category, title}) => (
            <div className="tx-row" key={tx.id}>
              <RowIcon tx={tx} account={account} category={category} />
              <span className="tx-description">
                <strong>{title}</strong>
                <span>{date.getMonth()+1}/{date.getDate()} · {account?.name}</span>
              </span>
              <strong className="tx-amount" data-kind={tx.kind}>{formatMoney(tx.amount, tx.currency, masked)}</strong>
            </div>
          )))}
        </div>
      </section>}
      {!count && !upcoming.length && <p className="tx-no-results">沒有符合條件的交易</p>}
      {days.map(({ date, rows, net }) => (
        <section key={date.getTime()} className="tx-day">
          <h2 className="group-heading">
            <span>{date.getFullYear() !== new Date().getFullYear() && `${date.getFullYear()}年`}
              {date.getMonth() + 1}月{date.getDate()}日</span>
            <span>{formatMoney(net, currency, masked)}
              {showPercent && !openingAt(date).isZero() && ' / ' + percentage(net, openingAt(date))}
            </span>
          </h2>
          <div className="tx-rows">
            {rows.map(({ tx, account, title, detail, kindLabel, category, flowAmount }) => (
              <button type="button" key={tx.id} className="tx-row" onClick={() => onEdit(tx)}>
                <RowIcon tx={tx} account={account} category={category} />
                <span className="tx-description">
                  <strong>{tx.receiptId && <Paperclip size={14} className="inline mr-1" aria-label="有收據" />}{title}</strong>
                  <span>{detail}</span>
                </span>
                <strong className="tx-amount" data-kind={tx.kind}>
                  {title !== kindLabel && <span className="sr-only">{kindLabel}</span>}
                  {formatMoney(tx.amount, tx.currency, masked)}
                  {showPercent && flowAmount && !balanceAt(date).isZero() &&
                    <small title="占當日結餘">{percentage(flowAmount, balanceAt(date))}</small>}
                </strong>
              </button>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
