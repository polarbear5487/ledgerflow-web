import React, { useEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { CalendarDays, ChartNoAxesCombined, Check, Layers, Pencil, X } from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type Account,
  type AccountGroup,
  type Category,
  type Transaction,
} from '../models/types';
import { evaluateExpression, getExchangeRate } from '../engine/financeEngine';
import { ACCOUNT_COLOR_OPTIONS, ACCOUNT_ICON_OPTIONS, AccountIcon } from './AccountIcon';
import { CalculatorKeypad } from './CalculatorKeypad';
import { localDateTime } from './EntryFields';
import './account.css';

interface Props {
  preset?: Pick<Account, 'name' | 'icon' | 'iconColor' | 'categoryId' | 'group'>;
  primaryCurrency: string;
  ratesToPrimary: Record<string, string>;
  accountCategories: Category[];
  nextSortOrder: number;
  onClose: () => void;
  onSave: (account: Account, startingTx: Transaction) => void;
}

const groups = [
  { id: 'liquid', label: '流動資產' },
  { id: 'nonLiquid', label: '非流動資產' },
  { id: 'liability', label: '負債' },
] as const;

function localDate(date: Date) {
  return localDateTime(date).slice(0, 10);
}

export const AddAccountModal: React.FC<Props> = ({
  preset,
  primaryCurrency,
  ratesToPrimary,
  accountCategories,
  nextSortOrder,
  onClose,
  onSave,
}) => {
  const sheet = useRef<HTMLDialogElement>(null);
  const [group, setGroup] = useState<AccountGroup>(preset?.group ?? 'liquid');
  const [categoryId, setCategoryId] = useState(preset?.categoryId ?? accountCategories[0]?.id ?? 'acc-cat-0');
  const [name, setName] = useState(preset?.name ?? '');
  const [icon, setIcon] = useState(preset?.icon ?? 'banknote');
  const [iconColor, setIconColor] = useState(preset?.iconColor ?? '#0A84FF');
  const [showIcons, setShowIcons] = useState(false);
  const [currency, setCurrency] = useState(primaryCurrency);
  const [tickerSymbol, setTickerSymbol] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [expression, setExpression] = useState('');
  const [balanceDate, setBalanceDate] = useState(() => localDate(new Date()));
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const handleSubmit = () => {
    const trimmedName = name.trim();
    if (!trimmedName) return setError('請輸入帳戶名稱');
    const startDate = new Date(`${balanceDate}T00:00:00`);
    if (!Number.isFinite(startDate.getTime()) || localDate(startDate) !== balanceDate) {
      return setError('請選擇有效的基準日期');
    }
    let startVal: Decimal;
    try {
      startVal = evaluateExpression(expression || '0');
      if (!startVal.isFinite()) return setError('請輸入有效的餘額');
    } catch {
      return setError('起始餘額算式無效');
    }

    const trimmedTicker = tickerSymbol.trim().toUpperCase();
    let buyPriceDec: Decimal | undefined;
    if (trimmedTicker) {
      try {
        buyPriceDec = new Decimal(purchasePrice.trim());
        if (!buyPriceDec.isFinite() || buyPriceDec.lte(0)) throw new Error();
      } catch {
        return setError('請輸入大於 0 的買入均價');
      }
    }
    const derivedQty = buyPriceDec ? startVal.div(buyPriceDec).toString() : undefined;
    const now = new Date().toISOString();
    const accountId = crypto.randomUUID();
    const isoDate = startDate.toISOString();

    const account: Account = {
      id: accountId,
      group,
      categoryId,
      name: trimmedName,
      icon,
      iconColor,
      currency,
      tickerSymbol: trimmedTicker || undefined,
      purchasePrice: buyPriceDec?.toString(),
      quantity: derivedQty,
      latestMarketPrice: buyPriceDec?.toString(),
      balanceDate: isoDate,
      isArchived: false,
      countInTotals: true,
      sortOrder: nextSortOrder,
      createdAt: now,
      updatedAt: now,
    };

    const rate = getExchangeRate(currency, primaryCurrency, ratesToPrimary);
    const startingTx: Transaction = {
      id: crypto.randomUUID(),
      accountId,
      kind: 'startingValue',
      amount: startVal.toString(),
      currency,
      accountAmount: startVal.toString(),
      primaryAmount: startVal.times(rate).toString(),
      exchangeRateSnapshot: rate.toString(),
      note: '起始餘額',
      dateTime: isoDate,
      countInBudget: false,
      unitPrice: buyPriceDec?.toString(),
      quantity: derivedQty,
      createdAt: now,
      updatedAt: now,
    };

    onSave(account, startingTx);
    onClose();
  };

  return (
    <dialog
      ref={sheet}
      className="acc-sheet"
      aria-labelledby="create-account-title"
      onCancel={onClose}
      onChange={() => setError('')}
    >
      <header className="acc-header">
        <button type="button" onClick={onClose} aria-label="取消新增帳戶"><X size={26} /></button>
        <h2 id="create-account-title">新增帳戶</h2>
        <button type="button" onClick={handleSubmit} disabled={!name.trim()} aria-label="建立帳戶">
          <Check size={27} />
        </button>
      </header>
      {error && <p className="acc-error" role="alert">{error}</p>}
      <div className="acc-body">
        <div className="segment" role="group" aria-label="帳戶類型">
          {groups.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setGroup(item.id)}
              aria-pressed={group === item.id}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="acc-card">
          <div className="acc-row acc-name">
            <button type="button" aria-label="選擇圖示與顏色" aria-expanded={showIcons} onClick={() => setShowIcons(!showIcons)}>
              <AccountIcon icon={icon} color={iconColor} />
              <Pencil size={16} />
            </button>
            <input
              type="text" aria-label="帳戶名稱" placeholder="帳戶名稱"
              value={name} onChange={(e) => setName(e.target.value)}
            />
          </div>
          {showIcons && (
            <div className="acc-custom">
              <div role="group" aria-label="帳戶圖示">
                {ACCOUNT_ICON_OPTIONS.map((opt) => (
                  <button
                    key={opt.id} type="button"
                    aria-pressed={icon === opt.id} aria-label={opt.label}
                    onClick={() => setIcon(opt.id)}
                  >
                    <AccountIcon icon={opt.id} color={iconColor} size="sm" />
                  </button>
                ))}
              </div>
              <div role="group" aria-label="圖示顏色">
                {ACCOUNT_COLOR_OPTIONS.map((hex, index) => (
                  <button
                    key={hex} type="button" aria-pressed={iconColor === hex}
                    aria-label={['藍色', '綠色', '橘色', '紫色', '紅色', '天藍色'][index]}
                    onClick={() => setIconColor(hex)}
                  >
                    <span style={{ backgroundColor: hex }} />
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="acc-row">
            <Layers size={19} /> 帳戶分類
            <select aria-label="帳戶分類" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {accountCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="acc-row">
            <CalendarDays size={19} /> 基準日期
            <span className="acc-date">
              {balanceDate ? new Date(`${balanceDate}T00:00:00`).toLocaleDateString('zh-TW', {
                year: 'numeric', month: 'long', day: 'numeric',
              }) : '選擇日期'}
              <input type="date" aria-label="基準日期" value={balanceDate} onChange={(e) => setBalanceDate(e.target.value)} />
            </span>
          </label>
          <label className="acc-row">
            <ChartNoAxesCombined size={19} /> 行情代號
            <input
              type="text" aria-label="行情代號" placeholder="選填，如 2330.TW" autoCapitalize="characters"
              value={tickerSymbol} onChange={(e) => setTickerSymbol(e.target.value)}
            />
          </label>
          {tickerSymbol.trim() && (
            <label className="acc-row">
              買入均價
              <input
                type="number" inputMode="decimal" aria-label="買入均價" placeholder={currency}
                value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)}
              />
            </label>
          )}
        </div>
        <div className="acc-card">
          <div className="acc-row acc-amount">
            <select aria-label="帳戶幣別" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <div>
              <span>起始餘額</span>
              <output aria-label="起始餘額">{expression || '0'}</output>
            </div>
          </div>
        </div>
        <CalculatorKeypad
          expression={expression}
          onChange={(next) => { setError(''); setExpression(next); }}
          onConfirm={handleSubmit}
          confirmLabel="確認建立帳戶"
          disabled={!name.trim()}
        />
      </div>
    </dialog>
  );
};
