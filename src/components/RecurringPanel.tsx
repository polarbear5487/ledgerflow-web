import { useEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowDown, ArrowDownUp, ArrowUp, Banknote, CalendarDays, CalendarClock, Check,
  ChevronDown, ChevronRight, CirclePlus, Clock3, CreditCard, House, Pause, Play, Repeat,
  Search, Trash2, Wallet, X, type LucideIcon,
} from 'lucide-react';
import type { Account, LedgerStoreData, RecurringFrequency, RecurringTransaction as Rule } from '../models/types';
import { accountBalance, convertAmount, evaluateExpression, formatMoney, isTickerAccount } from '../engine/financeEngine';
import { addDays, dayKey, monthlyEquivalent, nextOccurrence, parseDay, upcomingTransactions } from '../engine/recurring';
import { AccountIcon } from './AccountIcon';
import { CalculatorKeypad } from './CalculatorKeypad';
import { IconCluster } from './HomeView';
import './recurring.css';

interface Props {
  data: LedgerStoreData;
  masked: boolean;
  createRequest: number;
  onSave: (item: Rule) => void;
  onDelete: (id: string) => void;
  onAddAccount: () => void;
  onUpsertMerchant: (name: string, categoryId?: string) => string | undefined;
}

const frequencies: Record<RecurringFrequency, string> = {
  daily: '每日', weekly: '每週', biweekly: '每兩週', monthly: '每月', quarterly: '每季',
  yearly: '每年', biennial: '每兩年', custom: '自訂',
};
const units = { day: '天', week: '週', month: '個月', year: '年' };
const periods = ['日', '週', '月', '年'] as const;
const ideas = [
  { name: '薪水', category: '薪資', text: '自動記錄每月的收入', Icon: Banknote, color: '#37bf80' },
  { name: '房租 / 房貸', category: '居住', text: '固定的房租或貸款還款', Icon: House, color: '#ff9d14' },
  { name: '訂閱服務', category: '娛樂', text: '串流影音、音樂或軟體', Icon: CreditCard, color: '#b45adb' },
];
const available = (a: Account) => !a.isArchived && !isTickerAccount(a);
const displayDate = (d: Date) => d.toLocaleDateString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric' });
const schedule = (r: Rule) => r.frequency === 'custom'
  ? '每 ' + r.customInterval + ' ' + units[r.customUnit ?? 'day'] : frequencies[r.frequency];

function newRule(data: LedgerStoreData, idea?: typeof ideas[number]): Rule {
  const now = new Date();
  return {
    id: '', name: idea?.name ?? '', accountId: data.accounts.find(available)?.id ?? '',
    direction: idea === ideas[0] ? 'increase' : 'decrease',
    categoryId: data.categories.find(c => c.scope === 'transaction' && c.name === idea?.category)?.id,
    amount: '', frequency: 'monthly', customInterval: 1, note: '', startDate: dayKey(now),
    createdAt: now.toISOString(), updatedAt: now.toISOString(),
  };
}

export function RecurringPanel(props: Props) {
  const { data, createRequest } = props;
  const [editing, setEditing] = useState<Rule>();
  const handled = useRef(0);
  useEffect(() => {
    if (createRequest && handled.current !== createRequest) setEditing(newRule(data));
    handled.current = createRequest;
  }, [data, createRequest]);

  return <>
    {data.recurrings.length ? <RecurringList {...props} onEdit={setEditing} /> : <>
      <section className="first-account">
        <IconCluster Icon={Repeat} color="#1986ff" icons={[[Banknote,'#35bd89'],[CreditCard,'#e2646d'],
          [House,'#ed9e28'],[Repeat,'#2288f5'],[CalendarClock,'#b264db']]} />
        <h2>讓記錄自動化</h2>
        <p>設定定期交易，開啟帳本時<br />自動補記已到期的收支。</p>
        <button type="button" className="primary-action" onClick={() => setEditing(newRule(data))}>
          <CirclePlus fill="white" color="#087cef" size={26} />新增定期交易
        </button>
      </section>
      <h2 className="group-heading">點子</h2>
      <div className="home-list">
        {ideas.map(idea => <button key={idea.name} type="button" onClick={() => setEditing(newRule(data, idea))}>
          <span className="tx-symbol" aria-hidden="true" style={{ backgroundColor: idea.color }}><idea.Icon size={22} /></span>
          <span><strong>{idea.name}</strong><small>{idea.text}</small></span>
          <small>每月</small><ChevronRight size={18} />
        </button>)}
      </div>
    </>}
    {editing && <RuleEditor {...props} initial={editing} onClose={() => setEditing(undefined)} />}
  </>;
}

