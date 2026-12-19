import Decimal from 'decimal.js';
import type { Account } from '../models/types';

export interface MarketQuote {
  symbol: string;
  name: string;
  currency: 'TWD' | 'USD';
  price: string;
  changePercent?: string;
  date: string;
  fetchedAt: string;
  source: 'twse' | 'finmind';
  cached?: boolean;
}

const TWSE = 'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?type=ALLBUT0999&response=json';
const FINMIND = 'https://api.finmindtrade.com/api/v4/data';
const CACHE_NAME = 'ledgerflow-market-v1';
const REFRESH_MS = 300_000;
const TAIWAN = /^\d{4}[A-Z0-9]{0,2}(?:\.TW|\.TWO)?$/;
const US = /^[A-Z]{1,5}(?:[.-][A-Z])?$/;

export function normalizeSymbol(input: string) {
  return input.normalize('NFKC').trim().toUpperCase();
}

export function isListedSymbol(symbol: string) {
  return TAIWAN.test(symbol) && !symbol.endsWith('.TWO');
}

export function isFinMindSymbol(symbol: string) {
  return US.test(symbol) || (TAIWAN.test(symbol) && !symbol.endsWith('.TW'));
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function number(value: unknown) {
  const normalized = String(value).replace(/,/g, '');
  return /^[-+]?\d+(?:\.\d+)?$/.test(normalized) ? new Decimal(normalized) : undefined;
}

function changePercent(price: Decimal, difference?: Decimal) {
  if (!difference) return undefined;
  const previous = price.minus(difference);
  return previous.gt(0) ? difference.div(previous).times(100).toFixed(2) : undefined;
}

type DailyReport = { date?: string; tables?: { fields?: string[]; data?: string[][] }[] };

// 依欄名辨識每日收盤表，避免將價格指數、統計表等當成標的。
export function parseTwseReport(report: DailyReport, fetchedAt: string) {
  const date = report.date?.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  const table = report.tables?.find(t => t.fields?.includes('證券代號') && t.fields.includes('收盤價'));
  if (!validDate(date) || !table?.fields || !Array.isArray(table.data)) throw new Error('無法辨識收盤資料');
  const fields = table.fields;
  const [codeIndex, nameIndex, closeIndex, signIndex, changeIndex] =
    ['證券代號', '證券名稱', '收盤價', '漲跌(+/-)', '漲跌價差'].map(k => fields.indexOf(k));
  const quotes = new Map<string, MarketQuote>();
  for (const row of table.data) {
    const code = row[codeIndex]?.trim();
    const name = row[nameIndex]?.trim();
    const price = number(row[closeIndex]);
    // +R 為人民幣交易，帳本目前不支援 CNY。+U 為美元。
    if (!code || !isListedSymbol(code) || !name || name.endsWith('+R') || !price?.gt(0)) continue;
    const sign = row[signIndex]?.replace(/<[^>]*>/g, '').trim();
    const diff = number(row[changeIndex]);
    const signed = sign === '-' ? diff?.neg() : sign === '+' || diff?.isZero() ? diff : undefined;
    quotes.set(code, {
      symbol: code + '.TW', name, currency: name.endsWith('+U') ? 'USD' : 'TWD', price: price.toString(),
      changePercent: changePercent(price, signed), date, fetchedAt, source: 'twse',
    });
  }
  if (!quotes.size) throw new Error('缺少收盤價格');
  return quotes;
}

async function loadJson(url: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal, cache: 'no-store',
    });
    if (!response.ok) throw new Error('行情服務暫時無法使用');
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

let lastReport: { time: number; quotes: Map<string, MarketQuote> } | undefined;
let pending: Promise<Map<string, MarketQuote>> | undefined;

async function readTwse() {
  try {
    const data = await loadJson(TWSE);
    const fetchedAt = new Date().toISOString();
    const quotes = parseTwseReport(data, fetchedAt);
    lastReport = { time: Date.now(), quotes };
    // 僅快取證交所公開清單，不儲存查詢紀錄或持股。
    if (typeof caches !== 'undefined') {
      const body = JSON.stringify({ data, fetchedAt });
      void caches.open(CACHE_NAME).then(cache => cache.put(TWSE, new Response(body))).catch(() => {});
    }
    return quotes;
  } catch (error) {
    let fallback = lastReport?.quotes;
    if (!fallback && typeof caches !== 'undefined') {
      const cached = await caches.match(TWSE, { cacheName: CACHE_NAME });
      if (cached) {
        const { data, fetchedAt } = await cached.json();
        fallback = parseTwseReport(data, fetchedAt);
      }
    }
    if (!fallback) throw error;
    return new Map([...fallback].map(([code, quote]) => [code, { ...quote, cached: true }]));
  }
}

