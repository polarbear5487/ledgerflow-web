import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowDown, ArrowUp, ChevronLeft, ChevronRight, FileSpreadsheet, FolderTree,
  GripVertical, Percent, Plus, Store, Utensils, type LucideIcon,
} from 'lucide-react';
import type { Category, CategoryScope, LedgerStoreData } from '../models/types';
import { formatMoney } from '../engine/financeEngine';
import {
  changeMerchant, interestTotal, merchantSummary, moveCategory, removeCategory, saveCategory,
  tipTotal, transactionCsv, type ManagementPatch,
} from '../engine/management';
import './tools.css';

interface Props {
  data: LedgerStoreData;
  masked?: boolean;
  onUpdate: (patch: ManagementPatch) => void;
  onMerchant: (id: string) => void;
}

function Sheet({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className="acc-sheet tool-sheet" aria-label={title}
      onCancel={e => { e.stopPropagation(); onBack(); }}>
      <header className="acc-header">
        <button type="button" aria-label="返回" onClick={onBack}><ChevronLeft size={26}/></button>
        <h2>{title}</h2>
      </header>
      <div className="acc-body">{children}</div>
    </dialog>
  );
}

function CategoryEditor({ data, onUpdate, category, scope, onBack }: Pick<Props, 'data' | 'onUpdate'> & {
  category?: Category; scope: CategoryScope; onBack: () => void;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const [parentId, setParent] = useState(category?.parentId ?? '');
  const [target, setTarget] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState('');
  const others = data.categories.filter(c => c.scope === scope && c.id !== category?.id);
  const hasChildren = !!category && others.some(c => c.parentId === category.id);
  const usedByAccount = scope === 'account' && category && (data.accounts.some(a => a.categoryId === category.id) ||
    data.budgets.some(b => b.scopeAccountCategoryId === category.id));
  const usedByBudget = category && data.budgets.some(b => b.filterCategoryIds.includes(category.id) || b.excludeCategoryIds.includes(category.id));
  const count = category && data.transactions.filter(t => t.categoryId === category.id || t.subcategoryId === category.id).length;
  const save = () => {
    try {
      if (deleting && category) onUpdate(removeCategory(data, category.id, target || undefined));
      else onUpdate({ categories: saveCategory(data.categories, scope, name, parentId || undefined, category?.id) });
      onBack();
    } catch (err) { setMessage((err as Error).message); }
  };
  return (
    <Sheet title={deleting ? '刪除分類' : category ? '編輯分類' : '新增分類'} onBack={onBack}>
      {deleting ? <>
        <div className="acc-card acc-padded">
          <strong>刪除「{category?.name}」？</strong>
          <p className="acc-description">
            {scope === 'account' ? '帳戶與交易紀錄都會保留。' : '相關的 ' + count + ' 筆交易會保留，商家與定期交易的分類也會一併更新。'}
            {hasChildren && '子分類將成為獨立分類。'}
            {usedByBudget && '若移除預算的最後一個篩選條件、排除條件或出現條件衝突，將先暫停該預算。'}
          </p>
          <label className="acc-row">原有資料
            <select value={target} aria-label="分類移轉" onChange={e => setTarget(e.target.value)}>
              <option value="" disabled={!!usedByAccount}>{usedByAccount ? '請選擇替代分類' : '清除分類'}</option>
              {others.map(c => <option key={c.id} value={c.id}>移至{c.name}</option>)}
            </select>
          </label>
          <div className="acc-actions">
            <button type="button" onClick={() => { setDeleting(false); setMessage(''); }}>取消</button>
            <button type="button" className="tool-danger" disabled={!!usedByAccount && !target} onClick={save}>確認刪除</button>
          </div>
        </div>
      </> : <>
        <div className="acc-card">
          <label className="acc-row">分類名稱
            <input aria-label="分類名稱" placeholder="輸入名稱" value={name} onChange={e => setName(e.target.value)} />
          </label>
          {!hasChildren && <label className="acc-row">上層分類
            <select aria-label="上層分類" value={parentId} onChange={e => setParent(e.target.value)}>
              <option value="">無，設為主分類</option>
              {others.filter(c => !c.parentId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>}
        </div>
        <div className="acc-actions">
          {category && (scope !== 'account' || others.length > 0) && <button type="button" className="tool-danger"
            onClick={() => { setDeleting(true); setMessage(''); }}>刪除分類</button>}
          <button type="button" className="acc-primary" onClick={save}>儲存分類</button>
        </div>
      </>}
      {message && <p role="alert" className="acc-error">{message}</p>}
    </Sheet>
  );
}

function Categories({ data, onUpdate }: Pick<Props, 'data' | 'onUpdate'>) {
  const [scope, setScope] = useState<CategoryScope>('transaction');
  const [editing, setEditing] = useState<Category | 'new'>();
  const [dragging, setDragging] = useState('');
  const items = data.categories.filter(c => c.scope === scope);
  const move = (item: Category, id?: string) => {
    if (!id || item.id === id) return;
    const categories = moveCategory(data.categories, item.id, id);
    if (categories !== data.categories) onUpdate({ categories });
  };
  return <>
    <div className="segment">
      <button type="button" aria-pressed={scope === 'transaction'} onClick={() => setScope('transaction')}>交易分類</button>
      <button type="button" aria-pressed={scope === 'account'} onClick={() => setScope('account')}>帳戶分類</button>
    </div>
    <div className="acc-actions">
      <button type="button" className="acc-primary" onClick={() => setEditing('new')}><Plus size={18}/>新增分類</button>
    </div>
    <p className="acc-description">點名稱編輯，拖曳左側圖示或用箭頭調整同層順序。</p>
    <div className="acc-card">
      {items.map(item => {
        const siblings = items.filter(c => c.parentId === item.parentId);
        const index = siblings.indexOf(item);
        return <div key={item.id} className="acc-row tool-category" data-child={!!item.parentId}
          data-cid={item.id} data-dragged={dragging === item.id}>
          <span aria-hidden="true" className="tool-drag" onPointerDown={e => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(item.id);
          }} onPointerMove={e => {
            if (dragging !== item.id) return;
            const other = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-cid]');
            move(item, other?.dataset.cid);
          }} onLostPointerCapture={() => setDragging('')}><GripVertical size={18}/></span>
          <button type="button" onClick={() => setEditing(item)}>{item.name}</button>
          <button aria-label={item.name + '上移'} type="button" disabled={!index}
            onClick={() => move(item, siblings[index - 1]?.id)}><ArrowUp size={18}/></button>
          <button aria-label={item.name + '下移'} type="button" disabled={index === siblings.length - 1}
            onClick={() => move(item, siblings[index + 1]?.id)}><ArrowDown size={18}/></button>
        </div>;
      })}
    </div>
    {editing && <CategoryEditor data={data} scope={scope} onUpdate={onUpdate}
      category={editing === 'new' ? undefined : editing} onBack={() => setEditing(undefined)} />}
  </>;
}

function Merchants({ data, masked, onUpdate, onMerchant }: Props) {
  const [sort, setSort] = useState<'expense' | 'recent' | 'name'>('expense');
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState('');
  const list = useMemo(() => merchantSummary(data, sort), [data, sort]);
  const selected = list.find(m => m.id === id);
  const choose = (m: typeof list[number]) => {
    setId(m.id);
    setName(m.name);
    setCategory(m.defaultCategoryId ?? '');
    setConfirm(false);
    setMessage('');
  };
  const save = () => {
    if (!selected) return;
    try {
      const patch = changeMerchant(data, id, name, category || undefined);
      if (patch.transactions && selected.count && !confirm) {
        setMessage('');
        setConfirm(true);
        return;
      }
      onUpdate(patch);
      setId('');
    } catch (error) { setMessage((error as Error).message); }
  };
  if (!list.length) return <p className="acc-padded acc-card acc-description">新增收支時填入商家名稱，就能在這裡管理預設分類。</p>;
  return <>
    <div className="segment">
      {([['expense', '支出最多'], ['recent', '最近交易'], ['name', '名稱']] as const).map(([key, label]) =>
        <button type="button" key={key} aria-pressed={sort === key} onClick={() => setSort(key)}>{label}</button>)}
    </div>
    <div className="acc-card tool-list">
      {list.map(m => <button type="button" className="acc-row" key={m.id} onClick={() => choose(m)}>
        <span>{m.name}<small>{m.count} 筆交易</small></span>
        <b>{formatMoney(m.spent, data.settings.primaryCurrency, masked)}</b><ChevronRight size={18}/>
      </button>)}
    </div>
    {selected && <Sheet title="商家資料" onBack={() => setId('')}>
      <div className="acc-card">
        <label className="acc-row">商家名稱
          <input value={name} aria-label="商家名稱" onChange={e => setName(e.target.value)} />
        </label>
        <label className="acc-row">預設分類
          <select value={category} aria-label="預設分類" onChange={e => { setCategory(e.target.value); setConfirm(false); }}>
            <option value="">未分類</option>
            {data.categories.filter(c => c.scope === 'transaction').map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>
      {confirm ? <div className="acc-card acc-padded" role="alert">
        <p>這會覆寫「{selected.name}」全部 {selected.count} 筆交易的分類，並清除原本的子分類。要繼續嗎？</p>
        <div className="acc-actions">
          <button type="button" onClick={() => setConfirm(false)}>取消</button>
          <button type="button" className="acc-primary" onClick={save}>確認套用</button>
        </div>
      </div> : <div className="acc-actions">
        <button type="button" onClick={() => onMerchant(id)}>查看交易</button>
        <button type="button" className="acc-primary" onClick={save}>儲存商家</button>
      </div>}
      {message && <p className="acc-error" role="alert">{message}</p>}
    </Sheet>}
  </>;
}

function Estimate({ tip, currency }: { tip: boolean; currency: string }) {
  const [value, setValue] = useState('');
  const [rate, setRate] = useState(tip ? '10' : '2');
  const [count, setCount] = useState('1');
  const [frequency, setFrequency] = useState(0);
  const input = (label: string, field: string, update: (next: string) => void, whole = false) => (
    <label className="acc-row">{label}
      <input type="text" inputMode={whole ? 'numeric' : 'decimal'} value={field} placeholder="0" maxLength={18}
        aria-label={label} onChange={e => update(e.target.value)} />
    </label>
  );
  const money = (d: Decimal) => formatMoney(d, currency);
  const estimate = () => {
    if (!value) return <p className="acc-description">{tip ? '輸入帳單金額，試算小費與每人分攤金額。' : '輸入本金，試算利息與到期本利和。'}</p>;
    if (![value, rate].every(s => /^\d+\.?\d*$/.test(s)) || !/^\d+$/.test(count)) {
      return <p className="acc-error">請輸入有效數字</p>;
    }
    try {
      if (tip) {
        const result = tipTotal(new Decimal(value), new Decimal(rate), Number(count));
        return <><span>每人約付</span><strong>{money(result.each)}</strong>
          <span>小費 {money(result.tip)} · 合計 {money(result.total)}</span></>;
      }
      const result = interestTotal(new Decimal(value), new Decimal(rate), Number(count), frequency);
      return <><span>到期本利和</span><strong>{money(result.total)}</strong>
        <span>利息 {money(result.interest)}</span></>;
    } catch (error) { return <p className="acc-error">{(error as Error).message}</p>; }
  };
  return <>
    <div className="acc-card">
      {input(tip ? '帳單金額' : '本金', value, setValue)}
      {input(tip ? '小費比例 (%)' : '年利率 (%)', rate, setRate)}
      {input(tip ? '分攤人數' : '年期', count, setCount, true)}
      {!tip && <label className="acc-row">計息方式
        <select aria-label="計息方式" value={frequency} onChange={e => setFrequency(Number(e.target.value))}>
          <option value={0}>單利</option><option value={1}>年複利</option>
          <option value={4}>季複利</option><option value={12}>月複利</option>
        </select>
      </label>}
    </div>
    <div className="acc-card acc-padded tool-output" aria-live="polite">{estimate()}</div>
  </>;
}

const links: [string, LucideIcon][] = [
  ['分類管理', FolderTree], ['商家管理', Store], ['小費計算機', Utensils], ['利息計算機', Percent],
];

export function LedgerTools(props: Props) {
  const [tool, setTool] = useState('');
  const [notice, setNotice] = useState('');
  const exportCsv = () => {
    try {
      const csv = transactionCsv(props.data);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'LedgerFlow-' + new Date().toLocaleDateString('sv-SE') + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setNotice('已產生截至今天的交易明細，支出與轉出以負數顯示。');
    } catch {
      setNotice('無法產生 CSV，請檢查帳本內容和瀏覽器下載設定。');
    }
  };
  return <section className="acc-section">
    <h3>帳本工具</h3>
    <div className="acc-card tool-list">
      {links.map(([title, Icon]) => <button type="button" className="acc-row" key={title} onClick={() => setTool(title)}>
        <Icon size={20}/><span>{title}</span><ChevronRight size={18}/>
      </button>)}
      <button className="acc-row" type="button" onClick={exportCsv}>
        <FileSpreadsheet size={20}/><span>匯出交易 CSV<small>含截至今天的金額與地點</small></span><ChevronRight size={18}/>
      </button>
    </div>
    {notice && <p className="acc-description" role="status">{notice}</p>}
    {tool && <Sheet title={tool} onBack={() => setTool('')}>
      {tool === '分類管理' ? <Categories {...props}/> : tool === '商家管理' ? <Merchants {...props}/>
        : <Estimate tip={tool === '小費計算機'} currency={props.data.settings.primaryCurrency}/>}
    </Sheet>}
  </section>;
}
