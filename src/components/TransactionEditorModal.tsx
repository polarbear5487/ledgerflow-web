import React, { useEffect, useState } from 'react';
import Decimal from 'decimal.js';
import { ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type Account,
  type Category,
  type Merchant,
  type Transaction,
} from '../models/types';
import {
  accountBalance,
  evaluateExpression,
  findPairedTransaction,
  getExchangeRate,
  isTickerAccount,
} from '../engine/financeEngine';
import { CalculatorKeypad } from './CalculatorKeypad';

interface Props {
  accounts: Account[];
  allTransactions: Transaction[];
  txCategories: Category[];
  merchants: Merchant[];
  primaryCurrency: string;
  ratesToPrimary: Record<string, string>;
  isProUnlocked: boolean;
  preselectedAccountId?: string;
  editingTransaction?: Transaction;
  onClose: () => void;
  onUpsertMerchant: (name: string, categoryId?: string) => string | undefined;
  onSave: (tx: Transaction, isEdit: boolean) => void;
  onDelete: (ids: string[]) => void;
}

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const TransactionEditorModal: React.FC<Props> = ({
  accounts,
  allTransactions,
  txCategories,
  merchants,
  primaryCurrency,
  ratesToPrimary,
  isProUnlocked,
  preselectedAccountId,
  editingTransaction,
  onClose,
  onUpsertMerchant,
  onSave,
  onDelete,
}) => {
  const isEdit = Boolean(editingTransaction);
  const isStartingValue = editingTransaction?.kind === 'startingValue';
  const isTransfer = editingTransaction?.kind === 'transfer';

  const defaultAccount =
    accounts.find((a) => a.id === (editingTransaction?.accountId ?? preselectedAccountId)) ??
    accounts.find((a) => !a.isArchived);

  const [direction, setDirection] = useState<'decrease' | 'increase'>(
    editingTransaction?.kind === 'increase' ? 'increase' : 'decrease'
  );
  const [accountId, setAccountId] = useState(defaultAccount?.id ?? '');
  const [currency, setCurrency] = useState(
    editingTransaction?.currency ?? defaultAccount?.currency ?? primaryCurrency
  );
  const [expression, setExpression] = useState(
    editingTransaction ? new Decimal(editingTransaction.amount).abs().toFixed() : ''
  );
  const [isPercentMode, setIsPercentMode] = useState(Boolean(editingTransaction?.percentChange));
  const [unitPrice, setUnitPrice] = useState(editingTransaction?.unitPrice ?? '');
  const [categoryId, setCategoryId] = useState<string | undefined>(editingTransaction?.categoryId);
  const [dateTimeLocal, setDateTimeLocal] = useState(
    toLocalDateTimeInput(editingTransaction?.dateTime ?? new Date().toISOString())
  );
  const [merchantName, setMerchantName] = useState(() => {
    if (!editingTransaction?.merchantId) return '';
    return merchants.find((m) => m.id === editingTransaction.merchantId)?.name ?? '';
  });
  const [note, setNote] = useState(editingTransaction?.note ?? '');
  const [countInBudget, setCountInBudget] = useState(editingTransaction?.countInBudget ?? true);
  const [error, setError] = useState('');
  const [showDeletePrompt, setShowDeletePrompt] = useState(false);

  const selectedAccount = accounts.find((a) => a.id === accountId);
  const selectableAccounts = accounts.filter((a) => !a.isArchived || a.id === accountId);
  const pairedTx = editingTransaction ? findPairedTransaction(editingTransaction, allTransactions) : undefined;

  // 商家學習：輸入既有商家自動帶入分類
  useEffect(() => {
    const trimmed = merchantName.trim().toLowerCase();
    if (!trimmed) return;
    const matched = merchants.find((m) => m.name.toLowerCase() === trimmed);
    if (matched?.defaultCategoryId) {
      setCategoryId(matched.defaultCategoryId);
    }
  }, [merchantName, merchants]);

  const shiftDays = (delta: number) => {
    const d = new Date(dateTimeLocal);
    d.setDate(d.getDate() + delta);
    setDateTimeLocal(toLocalDateTimeInput(d.toISOString()));
  };

  const handleSave = () => {
    if (!selectedAccount) {
      setError('請先建立至少一個帳戶');
      return;
    }
    let rawVal: Decimal;
    try {
      rawVal = evaluateExpression(expression);
    } catch {
      setError('請輸入有效的算式或金額');
      return;
    }
    if (rawVal.lte(0)) {
      setError('金額必須大於 0');
      return;
    }

    let finalAmount = rawVal;
    let percentVal: string | undefined;
    if (isPercentMode) {
      const bal = accountBalance(selectedAccount, allTransactions);
      finalAmount = bal.times(rawVal.div(100)).abs();
      percentVal = rawVal.toString();
    }

    const toAccountRate = getExchangeRate(currency, selectedAccount.currency, ratesToPrimary);
    const toPrimaryRate = getExchangeRate(currency, primaryCurrency, ratesToPrimary);
    const accAmount = finalAmount.times(toAccountRate);
    const primaryAmount = finalAmount.times(toPrimaryRate);

    const priceDec = unitPrice.trim() ? new Decimal(unitPrice.trim()) : undefined;
    const derivedQty =
      isTickerAccount(selectedAccount) && priceDec && priceDec.gt(0)
        ? accAmount.div(priceDec).toString()
        : undefined;

    const merchantId = onUpsertMerchant(merchantName, categoryId);
    const now = new Date().toISOString();
    const isoDate = new Date(dateTimeLocal).toISOString();

    if (editingTransaction && isStartingValue && editingTransaction.accountId !== selectedAccount.id) {
      setError('起始值交易不可移動到其他帳戶');
      return;
    }

    const tx: Transaction = {
      id: editingTransaction?.id ?? crypto.randomUUID(),
      accountId: selectedAccount.id,
      kind: isEdit
        ? editingTransaction!.kind === 'increase' || editingTransaction!.kind === 'decrease'
          ? direction
          : editingTransaction!.kind
        : direction,
      transferRole: editingTransaction?.transferRole,
      amount: finalAmount.toString(),
      currency,
      accountAmount: accAmount.toString(),
      primaryAmount: primaryAmount.toString(),
      exchangeRateSnapshot: toPrimaryRate.toString(),
      percentChange: percentVal,
      categoryId,
      merchantId,
      note: note.trim(),
      dateTime: isoDate,
      countInBudget: isTransfer ? false : countInBudget,
      transferPairId: editingTransaction?.transferPairId,
      unitPrice: priceDec?.toString(),
      quantity: derivedQty,
      createdAt: editingTransaction?.createdAt ?? now,
      updatedAt: now,
    };

    onSave(tx, isEdit);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center">
      <div className="bg-slate-900 w-full max-w-lg max-h-[92vh] rounded-t-3xl sm:rounded-3xl flex flex-col border border-slate-800">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
          <h2 className="font-semibold text-base">{isEdit ? '編輯交易' : '新增交易'}</h2>
          <button
            type="button"
            onClick={handleSave}
            disabled={!selectedAccount || !expression}
            className="text-blue-400 font-semibold text-sm disabled:opacity-40"
          >
            儲存
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {error && <div className="p-3 rounded-xl bg-red-500/15 text-red-300 text-sm">{error}</div>}

          {/* 1. 方向 */}
          {!isTransfer && !isStartingValue && (
            <div className="grid grid-cols-2 gap-1 bg-slate-800 p-1 rounded-xl text-sm">
              <button
                type="button"
                onClick={() => setDirection('decrease')}
                className={`py-2 rounded-lg font-medium transition ${
                  direction === 'decrease' ? 'bg-rose-500 text-white' : 'text-slate-300'
                }`}
              >
                {selectedAccount?.group === 'liability' ? '還款' : '支出'}
              </button>
              <button
                type="button"
                onClick={() => setDirection('increase')}
                className={`py-2 rounded-lg font-medium transition ${
                  direction === 'increase' ? 'bg-emerald-500 text-white' : 'text-slate-300'
                }`}
              >
                {selectedAccount?.group === 'liability' ? '新增債務' : '收入'}
              </button>
            </div>
          )}

          {/* 2 & 3. 帳戶與金額 */}
          <div className="space-y-3">
            <select
              value={accountId}
              disabled={isStartingValue}
              onChange={(e) => {
                setAccountId(e.target.value);
                const nextAcc = accounts.find((a) => a.id === e.target.value);
                if (nextAcc && !isEdit) setCurrency(nextAcc.currency);
              }}
              className="w-full bg-slate-800 rounded-xl px-3.5 py-2.5 text-sm outline-none border border-slate-700 disabled:opacity-50"
            >
              {selectableAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
            {isStartingValue && (
              <p className="text-xs text-amber-400">起始值交易受規則保護，不可移動至其他帳戶。</p>
            )}

            <div className="bg-slate-800/80 rounded-2xl p-3 flex items-center justify-between border border-slate-700">
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="bg-slate-900 rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none border border-slate-700"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <span className="text-2xl font-bold font-mono">
                {expression ? (isPercentMode ? `${expression}%` : expression) : '0'}
              </span>
            </div>

            {selectedAccount && isTickerAccount(selectedAccount) && (
              <input
                type="number"
                inputMode="decimal"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="成交單價（自動反推買賣數量）"
                className="w-full bg-slate-800 rounded-xl px-3.5 py-2.5 text-sm outline-none border border-slate-700"
              />
            )}

            <CalculatorKeypad
              expression={expression}
              onChange={setExpression}
              isPercentMode={isPercentMode}
              onTogglePercent={() => setIsPercentMode((v) => !v)}
              allowPercentMode={isProUnlocked}
            />
          </div>

          {/* 4. 分類快速 Chips */}
          <div className="space-y-2">
            <label className="text-xs text-slate-400">分類</label>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {txCategories.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryId(selected ? undefined : cat.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium shrink-0 transition ${
                      selected ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5 & 6. 日期、商家與備註 */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftDays(-1)}
                className="p-2.5 rounded-xl bg-slate-800 text-slate-300"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="datetime-local"
                value={dateTimeLocal}
                onChange={(e) => setDateTimeLocal(e.target.value)}
                className="flex-1 bg-slate-800 rounded-xl px-3 py-2 text-sm outline-none border border-slate-700"
              />
              <button
                type="button"
                onClick={() => shiftDays(1)}
                className="p-2.5 rounded-xl bg-slate-800 text-slate-300"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              value={merchantName}
              onChange={(e) => setMerchantName(e.target.value)}
              placeholder="商家（輸入既有商家自動帶入分類）"
              className="w-full bg-slate-800 rounded-xl px-3.5 py-2.5 text-sm outline-none border border-slate-700"
            />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="備註"
              className="w-full bg-slate-800 rounded-xl px-3.5 py-2.5 text-sm outline-none border border-slate-700"
            />
          </div>

          {/* 7. 預算開關 */}
          <label className="flex items-center justify-between bg-slate-800/60 px-4 py-3 rounded-xl">
            <span className="text-sm">計入預算 (Count in Budget)</span>
            <input
              type="checkbox"
              disabled={isTransfer}
              checked={isTransfer ? false : countInBudget}
              onChange={(e) => setCountInBudget(e.target.checked)}
              className="w-5 h-5 accent-blue-500"
            />
          </label>

          {/* 刪除按鈕與轉帳配對防呆 */}
          {isEdit && !showDeletePrompt && (
            <button
              type="button"
              onClick={() => setShowDeletePrompt(true)}
              className="w-full py-3 rounded-xl bg-rose-500/15 text-rose-400 text-sm font-medium flex items-center justify-center gap-2"
            >
              <Trash2 className="w-4 h-4" /> 刪除此交易
            </button>
          )}

          {isEdit && showDeletePrompt && (
            <div className="p-4 rounded-2xl bg-slate-800 border border-rose-500/40 space-y-2.5">
              <p className="text-sm font-medium text-rose-300">
                {pairedTx ? '此筆為配對轉帳，是否連同另一邊轉帳一併刪除？' : '確定要永久刪除此筆交易？'}
              </p>
              <div className="flex flex-col gap-2">
                {pairedTx && (
                  <button
                    type="button"
                    onClick={() => {
                      onDelete([editingTransaction!.id, pairedTx.id]);
                      onClose();
                    }}
                    className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-medium"
                  >
                    連同另一邊轉帳一併刪除
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onDelete([editingTransaction!.id]);
                    onClose();
                  }}
                  className="w-full py-2.5 rounded-xl bg-rose-500/20 text-rose-300 text-sm font-medium"
                >
                  {pairedTx ? '僅刪除此筆' : '確認刪除'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeletePrompt(false)}
                  className="w-full py-2 rounded-xl bg-slate-700 text-slate-200 text-sm"
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
