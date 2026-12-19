import { expect, it } from 'vitest';
import { parseRatePreview, validateRates } from './exchangeRates';

const payload = {
  result: 'success', base_code: 'TWD', time_last_update_unix: 1797638551,
  rates: { TWD: 1, USD: 0.03125, JPY: 5, EUR: 0.025, HKD: 0.25, GBP: 0.02, AUD: 0.03 },
};

it('台幣報價轉成每一外幣相當的台幣數量，只接收支援的貨幣', () => {
  const { date, rates } = parseRatePreview(payload);
  expect(date.toISOString()).toBe('2026-12-19T00:02:31.000Z');
  expect(rates).toEqual({ TWD: '1', USD: '32', JPY: '0.2', EUR: '40', HKD: '4', GBP: '50' });
});
it('手動台幣基準固定為一，不修改原始設定', () => {
  const values = { ...parseRatePreview(payload).rates, TWD: '2', USD: '32.500' };
  expect(validateRates(values)).toMatchObject({ TWD: '1', USD: '32.5' });
  expect(values.TWD).toBe('2');
});
it.each(['0', '-1', 'NaN', '1e9', '', '.'])('拒絕無效匯率 %j', value => {
  expect(() => validateRates({ ...parseRatePreview(payload).rates, JPY: value })).toThrow(/JPY/);
});
it('拒絕輸入不完整、基準錯誤或非正報價', () => {
  expect(() => parseRatePreview({ ...payload, base_code: 'USD' })).toThrow();
  expect(() => parseRatePreview({ ...payload, rates: { TWD: 1 } })).toThrow();
  expect(() => parseRatePreview({ ...payload, rates: { ...payload.rates, JPY: 0 } })).toThrow();
});
