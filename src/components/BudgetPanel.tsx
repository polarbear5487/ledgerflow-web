import { useEffect, useRef, useState, type ReactNode } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowDown, ArrowUp, Bell, Calculator, CalendarClock, Car, ChartNoAxesCombined,
  Check, ChevronRight, CirclePlus, Clapperboard, CreditCard, GripVertical, ListChecks,
  Pencil, Plane, ShoppingCart, TriangleAlert, Utensils, X,
} from 'lucide-react';
import type { AccountGroup, Budget, BudgetResetPeriod, BudgetScopeType, LedgerStoreData } from '../models/types';
import { SUPPORTED_CURRENCIES } from '../models/types';
import { budgetSummary, followsDefaultDay } from '../engine/budgets';
import { dayKey, parseDay } from '../engine/recurring';
import { evaluateExpression, formatMoney } from '../engine/financeEngine';
import { AccountIcon } from './AccountIcon';
import { CalculatorKeypad } from './CalculatorKeypad';
import { categoryVisual } from './categoryIcons';
import { IconCluster } from './HomeView';
import './budget.css';

interface Props {
  data: LedgerStoreData;
  masked: boolean;
  createRequest: number;
  onSave: (item: Budget) => void;
  onDelete: (id: string) => void;
  onReorder: (items: Budget[]) => void;
}

const options = {
  weekly: '每週', monthly: '每月', yearly: '每年', custom: '自訂日期',
};
const scopes = {
  allAccounts: '所有帳戶', accountType: '帳戶類型', accountCategory: '帳戶分類', specificAccount: '指定帳戶',
};
const groups = { liquid: '流動資產', nonLiquid: '非流動資產', liability: '負債' };
const ideas = [
  { name: '買菜', text: '控制每週的食材費', period: 'weekly', Icon: ShoppingCart, color: '#ff9800' },
  { name: '娛樂', text: '電影、遊戲和訂閱', period: 'monthly', Icon: Clapperboard, color: '#b45bda' },
  { name: '交通', text: '通勤、加油和停車', period: 'monthly', Icon: Car, color: '#2487f2' },
] as const;

function newBudget(data: LedgerStoreData, idea?: typeof ideas[number]): Budget {
  const stamp = new Date().toISOString();
  const category = idea && data.categories.find(c => c.name === idea.name && c.scope === 'transaction');
  return {
    id: crypto.randomUUID(), name: idea?.name ?? '', currency: data.settings.primaryCurrency,
    direction: 'expenses', limitAmount: '', resetPeriod: idea?.period ?? 'monthly',
    resetDay: 1, followMonthStart: true, scopeType: 'allAccounts',
    filterCategoryIds: category ? [category.id] : [], filterMerchantIds: [],
    excludeAccountIds: [], excludeCategoryIds: [], excludeMerchantIds: [],
    isPaused: false, notifyEnabled: true, includeUpcoming: false,
    sortOrder: data.budgets.reduce((last, b) => Math.max(last, b.sortOrder), -1) + 1,
    createdAt: stamp, updatedAt: stamp,
  };
}

