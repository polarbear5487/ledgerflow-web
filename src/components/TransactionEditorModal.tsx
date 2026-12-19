import { useEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowDown, ArrowLeftRight, ArrowUp, Check, NotepadText, Store, Trash2, X,
} from 'lucide-react';
import { SUPPORTED_CURRENCIES, type LedgerStoreData, type Transaction } from '../models/types';
import {
  convertAmount, evaluateExpression, findPairedTransaction, formatMoney, isTickerAccount,
} from '../engine/financeEngine';
import { buildTransactions, resolveFlowAmounts, type TransactionDraft } from '../engine/transactionDraft';
import { AccountPicker, CategoryPicker, DateRow, localDateTime } from './EntryFields';
import { CalculatorKeypad, nextExpression } from './CalculatorKeypad';
import { writeReceipt, type Attachments } from '../engine/attachments';
import { EntryAttachments } from './EntryAttachments';
import './editor.css';

interface Props {
  data: LedgerStoreData;
  preselectedAccountId?: string;
  startTransfer?: boolean;
  editing?: Transaction;
  onClose: () => void;
  onAddAccount: (onCreated: (id: string) => void) => void;
  onUpsertMerchant: (name: string, categoryId?: string) => string | undefined;
  onSave: (rows: Transaction[]) => void;
  onDelete: (ids: string[]) => void;
}