function Filter({ label, Icon, value, onChange, options }: {
  label: string; Icon: LucideIcon; value: string; onChange: (s: string) => void; options: string[][];
}) {
  return <label className="tx-filter" data-active={!!value}>
    <Icon size={21}/><ChevronDown size={16}/>
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
      {options.map(([id,name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label>;
}

function RecurringList({ data, masked, onEdit }: Props & { onEdit: (r: Rule) => void }) {
  const [account, setAccount] = useState('');
  const [direction, setDirection] = useState('');
  const [order, setOrder] = useState('');
  const [search, setSearch] = useState<string>();
  const [period, setPeriod] = useState<typeof periods[number]>('月');
  const [through, setThrough] = useState('');
  const { primaryCurrency, exchangeRatesToPrimary: ratesToPrimary } = data.settings;
  const now = new Date();
  const tomorrow = dayKey(addDays(now, 1));
  const end = through && parseDay(through);
  const range = end && through >= tomorrow ? end : undefined;
  const scheduled = new Map<string, Decimal>();
  if (range) {
    for (const t of upcomingTransactions(data, range, now)) {
      const id = t.recurringId!;
      scheduled.set(id, (scheduled.get(id) ?? new Decimal(0)).plus(t.primaryAmount));
    }
  }
  const keyword = search?.trim().toLowerCase();
  const rows = data.recurrings.flatMap(rule => {
    if ((account && rule.accountId !== account) || (direction && rule.direction !== direction)) return [];
    if (range && !scheduled.has(rule.id)) return [];
    const a = data.accounts.find(a => a.id === rule.accountId);
    const category = data.categories.find(c => c.id === rule.categoryId)?.name;
    const merchant = data.merchants.find(m => m.id === rule.merchantId)?.name;
    const name = rule.name || merchant || category || rule.note || a?.name || '定期交易';
    if (keyword && ![name, a?.name, category, merchant, rule.note].some(v => v?.toLowerCase().includes(keyword))) return [];
    const next = a && available(a) ? nextOccurrence(rule, now) : undefined;
    let primary = new Decimal(0);
    let price = '';
    if (a) {
      const amount = rule.percentChange
        ? accountBalance(a, data.transactions, now).abs().times(rule.percentChange).div(100) : new Decimal(rule.amount);
      price = rule.percentChange ? (masked ? '••••••' : rule.percentChange + '%') : formatMoney(amount, a.currency, masked);
      primary = convertAmount(amount, a.currency, primaryCurrency, { primaryCurrency, ratesToPrimary });
    }
    const title = !a ? '帳戶不存在' : !available(a) ? '帳戶停用' : rule.isPaused ? '已暫停'
      : !next ? '已結束' : dayKey(next) === tomorrow && data.settings.recurringReminders !== false
        ? '明天入帳' : displayDate(next);
    return [{ rule, a, name, next, primary, price, title }];
  }).sort((a,b) => order === 'amount' ? b.primary.cmp(a.primary)
    : (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity));

  const factor = { 日: new Decimal(12).div('365.2425'), 週: new Decimal(84).div('365.2425'), 月: 1, 年: 12 }[period];
  const totals = [
    { key: 'decrease', title: '支出', Icon: ArrowDown, color: 'var(--red)' },
    { key: 'increase', title: '收入', Icon: ArrowUp, color: 'var(--green)' },
  ].map(item => {
    const total = rows.filter(r => r.next && r.rule.direction === item.key).reduce((sum, row) =>
      sum.plus(range ? scheduled.get(row.rule.id)! : monthlyEquivalent(row.rule, row.primary).times(factor)), new Decimal(0));
    return { ...item, total, text: formatMoney(total, primaryCurrency, masked) };
  });
  const combined = totals[0].total.plus(totals[1].total);
  const legend = totals.filter(t => t.total.gt(0));
  const share = (value: Decimal) => value.div(combined).times(100).toDecimalPlaces(1).toString() + '%';
  return <>
    <section className="card-surface rec-overview">
      <div className="tx-toolbar">
        <Filter Icon={Wallet} label="定期帳戶" value={account} onChange={setAccount}
          options={[[ '', '全部帳戶' ], ...data.accounts.map(a => [a.id, a.name])]} />
        <Filter Icon={ArrowDownUp} label="定期方向" value={direction} onChange={setDirection}
          options={[[ '', '全部方向' ], ['decrease', '支出'], ['increase', '收入']]} />
        <Filter Icon={Clock3} label="定期排序" value={order} onChange={setOrder}
          options={[[ '', '最近入帳日優先' ], ['amount', '金額由高到低']]} />
        <button type="button" className="tx-filter" aria-label="搜尋定期交易" aria-expanded={search !== undefined}
          onClick={() => setSearch(search === undefined ? '' : undefined)}><Search size={21} /></button>
      </div>
      {search !== undefined && <div className="tx-search">
        <Search size={17} /><input type="text" autoFocus placeholder="名稱、商家、分類、備註" aria-label="定期關鍵字"
          value={search} onChange={e => setSearch(e.target.value)} />
        <button type="button" aria-label="關閉搜尋" onClick={() => setSearch(undefined)}><X size={18}/></button>
      </div>}
      {(account || direction || keyword || range) && <div className="tx-caption">
        <span>篩選結果 · {rows.length} 筆</span>
        <button type="button" onClick={() => { setAccount(''); setDirection(''); setSearch(undefined); setThrough(''); }}>清除篩選</button>
      </div>}
      {legend.length ? <>
        <div className="rec-totals">
          {legend.map(t => <div key={t.key}>
            <small>{range ? '預計' : '平均'}{t.title}</small><strong style={{color:t.color}}>{t.text}{!range && ' / ' + period}</strong>
          </div>)}
        </div>
        {!masked && <div className="rec-chart">
          <div className="rec-ring" style={{ background: 'conic-gradient(var(--red) ' + share(totals[0].total) + ',var(--green) 0)' }} />
          <div>{legend.map(t => <div key={t.key} className="rec-legend">
            <i style={{background:t.color}}/><t.Icon size={15}/><b>{t.title}</b>
            <span>{data.settings.hidePercentages ? t.text : share(t.total)}</span>
          </div>)}</div>
        </div>}
      </> : <p className="tx-no-results">{rows.length ? '目前沒有可預估的收支' : '沒有符合的定期交易'}</p>}
      {range && <label className="rec-end">從明天預估至
        <input type="date" aria-label="預估至" value={through} min={tomorrow}
          max={dayKey(addDays(now, 3660))} onChange={e => setThrough(e.target.value)} />
      </label>}
      <div className="rec-units">
        {periods.map(p => <button key={p} type="button" aria-pressed={!range && p === period}
          onClick={() => { setPeriod(p); setThrough(''); }}>{p}</button>)}
        <button type="button" aria-pressed={!!range} aria-label="預估未來定期交易"
          onClick={() => setThrough(range ? '' : dayKey(addDays(now, 30)))}><CalendarDays size={18}/></button>
      </div>
    </section>
    <div className="tx-rows rec-list">
      {rows.map(({ rule, a, name, price, title }) => {
        const expense = rule.direction === 'decrease';
        const Icon = rule.isPaused ? Pause : expense ? ArrowDown : ArrowUp;
        return <button type="button" key={rule.id} className="tx-row" onClick={() => onEdit(rule)}>
          <span className="tx-symbol" style={{ backgroundColor: rule.isPaused ? 'var(--faint)' : expense ? 'var(--red)' : 'var(--green)' }}>
            <Icon size={23} />{a && <span className="tx-badge"><AccountIcon icon={a.icon} color={a.iconColor} size="sm" /></span>}
          </span>
          <span className="tx-description"><strong>{name}</strong><span>{a?.name} · {schedule(rule)}</span></span>
          <span className="tx-amount" data-kind={rule.direction}>{price}<small>{title}</small></span>
        </button>;
      })}
    </div>
    {!!legend.length && !range && <p className="rec-hint">依排程頻率換算平均金額。百分比交易以目前餘額估算。</p>}
  </>;
}

function RuleEditor({ data, initial, onSave, onDelete, onAddAccount, onClose, onUpsertMerchant }: Props & {
  initial: Rule; onClose: () => void;
}) {
  const [item, setItem] = useState(initial);
  const [expression, setExpression] = useState(initial.percentChange ?? initial.amount);
  const [percent, setPercent] = useState(!!initial.percentChange);
  const previousMerchant = data.merchants.find(m => m.id === initial.merchantId)?.name ?? '';
  const [merchant, setMerchant] = useState(previousMerchant);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const saving = useRef(false);
  const accounts = data.accounts.filter(available);
  const account = accounts.find(a => a.id === item.accountId) ?? (!item.accountId ? accounts[0] : undefined);
  const expense = item.direction === 'decrease';
  const liability = account?.group === 'liability';
  const today = dayKey(new Date());
  const categories = data.categories.filter(c => c.scope === 'transaction');
  const patch = (fields: Partial<Rule>) => { setItem(old => ({ ...old, ...fields })); setError(''); };
  const calendarDate = (s: string) => {
    const d = parseDay(s);
    return d ? dayKey(d) : '';
  };

  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function save() {
    if (saving.current || deleting) return;
    if (!account) return setError('請選擇可用的帳戶');
    if (!parseDay(item.startDate) || (item.endDate && (!parseDay(item.endDate) || item.endDate < item.startDate))) {
      return setError('請確認開始日期及結束日期');
    }
    if (item.frequency === 'custom' && (!Number.isSafeInteger(item.customInterval) || item.customInterval < 1)) {
      return setError('間隔請輸入正整數');
    }
    let amount: Decimal;
    try {
      amount = evaluateExpression(expression);
      if (!amount.isFinite() || amount.lte(0)) throw new Error();
    } catch { return setError('請輸入有效且大於零的金額或百分比'); }
    const now = new Date();
    const yesterday = dayKey(addDays(now, -1));
    const resume = initial.isPaused && !item.isPaused && (!item.lastMaterializedDate || item.lastMaterializedDate < yesterday);
    const merchantId = previousMerchant === merchant && item.categoryId === initial.categoryId
      ? initial.merchantId : onUpsertMerchant(merchant, item.categoryId);
    saving.current = true;
    onSave({
      ...item, id: item.id || crypto.randomUUID(), name: item.name?.trim(), accountId: account.id, merchantId,
      note: item.note.trim(), amount: percent ? '0' : amount.toString(),
      percentChange: percent ? amount.toString() : undefined,
      customInterval: item.frequency === 'custom' ? item.customInterval : 1,
      customUnit: item.frequency === 'custom' ? item.customUnit ?? 'day' : undefined,
      lastMaterializedDate: resume ? yesterday : item.lastMaterializedDate,
      createdAt: item.id ? item.createdAt : now.toISOString(), updatedAt: now.toISOString(),
    });
    onClose();
  }

  return <dialog ref={sheet} className="plan-sheet rec-editor" aria-labelledby="rec-title" onCancel={onClose}>
    <header className="plan-header">
      <button type="button" onClick={onClose} aria-label="取消定期交易"><X size={26}/></button>
      <h2 id="rec-title">{initial.id ? '編輯定期交易' : '新增定期交易'}</h2>
      <button type="button" aria-label="儲存定期交易" disabled={deleting || !account || !expression}
        onClick={save}><Check size={27}/></button>
    </header>
    <div ref={form} className="plan-body">
      <div className="segment rec-direction">
        <button type="button" aria-pressed={expense} onClick={() => patch({ direction: 'decrease' })}>
          <ArrowDown size={17} />{liability ? '還款' : '支出'}
        </button>
        <button type="button" aria-pressed={!expense} onClick={() => patch({ direction: 'increase' })}>
          <ArrowUp size={17} />{liability ? '新增債務' : '收入'}
        </button>
      </div>
      <div className="plan-group">
        <label className="plan-row">名稱
          <input type="text" placeholder="選填，例如房租" value={item.name ?? ''} onChange={e => patch({ name:e.target.value })} />
        </label>
        {accounts.length ? <label className="plan-row">
          {account && <AccountIcon icon={account.icon} color={account.iconColor} size="sm" />}帳戶
          <select aria-label="定期交易帳戶" value={account?.id ?? ''} onChange={e => patch({accountId:e.target.value})}>
            {!account && <option value="" disabled>請另選帳戶</option>}
            {accounts.map(a => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </label> : <button className="plan-row w-full justify-center text-blue-500" type="button" onClick={onAddAccount}>
          <CirclePlus size={20}/>新增記帳帳戶
        </button>}
        <div className="plan-row rec-amount">
          {(percent || data.settings.isProUnlocked) &&
            <button type="button" aria-label="百分比" aria-pressed={percent} onClick={() => setPercent(!percent)}>%</button>}
          <span>{percent ? '餘額' : account?.currency ?? data.settings.primaryCurrency}</span>
          <input type="text" inputMode="decimal" aria-label="定期金額" placeholder="0" maxLength={80}
            value={expression} onChange={e => { setExpression(e.target.value); setError(''); }} />
          {percent && '%'}
        </div>
      </div>
      {percent && <p className="rec-hint">按每次入帳前的帳戶餘額絕對值計算，餘額為零會跳過當期。</p>}
      <div className="plan-group">
        <label className="plan-row">重複頻率
          <select value={item.frequency} aria-label="重複頻率" onChange={e => patch({ frequency:e.target.value as RecurringFrequency })}>
            {Object.entries(frequencies).map(([id,name]) => <option value={id} key={id}>{name}</option>)}
          </select>
        </label>
        {item.frequency === 'custom' && <div className="plan-row">每
          <input type="number" aria-label="間隔" inputMode="numeric" min="1" step="1"
            value={item.customInterval || ''} onChange={e => patch({customInterval:Number(e.target.value)})} />
          <select aria-label="間隔單位" value={item.customUnit ?? 'day'} onChange={e => patch({customUnit:e.target.value as Rule['customUnit']})}>
            {Object.entries(units).map(([id,name]) => <option value={id} key={id}>{name}</option>)}
          </select>
        </div>}
        <label className="plan-row">開始日期<input aria-label="開始日期" type="date" value={calendarDate(item.startDate)}
          onChange={e => patch({ startDate:e.target.value })} /></label>
        <label className="plan-row">結束日期<input aria-label="結束日期" type="date" value={calendarDate(item.endDate ?? '')}
          min={calendarDate(item.startDate)} onChange={e => patch({ endDate:e.target.value || undefined })} /></label>
      </div>
      <p className="rec-hint">{item.isPaused ? '暫停期間不會入帳。' : initial.isPaused ? '從今天恢復，暫停期間不補記。'
        : item.lastMaterializedDate ? '已處理至 ' + item.lastMaterializedDate + '，編輯不會修改已入帳的交易。'
        : item.startDate && item.startDate <= today ? '儲存時會補記從開始日期至今天的所有到期交易。' : '到期時自動入帳。'}
        未填結束日期將持續重複。</p>
      <div className="plan-group">
        <label className="plan-row">分類
          <select aria-label="定期分類" value={item.categoryId ?? ''} onChange={e => patch({ categoryId:e.target.value || undefined })}>
            <option value="">未分類</option>
            {categories.map(c => <option key={c.id} value={c.id}>
              {c.parentId ? categories.find(p => p.id === c.parentId)?.name + ' / ' : ''}{c.name}
            </option>)}
          </select>
        </label>
        <label className="plan-row">商家<input type="text" placeholder="選填" value={merchant} list="rec-merchants"
          onChange={e => {
            const name = e.target.value;
            setMerchant(name);
            const m = data.merchants.find(m => m.name.toLowerCase() === name.trim().toLowerCase());
            if (m?.defaultCategoryId) patch({ categoryId:m.defaultCategoryId });
          }} />
          <datalist id="rec-merchants">{data.merchants.map(m => <option key={m.id} value={m.name}/>)}</datalist>
        </label>
        <label className="plan-row">備註<input type="text" placeholder="選填" value={item.note} onChange={e => patch({note:e.target.value})}/></label>
        <label className="plan-row">計入預算<input className="acc-switch" type="checkbox" role="switch"
          checked={item.countInBudget ?? true} onChange={e => patch({ countInBudget:e.target.checked })}/></label>
      </div>
      {initial.id && <div className="acc-actions rec-actions">
        <button type="button" onClick={() => patch({ isPaused:!item.isPaused })}>
          {item.isPaused ? <Play size={17}/> : <Pause size={17}/>}{item.isPaused ? '恢復排程' : '暫停排程'}
        </button>
        <button type="button" onClick={() => setDeleting(true)}><Trash2 size={17}/>刪除排程</button>
      </div>}
    </div>
    {deleting ? <div className="rec-confirm plan-keypad" role="alertdialog" aria-label="刪除定期交易">
      <p>確定刪除排程？已入帳的交易會保留。</p>
      <div className="acc-actions">
        <button type="button" onClick={() => setDeleting(false)}>取消</button>
        <button type="button" onClick={() => { onDelete(initial.id); onClose(); }}>確認刪除</button>
      </div>
    </div> : <div className="plan-keypad">
      {error && <p role="alert" className="plan-error">{error}</p>}
      <CalculatorKeypad expression={expression} onConfirm={save} disabled={!account} onChange={s => {
        setExpression(s);
        setError('');
        if (form.current) form.current.scrollTop = 0;
      }} />
    </div>}
  </dialog>;
}
