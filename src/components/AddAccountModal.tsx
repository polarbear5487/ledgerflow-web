import React, { useEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { CalendarDays, Check, Layers, Pencil, X } from 'lucide-react';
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
import { quoteFields } from '../engine/ticker';
import { PositionPreview, TickerInput, useMarketTicker } from './MarketTicker';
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
  const ticker = useMarketTicker();
  const { quote, symbol } = ticker;
  const [customCategory, setCategoryId] = useState<string>();
  const [customName, setName] = useState<string>();
  const [customIcon, setIcon] = useState<string>();
  const [customCurrency, setCurrency] = useState<string>();
  const investment = quote?.symbol.startsWith('00') ? 'ETF' : '股票';
  const categoryId = customCategory ?? (quote && accountCategories.find(c => c.name === investment)?.id) ??
    accountCategories.find(c => c.id === preset?.categoryId)?.id ?? accountCategories[0]?.id ?? 'acc-cat-0';
  const name = customName ?? quote?.name ?? preset?.name ?? '';
  const icon = customIcon ?? (quote ? 'stock' : preset?.icon ?? 'banknote');
  const currency = customCurrency ?? quote?.currency ?? primaryCurrency;
  const [iconColor, setIconColor] = useState(preset?.iconColor ?? '#0A84FF');
  const [showIcons, setShowIcons] = useState(false);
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
    if (ticker.busy) return setError('請稍候，正在查詢行情');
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

    const trimmedTicker = quote?.symbol ?? symbol;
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
      ...(quote?.currency === currency && quoteFields(quote)),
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
        <button type="button" onClick={handleSubmit} disabled={!name.trim() || ticker.busy} aria-label="建立帳戶">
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
        <TickerInput ticker={ticker} currency={currency} purchase={purchasePrice} onPurchase={setPurchasePrice} />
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
        </div>
        <div className="acc-card">
          <div className="acc-row acc-amount">
            <select aria-label="帳戶幣別" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <div>
              <span>{symbol ? '買入總成本' : '起始餘額'}</span>
              <output aria-label="起始餘額">{expression || '0'}</output>
            </div>
          </div>
          {symbol && <PositionPreview quote={quote} purchase={purchasePrice} expression={expression} currency={currency} />}
        </div>
        <CalculatorKeypad
          expression={expression}
          onChange={(next) => { setError(''); setExpression(next); }}
          onConfirm={handleSubmit}
          confirmLabel="確認建立帳戶"
          disabled={!name.trim() || ticker.busy}
        />
      </div>
    </dialog>
  );
};
