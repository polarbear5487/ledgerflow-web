import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '../models/types';
import { isFinMindSymbol, lookupFinMind, normalizeSymbol, parseTwseReport, refreshMarketPrices } from './ticker';

const report = {
  date: '20261218', tables: [
    { fields: ['指數'], data: [['不適用']] },
    { fields: ['證券代號', '證券名稱', '收盤價', '漲跌(+/-)', '漲跌價差'], data: [
      ['2330', '台積電', '2,125.00', '<p style= color:red>+</p>', '35.00'],
      ['0050', '元大台灣50', '90.00', '<p>-</p>', '0.05'],
      ['00657K', '國泰日經225+U', '0.96', '', '0'],
      ['00625K', '富邦上証+R', '10.00', '', '0'],
      ['1234', '沒有成交', '--', '', '0'],
    ] },
  ],
};
const fetchedAt = '2026-12-19T01:00:00.000Z';

afterEach(() => vi.unstubAllGlobals());

describe('標的查詢', () => {
  it('比對欄名、日期、幣別及漲跌幅，保留代碼的前置零', () => {
    const quotes = parseTwseReport(report, fetchedAt);
    expect(normalizeSymbol(' ２３３０.tw ')).toBe('2330.TW');
    expect(quotes.get('2330')).toMatchObject({
      price: '2125', changePercent: '1.67', symbol: '2330.TW', name: '台積電', date: '2026-12-18', currency: 'TWD',
    });
    expect(quotes.get('0050')).toMatchObject({ price: '90', changePercent: '-0.06' });
    expect(quotes.get('00657K')?.currency).toBe('USD');
    expect(quotes.has('00625K')).toBe(false);
    expect(quotes.has('1234')).toBe(false);
  });

  it('資料格式不符或日期無效，不使用報價', () => {
    expect(() => parseTwseReport({ ...report, date: '20260229' }, fetchedAt)).toThrow();
    expect(() => parseTwseReport({ tables: [], date: report.date }, fetchedAt)).toThrow();
  });

  it('跳過手動價格、不同幣別與封存帳戶，上市代碼僅共用一次公開清單', async () => {
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => report });
    vi.stubGlobal('fetch', request);
    const stock = { id: 'one', tickerSymbol: '2330.TW', currency: 'TWD', marketPriceSource: 'twse' } as Account;
    const updates = await refreshMarketPrices([
      stock, { ...stock, id: 'two', tickerSymbol: '0050.TW' },
      { ...stock, id: 'three', marketPriceSource: 'manual' },
      { ...stock, id: 'four', currency: 'USD' }, { ...stock, id: 'five', isArchived: true },
      { ...stock, id: 'six', marketPriceUpdatedAt: new Date().toISOString() },
      { ...stock, id: 'seven', marketPriceDate: '2026-12-21' },
    ]);
    expect(updates.map(a => [a.id, a.latestMarketPrice])).toEqual([['one', '2125'], ['two', '90']]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).not.toContain('2330');
    expect(request.mock.calls[0][1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });

  it('上櫃與美股查詢會確認正確的標的和最近收盤日', async () => {
    const result = (data: unknown[]) => ({ ok: true, json: async () => ({ data }) });
    const request = vi.fn()
      .mockResolvedValueOnce(result([{ stock_id: '6488', stock_name: '環球晶', type: 'tpex' }]))
      .mockResolvedValueOnce(result([{ stock_id: '6488', close: 529, spread: -4, date: '2026-12-18' }]))
      .mockResolvedValueOnce(result([{ stock_id: 'AAPL', stock_name: 'Apple' }]))
      .mockResolvedValueOnce(result([
        { stock_id: 'AAPL', Close: 120, date: '2026-12-18' },
        { stock_id: 'AAPL', Close: 100, date: '2026-12-17' },
      ]));
    vi.stubGlobal('fetch', request);
    expect(isFinMindSymbol(' AAPL&amount=5')).toBe(false);
    expect(await lookupFinMind('6488.TWO')).toMatchObject({ name: '環球晶', price: '529', currency: 'TWD' });
    expect(await lookupFinMind('AAPL')).toMatchObject({ price: '120', currency: 'USD', changePercent: '20.00' });
  });
});
