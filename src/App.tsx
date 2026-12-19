import { useEffect, useState } from 'react';
import { AudioLines, List, Plus, Target, TrendingUp } from 'lucide-react';
import { useLedgerStore } from './store/useLedgerStore';
import type { Transaction } from './models/types';
import { AddAccountModal } from './components/AddAccountModal';
import { AccountDetailView } from './components/AccountDetailView';
import { TransactionEditorModal } from './components/TransactionEditorModal';
import { SettingsModal } from './components/SettingsModal';
import { TransactionsView } from './components/TransactionsView';
import { HomeView, type Preset } from './components/HomeView';
import { InsightsView } from './components/Overview';
import { Plans, type PlanTab } from './components/Plans';
import { PlanNotices } from './components/PlanNotices';
import { useHaptics } from './components/haptics';
import type { ListFilters } from './engine/transactionList';

const tabs = [
  { id: 'home', label: '首頁', Icon: TrendingUp },
  { id: 'insights', label: '洞察', Icon: AudioLines },
  { id: 'transactions', label: '交易', Icon: List },
  { id: 'plan', label: '計畫', Icon: Target },
] as const;
type Tab = typeof tabs[number]['id'];
type Editor = { preselectedAccountId?: string; startTransfer?: boolean; editing?: Transaction };

export default function App() {
  const store = useLedgerStore();
  const { data } = store;
  const { primaryCurrency, exchangeRatesToPrimary: ratesToPrimary, theme = 'light' } = data.settings;
  const [tab, setTab] = useState<Tab>('home');
  const [planTab, setPlanTab] = useState<PlanTab>('budgets');
  const [filters, setFilters] = useState<ListFilters>();
  useHaptics(data.settings.haptics !== false);
  const [masked, setMasked] = useState(false);
  const [accountId, setAccountId] = useState<string>();
  const [accountForm, setAccountForm] = useState<{ preset?: Preset; onCreated?: (id: string) => void }>();
  const [settings, setSettings] = useState(false);
  const [editor, setEditor] = useState<Editor>();
  const [toast, setToast] = useState('');
  const account = data.accounts.find(a => a.id === accountId);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#101013' : '#f2f2f7');
  }, [theme]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, accountId]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(''), 1700);
    return () => window.clearTimeout(id);
  }, [toast]);

  function openTab(id: Tab) {
    if (id !== 'transactions') setFilters(undefined);
    setAccountId(undefined);
    setTab(id);
  }

  function showTransactions(selection: ListFilters) {
    setSettings(false);
    setFilters(selection);
    openTab('transactions');
  }

  function openPlan(id: PlanTab) {
    setPlanTab(id);
    openTab('plan');
  }

  function add() {
    if (!data.accounts.some(a => !a.isArchived)) {
      setAccountForm({ onCreated: id => setEditor({ preselectedAccountId: id }) });
      return;
    }
    setEditor({ preselectedAccountId: account?.isArchived ? undefined : account?.id });
  }

  function edit(editing: Transaction) { setEditor({ editing }); }

  if (store.readError) {
    return <main className="app-shell safe-top">
      <div role="alert" className="storage-alert">
        無法讀取此裝置的帳本。為保留原始資料，已暫停寫入。請確認瀏覽器允許本機儲存，再重新載入。
        <button type="button" className="block mt-3" onClick={() => location.reload()}>重新載入</button>
      </div>
    </main>;
  }

  return (
    <div className="app-shell">
      <main className="safe-top">
        {store.writeFailed && <div role="alert" className="storage-alert">
          裝置儲存失敗，重新整理會遺失本次變更。
          <button className="underline" type="button" onClick={() => setSettings(true)}>開啟設定，匯出備份</button>
        </div>}
        {tab === 'home' && !account && !masked && <PlanNotices data={data} now={store.clock} onOpen={openPlan}/>}
        {tab === 'home' && (account ? (
          <AccountDetailView account={account} allTransactions={data.transactions}
            categories={data.categories} merchants={data.merchants}
            primaryCurrency={primaryCurrency} ratesToPrimary={ratesToPrimary}
            isAmountMasked={masked} onBack={() => setAccountId(undefined)}
            onAddTransaction={() => setEditor({ preselectedAccountId: account.id })}
            onEditTransaction={edit}
            onOpenTransfer={() => setEditor({ preselectedAccountId: account.id, startTransfer: true })}
            onUpdateAccount={store.updateAccount} onAddAdjustment={adj => store.saveTransaction(adj, false)}
            onDeleteAccount={store.deleteAccountCascade} />
        ) : (
          <HomeView data={data} masked={masked} onMask={() => setMasked(v => !v)}
            onSettings={() => setSettings(true)} onAccount={setAccountId}
            onCreate={preset => setAccountForm({ preset })} />
        ))}
        {tab === 'transactions' && <TransactionsView data={data} masked={masked} onEdit={edit} onAdd={add}
          initialFilters={filters} onOpenPlans={() => openPlan('budgets')} onOpenRecurring={() => openPlan('recurrings')} />}
        {tab === 'insights' && <InsightsView data={data} masked={masked} onAdd={add} onShow={showTransactions} />}
        {tab === 'plan' && <Plans key={planTab} data={data} masked={masked} tab={planTab} onTab={setPlanTab}
          onUpdate={store.updateData} onUpsertMerchant={store.upsertMerchant} onAddAccount={() => setAccountForm({})} />}
      </main>

      <nav className="app-nav safe-bottom" aria-label="主要導覽">
        <div>
          {tabs.map(({ id, label, Icon }) => (
            <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => openTab(id)}>
              <Icon /><span>{label}</span>
            </button>
          ))}
          <button type="button" onClick={add} aria-label="新增交易"><Plus /><span>新增</span></button>
        </div>
      </nav>

      {editor && <TransactionEditorModal {...editor} data={data}
        onClose={() => setEditor(undefined)} onUpsertMerchant={store.upsertMerchant}
        onAddAccount={onCreated => setAccountForm({ onCreated })}
        onSave={rows => {
          store.saveEntries(rows);
          const debt = data.accounts.find(a => a.id === rows[0].accountId)?.group === 'liability';
          const label = rows[0].kind === 'increase' ? (debt ? '新增債務' : '收入') : (debt ? '還款' : '支出');
          setToast(editor.editing ? '已更新交易' : rows[0].kind === 'transfer' ? '已完成轉帳' :
            '已記錄' + label);
        }}
        onDelete={ids => { store.deleteTransactions(ids); setToast('已刪除交易'); }}
      />}
      {accountForm && <AddAccountModal preset={accountForm.preset}
        primaryCurrency={primaryCurrency} ratesToPrimary={ratesToPrimary}
        accountCategories={data.categories.filter(c => c.scope === 'account')} nextSortOrder={data.accounts.length}
        onClose={() => setAccountForm(undefined)}
        onSave={(created, tx) => {
          store.addAccountWithStartingTx(created, tx);
          accountForm.onCreated?.(created.id);
        }} />}
      {settings && <SettingsModal data={data} onUpdateSettings={store.updateSettings}
        onUpdate={store.updateData} masked={masked} onMerchant={merchantId => showTransactions({merchantId})}
        onMergeRestore={store.mergeRestoreBackup} onClose={() => setSettings(false)} />}
      {toast && !store.writeFailed && <div className="saved-toast" role="status">{toast}</div>}
    </div>
  );
}
