import React, { useState } from 'react';
import Decimal from 'decimal.js';
import {
  Archive, ArrowLeftRight, ChevronLeft, Plus, SlidersHorizontal, Trash2,
} from 'lucide-react';
import type { Account, Category, Merchant, Transaction } from '../models/types';
import {
  accountBalance,
  evaluateExpression,
  formatMoney,
  getExchangeRate,
  tickerPerformance,
} from '../engine/financeEngine';
import { AccountIcon } from './AccountIcon';
import { RowIcon } from './TransactionsView';
import { AccountQuote } from './MarketTicker';
import './account.css';

interface Props {
  account: Account;
  allTransactions: Transaction[];
  categories?: Category[];
  merchants?: Merchant[];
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

type AccountAction = 'valuation' | 'archive' | 'delete' | 'confirmDelete';

const dateFormatter = new Intl.DateTimeFormat('zh-TW', {
  year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});

export const AccountDetailView: React.FC<Props> = ({
  account,
  allTransactions,
  categories = [],
  merchants = [],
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
  const [action, setAction] = useState<AccountAction | null>(null);
  const [newValInput, setNewValInput] = useState('');
  const [error, setError] = useState('');

  const accountTxs = allTransactions
    .filter((t) => t.accountId === account.id)
    .sort((a, b) => Date.parse(b.dateTime) - Date.parse(a.dateTime));
  const categoryNames = new Map(categories.map(c => [c.id, c.name]));
  const merchantNames = new Map(merchants.map(m => [m.id, m.name]));
  const currentBal = accountBalance(account, accountTxs);
  const perf = tickerPerformance(account, accountTxs);
  const unitPrice = new Decimal(account.latestMarketPrice ?? account.purchasePrice ?? '0');
  const money = (amount: Decimal) => formatMoney(amount, account.currency, isAmountMasked);
  const liability = account.group === 'liability';
  const kindNames = {
    increase: liability ? '新增債務' : '收入',
    decrease: liability ? '還款' : '支出',
    adjustment: '估值調整',
    startingValue: '起始餘額',
  };

  const applyValuation = () => {
    let targetVal: Decimal;
    try {
      targetVal = evaluateExpression(newValInput);
      if (!targetVal.isFinite()) throw new Error();
    } catch {
      return setError('請輸入有效的金額或算式');
    }
    if (perf) {
      if (targetVal.lte(0)) return setError('每單位市價必須大於 0');
      onUpdateAccount(account.id, {
        latestMarketPrice: targetVal.toString(),
        marketPriceUpdatedAt: new Date().toISOString(),
        marketPriceSource: 'manual',
        marketPriceDate: undefined,
      });
      setAction(null);
      return;
    }
    const delta = targetVal.minus(currentBal);
    if (!delta.isZero()) {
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
    }
    setAction(null);
  };

  const archive = (countInTotals: boolean) => {
    onUpdateAccount(account.id, { isArchived: true, countInTotals });
    setAction(null);
  };

  return (
    <div className="acc-detail">
      <header className="acc-header">
        <button type="button" onClick={onBack} aria-label="返回首頁"><ChevronLeft size={26} /></button>
        <h1>{account.name}</h1>
      </header>

      <section className="card-surface acc-padded">
        <div className="acc-balance">
          <AccountIcon icon={account.icon} color={account.iconColor} />
          <div>
            <span className="acc-description">
              {account.isArchived ? '已封存帳戶' : '目前餘額'} · {account.currency}
            </span>
            <p>{money(currentBal)}</p>
          </div>
        </div>
        {account.isArchived && (
          <label className="acc-row">
            仍計入總額與圖表
            <input
              type="checkbox" role="switch" className="acc-switch"
              checked={account.countInTotals}
              onChange={(e) => onUpdateAccount(account.id, { countInTotals: e.target.checked })}
            />
          </label>
        )}
        <div className="acc-actions acc-quick">
          {!account.isArchived && (
            <button type="button" className="acc-primary" onClick={onAddTransaction}>
              <Plus size={21} />
              {liability ? '新增還款' : '新增交易'}
            </button>
          )}
          {!perf && !account.isArchived && (
            <button type="button" onClick={onOpenTransfer}>
              <ArrowLeftRight size={21} /> 轉帳
            </button>
          )}
          <button type="button" onClick={() => {
            setNewValInput(isAmountMasked ? '' : (perf ? unitPrice : currentBal).toFixed());
            setError('');
            setAction('valuation');
          }}>
            <SlidersHorizontal size={20} /> {perf ? '更新市價' : '更新估值'}
          </button>
        </div>
        <div className="acc-actions acc-manage">
          {account.isArchived ? (
            <button type="button" onClick={() => onUpdateAccount(account.id, { isArchived: false, countInTotals: true })}>
              <Archive size={16} /> 取消封存
            </button>
          ) : (
            <button type="button" onClick={() => setAction('archive')}>
              <Archive size={16} /> 封存帳戶
            </button>
          )}
          <button type="button" className="acc-danger" onClick={() => setAction('delete')}>
            <Trash2 size={16} /> 刪除帳戶
          </button>
        </div>
      </section>

      {action && (
        <section className="acc-card acc-padded acc-prompt" aria-live="polite">
          {action === 'valuation' ? (
            <>
              <label>
                {perf ? '每單位市價' : '今日估值'}（{account.currency}）
                <input
                  autoFocus type="text" placeholder="輸入金額或算式"
                  value={newValInput} onChange={(e) => { setNewValInput(e.target.value); setError(''); }}
                />
              </label>
              {error && <p className="acc-danger" role="alert">{error}</p>}
              <p className="acc-description">
                {perf ? '儲存後會改用手動市價，持有數量和交易紀錄不變。' : '差額將記為一筆估值調整。'}
              </p>
              <div className="acc-actions">
                <button type="button" onClick={() => setAction(null)}>取消</button>
                <button type="button" className="acc-primary" onClick={applyValuation}>
                  {perf ? '儲存市價' : '儲存差額'}
                </button>
              </div>
            </>
          ) : action === 'archive' ? (
            <>
              <p>封存後，這個帳戶的交易將不計入預算。</p>
              <div className="acc-actions">
                <button type="button" onClick={() => archive(false)}>封存並移出總額</button>
                <button type="button" onClick={() => archive(true)}>封存但仍計入總額</button>
              </div>
              <button type="button" className="min-h-11" onClick={() => setAction(null)}>取消</button>
            </>
          ) : (
            <>
              <p>
                {action === 'delete'
                  ? `確定要刪除「${account.name}」及其 ${accountTxs.length} 筆交易？`
                  : '刪除後將無法復原。若只想隱藏帳戶，請改用封存。'}
              </p>
              <div className="acc-actions">
                <button type="button" onClick={() => setAction(null)}>取消</button>
                <button type="button" className="acc-danger" onClick={() => {
                  if (action === 'delete') return setAction('confirmDelete');
                  onDeleteAccount(account.id);
                  onBack();
                }}>
                  {action === 'delete' ? '繼續刪除' : '確認永久刪除'}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {perf && (
        <section>
          <h2 className="group-heading">{account.tickerSymbol}</h2>
          <div className="acc-card acc-padded">
            <dl className="acc-market">
              <dt>持有數量</dt><dd>{isAmountMasked ? '••••••' : perf.totalQuantity.toDecimalPlaces(4).toFixed()}</dd>
              <dt>每單位市價</dt><dd>{isAmountMasked ? '••••••' : `${account.currency} ${unitPrice.toFixed()}`}</dd>
              <dt>平均買入價</dt><dd>{money(perf.averageBuyPrice)}</dd>
              <dt>未實現損益</dt><dd>{money(perf.unrealizedPnL)}</dd>
              <dt>報酬率</dt><dd>{isAmountMasked ? '••••••' : perf.returnRatePercent.toFixed(2) + '%'}</dd>
            </dl>
            <AccountQuote account={account} stale={perf.isStaleOrOffline} onUpdate={onUpdateAccount} />
          </div>
        </section>
      )}

      <section>
        <h2 className="group-heading">交易紀錄 · {accountTxs.length} 筆</h2>
        <div className="tx-rows">
          {!accountTxs.length && <p className="acc-description p-5 text-center">尚無交易紀錄</p>}
          {accountTxs.map((tx) => {
            const outgoing = tx.kind === 'transfer' && tx.transferRole === 'outgoing';
            const kindName = tx.kind === 'transfer' ? (outgoing ? '轉出' : '轉入') : kindNames[tx.kind];
            const category = categoryNames.get(tx.subcategoryId ?? tx.categoryId ?? '');
            const merchant = merchantNames.get(tx.merchantId ?? '');
            const flow = tx.kind === 'increase' || tx.kind === 'decrease';
            const title = flow ? merchant || category || tx.note || kindName : kindName;
            const timestamp = Date.parse(tx.dateTime);
            const extra = [
              Number.isFinite(timestamp) ? dateFormatter.format(timestamp) : '日期不明',
              flow && liability && title !== kindName && kindName,
              tx.note !== title && tx.note,
              flow && !tx.countInBudget && '不計預算',
            ].filter(Boolean).join(' · ');

            // 帳戶明細顯示餘額變化，與 accountBalance 使用相同的方向與原始正負號。
            const amount = new Decimal(tx.accountAmount);
            const change = tx.kind === 'decrease' || outgoing ? amount.negated() : amount;
            return (
              <button key={tx.id} type="button" className="tx-row" onClick={() => onEditTransaction(tx)}>
                <RowIcon tx={tx} category={category} />
                <span className="tx-description">
                  <strong>{title}</strong>
                  <span>{extra}</span>
                </span>
                <strong className="tx-amount" data-kind={tx.kind}>
                  {!isAmountMasked && change.gt(0) && '+'}{money(change)}
                </strong>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
