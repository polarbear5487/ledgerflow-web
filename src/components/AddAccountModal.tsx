import React, { useState } from 'react';
import Decimal from 'decimal.js';
import { X } from 'lucide-react';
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

interface Props {
  primaryCurrency: string;
  ratesToPrimary: Record<string, string>;
  accountCategories: Category[];
  nextSortOrder: number;
  onClose: () => void;
  onSave: (account: Account, startingTx: Transaction) => void;
}

export const AddAccountModal: React.FC<Props> = ({
  primaryCurrency,
  ratesToPrimary,
  accountCategories,
  nextSortOrder,
  onClose,
  onSave,
}) => {
  const [group, setGroup] = useState<AccountGroup>('liquid');
  const [categoryId, setCategoryId] = useState(accountCategories[0]?.id ?? 'acc-cat-0');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('banknote');
  const [iconColor, setIconColor] = useState('#0A84FF');
  const [currency, setCurrency] = useState(primaryCurrency);
  const [tickerSymbol, setTickerSymbol] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [expression, setExpression] = useState('0');
  const [balanceDate, setBalanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [error, setError] = useState('');

  const handleSubmit = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('請輸入帳戶名稱');
      return;
    }
    let startVal: Decimal;
    try {
      startVal = evaluateExpression(expression || '0');
    } catch {
      setError('起始金額算式無效');
      return;
    }

    const now = new Date().toISOString();
    const trimmedTicker = tickerSymbol.trim().toUpperCase();
    const buyPriceDec = purchasePrice.trim() ? new Decimal(purchasePrice.trim()) : undefined;
    const derivedQty =
      trimmedTicker && buyPriceDec && buyPriceDec.gt(0)
        ? startVal.div(buyPriceDec).toString()
        : undefined;

    const accountId = crypto.randomUUID();
    const isoDate = new Date(`${balanceDate}T00:00:00`).toISOString();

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
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center">
      <div className="bg-slate-900 w-full max-w-lg max-h-[92vh] rounded-t-3xl sm:rounded-3xl flex flex-col border border-slate-800">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
          <h2 className="font-semibold text-base">新增帳戶</h2>
          <button
            type="button"
            onClick={handleSubmit}
            className="text-blue-400 font-semibold text-sm disabled:opacity-40"
            disabled={!name.trim()}
          >
            建立
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/15 text-red-300 text-sm">{error}</div>
          )}

          {/* 1. 帳戶類型 */}
          <div className="space-y-2">
            <label className="text-xs text-slate-400">1. 帳戶類型與分類</label>
            <div className="grid grid-cols-3 gap-1 bg-slate-800 p-1 rounded-xl text-sm">
              {[
                { id: 'liquid', label: '流動資產' },
                { id: 'nonLiquid', label: '非流動資產' },
                { id: 'liability', label: '負債' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setGroup(item.id as AccountGroup)}
                  className={`py-2 rounded-lg font-medium transition ${
                    group === item.id ? 'bg-blue-500 text-white' : 'text-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full bg-slate-800 rounded-xl px-3 py-2.5 text-sm outline-none border border-slate-700"
            >
              {accountCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* 2. 名稱與樣式 */}
          <div className="space-y-3">
            <label className="text-xs text-slate-400">2. 名稱、圖示與顏色</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：台幣現金、富邦活存、美股現金"
              className="w-full bg-slate-800 rounded-xl px-3.5 py-2.5 text-sm outline-none border border-slate-700 focus:border-blue-500"
            />
            <div className="flex gap-2 overflow-x-auto pb-1">
              {ACCOUNT_ICON_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIcon(opt.id)}
                  className={`p-1 rounded-xl border-2 transition ${
                    icon === opt.id ? 'border-white' : 'border-transparent opacity-60'
                  }`}
                >
                  <AccountIcon icon={opt.id} color={iconColor} size="sm" />
                </button>
              ))}
            </div>
            <div className="flex gap-3">
              {ACCOUNT_COLOR_OPTIONS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setIconColor(hex)}
                  className={`w-7 h-7 rounded-full transition ${
                    iconColor === hex ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          {/* 3. Ticker 選填 */}
          <div className="space-y-2">
            <label className="text-xs text-slate-400">3. 市場行情代號（選填：股票 / ETF / 加密貨幣）</label>
            <input
              type="text"
              value={tickerSymbol}
              onChange={(e) => setTickerSymbol(e.target.value)}
              placeholder="例如：2330.TW、BTC-USD"
              className="w-full bg-slate-800 rounded-xl px-3.5 py-2.5 text-sm outline-none border border-slate-700"
            />
            {tickerSymbol.trim() && (
              <input
                type="number"
                inputMode="decimal"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                placeholder="買入均價（用於反推持有數量與損益）"
                className="w-full bg-slate-800 rounded-xl px-3.5 py-2.5 text-sm outline-none border border-slate-700"
              />
            )}
          </div>

          {/* 4. 起始餘額與計算機鍵盤 */}
          <div className="space-y-3">
            <label className="text-xs text-slate-400">4. 起始餘額與基準日期</label>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="bg-slate-800 rounded-xl px-3 py-2.5 text-sm outline-none border border-slate-700"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                type="date"
                value={balanceDate}
                onChange={(e) => setBalanceDate(e.target.value)}
                className="bg-slate-800 rounded-xl px-3 py-2.5 text-sm outline-none border border-slate-700"
              />
            </div>

            <div className="bg-slate-800/80 rounded-2xl p-3 flex items-center justify-between border border-slate-700">
              <span className="text-xs text-slate-400">起始金額 ({currency})</span>
              <span className="text-xl font-bold font-mono">{expression || '0'}</span>
            </div>

            <CalculatorKeypad expression={expression} onChange={setExpression} />
          </div>
        </div>
      </div>
    </div>
  );
};
