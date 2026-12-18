import { useState } from 'react';
import { ChevronLeft, ChevronRight, Ellipsis, HelpCircle } from 'lucide-react';
import type { Account, Category } from '../models/types';
import { AccountIcon } from './AccountIcon';
import { categoryVisual } from './categoryIcons';

export function localDateTime(d: Date) {
  const pad = (v: number) => String(v).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()) +
    'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

export function DateRow({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const date = new Date(value);
  const valid = Number.isFinite(date.getTime());
  const shift = (delta: number) => {
    const d = valid ? new Date(date) : new Date();
    d.setDate(d.getDate() + delta);
    onChange(localDateTime(d));
  };
  return (
    <div className="entry-row entry-date">
      <button type="button" onClick={() => shift(-1)} aria-label="前一天"><ChevronLeft /></button>
      <label>
        {valid && <span>週{'日一二三四五六'[date.getDay()]}</span>}
        <span className="entry-date-label">{valid ? date.toLocaleDateString('zh-TW', {
          year: 'numeric', month: 'long', day: 'numeric',
        }) : '選擇日期'}</span>
        <input type="datetime-local" aria-label="交易日期與時間" value={value}
          onChange={(e) => onChange(e.target.value)} />
      </label>
      <button type="button" onClick={() => shift(1)} aria-label="後一天"><ChevronRight /></button>
    </div>
  );
}

type PickerProps = {
  label: string;
  value: string;
  accounts: Account[];
  categories: Category[];
  onChange: (id: string) => void;
  disabled?: boolean;
};

export function AccountPicker({ label, value, accounts, categories, onChange, disabled }: PickerProps) {
  const account = accounts.find((a) => a.id === value);
  const category = categories.find((c) => c.id === account?.categoryId);
  return (
    <label className="entry-row entry-picker">
      {account ? <>
        <AccountIcon color={account.iconColor} icon={account.icon} />
        <span className="min-w-0 flex-1">
          <strong className="block truncate">{account.name}</strong>
          <small>{category?.name ?? label} · {account.currency}</small>
        </span>
      </> : <>
        <HelpCircle size={24} className="mx-2" />
        <span className="flex-1">選擇{label}</span>
      </>}
      {!disabled && <ChevronRight size={19} />}
      <select aria-label={label} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}>
        {!account && <option value="" disabled>選擇{label}</option>}
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
      </select>
    </label>
  );
}

export function CategoryPicker({ categories, income, value, onChange }: {
  categories: Category[]; income: boolean; value?: string; onChange: (id?: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const preferred = income ? ['薪資', '自由接案', '投資收益', '禮物'] : ['餐飲', '交通', '課程', '買菜'];
  const ordered = [...categories].sort((a, b) => {
    const score = (c: Category) => preferred.includes(c.name) ? preferred.indexOf(c.name) : 4;
    return score(a) - score(b);
  });
  const selected = ordered.find((item) => item.id === value);
  const shortcuts = ordered.slice(0, 4);
  if (selected && !shortcuts.includes(selected)) shortcuts[3] = selected;
  return (
    <div className="entry-categories" role="group" aria-label="交易分類">
      {(expanded ? ordered : shortcuts).map((item) => {
        const { Icon, color } = categoryVisual(item.name);
        const active = value === item.id;
        return <button type="button" key={item.id} aria-pressed={active}
          onClick={() => { onChange(active ? undefined : item.id); setExpanded(false); }}>
          <span style={active ? { background: color, color: 'white' } : {}}><Icon /></span>
          {item.name}
        </button>;
      })}
      {categories.length > 4 && <button type="button" aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}>
        <span><Ellipsis /></span>{expanded ? '收合' : '更多'}
      </button>}
    </div>
  );
}
