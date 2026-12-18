import React, { useState } from 'react';
import Decimal from 'decimal.js';
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { Account, Transaction } from '../models/types';
import {
  accountBalance,
  evaluateExpression,
  formatMoney,
  getExchangeRate,
  tickerPerformance,
} from '../engine/financeEngine';

interface Props {
  account: Account;
  allTransactions: Transaction[];
  primaryCurrency: string;
  ratesToPrimary: Record<string, string>;
  isAmountMasked: boolean;
  onBack: () => void;
  onAddTransaction: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenTransfer: () => void;
  onUpdateAccount: (id: string, patch: Partial<Account>) => void;
  onAddAdjustment: (tx: Transaction) => void;
  onDeleteAccount: (id: string) => void;
}

export const AccountDetailView: React.FC<Props> = ({
  account,
  allTransactions,
  primaryCurrency,
  ratesToPrimary,
  isAmountMasked,
  onBack,
  onAddTransaction,
  onEditTransaction,
  onOpenTransfer,
  onUpdateAccount,
  onAddAdjustment,
  onDeleteAccount,
}) => {
  const [showValuationBox, setShowValuationBox] = useState(false);
  const [newValInput, setNewValInput] = useState('');
  const [showArchivePrompt, setShowArchivePrompt] = useState(false);
  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);

  const accountTxs = allTransactions
    .filter((t) => t.accountId === account.id)
    .sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());

  const currentBal = accountBalance(account, allTransactions);
  const perf = tickerPerformance(account, allTransactions);

  const applyValuation = () => {
    try {
      const targetVal = evaluateExpression(newValInput);
      const delta = targetVal.minus(currentBal);
      if (delta.isZero()) {
        setShowValuationBox(false);
        return;
      }
      const now = new Date().toISOString();
      const rate = getExchangeRate(account.currency, primaryCurrency, ratesToPrimary);
      onAddAdjustment({
        id: crypto.randomUUID(),
        accountId: account.id,
        kind: 'adjustment',
        amount: delta.toString(),
        currency: account.currency,
        accountAmount: delta.toString(),
        primaryAmount: delta.times(rate).toString(),
        exchangeRateSnapshot: rate.toString(),
        note: '估值調整',
        dateTime: now,
        countInBudget: false,
        createdAt: now,
        updatedAt: now,
      });
      setShowValuationBox(false);
    } catch {
      // ignore invalid input
    }
  };

  const txLabel = (tx: Transaction) => {
    if (tx.note) return tx.note;
    if (tx.kind === 'startingValue') return '起始餘額';
    if (tx.kind === 'adjustment') return '估值調整';
    if (tx.kind === 'transfer') return tx.transferRole === 'outgoing' ? '轉出' : '轉入';
    if (tx.kind === 'increase') return account.group === 'liability' ? '新增債務' : '收入';
    return account.group === 'liability' ? '還款' : '支出';
  };

  const signedAmount = (tx: Transaction) => {
    const absText = formatMoney(new Decimal(tx.accountAmount).abs(), account.currency, isAmountMasked);
    if (isAmountMasked) return absText;
    if (tx.kind === 'decrease') return `-${absText}`;
    if (tx.kind === 'transfer') return tx.transferRole === 'outgoing' ? `-${absText}` : `+${absText}`;
    if (tx.kind === 'adjustment') return new Decimal(tx.accountAmount).gte(0) ? `+${absText}` : `-${absText}`;
    return `+${absText}`;
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 text-blue-400 text-sm font-medium"
        >
          <ArrowLeft className="w-4 h-4" /> 返回首頁
        </button>
        <h1 className="font-semibold text-base">{account.name}</h1>
        <div className="w-16" />
      </div>

      {/* 餘額卡 */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
        <div>
          <p className="text-xs text-slate-400">{account.isArchived ? '已封存帳戶' : '目前餘額'}</p>
          <p className="text-3xl font-bold font-mono mt-1">
            {formatMoney(currentBal, account.currency, isAmountMasked)}
          </p>
        </div>

        {account.isArchived && (
          <label className="flex items-center justify-between pt-2 border-t border-slate-800 text-sm">
            <span>仍計入總額與圖表</span>
            <input
              type="checkbox"
              checked={account.countInTotals}
              onChange={(e) => onUpdateAccount(account.id, { countInTotals: e.target.checked })}
              className="w-5 h-5 accent-blue-500"
            />
          </label>
        )}

        {/* 操作按鈕列 */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            onClick={onAddTransaction}
            className="flex flex-col items-center gap-1 py-2.5 rounded-2xl bg-blue-500/15 text-blue-300 text-xs font-medium"
          >
            <Plus className="w-4 h-4" />
            {account.group === 'liability' ? '新增還款' : '新增交易'}
          </button>
          <button
            type="button"
            onClick={() => {
              setNewValInput(currentBal.toFixed());
              setShowValuationBox(true);
            }}
            className="flex flex-col items-center gap-1 py-2.5 rounded-2xl bg-slate-800 text-slate-200 text-xs font-medium"
          >
            <SlidersHorizontal className="w-4 h-4" />
            更新估值
          </button>
          <button
            type="button"
            onClick={onOpenTransfer}
            className="flex flex-col items-center gap-1 py-2.5 rounded-2xl bg-slate-800 text-slate-200 text-xs font-medium"
          >
            <ArrowLeftRight className="w-4 h-4" />
            轉帳
          </button>
        </div>

        <div className="flex gap-2">
          {account.isArchived ? (
            <button
              type="button"
              onClick={() => onUpdateAccount(account.id, { isArchived: false, countInTotals: true })}
              className="flex-1 py-2 rounded-xl bg-slate-800 text-xs text-slate-200 flex items-center justify-center gap-1.5"
            >
              <Archive className="w-3.5 h-3.5" /> 取消封存
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowArchivePrompt(true)}
              className="flex-1 py-2 rounded-xl bg-slate-800 text-xs text-slate-300 flex items-center justify-center gap-1.5"
            >
              <Archive className="w-3.5 h-3.5" /> 封存帳戶
            </button>
          )}
          <button
            type="button"
            onClick={() => setDeleteStep(1)}
            className="flex-1 py-2 rounded-xl bg-rose-500/15 text-xs text-rose-400 flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> 刪除帳戶
          </button>
        </div>
      </div>

      {/* 更新估值彈窗 */}
      {showValuationBox && (
        <div className="bg-slate-900 border border-blue-500/40 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-medium">更新今日估值（差額自動記為調整交易）</p>
          <input
            type="text"
            value={newValInput}
            onChange={(e) => setNewValInput(e.target.value)}
            className="w-full bg-slate-800 rounded-xl px-3 py-2 text-sm font-mono outline-none border border-slate-700"
          />
          <div className="flex gap-2">
            <button type="button" onClick={applyValuation} className="flex-1 py-2 rounded-xl bg-blue-500 text-white text-sm font-medium">
              儲存差額
            </button>
            <button type="button" onClick={() => setShowValuationBox(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm">
              取消
            </button>
          </div>
        </div>
      )}

      {/* 封存選擇 */}
      {showArchivePrompt && (
        <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 space-y-2">
          <p className="text-sm font-medium text-amber-300">封存帳戶（封存後其交易不計預算）</p>
          <button
            type="button"
            onClick={() => {
              onUpdateAccount(account.id, { isArchived: true, countInTotals: false });
              setShowArchivePrompt(false);
            }}
            className="w-full py-2.5 rounded-xl bg-slate-800 text-sm"
          >
            封存並移出總額
          </button>
          <button
            type="button"
            onClick={() => {
              onUpdateAccount(account.id, { isArchived: true, countInTotals: true });
              setShowArchivePrompt(false);
            }}
            className="w-full py-2.5 rounded-xl bg-slate-800 text-sm"
          >
            封存但仍計入總額
          </button>
          <button
            type="button"
            onClick={() => setShowArchivePrompt(false)}
            className="w-full py-2 rounded-xl text-slate-400 text-xs"
          >
            取消
          </button>
        </div>
      )}

      {/* 刪除二次確認 */}
      {deleteStep > 0 && (
        <div className="bg-slate-900 border border-rose-500/50 rounded-2xl p-4 space-y-2.5">
          <p className="text-sm font-semibold text-rose-400">
            {deleteStep === 1
              ? `確定要刪除「${account.name}」及其 ${accountTxs.length} 筆交易？`
              : '最後確認：刪除後永久無法復原！若僅需隱藏建議改用「封存」。'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (deleteStep === 1) setDeleteStep(2);
                else {
                  onDeleteAccount(account.id);
                  onBack();
                }
              }}
              className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-medium"
            >
              {deleteStep === 1 ? '繼續刪除' : '確認永久刪除'}
            </button>
            <button
              type="button"
              onClick={() => setDeleteStep(0)}
              className="px-4 py-2.5 rounded-xl bg-slate-800 text-sm"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* Ticker 市場卡 */}
      {perf && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2 text-sm">
          <p className="text-xs text-slate-400 font-semibold">市場行情卡片（{account.tickerSymbol}）</p>
          <div className="flex justify-between">
            <span className="text-slate-400">持有數量</span>
            <span className="font-mono">{perf.totalQuantity.toDecimalPlaces(4).toString()}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">平均買入價</span>
            <span className="font-mono">{formatMoney(perf.averageBuyPrice, account.currency, isAmountMasked)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">未實現損益</span>
            <span className="font-mono">{formatMoney(perf.unrealizedPnL, account.currency, isAmountMasked)}</span>
          </div>
          {perf.isStaleOrOffline && (
            <p className="text-xs text-amber-400 pt-1">離線或尚未串接即時行情，顯示最後已知市價</p>
          )}
        </div>
      )}

      {/* 交易紀錄清單 */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 text-xs font-semibold text-slate-400">
          交易紀錄 ({accountTxs.length})
        </div>
        {accountTxs.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">尚無交易紀錄</div>
        ) : (
          <div className="divide-y divide-slate-800">
            {accountTxs.map((tx) => (
              <button
                key={tx.id}
                type="button"
                onClick={() => onEditTransaction(tx)}
                className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/50 transition"
              >
                <div>
                  <p className="text-sm font-medium">{txLabel(tx)}</p>
                  <p className="text-xs text-slate-500">
                    {new Date(tx.dateTime).toLocaleString('zh-TW', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {!tx.countInBudget && tx.kind === 'decrease' ? ' · 不計預算' : ''}
                  </p>
                </div>
                <span
                  className={`font-mono text-sm font-semibold ${
                    tx.kind === 'decrease'
                      ? 'text-rose-400'
                      : tx.kind === 'transfer'
                        ? 'text-slate-400'
                        : 'text-emerald-400'
                  }`}
                >
                  {signedAmount(tx)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