export function BudgetPanel({ data, masked, createRequest, onSave, onDelete, onReorder }: Props) {
  const [editor, setEditor] = useState<Budget>();
  const [selected, setSelected] = useState<string>();
  const [sorting, setSorting] = useState(false);
  const [dragging, setDragging] = useState<number>();
  const [target, setTarget] = useState<number>();
  const budgets = [...data.budgets].sort((a, b) => a.sortOrder - b.sortOrder);
  const detail = budgets.find(b => b.id === selected);
  useEffect(() => {
    if (!createRequest) return;
    setSorting(false);
    setEditor(newBudget(data));
  }, [createRequest]);

  function move(from: number, to: number) {
    if (to === from || to < 0 || to >= budgets.length) return;
    const items = [...budgets];
    items.splice(to, 0, ...items.splice(from, 1));
    const updatedAt = new Date().toISOString();
    onReorder(items.map((b, sortOrder) => ({ ...b, sortOrder, updatedAt })));
  }

  return <div className="budget-panel">
    {!budgets.length && <>
      <section className="first-account plan-intro">
        <IconCluster Icon={ListChecks} color="#ff9800" icons={[
          [Clapperboard, '#b663cf'], [Car, '#2487f2'], [Plane, '#3daeb9'],
          [Utensils, '#50c270'], [ShoppingCart, '#ff9f12'],
        ]} />
        <h2>把支出掌握在手裡</h2>
        <p>為分類、帳戶或全部支出設定上限，<br />隨時掌握還能用多少。</p>
        <button type="button" className="primary-action" onClick={() => setEditor(newBudget(data))}>
          <CirclePlus fill="white" color="#fb9309" size={26} />建立預算
        </button>
      </section>
      <h2 className="group-heading">點子</h2>
      <div className="home-list">
        {ideas.map(idea => <button type="button" key={idea.name} onClick={() => setEditor(newBudget(data, idea))}>
          <span aria-hidden="true" className="budget-avatar" style={{ backgroundColor: idea.color }}><idea.Icon size={21} /></span>
          <span><strong>{idea.name}</strong><small>{idea.text}</small></span>
          <small>{options[idea.period]}</small><ChevronRight size={18} />
        </button>)}
      </div>
    </>}
    {budgets.length > 1 && <div className="budget-sort">
      <button type="button" aria-pressed={sorting} onClick={() => setSorting(!sorting)}>
        {sorting ? '完成排序' : '調整順序'}
      </button>
    </div>}
    {budgets.map((budget, i) => <div key={budget.id} data-budget-index={i}
      className={'budget-item' + (target === i ? ' budget-target' : '')}>
      {sorting && budgets.length > 1 && <div className="budget-move">
        <button type="button" aria-label={'上移' + budget.name} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp /></button>
        <span onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(i);
        }} onPointerMove={e => {
          if (dragging === undefined) return;
          const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-budget-index]');
          setTarget(over ? Number(over.dataset.budgetIndex) : undefined);
        }} onPointerUp={() => {
          if (dragging !== undefined && target !== undefined) move(dragging, target);
          setDragging(undefined);
          setTarget(undefined);
        }} onPointerCancel={() => { setDragging(undefined); setTarget(undefined); }}><GripVertical />拖曳排序</span>
        <button type="button" aria-label={'下移' + budget.name} disabled={i === budgets.length - 1} onClick={() => move(i, i + 1)}><ArrowDown /></button>
      </div>}
      <button type="button" className="budget-card card-surface" onClick={() => setSelected(budget.id)}>
        <BudgetStats budget={budget} data={data} masked={masked} />
      </button>
    </div>)}
    {editor ? <BudgetEditor data={data} item={editor} onClose={() => setEditor(undefined)}
      onSave={b => { onSave(b); setEditor(undefined); }} /> :
      detail && <BudgetDetail data={data} masked={masked} budget={detail} onSave={onSave}
        onEdit={() => setEditor(detail)} onClose={() => setSelected(undefined)}
        onDelete={() => { onDelete(detail.id); setSelected(undefined); }} />}
  </div>;
}

type CardProps = Pick<Props, 'data' | 'masked'> & { budget: Budget };

