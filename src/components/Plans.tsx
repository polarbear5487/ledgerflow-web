import { useState } from 'react';
import { Plus } from 'lucide-react';
import { BudgetPanel } from './BudgetPanel';
import { GoalPanel } from './GoalPanel';
import { RecurringPanel } from './RecurringPanel';
import type { LedgerStoreData } from '../models/types';
import type { ManagedPatch } from '../store/useLedgerStore';
import './plans.css';

const labels = { budgets:'預算', recurrings:'定期', goals:'目標' };
export type PlanTab = keyof typeof labels;

function upsert<T extends {id:string}>(items:T[], item:T) {
  return items.some(i => i.id === item.id) ? items.map(i => i.id === item.id ? item : i) : [...items,item];
}

export function Plans({ data, masked, tab, onTab, onUpdate, onAddAccount, onUpsertMerchant }: {
  data:LedgerStoreData; masked:boolean; tab: PlanTab; onTab:(t:PlanTab)=>void;
  onUpdate:(patch:ManagedPatch)=>void; onAddAccount:()=>void;
  onUpsertMerchant:(name:string, categoryId?:string)=>string|undefined;
}) {
  const [createRequest, create] = useState(0);
  const props = { data, masked, createRequest, onAddAccount };
  return <>
    <header className="plans-nav">
      <div className="segment" role="group" aria-label="計畫類型">
        {(Object.keys(labels) as PlanTab[]).map(key => <button key={key} type="button"
          aria-pressed={key === tab} onClick={() => { create(0); onTab(key); }}>{labels[key]}</button>)}
      </div>
      <button type="button" aria-label={'新增' + (tab === 'recurrings' ? '定期交易' : labels[tab])}
        onClick={() => create(n => n + 1)}><Plus size={26}/></button>
    </header>
    {tab === 'budgets' && <BudgetPanel {...props}
      onReorder={budgets => onUpdate({budgets})}
      onSave={item => onUpdate({budgets:upsert(data.budgets,item)})}
      onDelete={id => onUpdate({budgets:data.budgets.filter(i => i.id !== id)})} />}
    {tab === 'recurrings' && <RecurringPanel {...props} onUpsertMerchant={onUpsertMerchant}
      onSave={item => onUpdate({recurrings:upsert(data.recurrings,item)})}
      onDelete={id => onUpdate({recurrings:data.recurrings.filter(i => i.id !== id)})} />}
    {tab === 'goals' && <GoalPanel {...props}
      onSave={item => onUpdate({goals:upsert(data.goals,item)})}
      onDelete={id => onUpdate({goals:data.goals.filter(i => i.id !== id)})} />}
  </>;
}
