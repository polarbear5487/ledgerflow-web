import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { Account, Transaction } from '../models/types';
import {
  createTransferPair,
  evaluateExpression,
  formatMoney,
  getExchangeRate,
} from '../engine/financeEngine';
import { CalculatorKeypad } from './CalculatorKeypad';

interface Props {
  sourceAccount: Account;
  accounts: Account[];
  primaryCurrency: string;
  ratesToPrimary: Record<string, string>;
  onClose: () => void;
  onSave: (txs: Transaction[]) => void;
}

export const TransferModal: React.FC<Props> = ({
  sourceAccount,
  accounts,
  primaryCurrency,
  ratesToPrimary,
  onClose,
  onSave,
}) => {
  const destinations = accounts.filter((a) => a.id !== sourceAccount.id && !a.isArchived);
  const [destId, setDestId] = useState(destinations[0]?.id ?? '');
  const [expression, setExpression] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const destAccount = destinations.find((a) => a.id === destId);

  const convertedPreview = useMemo(() => {
    if (!destAccount || destAccount.currency === sourceAccount.currency) return null;
    try {
      const val = evaluateExpression(expression);
      const rate = getExchangeRate(sourceAccount.currency, destAccount.currency, ratesToPrimary);
      return formatMoney(val.times(rate), destAccount.currency);
    } catch {
      return null;
    }
  }, [destAccount, expression, ratesToPrimary, sourceAccount.currency]);

  const handleConfirm = () => {
    if (!destAccount) {
      setError('找不到可轉入的目標帳戶');
      return;
    }
    try {
      const srcAmount = evaluateExpression(expression);
      if (srcAmount.lte(0)) {
        setError('轉帳金額必須大於 0');
        return;
      }
      const crossRate = getExchangeRate(sourceAccount.currency, destAccount.currency, ratesToPrimary);
      const pair = createTransferPair({
        source: sourceAccount,
        destination: destAccount,
        sourceAmount: srcAmount,
        destinationAmount: srcAmount.times(crossRate),
        primaryCurrency,
        ratesToPrimary,
        dateTime: new Date().toISOString(),
        note: note.trim(),
      });
      onSave(pair);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '轉帳失敗');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center">
      <div className="bg-slate-900 w-full max-w-lg max-h-[90vh] rounded-t-3xl sm:rounded-3xl flex flex-col border border-slate-800">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <button type="button" onClick={onClose} className="text-slate-400">
            <X className="w-5 h-5" />
          </button>
          <h2 className="font-semibold text-base">帳戶轉帳</h2>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!destAccount || !expression}
            className="text-blue-400 font-semibold text-sm disabled:opacity-40"
          >
            確認轉帳
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {error && <div className="p-3 rounded-xl bg-red-500/15 text-red-300 text-sm">{error}</div>}

          <div className="bg-slate-800/60 rounded-xl px-4 py-3 flex justify-between text-sm">
            <span className="text-slate-400">轉出帳戶</span>
            <span className="font-medium">{sourceAccount.name} ({sourceAccount.currency})</span>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">轉入帳戶</label>
            <select
              value={destId}
              onChange={(e) => setDestId(e.target.value)}
              className="w-full bg-slate-800 rounded-xl px-3.5 py-2.5 text-sm outline-none border border-slate-700"
            >
              {destinations.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
              ))}
            </select>
          </div>

          <div className="bg-slate-800/80 rounded-2xl p-3 flex items-center justify-between border border-slate-700">
            <span className="text-xs text-slate-400">轉出金額 ({sourceAccount.currency})</span>
            <span className="text-2xl font-bold font-mono">{expression || '0'}</span>
          </div>

          {convertedPreview && (
            <div className="text-xs text-blue-400 text-right">
              換算入帳 ({destAccount?.currency})：{convertedPreview}
            </div>
          )}

          <CalculatorKeypad expression={expression} onChange={setExpression} />

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="備註（選填）"
            className="w-full bg-slate-800 rounded-xl px-3.5 py-2.5 text-sm outline-none border border-slate-700"
          />
        </div>
      </div>
    </div>
  );
};