function BudgetStats({ budget, data, masked, summary }: CardProps & {
  summary?: ReturnType<typeof budgetSummary>;
}) {
  const stats = summary ?? budgetSummary(data, budget);
  const { phase, used, remaining, dailyAvailable, dailyAverage, daysRemaining, percent, start, end } = stats;
  const account = budget.scopeType === 'specificAccount' ? data.accounts.find(a => a.id === budget.scopeAccountId) : null;
  const category = budget.filterCategoryIds.length === 1 && data.categories.find(c => c.id === budget.filterCategoryIds[0]);
  const visual = category ? categoryVisual(category.name) : { Icon: ListChecks, color: '#ff9800' };
  const income = budget.direction === 'income';
  const over = remaining.isNegative();
  const color = phase === 'paused' ? 'var(--muted)' : income ? 'var(--green)' :
    remaining.lte(0) ? 'var(--red)' : percent.gte(75) ? 'var(--orange)' : 'var(--blue)';
  const date = (d: Date) => (start.getFullYear() === end.getFullYear() ? '' : d.getFullYear() + '年') +
    (d.getMonth() + 1) + '月' + d.getDate() + '日';
  const money = (val: Decimal | string) => formatMoney(val, budget.currency, masked);
  const daily = (val: Decimal) => {
    if (masked || val.isInteger() || !['TWD', 'JPY'].includes(budget.currency)) return money(val);
    const [major, minor] = val.toFixed(2).split('.');
    return money(major) + (minor === '00' ? '' : '.' + minor);
  };
  const status = { paused: '已暫停', before: '尚未開始', after: '已結束', active: '' }[phase];
  return <>
    <span className="budget-title">
      {account ? <AccountIcon icon={account.icon} color={account.iconColor} /> :
        <span className="budget-avatar" style={{ backgroundColor: visual.color }}><visual.Icon size={21} /></span>}
      <span><strong>{budget.name}</strong><small>{date(start)} – {date(end)}</small></span>
      {income && <small>收入</small>}
      {!summary && <ChevronRight size={19} />}
    </span>
    <span className="budget-spend" style={{ color }}>
      <strong>{money(used)}</strong><span>/ {money(budget.limitAmount)}</span>
      {!masked && !data.settings.hidePercentages && <b>{percent.floor().toFixed()}%</b>}
    </span>
    {!masked && <span className="budget-track"><span style={{ width: percent + '%', backgroundColor: color }} /></span>}
    <span className="budget-note" style={{ color }}>
      {status && <b>{status}</b>}
      {!masked && phase !== 'paused' && <>
        {over && !income && <TriangleAlert size={15} />}
        {income && remaining.lte(0) ? '已達標' : (income ? '還差 ' : over ? '超出 ' : '剩餘 ') + money(remaining.abs())}
        {stats.upcomingAmount.gt(0) && <small>含預計入帳</small>}
      </>}
    </span>
    {phase !== 'paused' && <span className="budget-metrics">
      <span><CalendarClock /><b>{daysRemaining}</b>剩餘天數</span>
      <span><CreditCard /><b>{daily(dailyAvailable)}</b>{income ? '每日所需' : '每日預算'}</span>
      <span><ChartNoAxesCombined /><b>{daily(dailyAverage)}</b>日均</span>
    </span>}
  </>;
}

