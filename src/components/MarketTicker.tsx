import { useEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { ChartNoAxesCombined, CircleX, RefreshCw } from 'lucide-react';
import type { Account } from '../models/types';
import { evaluateExpression, formatMoney } from '../engine/financeEngine';
import {
  isFinMindSymbol, isListedSymbol, lookupFinMind, lookupListed, normalizeSymbol,
  quoteFields, type MarketQuote,
} from '../engine/ticker';

export function useMarketTicker() {
  const [symbol, setSymbol] = useState('');
  const [quote, setQuote] = useState<MarketQuote>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const active = useRef(0);
  const listed = isListedSymbol(symbol);

  async function search(provider: 'twse' | 'finmind', force = false) {
    const request = ++active.current;
    setBusy(true);
    setNotice('');
    try {
      const result = provider === 'twse' ? await lookupListed(symbol, force) : await lookupFinMind(symbol);
      if (request !== active.current) return;
      setQuote(result);
      if (!result) setNotice('查無收盤價，可手動填寫帳戶與買入均價。');
    } catch {
      if (request === active.current) setNotice('無法連線取得行情，可稍後重試或手動記錄。');
    } finally {
      if (request === active.current) setBusy(false);
    }
  }

  function change(raw: string) {
    const next = normalizeSymbol(raw);
    if (symbol === next) return;
    active.current++;
    setSymbol(next);
    setBusy(isListedSymbol(next));
    setQuote(undefined);
    setNotice('');
  }

  useEffect(() => {
    if (!listed) return;
    const timer = window.setTimeout(() => void search('twse'), 380);
    return () => { clearTimeout(timer); active.current++; };
  }, [symbol, listed]);

  return { symbol, quote, busy, notice, change, search };
}

const percent = (value: Decimal) => (
  <span style={{ color: value.lt(0) ? 'var(--red)' : value.gt(0) ? 'var(--green)' : 'var(--muted)' }}>
    {value.gt(0) ? '+' : ''}{value.toFixed(2)}%
  </span>
);

function quotePrice(quote: MarketQuote) {
  const prefix = quote.currency === 'USD' ? 'US$' : 'NT$';
  const [whole, fraction] = new Decimal(quote.price).toFixed(2).split('.');
  return prefix + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction;
}

export function TickerInput({ ticker, currency, purchase, onPurchase }: {
  ticker: ReturnType<typeof useMarketTicker>;
  currency: string;
  purchase: string;
  onPurchase: (value: string) => void;
}) {
  const { symbol, quote, busy, notice, search, change } = ticker;
  const alternative = !quote && !busy && isFinMindSymbol(symbol);
  const cost = /^\d*\.?\d+$/.test(purchase) ? new Decimal(purchase) : undefined;
  return (
    <div className="acc-card ticker-card">
      <div className="acc-row">
        <label htmlFor="symbol-lookup"><ChartNoAxesCombined size={19} />行情代號</label>
        <input id="symbol-lookup" type="text" aria-label="行情代號" autoCapitalize="characters"
          autoComplete="off" spellCheck={false} placeholder="選填，如 2330.TW"
          value={symbol} onChange={e => change(e.target.value)} />
        {symbol && <button type="button" aria-label="清除代號" onClick={() => change('')}><CircleX size={20}/></button>}
      </div>
      {symbol && <>
        <div className="ticker-status" role="status">
          {busy && <p>正在查詢收盤行情…</p>}
          {quote && <div className="ticker-quote">
            <div>
              <strong>{quote.name}</strong>
              <span>{quote.symbol} · {quote.source === 'twse' ? '證交所' : 'FinMind'}</span>
            </div>
            <div>
              <span>{quote.cached && '快取 · '}{quote.date} 收盤</span>
              <strong>{quotePrice(quote)}</strong>
              {quote.changePercent && percent(new Decimal(quote.changePercent))}
            </div>
          </div>}
          {notice && <p>{notice}</p>}
          {!busy && !quote && !notice && !alternative && <p>上市股票與 ETF 自動查詢，其他標的可手動記錄。</p>}
          {!busy && isListedSymbol(symbol) && (!quote || quote.cached) &&
            <button type="button" onClick={() => void search('twse', true)}>重試證交所行情</button>}
          {alternative && <>
            <button type="button" onClick={() => void search('finmind')}>
              向 FinMind 查詢{symbol.match(/^\d/) ? '上櫃' : '美股'}代號 {symbol}
            </button>
            <p>查詢與後續更新會送出代號，不含金額或持股。</p>
          </>}
        </div>
        <label className="acc-row">
          買入均價
          <input type="number" inputMode="decimal" aria-label="買入均價" placeholder="每股成本"
            value={purchase} onChange={e => onPurchase(e.target.value)} />
          {quote?.currency === currency && cost?.gt(0) && percent(new Decimal(quote.price).div(cost).minus(1).times(100))}
        </label>
      </>}
    </div>
  );
}

export function PositionPreview({ quote, purchase, expression, currency }: {
  quote?: MarketQuote; purchase: string; expression: string; currency: string;
}) {
  if (quote && quote.currency !== currency) {
    return <p className="ticker-status">行情以 {quote.currency} 報價。此幣別將沿用手動價格。</p>;
  }
  try {
    const price = new Decimal(purchase);
    if (!price.isFinite() || price.lte(0)) return null;
    const quantity = evaluateExpression(expression).div(price);
    return <div className="ticker-summary">
      <span>{quantity.toDecimalPlaces(6).toFixed()} 股</span>
      {quote && <strong>目前市值 ≈ {formatMoney(quantity.times(quote.price), currency)}</strong>}
    </div>;
  } catch {
    return null; // 算式尚未輸入完成
  }
}

export function AccountQuote({ account, stale, onUpdate }: {
  account: Account;
  stale: boolean;
  onUpdate: (id: string, patch: Partial<Account>) => void;
}) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const symbol = normalizeSymbol(account.tickerSymbol ?? '');
  const manual = !account.marketPriceSource || account.marketPriceSource === 'manual';
  const twse = isListedSymbol(symbol);
  const finMind = isFinMindSymbol(symbol) && !twse;
  const current = useRef(account);
  current.current = account;

  async function refresh() {
    setBusy(true);
    setStatus('');
    try {
      const quote = twse ? await lookupListed(symbol, true) : await lookupFinMind(symbol);
      if (current.current !== account) return;
      if (!quote || quote.cached || quote.date < (account.marketPriceDate ?? '')) {
        setStatus('沒有新的收盤行情，保留目前市價。');
      } else if (quote.currency !== account.currency) {
        setStatus('報價幣別與帳戶不符，保留目前市價。');
      } else {
        onUpdate(account.id, quoteFields(quote));
        setStatus('已套用 ' + quote.date + ' 收盤行情。');
      }
    } catch {
      setStatus('無法取得行情，保留目前市價。');
    } finally {
      setBusy(false);
    }
  }

  return <div className="ticker-detail">
    <p>{manual ? '手動市價' :
      (account.marketPriceSource === 'twse' ? '證交所' : 'FinMind') + ' · ' + account.marketPriceDate + ' 收盤'}
      {!manual && stale ? ' · 尚未更新' : ''}
    </p>
    {(twse || finMind) && <button type="button" disabled={busy} onClick={refresh}>
      <RefreshCw size={16} />{busy ? '查詢中…' : manual ? '改用自動收盤價' : '重新查詢'}
    </button>}
    {finMind && manual && <p>會向 FinMind 傳送代號以取得收盤價。</p>}
    {status && <p role="status">{status}</p>}
  </div>;
}
