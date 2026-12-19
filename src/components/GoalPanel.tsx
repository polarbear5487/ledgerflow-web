import { useEffect, useRef, useState, type ReactNode } from 'react';
import Decimal from 'decimal.js';
import {
  Banknote, CalendarDays, Car, Check, ChevronRight, CirclePlus, Flag, Globe, House, ImagePlus,
  Landmark, Pencil, Plane, Star, Target, Trash2, X, type LucideIcon,
} from 'lucide-react';
import { SUPPORTED_CURRENCIES, type Goal, type LedgerStoreData } from '../models/types';
import { evaluateExpression, formatMoney } from '../engine/financeEngine';
import { goalDate, goalDetails, goalProgress } from '../engine/goals';
import { CalculatorKeypad } from './CalculatorKeypad';
import { localDay } from '../engine/periods';
import { IconCluster } from './HomeView';
import './goal.css';

interface Props {
  data: LedgerStoreData;
  masked: boolean;
  createRequest: number;
  onSave: (item: Goal) => void;
  onDelete: (id: string) => void;
  onAddAccount: () => void;
}

type Idea = { name: string; description: string; color: string; Icon: LucideIcon };
const ideas: Idea[] = [
  { name: '緊急預備金', description: '預留 3 到 6 個月的生活費', color: '#3faedc', Icon: Landmark },
  { name: '頭期款', description: '為第一間房子存錢', color: '#ac65db', Icon: House },
  { name: '旅行基金', description: '準備下一趟旅程的花費', color: '#219b92', Icon: Plane },
];

function EmptyGoals({ create }: { create: (idea?: Idea) => void }) {
  return <>
    <section className="first-account plan-intro">
      <IconCluster Icon={Target} color="#37a9de"
        icons={[[Flag,'#40b2ea'],[Star,'#f5c321'],[House,'#a261d1'],[Car,'#ff9914'],[Banknote,'#41bf79']]} />
      <h2>訂下你的儲蓄目標</h2>
      <p>為重要的事存錢，<br />隨時查看還差多少就能達標。</p>
      <button type="button" className="primary-action goal-create" onClick={() => create()}>
        <CirclePlus size={26} fill="white" color="#37a9de" />建立目標
      </button>
    </section>
    <h2 className="group-heading">點子</h2>
    <div className="home-list">
      {ideas.map(({ Icon, name, description, color }, i) => (
        <button key={name} type="button" onClick={() => create(ideas[i])}>
          <i className="goal-idea" style={{ backgroundColor: color }} aria-hidden="true"><Icon size={22} /></i>
          <span><strong>{name}</strong><small>{description}</small></span><ChevronRight size={18} />
        </button>
      ))}
    </div>
  </>;
}

const dateLabel = (date: Date) => date.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' });
const blue = '#2e5fa1';

function Cover({ coverImage, coverColor, children }: Pick<Goal, 'coverColor' | 'coverImage'> & { children?: ReactNode }) {
  return <span className="goal-cover" style={{ backgroundColor: coverColor ?? blue }}>
    {coverImage?.startsWith('data:image/jpeg;base64,') && <img src={coverImage} alt="" />}
    {children}
  </span>;
}

type ReadProps = Pick<Props, 'data' | 'masked'> & { goal: Goal };

function GoalCard({ data, goal, masked }: ReadProps) {
  const { percent, completed, value, started, available } = goalProgress(data, goal);
  const currency = goal.currency ?? data.settings.primaryCurrency;
  const hidePercent = data.settings.hidePercentages || masked;
  const date = started ? goal.targetDate ?? goal.startDate : goal.startDate;
  return <span className="goal-card">
    <Cover {...goal} />
    <span className="goal-progress">
      <span className="goal-title">
        <strong>{goal.name}</strong>
        {!available ? <small>請重選帳戶</small> : !started ? <small>尚未開始</small> :
          completed ? <small className="goal-done"><Check size={16} /> 已達標</small> :
            !hidePercent && <b>{percent}%</b>}
      </span>
      <span className="goal-meter" aria-hidden="true">
        {!masked && <span style={{ width: percent + '%', backgroundColor: completed ? 'var(--green)' : goal.coverColor ?? blue }} />}
      </span>
      <span className="goal-figures">
        <span>{available ? formatMoney(value, currency, masked) : '—'} <span>/ {formatMoney(goal.targetAmount, currency, masked)}</span></span>
        <time dateTime={date}>{dateLabel(goalDate(date))}</time>
      </span>
    </span>
  </span>;
}