export async function lookupListed(symbol: string, force = false): Promise<MarketQuote | undefined> {
  if (!isListedSymbol(symbol)) return undefined;
  const code = symbol.split('.')[0];
  if (!force && lastReport && Date.now() - lastReport.time < REFRESH_MS) return lastReport.quotes.get(code);
  pending ??= readTwse().finally(() => { pending = undefined; });
  return (await pending).get(code);
}

type Instrument = { stock_id: string; stock_name: string; type?: string; date: string };
type Day = { stock_id: string; date: string; Close?: number; close?: number; spread?: number };

// 僅在明確選擇 FinMind 的帳戶使用。除代碼與日期外，不傳送任何帳本欄位。
export async function lookupFinMind(symbol: string): Promise<MarketQuote | undefined> {
  if (!isFinMindSymbol(symbol)) return undefined;
  const taiwan = TAIWAN.test(symbol);
  const market = taiwan ? 'Taiwan' : 'US';
  const code = symbol.replace(/\.TWO$/, '');
  const start = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
  const info = await loadJson(FINMIND + '?dataset=' + market + 'StockInfo&data_id=' + code);
  const listing: Instrument | undefined = info.data?.filter((item: Instrument) => item.stock_id === code &&
    (!taiwan || item.type === 'tpex')).sort((a: Instrument, b: Instrument) => b.date.localeCompare(a.date))[0];
  if (!listing?.stock_name || /\+R$/.test(listing.stock_name)) return undefined;
  const history = await loadJson(FINMIND + '?dataset=' + market + 'StockPrice&data_id=' + code + '&start_date=' + start);
  const rows: Day[] = history.data?.filter((day: Day) => day.stock_id === code && validDate(day.date) &&
    number(day.Close ?? day.close)?.gt(0)).sort((a: Day, b: Day) => b.date.localeCompare(a.date)) ?? [];
  const last = rows[0];
  if (!last) return undefined;
  const price = number(last.Close ?? last.close)!;
  const previous = number(rows[1]?.Close ?? rows[1]?.close);
  return {
    symbol: taiwan ? code + '.TWO' : code, name: listing.stock_name,
    price: price.toString(), currency: taiwan && !listing.stock_name.endsWith('+U') ? 'TWD' : 'USD',
    changePercent: changePercent(price, number(last.spread) ?? (previous && price.minus(previous))),
    date: last.date, fetchedAt: new Date().toISOString(), source: 'finmind',
  };
}

export function quoteFields(quote: MarketQuote) {
  return {
    latestMarketPrice: quote.price, marketPriceUpdatedAt: quote.fetchedAt,
    marketPriceDate: quote.date, marketPriceSource: quote.source,
  };
}

export async function refreshMarketPrices(accounts: Account[]): Promise<Partial<Account>[]> {
  const requests = new Map<string, Promise<MarketQuote | undefined>>();
  const updates: Partial<Account>[] = [];
  for (const account of accounts) {
    const { tickerSymbol: symbol, marketPriceSource: source, marketPriceUpdatedAt } = account;
    if (!symbol || account.isArchived || (source !== 'finmind' && source !== 'twse')) continue;
    if (marketPriceUpdatedAt && Date.now() - Date.parse(marketPriceUpdatedAt) < REFRESH_MS) continue;
    const key = source + ':' + symbol;
    if (!requests.has(key)) {
      const lookup = source === 'twse' ? lookupListed : lookupFinMind;
      requests.set(key, lookup(symbol).catch(() => undefined));
    }
    const quote = await requests.get(key);
    if (!quote || quote.cached || quote.currency !== account.currency || quote.date < (account.marketPriceDate ?? '')) continue;
    updates.push({ id: account.id, ...quoteFields(quote) });
  }
  return updates;
}
