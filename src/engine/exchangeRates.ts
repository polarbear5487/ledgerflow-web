import Decimal from 'decimal.js';
import { SUPPORTED_CURRENCIES } from '../models/types';

export const foreignCurrencies = SUPPORTED_CURRENCIES.filter(code => code !== 'TWD');
type Rates = Record<string, string>;

export function validateRates(values: Rates): Rates {
  const rates: Rates = { TWD: '1' };
  for (const code of foreignCurrencies) {
    const raw = values[code]?.trim() ?? '';
    if (!/^\d{0,10}(?:\.\d{1,20})?$/.test(raw) || !raw || !new Decimal(raw).gt(0)) {
      throw new Error(code + ' 匯率請填入大於 0 的數字，最多 20 位小數。');
    }
    rates[code] = new Decimal(raw).toFixed();
  }
  return rates;
}

// API 回傳每一台幣可兌換的外幣數量，帳本以每一外幣值多少台幣記錄。
export function parseRatePreview(payload: unknown): { rates: Rates; date: Date } {
  const data = payload as { result?: string; base_code?: string; time_last_update_unix?: number; rates?: Record<string, number> };
  const date = new Date((data?.time_last_update_unix ?? 0) * 1000);
  if (data?.result !== 'success' || data.base_code !== 'TWD' || data.rates?.TWD !== 1 ||
      !Number.isFinite(date.valueOf()) || date.valueOf() <= 0) throw new Error('匯率來源格式不符');
  const values: Rates = {};
  for (const code of foreignCurrencies) {
    const rate = data.rates[code];
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('缺少 ' + code + ' 匯率');
    values[code] = new Decimal(1).div(rate.toString()).toDecimalPlaces(8).toFixed();
  }
  return { rates: validateRates(values), date };
}

export async function fetchRatePreview(signal: AbortSignal) {
  const response = await fetch('https://open.er-api.com/v6/latest/TWD', {
    signal, credentials: 'omit', referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error('暫時無法取得匯率');
  return parseRatePreview(await response.json());
}
