import React from 'react';
import {
  Banknote,
  Bitcoin,
  Building2,
  Car,
  CreditCard,
  Home,
  TrendingUp,
} from 'lucide-react';

export const ACCOUNT_ICON_OPTIONS = [
  { id: 'banknote', label: '現金' },
  { id: 'creditcard', label: '卡片' },
  { id: 'bank', label: '銀行' },
  { id: 'stock', label: '投資' },
  { id: 'crypto', label: '加密貨幣' },
  { id: 'house', label: '房產' },
  { id: 'car', label: '車輛' },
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
  const cls = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const box = size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-10 h-10 rounded-xl';

  const renderGlyph = () => {
    switch (icon) {
      case 'creditcard': return <CreditCard className={cls} />;
      case 'bank': return <Building2 className={cls} />;
      case 'stock': return <TrendingUp className={cls} />;
      case 'crypto': return <Bitcoin className={cls} />;
      case 'house': return <Home className={cls} />;
      case 'car': return <Car className={cls} />;
      default: return <Banknote className={cls} />;
    }
  };

  return (
    <div
      className={`${box} flex items-center justify-center text-white shrink-0`}
      style={{ backgroundColor: color }}
    >
      {renderGlyph()}
    </div>
  );
};
