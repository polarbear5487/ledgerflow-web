import { describe, expect, it } from 'vitest';
import { evaluateExpression } from '../engine/financeEngine';
import { nextExpression } from './CalculatorKeypad';

const typeKeys = (...keys: string[]) => keys.reduce(nextExpression, '');

describe('交易與開帳共用計算機', () => {
  it('00 和 000 不累積前置零，保留金額尾端的零', () => {
    expect(typeKeys('000', '0', '00', '6', '00')).toBe('600');
    expect(typeKeys('8', '000', '+', '00', '1')).toBe('8000+1');
  });

  it('小數點限制在每個運算元一次，支援負值、退格與清除', () => {
    expect(typeKeys('−', '.', '5', '.', '+', '.', '2', '3', '⌫')).toBe('-0.5+0.2');
    expect(typeKeys('1', '00', 'C', '5')).toBe('5');
  });

  it('更換運算符並按先乘除後加減計算', () => {
    const input = typeKeys('1', '00', '+', '5', '0', '÷', '×', '2');
    expect(input).toBe('100+50×2');
    expect(evaluateExpression(input).toString()).toBe('200');
  });
});
