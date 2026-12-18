import React, { useMemo } from 'react';
import { evaluateExpression } from '../engine/financeEngine';

interface Props {
  expression: string;
  onChange: (next: string) => void;
  isPercentMode?: boolean;
  onTogglePercent?: () => void;
  allowPercentMode?: boolean;
}

const ROWS = [
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '-'],
  ['.', '0', '⌫', '+'],
];

const OPS = new Set(['+', '-', '×', '÷']);

export const CalculatorKeypad: React.FC<Props> = ({
  expression,
  onChange,
  isPercentMode = false,
  onTogglePercent,
  allowPercentMode = false,
}) => {
  const preview = useMemo(() => {
    if (!/[+\-×÷*/]/.test(expression)) return null;
    try {
      return evaluateExpression(expression).toFixed();
    } catch {
      return null;
    }
  }, [expression]);

  const handlePress = (key: string) => {
    if (key === '⌫') {
      onChange(expression.slice(0, -1));
      return;
    }
    onChange(expression + key);
  };

  return (
    <div className="space-y-2 select-none">
      <div className="flex items-center justify-between gap-2">
        {allowPercentMode && onTogglePercent ? (
          <button
            type="button"
            onClick={onTogglePercent}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
              isPercentMode ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            {isPercentMode ? '% 百分比模式' : '%'}
          </button>
        ) : (
          <div />
        )}
        <div className="flex items-center gap-2">
          {preview !== null && (
            <span className="text-sm font-mono text-blue-400">= {preview}</span>
          )}
          <button
            type="button"
            onClick={() => onChange('')}
            className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-800 text-slate-300 active:scale-95"
          >
            C
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {ROWS.flat().map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => handlePress(key)}
            className={`h-11 rounded-xl text-lg font-medium transition active:scale-95 ${
              OPS.has(key)
                ? 'bg-blue-500/20 text-blue-300 hover:bg-blue-500/30'
                : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            {key}
          </button>
        ))}
      </div>
    </div>
  );
};
