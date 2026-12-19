import { useMemo, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { budgetSummary } from '../engine/budgets';
import { addDays, localDay } from '../engine/periods';
import { upcomingTransactions } from '../engine/recurring';
import type { LedgerStoreData } from '../models/types';
import type { PlanTab } from './Plans';

type Notice = { keys:string[]; text:string; tab:PlanTab };
const key = 'ledgerflow_dismissed_notices_v1';
function loadDismissed():string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(ids) ? ids.filter(v => typeof v === 'string') : [];
  } catch { return []; }
}

function notices(data: LedgerStoreData, now: Date): Notice[] {
  const results: Notice[] = [];
  if (data.settings.recurringReminders !== false && data.recurrings.length) {
    const due = upcomingTransactions(data, addDays(now, 1), now);
    if (due.length) results.push({
      keys:due.map(t => t.id), tab:'recurrings', text:'明天有 ' + due.length + ' 筆定期交易將入帳',
    });
  }
  for (const b of data.budgets) {
    if (!b.notifyEnabled || b.isPaused) continue;
    const {triggeredThresholds: hits,start,remaining} = budgetSummary(data,b,now);
    if (!hits.length) continue;
    const last = hits[hits.length-1];
    const text = remaining.lte(0) ? (b.direction === 'income' ? '已達收入目標' :
      remaining.isZero() ? '預算已用完' : '已超出預算') :
      data.settings.hidePercentages ? '已達提醒門檻' : (b.direction === 'income' ? '距離收入目標剩下 ' : '預算剩餘 ') + last + ' 以內';
    results.push({ keys:hits.map(hit => b.id + ':' + localDay(start) + ':' + hit), text:b.name + ' · ' + text, tab:'budgets' });
  }
  return results;
}

export function PlanNotices({data,now,onOpen}: {data:LedgerStoreData;now:Date;onOpen:(tab:PlanTab)=>void}) {
  const [seen, setSeen] = useState(loadDismissed);
  const items = useMemo(() => notices(data,now), [data,now]);
  const notice = items.find(n => n.keys.some(id => !seen.includes(id)));
  if (!notice) return null;
  const dismiss = () => {
    const next = Array.from(new Set([...seen,...notice.keys])).slice(-500);
    setSeen(next);
    try { localStorage.setItem(key,JSON.stringify(next)); } catch { /* 只在此工作階段隱藏。 */ }
  };
  return <div className="plan-notice" role="status">
    <Bell size={17}/>
    <button type="button" onClick={() => {dismiss(); onOpen(notice.tab);}}>{notice.text}</button>
    <button aria-label="關閉提醒" type="button" onClick={dismiss}><X size={17}/></button>
  </div>;
}