function BudgetSheet({ title, onClose, action, children }: {
  title: string; onClose: () => void; action: ReactNode; children: ReactNode;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={sheet} className="plan-sheet budget-sheet" aria-label={title} onCancel={onClose}>
    <header className="plan-header">
      <button type="button" aria-label="關閉預算" onClick={onClose}><X /></button><h2>{title}</h2>
      {action}
    </header>
    {children}
  </dialog>;
}

function BudgetDetail({ data, masked, budget, onDelete, onClose, onEdit, onSave }: CardProps &
  Pick<Props, 'onSave'> & { onDelete: () => void; onClose: () => void; onEdit: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const stats = budgetSummary(data, budget);
  const income = budget.direction === 'income';
  const changed = (patch: Partial<Budget>) => onSave({ ...budget, ...patch, updatedAt: new Date().toISOString() });
  const current = stats.phase === 'active';
  const projection = income ? (stats.projected.gte(budget.limitAmount) ? '預計可達標' : '預計未達標')
    : stats.projectedOverspend ? '預計超支' : '預計在預算內';
  const money = (n: Decimal) => formatMoney(n, budget.currency, masked);
  return <BudgetSheet title="預算詳情" onClose={onClose}
    action={<button type="button" aria-label="編輯預算" onClick={onEdit}><Pencil size={21} /></button>}>
    <div className="plan-body">
      <div className="budget-card plan-group"><BudgetStats budget={budget} data={data} masked={masked} summary={stats} /></div>
      {current && !masked && <div className="plan-group">
        <div className="plan-row"><span>已入帳</span><strong>{money(stats.used.minus(stats.upcomingAmount))}</strong></div>
        {budget.includeUpcoming && <div className="plan-row"><span>即將入帳</span><strong>{money(stats.upcomingAmount)}</strong></div>}
        <div className="plan-row"><span>{projection}</span><strong>{money(stats.projected)}</strong></div>
      </div>}
      <div className="plan-group">
        <label className="plan-row">計入即將到期的定期交易
          <input type="checkbox" role="switch" className="acc-switch" checked={budget.includeUpcoming}
            onChange={() => changed({ includeUpcoming: !budget.includeUpcoming })} />
        </label>
        <label className="plan-row">額度提醒
          <input type="checkbox" role="switch" className="acc-switch" checked={budget.notifyEnabled}
            onChange={() => changed({ notifyEnabled: !budget.notifyEnabled })} />
        </label>
        {budget.notifyEnabled && !masked && stats.triggeredThresholds.length > 0 && <div className="budget-help">
          <Bell size={15} />
          {income && stats.remaining.lte(0) ? '本期已達收入目標' : stats.remaining.lt(0) ? '本期已超支' :
            '本期剩餘額度已達 ' + stats.triggeredThresholds.join('、') + ' 提醒門檻'}
        </div>}
        <button type="button" className="plan-row budget-pause" onClick={() => changed({ isPaused: !budget.isPaused })}>
          {budget.isPaused ? '恢復預算' : '暫停預算'}
        </button>
      </div>
      {deleting ? <div className="plan-group" role="alertdialog" aria-label="確認刪除預算">
        <p className="budget-help">刪除「{budget.name}」後會保留交易紀錄。確定刪除嗎？</p>
        <button type="button" className="plan-danger" onClick={onDelete}>確認刪除預算</button>
        <button className="budget-pause plan-row" type="button" onClick={() => setDeleting(false)}>取消</button>
      </div> : <button type="button" className="plan-danger" onClick={() => setDeleting(true)}>刪除預算</button>}
    </div>
  </BudgetSheet>;
}

type Choice = { id: string; name: string };
function MultiFilter({ label, choices, selected, onChange }: {
  label: string; choices: Choice[]; selected: string[]; onChange: (ids: string[]) => void;
}) {
  const items = new Map(choices.map(c => [c.id, c.name]));
  for (const id of selected) if (!items.has(id)) items.set(id, '已移除項目');
  if (!items.size) return null;
  return <details className="budget-filter">
    <summary>{label}
      <span>{selected.length ? selected.map(id => items.get(id)).join('、') : '未設定'}</span>
      <ChevronRight size={18} />
    </summary>
    <div className="budget-chips">
      {[...items].map(([id, name]) => <button key={id} type="button" aria-pressed={selected.includes(id)}
        onClick={() => onChange(selected.includes(id) ? selected.filter(v => v !== id) : [...selected, id])}>
        {name}
      </button>)}
    </div>
  </details>;
}

function BudgetEditor({ data, item, onSave, onClose }: Pick<Props, 'data' | 'onSave'> & {
  item: Budget; onClose: () => void;
}) {
  const [budget, setBudget] = useState(item);
  const [amount, setAmount] = useState(() => item.limitAmount ? new Decimal(item.limitAmount).toFixed() : '');
  const [error, setError] = useState('');
  const [keypad, setKeypad] = useState(false);
  const existing = data.budgets.some(b => item.id === b.id);
  const accounts = data.accounts.filter(a => !a.isArchived);
  const accountTypes = data.categories.filter(c => c.scope === 'account');
  const categories = data.categories.filter(c => c.scope === 'transaction');
  const { resetPeriod, resetDay, scopeType, startDate, endDate } = budget;
  const yearMonth = Number(startDate?.slice(5, 7) || 1);
  const numDays = resetPeriod === 'yearly' ? new Date(2000, yearMonth, 0).getDate() : 31;
  const defaultDay = data.settings.monthStartDay ?? 1;

  function change(patch: Partial<Budget>) {
    setError('');
    setBudget(b => ({ ...b, ...patch }));
  }

  function choosePeriod(period: BudgetResetPeriod) {
    const today = new Date();
    const custom = period === 'custom';
    change({
      resetPeriod: period, resetDay: 1, followMonthStart: true,
      startDate: custom ? dayKey(today) : period === 'yearly' ? '2000-01-01' : undefined,
      endDate: custom ? dayKey(new Date(today.getFullYear(), today.getMonth() + 1, 0)) : undefined,
    });
  }

  function chooseScope(scope: BudgetScopeType) {
    change({
      scopeType: scope, scopeAccountGroup: scope === 'accountType' ? 'liquid' : undefined,
      scopeAccountId: scope === 'specificAccount' ? accounts[0]?.id : undefined,
      scopeAccountCategoryId: scope === 'accountCategory' ? accountTypes[0]?.id : undefined,
      excludeAccountIds: scope === 'specificAccount' ? [] : budget.excludeAccountIds,
    });
  }

  function save() {
    const name = budget.name.trim();
    if (!name) return setError('請填寫預算名稱');
    let limit: Decimal;
    try {
      limit = evaluateExpression(amount);
      if (!limit.isFinite() || limit.lte(0)) throw new Error();
    } catch {
      return setError('請輸入大於 0 的預算額度或有效算式');
    }
    if (resetPeriod === 'custom') {
      if (!startDate || !endDate || !parseDay(startDate) || !parseDay(endDate) || startDate > endDate) {
        return setError('請填寫有效的起訖日，結束日不可早於開始日');
      }
    }
    if (scopeType === 'specificAccount' && !accounts.some(a => a.id === budget.scopeAccountId)) {
      return setError('請選擇可用的帳戶');
    }
    if (scopeType === 'accountCategory' && !accountTypes.some(c => c.id === budget.scopeAccountCategoryId)) {
      return setError('請選擇帳戶分類');
    }
    const noAllowed = (included: string[], excluded: string[]) =>
      included.length > 0 && included.every(id => excluded.includes(id));
    if (noAllowed(budget.filterCategoryIds, budget.excludeCategoryIds) ||
        noAllowed(budget.filterMerchantIds, budget.excludeMerchantIds)) {
      return setError('已排除所有指定項目，請調整篩選條件');
    }
    onSave({ ...budget, name, limitAmount: limit.toString(), updatedAt: new Date().toISOString() });
  }

  return <BudgetSheet title={existing ? '編輯預算' : '新預算'} onClose={onClose}
    action={<button type="button" aria-label="儲存預算" onClick={save}><Check size={27} /></button>}>
    <div className="plan-body">
      <div className="plan-group">
        <label className="plan-row">名稱
          <input type="text" aria-label="預算名稱" placeholder="預算名稱" value={budget.name}
            onChange={e => change({ name: e.target.value })} />
        </label>
        <div className="plan-row budget-amount">
          <select aria-label="預算幣別" value={budget.currency} onChange={e => change({ currency: e.target.value })}>
            {SUPPORTED_CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <input type="text" inputMode={keypad ? 'none' : 'decimal'} aria-label="預算額度" placeholder="額度"
            value={amount} onChange={e => { setAmount(e.target.value); setError(''); }} />
          <button type="button" aria-label="計算機" aria-pressed={keypad} onClick={() => setKeypad(!keypad)}>
            <Calculator size={20} />
          </button>
        </div>
        <div className="plan-row">
          <div className="segment w-full">
            <button type="button" aria-pressed={budget.direction === 'expenses'}
              onClick={() => change({ direction: 'expenses' })}>支出上限</button>
            <button type="button" aria-pressed={budget.direction === 'income'}
              onClick={() => change({ direction: 'income' })}>收入目標</button>
          </div>
        </div>
      </div>
      <div className="plan-group">
        <label className="plan-row">重置週期
          <select value={resetPeriod} onChange={e => choosePeriod(e.target.value as BudgetResetPeriod)}>
            {Object.entries(options).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        {resetPeriod === 'weekly' && <label className="plan-row">每週起始日
          <select value={resetDay} onChange={e => change({ resetDay: Number(e.target.value) })}>
            {[...'日一二三四五六'].map((day, i) => <option key={day} value={i}>週{day}</option>)}
          </select>
        </label>}
        {resetPeriod === 'yearly' && <label className="plan-row">起始月份
          <select value={yearMonth} onChange={e => {
            const month = Number(e.target.value);
            change({
              startDate: dayKey(new Date(2000, month - 1, 1)),
              resetDay: Math.min(resetDay, new Date(2000, month, 0).getDate()),
            });
          }}>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}月</option>)}
          </select>
        </label>}
        {(resetPeriod === 'monthly' || resetPeriod === 'yearly') && <>
          <label className="plan-row">起始日
            <select value={resetPeriod === 'monthly' && followsDefaultDay(budget) ? 0 : resetDay}
              onChange={e => change({ resetDay: Number(e.target.value) || defaultDay, followMonthStart: e.target.value === '0' })}>
              {resetPeriod === 'monthly' && <option value={0}>跟隨設定（每月 {defaultDay} 日）</option>}
              {Array.from({ length: numDays }, (_, i) => <option key={i} value={i + 1}>{i + 1} 日</option>)}
            </select>
          </label>
          {(resetPeriod === 'monthly' && followsDefaultDay(budget) ? defaultDay : resetDay) > 28 &&
            <p className="budget-help">當月沒有這一天時，從當月最後一天起算。</p>}
        </>}
        {resetPeriod === 'custom' && <>
          <label className="plan-row">開始日期<input type="date" value={startDate ?? ''}
            onChange={e => change({ startDate: e.target.value })} /></label>
          <label className="plan-row">結束日期<input type="date" min={startDate} value={endDate ?? ''}
            onChange={e => change({ endDate: e.target.value })} /></label>
        </>}
      </div>
      <div className="plan-group">
        <label className="plan-row">納入範圍
          <select value={scopeType} onChange={e => chooseScope(e.target.value as BudgetScopeType)}>
            {Object.entries(scopes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        {scopeType === 'specificAccount' && <label className="plan-row">指定帳戶
          <select value={budget.scopeAccountId ?? ''} onChange={e => change({ scopeAccountId: e.target.value })}>
            {!accounts.some(a => a.id === budget.scopeAccountId) && <option value="">請先建立或選擇帳戶</option>}
            {accounts.map(a => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </label>}
        {scopeType === 'accountCategory' && <label className="plan-row">帳戶分類
          <select value={budget.scopeAccountCategoryId ?? ''} onChange={e => change({ scopeAccountCategoryId: e.target.value })}>
            {accountTypes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>}
        {scopeType === 'accountType' && <label className="plan-row">帳戶類型
          <select value={budget.scopeAccountGroup} onChange={e => change({ scopeAccountGroup: e.target.value as AccountGroup })}>
            {Object.entries(groups).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>}
        <MultiFilter label="指定交易分類" choices={categories} selected={budget.filterCategoryIds}
          onChange={filterCategoryIds => change({ filterCategoryIds })} />
        <MultiFilter label="指定商家" choices={data.merchants} selected={budget.filterMerchantIds}
          onChange={filterMerchantIds => change({ filterMerchantIds })} />
        {scopeType !== 'specificAccount' && <MultiFilter label="排除帳戶" choices={accounts} selected={budget.excludeAccountIds}
          onChange={excludeAccountIds => change({ excludeAccountIds })} />}
        <MultiFilter label="排除交易分類" choices={categories} selected={budget.excludeCategoryIds}
          onChange={excludeCategoryIds => change({ excludeCategoryIds })} />
        <MultiFilter label="排除商家" choices={data.merchants} selected={budget.excludeMerchantIds}
          onChange={excludeMerchantIds => change({ excludeMerchantIds })} />
      </div>
      <div className="plan-group">
        <label className="plan-row">計入即將到期的定期交易
          <input className="acc-switch" type="checkbox" role="switch" checked={budget.includeUpcoming}
            onChange={e => change({ includeUpcoming: e.target.checked })} />
        </label>
        <label className="plan-row">額度提醒
          <input className="acc-switch" type="checkbox" role="switch" checked={budget.notifyEnabled}
            onChange={e => change({ notifyEnabled: e.target.checked })} />
        </label>
        {budget.notifyEnabled && <p className="budget-help">剩餘 50%、25%、10%、5% 及超過額度時，在應用程式內提醒。</p>}
      </div>
    </div>
    {error && <p role="alert" className="plan-error">{error}</p>}
    {keypad && <div className="plan-keypad">
      <CalculatorKeypad expression={amount} onChange={n => { setAmount(n); setError(''); }}
        confirmLabel="計算並儲存預算" onConfirm={save} />
    </div>}
  </BudgetSheet>;
}