function GoalSheet({ title, onClose, action, children }: {
  title: string; onClose: () => void; action: ReactNode; children: ReactNode;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className="plan-sheet goal-sheet" ref={sheet} aria-label={title} onCancel={onClose}>
    <header className="plan-header">
      <button type="button" aria-label="關閉目標" onClick={onClose}><X size={26} /></button>
      <h2>{title}</h2>
      {action}
    </header>
    {children}
  </dialog>;
}

function Trend({ values, start }: { values: Decimal[]; start: string }) {
  if (values.length < 2) return null;
  const low = Decimal.min(...values);
  const span = Decimal.max(...values).minus(low);
  const points = values.map((amount, i) => {
    const height = span.isZero() ? 42 : 84 * amount.minus(low).div(span).toNumber();
    return (i * 300 / (values.length - 1)) + ',' + (90 - height);
  });
  return <section className="plan-group goal-trend">
    <h3>儲蓄走勢</h3>
    <svg role="img" aria-label="從開始日期至今天的餘額變化" viewBox="-4 0 308 98">
      {[6, 48, 90].map(y => <path key={y} d={'M0 ' + y + 'h300'} stroke="var(--line)" />)}
      <polyline points={points.join(' ')} stroke="var(--blue)" strokeWidth="3" fill="none" strokeLinejoin="round" />
      <circle cx={300} cy={points[points.length - 1].split(',')[1]} r={4} fill="var(--blue)" />
    </svg>
    <p><span>{dateLabel(goalDate(start))}</span><span>今天</span></p>
  </section>;
}

function GoalDetail({ goal, data, masked, onClose, onEdit, onDelete }: ReadProps & {
  onClose: () => void; onEdit: () => void; onDelete: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const details = goalDetails(data, goal);
  const { completed, available, started, history, remaining, estimate, pace, daily, monthly } = details;
  const account = data.accounts.find(a => a.id === goal.accountId);
  const currency = goal.currency ?? data.settings.primaryCurrency;
  const money = (amount?: Decimal) => amount ? formatMoney(amount, currency, masked) : '—';
  return <GoalSheet title="目標詳情" onClose={onClose}
    action={<button type="button" aria-label="編輯目標" onClick={onEdit}><Pencil size={21} /></button>}>
    <div className="plan-body">
      <GoalCard data={data} goal={goal} masked={masked} />
      <dl className="plan-group goal-data">
        <div><dt>追蹤依據</dt><dd>{goal.trackBasis === 'totalNetWorth' ? '總淨資產' : account?.name ?? '帳戶已刪除'}</dd></div>
        <div><dt>開始日期</dt><dd>{dateLabel(goalDate(goal.startDate))}</dd></div>
        <div><dt>目標日期</dt><dd>{goal.targetDate ? dateLabel(goalDate(goal.targetDate)) : '未設定'}</dd></div>
        {available && <div><dt>還差</dt><dd>{money(remaining)}</dd></div>}
        {available && !completed && daily && <>
          <div><dt>每日需存</dt><dd>{money(daily)}</dd></div>
          <div><dt>每月需存</dt><dd>{money(monthly)}</dd></div>
        </>}
        {available && started && history.length > 1 && <div><dt>日均變化</dt><dd>{money(pace)}</dd></div>}
        {available && started && !completed && <div><dt>預估達標日</dt><dd>{estimate ? dateLabel(estimate) : '尚無法預估'}</dd></div>}
        {completed && goal.completedAt && <div><dt>達標日期</dt><dd className="goal-done">{dateLabel(new Date(goal.completedAt))}</dd></div>}
      </dl>
      {!completed && <p className="goal-info">
        {!available ? '請編輯目標並重新選擇追蹤帳戶。' :
          !started ? '開始日期當天會以實際餘額計算進度。' :
          !goal.targetDate ? '設定目標日期後，即可查看每日與每月需存的金額。' :
          !details.days ? '已超過目標日期。你可以編輯目標，延長儲蓄期限。' :
          '剩餘 ' + details.days + ' 天（含今天）。每月需存金額依剩餘 ' + details.months + ' 個帳務月平均分配。'}
      </p>}
      {!masked && <Trend values={history} start={goal.startDate} />}
      {confirm ? <div className="plan-group goal-confirm" role="alertdialog" aria-label="刪除目標">
        <strong>確定刪除這個目標？</strong>
        <p>帳戶與交易紀錄都會保留。</p>
        <div className="acc-actions">
          <button type="button" onClick={() => setConfirm(false)}>取消</button>
          <button type="button" onClick={onDelete}>確認刪除</button>
        </div>
      </div> : <button type="button" className="plan-danger" onClick={() => setConfirm(true)}><Trash2 size={18} />刪除目標</button>}
    </div>
  </GoalSheet>;
}

// Only a cropped, recompressed JPEG is retained. The original photo and its metadata stay out of the ledger.
async function compressCover(file: File) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 300;
    const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
    const width = canvas.width / scale;
    const height = canvas.height / scale;
    const context = canvas.getContext('2d');
    if (!context) throw new Error();
    context.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2,
      width, height, 0, 0, canvas.width, canvas.height);
    for (const quality of [.8, .6, .4]) {
      const result = canvas.toDataURL('image/jpeg', quality);
      if (result.startsWith('data:image/jpeg;base64,') && result.length <= 128000) return result;
    }
    throw new Error();
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Draft = { editing?: Goal; idea?: Idea };

function GoalEditor({ data, editing, idea, onClose, onSave, onAddAccount }: Draft &
  Pick<Props, 'data' | 'onSave' | 'onAddAccount'> & { onClose: () => void }) {
  const [name, setName] = useState(editing?.name ?? idea?.name ?? '');
  const [color, setColor] = useState(editing?.coverColor ?? idea?.color ?? blue);
  const [photo, setPhoto] = useState(editing?.coverImage);
  const [loading, setLoading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [basis, setBasis] = useState(editing?.trackBasis === 'specificAccount' ? editing.accountId ?? '' : '');
  const [currency, setCurrency] = useState(editing?.currency ?? data.settings.primaryCurrency);
  const [input, setInput] = useState(editing ? new Decimal(editing.targetAmount).toFixed() : '');
  const [start, setStart] = useState(localDay(editing ? goalDate(editing.startDate) : new Date()));
  const [end, setEnd] = useState(editing?.targetDate ? localDay(goalDate(editing.targetDate)) : '');
  const [error, setError] = useState('');
  const accounts = data.accounts.filter(a => a.id === basis || (!a.isArchived && a.group !== 'liability'));
  const account = accounts.find(a => a.id === basis);
  const adding = useRef<Set<string> | null>(null);
  const expression = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const existing = adding.current;
    if (!existing) return;
    const created = data.accounts.find(a => !existing.has(a.id));
    if (!created) return;
    adding.current = null;
    if (created.group === 'liability') {
      setError('儲蓄目標請選擇資產帳戶。');
      return;
    }
    setBasis(created.id);
    setCurrency(created.currency);
  }, [data.accounts]);

  const save = () => {
    if (loading) return;
    if (!name.trim()) return setError('請輸入目標名稱');
    if (basis && !account) return setError('請重新選擇追蹤帳戶');
    if (!start || !Number.isFinite(goalDate(start).getTime())) return setError('請選擇開始日期');
    if (end && end < start) return setError('目標日期不可早於開始日期');
    let amount: Decimal;
    try {
      amount = evaluateExpression(input);
      if (!amount.isFinite() || amount.lte(0)) return setError('請輸入大於 0 的目標金額');
    } catch {
      return setError('請輸入有效的目標金額或算式');
    }
    const now = new Date().toISOString();
    onSave({
      id: editing?.id ?? crypto.randomUUID(), name: name.trim(), targetAmount: amount.toString(),
      currency, startDate: start, targetDate: end || undefined, coverColor: color, coverImage: photo,
      trackBasis: basis ? 'specificAccount' : 'totalNetWorth', accountId: basis || undefined,
      isCompleted: false, createdAt: editing?.createdAt ?? now, updatedAt: now,
    });
    onClose();
  };

  return <GoalSheet title={editing ? '編輯目標' : '新目標'} onClose={onClose}
    action={<button type="button" aria-label="儲存目標" disabled={loading} onClick={save}><Check size={26} /></button>}>
    {error && <p className="plan-error" role="alert">{error}</p>}
    <div className="plan-body" onChange={() => setError('')}>
      <div className="plan-group goal-fields">
        <Cover coverColor={color} coverImage={photo}>
          {data.settings.isProUnlocked && <button className="goal-upload" type="button" disabled={loading}
            onClick={() => file.current?.click()}><ImagePlus size={21} />{loading ? '處理中' : photo ? '更換照片' : '選擇照片'}</button>}
          <input type="file" ref={file} hidden accept="image/png,image/jpeg,image/webp,image/heic,image/heif"
            aria-label="上傳目標照片" onChange={async e => {
              const chosen = e.target.files?.[0];
              if (!chosen) return;
              e.target.value = '';
              setLoading(true);
              try { setPhoto(await compressCover(chosen)); }
              catch { setError('無法讀取照片，請改選 JPEG 或 PNG 圖片。'); }
              finally { setLoading(false); }
            }} />
          {photo ? <button type="button" className="goal-remove" aria-label="移除照片" onClick={() => setPhoto(undefined)}><X size={18} /></button>
            : <label className="goal-color"><span style={{ backgroundColor: color }} />
              <input type="color" aria-label="封面顏色" value={color} onChange={e => setColor(e.target.value)} /></label>}
        </Cover>
        <label className="plan-row goal-name">
          <span>名稱</span>
          <input type="text" maxLength={80} value={name} aria-label="目標名稱" placeholder="目標名稱" onChange={e => setName(e.target.value)} />
        </label>
        <label className="plan-row goal-basis">
          <Globe size={20} />追蹤依據
          <select aria-label="追蹤依據" value={basis} onChange={e => {
            const id = e.target.value;
            if (id === 'new') {
              adding.current = new Set(data.accounts.map(a => a.id));
              onAddAccount();
              return;
            }
            setBasis(id);
            setCurrency(accounts.find(a => a.id === id)?.currency ?? data.settings.primaryCurrency);
          }}>
            <option value="">總淨資產</option>
            {basis && !account && <option value={basis} disabled>帳戶已刪除</option>}
            {accounts.map(a => <option value={a.id} key={a.id}>{a.name} ({a.currency})</option>)}
            <option value="new">＋ 新增帳戶</option>
          </select>
        </label>
        <label className="plan-row goal-amount">
          <select aria-label="目標幣別" value={currency} onChange={e => setCurrency(e.target.value)}>
            {SUPPORTED_CURRENCIES.map(c => <option value={c} key={c}>{c}</option>)}
          </select>
          <input type="text" inputMode="none" aria-label="目標金額" placeholder="0" value={input} ref={expression}
            maxLength={80} onChange={e => setInput(e.target.value)} />
        </label>
        <label className="plan-row"><CalendarDays size={18} />開始日期
          <input type="date" aria-label="開始日期" value={start} onChange={e => setStart(e.target.value)} />
        </label>
        <label className="plan-row"><Flag size={18} />目標日期
          <input type="date" aria-label="目標日期" min={start} value={end} onChange={e => setEnd(e.target.value)} />
        </label>
      </div>
      <p className="goal-info">目標日期可留空。{photo && '封面照片只儲存在本機。'}</p>
    </div>
    <div className="plan-keypad">
      <CalculatorKeypad expression={input} onChange={next => {
        setError('');
        setInput(next);
        expression.current?.scrollIntoView({ block: 'nearest' });
      }} onConfirm={save} confirmLabel="計算並儲存目標" disabled={loading} />
    </div>
  </GoalSheet>;
}

export function GoalPanel({ data, masked, createRequest, onSave, onDelete, onAddAccount }: Props) {
  const [draft, setDraft] = useState<Draft>();
  const [selected, setSelected] = useState<string>();
  const detail = data.goals.find(goal => goal.id === selected);
  useEffect(() => {
    if (createRequest > 0) setDraft({});
  }, [createRequest]);

  return <>
    {!data.goals.length ? <EmptyGoals create={idea => setDraft({ idea })} /> :
      <div className="goal-gallery">
        {data.goals.map(goal => (
          <button type="button" key={goal.id} onClick={() => setSelected(goal.id)}>
            <GoalCard data={data} masked={masked} goal={goal} />
          </button>
        ))}
      </div>}
    {draft ? <GoalEditor {...draft} data={data} onAddAccount={onAddAccount} onClose={() => setDraft(undefined)}
      onSave={item => { onSave(item); setSelected(undefined); }} /> :
      detail && <GoalDetail data={data} goal={detail} masked={masked}
        onEdit={() => setDraft({ editing: detail })} onClose={() => setSelected(undefined)}
        onDelete={() => { onDelete(detail.id); setSelected(undefined); }} />}
  </>;
}
