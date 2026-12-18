import { Check, Delete } from 'lucide-react';

interface Props {
  expression: string;
  onChange: (next: string) => void;
  onConfirm: () => void;
  confirmLabel?: string;
  disabled?: boolean;
}

const keys = [
  'C', '⌫', '÷', '×',
  '7', '8', '9', '−',
  '4', '5', '6', '+',
  '1', '2', '3', '.',
  '0', '00', '000', '✓',
];

export function nextExpression(expression: string, key: string) {
  if (key === 'C') return '';
  if (key === '⌫') return expression.slice(0, -1);
  if (expression.length >= 80) return expression;
  const value = key === '−' ? '-' : key;
  if (['+', '-', '×', '÷'].includes(value)) {
    if (!expression || expression === '-') return value === '-' ? '-' : expression;
    if (/[+×÷-]$/.test(expression)) return expression.slice(0, -1) + value;
    return expression + value;
  }
  const last = expression.split(/[+×÷-]/).pop();
  if (key === '.') {
    if (last?.includes('.')) return expression;
    return expression + (last ? '.' : '0.');
  }
  if (!last || last === '0') {
    const prefix = last ? expression.slice(0, -1) : expression;
    return prefix + (/^0+$/.test(value) ? '0' : value);
  }
  return expression + value;
}

export function CalculatorKeypad({
  expression, onChange, onConfirm, confirmLabel = '計算並儲存', disabled = false,
}: Props) {
  return (
    <div className="keypad" role="group" aria-label="金額計算機">
      {keys.map((key) => {
        const save = key === '✓';
        const label = save ? confirmLabel : key === '⌫' ? '退格' : key === 'C' ? '清除' : key;
        return (
          <button key={key} type="button" aria-label={label}
            disabled={save && disabled}
            className={save ? 'key-confirm' : /^[0-9.]/.test(key) ? 'key-digit' : 'key-function'}
            onClick={() => save ? onConfirm() : onChange(nextExpression(expression, key))}>
            {save ? <Check size={29} strokeWidth={2.7} /> : key === '⌫' ? <Delete size={25} /> : key}
          </button>
        );
      })}
    </div>
  );
}
