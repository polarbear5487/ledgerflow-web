import React from 'react';
import { Banknote, Bitcoin, Building2, Car, CreditCard, Home, TrendingUp } from 'lucide-react';

export const ACCOUNT_ICON_OPTIONS = [
  { id: 'banknote', label: '現金', glyph: Banknote },
  { id: 'creditcard', label: '卡片', glyph: CreditCard },
  { id: 'bank', label: '銀行', glyph: Building2 },
  { id: 'stock', label: '投資', glyph: TrendingUp },
  { id: 'crypto', label: '加密貨幣', glyph: Bitcoin },
  { id: 'house', label: '房產', glyph: Home },
  { id: 'car', label: '車輛', glyph: Car },
];

export const ACCOUNT_COLOR_OPTIONS = [
  '#0A84FF',
  '#34C759',
  '#FF9500',
  '#AF52DE',
  '#FF3B30',
  '#5AC8FA',
];

export const AccountIcon: React.FC<{ icon: string; color: string; size?: 'sm' | 'md' }> = ({
  icon,
  color,
  size = 'md',
}) => {
  const Icon = ACCOUNT_ICON_OPTIONS.find((item) => item.id === icon)?.glyph ?? Banknote;
  const small = size === 'sm';
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full shrink-0 text-white ${small ? 'w-8 h-8' : 'w-10 h-10'}`}
      style={{ backgroundColor: color, backgroundImage: 'linear-gradient(165deg, #ffffff40, transparent)' }}
    >
      <Icon size={small ? 17 : 21} strokeWidth={2.35} />
    </span>
  );
};