export function TransactionEditorModal({
  data, preselectedAccountId, startTransfer, editing, onClose, onAddAccount, onUpsertMerchant, onSave, onDelete,
}: Props) {
  const { accounts, categories, merchants, transactions, settings } = data;
  const { primaryCurrency, exchangeRatesToPrimary: ratesToPrimary } = settings;
  const paired = editing && findPairedTransaction(editing, transactions);
  const entry = editing?.transferRole === 'incoming' && paired ? paired : editing;
  const incoming = editing?.transferRole === 'incoming' ? editing : paired;
  const orphan = editing?.kind === 'transfer' && !paired;
  const original = accounts.find(a => a.id === (entry?.accountId ?? preselectedAccountId)) ??
    accounts.find(a => !a.isArchived);
  const [accountId, setAccountId] = useState(original?.id ?? '');
  const [destinationId, setDestinationId] = useState(paired ? incoming?.accountId ?? '' : '');
  const [kind, setKind] = useState<Transaction['kind']>(entry?.kind ?? (startTransfer ? 'transfer' : 'decrease'));
  const [currency, setCurrency] = useState(entry?.currency ?? original?.currency ?? primaryCurrency);
  const [expression, setExpression] = useState(entry ? new Decimal(entry.percentChange ?? entry.amount).toFixed() : '');
  const [percent, setPercent] = useState(Boolean(entry?.percentChange));
  const [unitPrice, setUnitPrice] = useState(entry?.unitPrice ?? '');
  const originalCategory = entry?.subcategoryId ?? entry?.categoryId;
  const [categoryId, setCategoryId] = useState(originalCategory);
  const originalMerchant = merchants.find(m => m.id === entry?.merchantId)?.name ?? '';
  const [merchant, setMerchant] = useState(originalMerchant);
  const [note, setNote] = useState(entry?.note ?? '');
  const [countInBudget, setCountInBudget] = useState(entry?.countInBudget ?? true);
  const [date, setDate] = useState(() => localDateTime(entry ? new Date(entry.dateTime) : new Date()));
  const [error, setError] = useState('');
  const [attachments,setAttachments] = useState<Attachments>({
    placeName: entry?.placeName, latitude: entry?.latitude, longitude: entry?.longitude,
  });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const amount = useRef<HTMLSpanElement>(null);
  const submitted = useRef(false);

  const transfer = kind === 'transfer';
  const fixed = kind === 'startingValue' || kind === 'adjustment';
  const flow = !fixed && !transfer;
  const sourceChoices = accounts.filter(a => !a.isArchived || a.id === original?.id);
  const account = accounts.find(a => a.id === accountId);
  const liability = account?.group === 'liability';
  const destChoices = accounts.filter(a => a.id !== accountId &&
    ((!a.isArchived && !isTickerAccount(a)) || a.id === incoming?.accountId));
  const destination = destChoices.find(a => a.id === destinationId);
  const ticker = account && isTickerAccount(account);
  const inputCurrency = orphan ? entry!.currency : transfer || percent ? account?.currency ?? currency : currency;
  const labels = [
    { id: 'decrease', title: liability ? '還款' : '支出', Icon: ArrowDown },
    { id: 'transfer', title: '轉帳', Icon: ArrowLeftRight },
    { id: 'increase', title: liability ? '新增債務' : '收入', Icon: ArrowUp },
  ] as const;

  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    if (amount.current) amount.current.scrollLeft = amount.current.scrollWidth;
  }, [expression, percent]);

  function changeExpression(value: string) {
    setError('');
    setExpression(value);
    if (scroll.current && scroll.current.scrollTop > 45) scroll.current.scrollTop = 0;
  }

  function switchKind(next: Transaction['kind']) {
    if (next === kind) return;
    setKind(next);
    setError('');
    setCategoryId(undefined);
    if (percent && next === 'transfer') {
      setPercent(false);
      setExpression('');
    }
    if (scroll.current) scroll.current.scrollTop = 0;
  }

  // 單純更改文字不捨棄原來的秒數與毫秒。
  const dateTime = date && Number.isFinite(Date.parse(date)) ?
    entry && date === localDateTime(new Date(entry.dateTime)) ? entry.dateTime : new Date(date).toISOString() : '';

  const context = { editing, transactions, primaryCurrency, ratesToPrimary };
  function draft(): TransactionDraft {
    if (!account) throw new Error('請先選擇帳戶');
    if (!dateTime) throw new Error('請選擇有效的日期');
    const parentId = categories.find(c => c.id === categoryId)?.parentId;
    return {
      kind, account, destination: transfer && !orphan ? destination : undefined,
      expression, percentMode: flow && percent, unitPrice, currency: inputCurrency,
      dateTime, note,
      categoryId: flow ? parentId ?? categoryId : entry?.categoryId,
      subcategoryId: flow ? (parentId ? categoryId : undefined) : entry?.subcategoryId,
      merchantId: entry?.merchantId, countInBudget,
    };
  }

  async function save() {
    if (submitted.current || deleting) return;
    try {
      const rows = buildTransactions(draft(), context);
      submitted.current = true;
      if (flow) {
        const { files, ...location } = attachments;
        if (files) {
          setSaving(true);
          rows[0].receiptId = await writeReceipt(files);
        }
        Object.assign(rows[0], location);
      }
      if (flow && (!entry || merchant !== originalMerchant || categoryId !== originalCategory)) {
        rows[0].merchantId = onUpsertMerchant(merchant, categoryId);
      }
      onSave(rows);
      onClose();
    } catch (err) {
      submitted.current = false;
      setSaving(false);
      setError(err instanceof Error ? err.message : '請檢查金額與帳戶');
    }
  }

  function preview() {
    if (!account || !expression) return;
    try {
      const result = evaluateExpression(expression);
      if (percent || inputCurrency !== account.currency) {
        const { accountAmount } = resolveFlowAmounts(draft(), context, result);
        return (percent ? '= ' : '約 ') + formatMoney(accountAmount, account.currency);
      }
      if (transfer && destination && destination.currency !== account.currency) {
        const value = paired && entry?.accountId === account.id && destination.id === incoming?.accountId &&
          result.eq(entry.amount) ? new Decimal(incoming.amount) :
          convertAmount(result, account.currency, destination.currency, context);
        const shownRate = result.isZero() ? convertAmount(new Decimal(1), account.currency, destination.currency, context) : value.div(result);
        return '匯率 ' + shownRate.toSignificantDigits(7).toFixed() + ' · 轉入 ' + formatMoney(value, destination.currency);
      }
      if (/[+×÷-]/.test(expression)) return '= ' + result.toSignificantDigits(14).toFixed();
    } catch { /* 允許輸入尚未完成的算式，按下儲存時再顯示原因。 */ }
  }

  const hint = preview();
  const locked = fixed || orphan;
  const transferUnavailable = transfer && ticker && !editing;
  const title = kind === 'startingValue' ? '起始餘額' : kind === 'adjustment' ? '估值調整' : '轉帳';
  return (
    <dialog className="entry-sheet" ref={sheet} data-kind={kind}
      aria-label={editing ? '編輯交易' : '新增交易'} aria-busy={saving} onCancel={e => saving ? e.preventDefault() : onClose()}
      onKeyDown={e => {
        if (saving) { e.preventDefault(); return; }
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || deleting) return;
        if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); save(); }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const key = ({ Backspace: '⌫', '*': '×', '/': '÷' } as Record<string, string>)[e.key] ?? e.key;
        if (/^[0-9.+×÷⌫-]$/.test(key)) { e.preventDefault(); changeExpression(nextExpression(expression, key)); }
      }}>
      <header className="entry-header">
        <button type="button" aria-label="取消交易" disabled={saving} onClick={onClose}><X size={26} /></button>
        {fixed || (editing && transfer) ? <h2>{title}</h2> :
          <div className="entry-modes">
            {labels.filter(item => !(editing && item.id === 'transfer')).map(({ id, title, Icon }) => (
              <button key={id} type="button" aria-label={title} aria-pressed={kind === id} title={title}
                onClick={() => switchKind(id)}><Icon size={30} strokeWidth={2.25} /></button>
            ))}
          </div>}
        <button type="button" aria-label="儲存交易" disabled={!expression || deleting || transferUnavailable || saving} onClick={save}>
          <Check size={27} />
        </button>
      </header>

      <div className="entry-scroll" ref={scroll} onChange={() => setError('')}>
        <div className="entry-card">
          <AccountPicker accounts={sourceChoices} categories={categories}
            label={transfer && !orphan ? '轉出帳戶' : '帳戶'} value={accountId} disabled={locked}
            onChange={(id) => {
              setAccountId(id);
              setUnitPrice('');
              setCurrency(accounts.find(a => a.id === id)!.currency);
              if (id === destinationId) setDestinationId('');
            }} />
          <div className="entry-row entry-amount">
            {flow && (settings.isProUnlocked || percent) && (
              <button type="button" className="entry-percent" aria-label="百分比" aria-pressed={percent}
                onClick={() => { setPercent(!percent); setError(''); }}>%</button>
            )}
            <select aria-label="交易幣別" value={inputCurrency} disabled={transfer || percent || fixed}
              onChange={e => setCurrency(e.target.value)}>
              {SUPPORTED_CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <button type="button" className="entry-expression" aria-label="交易金額"
              onClick={e => e.currentTarget.focus()}>
              <span ref={amount} className={expression ? '' : 'entry-zero'}>{expression || '0'}{percent && '%'}</span>
              {hint && <small>{hint}</small>}
            </button>
          </div>
          {transfer && !orphan && (transferUnavailable ?
            <p className="entry-info">投資標的無法直接轉帳，請選擇其他轉出帳戶。</p>
            : destChoices.length ? <AccountPicker accounts={destChoices} categories={categories}
              label="轉入帳戶" value={destinationId} onChange={setDestinationId} />
              : <button type="button" className="entry-info entry-new-account"
                onClick={() => onAddAccount(id => { setDestinationId(id); setError(''); })}>＋ 新增轉入帳戶</button>)}
          {orphan && <p className="entry-info">這筆{entry?.transferRole === 'incoming' ? '轉入' : '轉出'}只剩單邊紀錄，編輯時會保留原帳戶。</p>}
          {!transfer && ticker && <label className="entry-row">
            <span>成交單價</span>
            <input type="number" inputMode="decimal" aria-label="成交單價" placeholder="輸入單價" value={unitPrice}
              onChange={e => setUnitPrice(e.target.value)} />
          </label>}
          {flow && <CategoryPicker categories={categories.filter(c => c.scope === 'transaction')}
            income={kind === 'increase'} value={categoryId} onChange={setCategoryId} />}
          <DateRow value={date} onChange={setDate} />
          {flow && <label className="entry-row entry-text"><Store />
            <input type="text" aria-label="商家" value={merchant} placeholder="商家" list="merchant-list"
              onChange={e => {
                const name = e.target.value;
                setMerchant(name);
                const match = merchants.find(m => m.name.toLowerCase() === name.trim().toLowerCase());
                if (match?.defaultCategoryId) setCategoryId(match.defaultCategoryId);
              }} />
            <datalist id="merchant-list">{merchants.map(m => <option key={m.id} value={m.name} />)}</datalist>
          </label>}
          <label className="entry-row entry-text"><NotepadText />
            <input type="text" aria-label="備註" value={note} placeholder="備註" onChange={e => setNote(e.target.value)} />
          </label>
          {flow && <EntryAttachments receiptId={entry?.receiptId} attachments={attachments}
            onChange={setAttachments} budget={countInBudget} onToggle={() => setCountInBudget(!countInBudget)} />}
        </div>
        {editing && <button type="button" className="entry-remove" onClick={() => setDeleting(true)}>
          <Trash2 size={18} />刪除此交易
        </button>}
      </div>
      {deleting && editing ?
        <div role="alertdialog" aria-label="刪除交易" className="entry-delete safe-bottom">
          <strong>{paired ? '要一起刪除另一個帳戶的轉帳紀錄嗎？' : '確定要永久刪除這筆交易嗎？'}</strong>
          {paired && <button type="button" onClick={() => {onDelete([editing.id, paired.id]); onClose();}}>同時刪除兩筆轉帳</button>}
          <button type="button" onClick={() => {onDelete([editing.id]); onClose();}}>{paired ? '僅刪除此筆' : '確認刪除'}</button>
          <button type="button" onClick={() => setDeleting(false)}>取消</button>
        </div> :
        <div className="entry-bottom safe-bottom">
          {error && <p role="alert">{error}</p>}
          <CalculatorKeypad expression={expression} onChange={changeExpression}
            onConfirm={save} disabled={transferUnavailable} />
        </div>}
    </dialog>
  );
}
