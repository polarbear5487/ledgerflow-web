import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Eye,
  EyeOff,
  Home,
  List,
  Plus,
  Settings,
  Target,
  Wallet,
} from 'lucide-react';
import { useLedgerStore } from './store/useLedgerStore';
import { accountBalance, formatMoney, netWorthSummary } from './engine/financeEngine';
import type { Account, AccountGroup, Transaction } from './models/types';
import { AccountIcon } from './components/AccountIcon';
import { AddAccountModal } from './components/AddAccountModal';
import { AccountDetailView } from './components/AccountDetailView';
import { TransactionEditorModal } from './components/TransactionEditorModal';
import { TransferModal } from './components/TransferModal';
import { SettingsModal } from './components/SettingsModal';

type Tab = 'home' | 'insights' | 'transactions' | 'plan';
type Metric = 'netWorth' | 'assets' | 'liabilities';

export default function App() {
  const store = useLedgerStore();
  const { data } = store;

  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [metric, setMetric] = useState<Metric>('netWorth');
  /** 僅存在記憶體中，重新開啟 PWA 即自動恢復明碼顯示 */
  const [isAmountMasked, setIsAmountMasked] = useState(false);

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [txModalState, setTxModalState] = useState<{
    open: boolean;
    preselectedAccountId?: string;
    editingTransaction?: Transaction;
  }>({ open: false });
  const [transferSourceId, setTransferSourceId] = useState<string | null>(null);

  const summary = useMemo(
    () =>
      netWorthSummary(
        data.accounts,
        data.transactions,
        data.settings.primaryCurrency,
        data.settings.exchangeRatesToPrimary
      ),
    [data.accounts, data.transactions, data.settings]
  );

  const displayedMetricValue =
    metric === 'netWorth'
      ? summary.netWorth
      : metric === 'assets'
        ? summary.totalAssets
        : summary.liabilities;

  const selectedAccount = data.accounts.find((a) => a.id === selectedAccountId);
  const transferSource = data.accounts.find((a) => a.id === transferSourceId);

  const accountCategories = useMemo(
    () => data.categories.filter((c) => c.scope === 'account'),
    [data.categories]
  );
  const txCategories = useMemo(
    () => data.categories.filter((c) => c.scope === 'transaction'),
    [data.categories]
  );

  const renderAccountGroup = (title: string, items: Account[], archived = false) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-400 px-1">{title}</h3>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl divide-y divide-slate-800 overflow-hidden">
          {items.map((acc) => {
            const bal = accountBalance(acc, data.transactions);
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => setSelectedAccountId(acc.id)}
                className={`w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-800/50 transition text-left ${
                  archived ? 'opacity-65' : ''
                }`}
              >
                <div className="flex items-center gap-3">
                  <AccountIcon icon={acc.icon} color={acc.iconColor} />
                  <div>
                    <p className="text-sm font-medium">{acc.name}</p>
                    {acc.tickerSymbol ? (
                      <p className="text-xs text-slate-400">{acc.tickerSymbol}</p>
                    ) : archived ? (
                      <p className="text-xs text-slate-400">
                        {acc.countInTotals ? '已封存（計入總額）' : '已封存（不計總額）'}
                      </p>
                    ) : null}
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold">
                  {formatMoney(bal, acc.currency, isAmountMasked)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const activeByGroup = (g: AccountGroup) =>
    data.accounts.filter((a) => !a.isArchived && a.group === g);

  const archivedAccounts = data.accounts.filter((a) => a.isArchived);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col max-w-xl mx-auto">
      {/* 內容區 */}
      <main className="flex-1 px-4 safe-top pb-28">
        {activeTab === 'home' && selectedAccount ? (
          <AccountDetailView
            account={selectedAccount}
            allTransactions={data.transactions}
            primaryCurrency={data.settings.primaryCurrency}
            ratesToPrimary={data.settings.exchangeRatesToPrimary}
            isAmountMasked={isAmountMasked}
            onBack={() => setSelectedAccountId(null)}
            onAddTransaction={() =>
              setTxModalState({ open: true, preselectedAccountId: selectedAccount.id })
            }
            onEditTransaction={(tx) => setTxModalState({ open: true, editingTransaction: tx })}
            onOpenTransfer={() => setTransferSourceId(selectedAccount.id)}
            onUpdateAccount={store.updateAccount}
            onAddAdjustment={(adj) => store.saveTransaction(adj, false)}
            onDeleteAccount={store.deleteAccountCascade}
          />
        ) : activeTab === 'home' ? (
          <div className="space-y-5">
            {/* 頂欄 */}
            <header className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                className="p-2 rounded-full bg-slate-900 border border-slate-800 text-slate-300"
                aria-label="開啟設定"
              >
                <Settings className="w-5 h-5" />
              </button>
              <h1 className="font-bold text-base tracking-tight">LedgerFlow 淨值總覽</h1>
              <button
                type="button"
                onClick={() => setShowAddAccount(true)}
                className="p-2 rounded-full bg-blue-500 text-white"
                aria-label="新增帳戶"
              >
                <Plus className="w-5 h-5" />
              </button>
            </header>

            {data.accounts.length === 0 ? (
              <div className="mt-14 bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-500/15 text-blue-400 flex items-center justify-center">
                  <Wallet className="w-7 h-7" />
                </div>
                <h2 className="text-lg font-bold">建立你的第一個帳戶</h2>
                <p className="text-sm text-slate-400">
                  加入現金、銀行卡片、投資標的或負債，立即掌握跨幣別淨資產。
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddAccount(true)}
                  className="px-6 py-3 rounded-2xl bg-blue-500 text-white text-sm font-semibold"
                >
                  新增帳戶
                </button>
              </div>
            ) : (
              <>
                {/* 淨資產主卡片 */}
                <section className="bg-gradient-to-br from-slate-900 to-slate-900/70 border border-slate-800 rounded-3xl p-5 space-y-4">
                  <div className="grid grid-cols-3 gap-1 bg-slate-950/70 p-1 rounded-xl text-xs font-medium">
                    {[
                      { id: 'netWorth', label: '淨資產' },
                      { id: 'assets', label: '總資產' },
                      { id: 'liabilities', label: '總負債' },
                    ].map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setMetric(item.id as Metric)}
                        className={`py-1.5 rounded-lg transition ${
                          metric === item.id ? 'bg-blue-500 text-white' : 'text-slate-400'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsAmountMasked((v) => !v)}
                    className="w-full text-left space-y-1 group"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>
                        {metric === 'netWorth' ? '淨資產' : metric === 'assets' ? '總資產' : '總負債'}
                        （點擊遮蔽金額）
                      </span>
                      {isAmountMasked ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </div>
                    <p className="text-4xl font-bold font-mono tracking-tight">
                      {formatMoney(displayedMetricValue, data.settings.primaryCurrency, isAmountMasked)}
                    </p>
                  </button>

                  <div className="flex justify-between text-xs text-slate-400 pt-2 border-t border-slate-800">
                    <span>
                      總資產 {formatMoney(summary.totalAssets, data.settings.primaryCurrency, isAmountMasked)}
                    </span>
                    <span>
                      總負債 {formatMoney(summary.liabilities, data.settings.primaryCurrency, isAmountMasked)}
                    </span>
                  </div>
                </section>

                {/* 帳戶分組清單 */}
                {renderAccountGroup('流動資產', activeByGroup('liquid'))}
                {renderAccountGroup('非流動資產', activeByGroup('nonLiquid'))}
                {renderAccountGroup('負債', activeByGroup('liability'))}
                {renderAccountGroup('已封存', archivedAccounts, true)}
              </>
            )}
          </div>
        ) : (
          <div className="mt-16 bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-2">
            <h2 className="text-lg font-bold">
              {activeTab === 'insights'
                ? '洞察 Insights'
                : activeTab === 'transactions'
                  ? '交易列表 Transactions'
                  : '計畫 Plan'}
            </h2>
            <p className="text-sm text-slate-400">
              Phase 2 預定模組：期間圖表、多條件篩選搜尋、下鑽比較與預算／目標／定期交易管理。
            </p>
          </div>
        )}
      </main>

      {/* 底部 4 分頁 + 中央全域新增按鈕 */}
      <nav className="fixed bottom-0 inset-x-0 bg-slate-900/90 backdrop-blur-xl border-t border-slate-800 safe-bottom z-30">
        <div className="max-w-xl mx-auto px-3 pt-2 flex items-center justify-around">
          {[
            { id: 'home', label: '首頁', icon: Home },
            { id: 'insights', label: '洞察', icon: BarChart3 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id as Tab);
                  setSelectedAccountId(null);
                }}
                className={`flex flex-col items-center gap-1 w-14 ${
                  active ? 'text-blue-400' : 'text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px]">{tab.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setTxModalState({ open: true })}
            className="w-12 h-12 -mt-4 rounded-full bg-blue-500 text-white shadow-lg shadow-blue-500/30 flex items-center justify-center active:scale-95 transition"
            aria-label="新增交易"
          >
            <Plus className="w-6 h-6" />
          </button>

          {[
            { id: 'transactions', label: '交易', icon: List },
            { id: 'plan', label: '計畫', icon: Target },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id as Tab);
                  setSelectedAccountId(null);
                }}
                className={`flex flex-col items-center gap-1 w-14 ${
                  active ? 'text-blue-400' : 'text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px]">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      {showAddAccount && (
        <AddAccountModal
          primaryCurrency={data.settings.primaryCurrency}
          ratesToPrimary={data.settings.exchangeRatesToPrimary}
          accountCategories={accountCategories}
          nextSortOrder={data.accounts.length}
          onClose={() => setShowAddAccount(false)}
          onSave={store.addAccountWithStartingTx}
        />
      )}

      {txModalState.open && (
        <TransactionEditorModal
          accounts={data.accounts}
          allTransactions={data.transactions}
          txCategories={txCategories}
          merchants={data.merchants}
          primaryCurrency={data.settings.primaryCurrency}
          ratesToPrimary={data.settings.exchangeRatesToPrimary}
          isProUnlocked={data.settings.isProUnlocked}
          preselectedAccountId={txModalState.preselectedAccountId}
          editingTransaction={txModalState.editingTransaction}
          onClose={() => setTxModalState({ open: false })}
          onUpsertMerchant={store.upsertMerchant}
          onSave={store.saveTransaction}
          onDelete={store.deleteTransactions}
        />
      )}

      {transferSource && (
        <TransferModal
          sourceAccount={transferSource}
          accounts={data.accounts}
          primaryCurrency={data.settings.primaryCurrency}
          ratesToPrimary={data.settings.exchangeRatesToPrimary}
          onClose={() => setTransferSourceId(null)}
          onSave={store.addTransactions}
        />
      )}

      {showSettings && (
        <SettingsModal
          data={data}
          onUpdateSettings={store.updateSettings}
          onMergeRestore={store.mergeRestoreBackup}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
