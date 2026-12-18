import {
  BadgeDollarSign, Banknote, BookOpen, BriefcaseBusiness, BusFront, Clapperboard, Gift,
  HeartPulse, House, Laptop, Package, ShoppingBag, ShoppingCart, Tag, TrendingUp, Utensils,
  type LucideIcon,
} from 'lucide-react';

type Visual = { Icon: LucideIcon; color: string };

const categories: [RegExp, LucideIcon, string][] = [
  [/餐|飲|食/, Utensils, '#ff9e21'],
  [/交通|運輸|車/, BusFront, '#348bf0'],
  [/買菜|超市/, ShoppingCart, '#44be77'],
  [/購物/, ShoppingBag, '#fc7595'],
  [/住|租/, House, '#5c76e5'],
  [/醫療|健康/, HeartPulse, '#f2626e'],
  [/娛樂/, Clapperboard, '#b268de'],
  [/日用/, Package, '#39b3ae'],
  [/薪/, BriefcaseBusiness, '#3cbc89'],
  [/獎金/, Banknote, '#3cbc89'],
  [/投資/, TrendingUp, '#39a5ee'],
  [/課程|教育/, BookOpen, '#7368df'],
  [/接案/, Laptop, '#5283db'],
  [/禮物/, Gift, '#ed7193'],
  [/利息/, BadgeDollarSign, '#56b3ca'],
];

export function categoryVisual(name: string): Visual {
  const match = categories.find(([pattern]) => pattern.test(name));
  return match ? { Icon: match[1], color: match[2] } : { Icon: Tag, color: '#8e8e93' };
}
