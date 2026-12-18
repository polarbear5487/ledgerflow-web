import { useMemo, useState } from 'react';
import {
  ArrowDown, ArrowDownUp, ArrowLeftRight, ArrowUp, ChevronDown, Equal, Flag,
  List, Plus, Search, SlidersHorizontal, Tag, Wallet, X, type LucideIcon,
} from 'lucide-react';
import { formatMoney } from '../engine/financeEngine';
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

export function TransactionsView({ data, masked, onEdit, onAdd }: Props) {
  const [filters, setFilters] = useState<ListFilters>({});
  const [searchOpen, setSearchOpen] = useState(false);
  const { days, count, income, expense, net } = useMemo(
    () => transactionList(data, filters, masked), [data, filters, masked]
  );
  const currency = data.settings.primaryCurrency;
  const categories = data.categories.filter(c => c.scope === 'transaction');
  const selections = [
    data.accounts.find(a => a.id === filters.accountId)?.name,
    kinds.find(k => k.id === filters.kind)?.name,
    categories.find(c => c.id === filters.categoryId)?.name,
  ].filter(Boolean).join(' · ');
  const filtered = !!(selections || filters.query?.trim());
  const totals = [
    { label: '流出', Icon: ArrowDown, amount: expense, color: 'var(--red)' },
    { label: '流入', Icon: ArrowUp, amount: income, color: 'var(--green)' },
    { label: '淨額', Icon: Equal, amount: net, color: 'var(--ink)' },
  ].map(item => ({ ...item, text: formatMoney(item.amount, currency, masked) }));

  if (!data.transactions.length) {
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
          <Filter label="帳戶" icon={Wallet} options={data.accounts} value={filters.accountId}
            onChange={accountId => setFilters({ ...filters, accountId })} />
          <Filter label="方向" icon={ArrowDownUp} options={kinds} value={filters.kind}
            onChange={kind => setFilters({ ...filters, kind })} />
          <Filter label="分類" icon={Tag} options={categories} value={filters.categoryId}
            onChange={categoryId => setFilters({ ...filters, categoryId })} />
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
              placeholder={masked ? '商家、備註、分類或帳戶' : '商家、備註、分類、帳戶或金額'}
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
            <button type="button" onClick={() => setFilters({})}>清除篩選</button>
          ) : <span>{currency}</span>}
        </div>
        {count > 0 && (
          <div className="tx-totals" data-long={totals.some(t => t.text.length > 10)}>
            {totals.map(({ label, Icon, text, color }) => (
              <div key={label}>
                <span><Icon color={color} size={15} strokeWidth={2.8} />{label}</span>
                <strong style={{ color }}>{text}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
      {!count && <p className="tx-no-results">沒有符合條件的交易</p>}
      {days.map(({ date, rows, net }) => (
        <section key={date.getTime()} className="tx-day">
          <h2 className="group-heading">
            <span>{date.getFullYear() !== new Date().getFullYear() && `${date.getFullYear()}年`}
              {date.getMonth() + 1}月{date.getDate()}日</span>
            <span>{formatMoney(net, currency, masked)}</span>
          </h2>
          <div className="tx-rows">
            {rows.map(({ tx, account, title, detail, kindLabel, category }) => (
              <button type="button" key={tx.id} className="tx-row" onClick={() => onEdit(tx)}>
                <RowIcon tx={tx} account={account} category={category} />
                <span className="tx-description">
                  <strong>{title}</strong>
                  <span>{detail}</span>
                </span>
                <strong className="tx-amount" data-kind={tx.kind}>
                  {title !== kindLabel && <span className="sr-only">{kindLabel}</span>}
                  {formatMoney(tx.amount, tx.currency, masked)}
                </strong>
              </button>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
