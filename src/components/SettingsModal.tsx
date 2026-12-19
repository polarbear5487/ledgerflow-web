import React, { useEffect, useRef, useState } from 'react';
import { Bell, CalendarDays, CalendarRange, Coins, Download, Moon, Percent, Sparkles, Upload, Vibrate, X } from 'lucide-react';
import { feedbackMode, pulse } from './haptics';
import { monthRange, rangeLabel } from '../engine/periods';
import { ExchangeRates } from './ExchangeRates';
import { LedgerTools } from './LedgerTools';
import type { ManagedPatch } from '../store/useLedgerStore';
import {
  SUPPORTED_CURRENCIES,
  type AppSettings,
  type LedgerStoreData,
  type PeriodMode,
} from '../models/types';
import './account.css';

interface Props {
  data: LedgerStoreData;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onMergeRestore: (incoming: LedgerStoreData) => void;
  onUpdate: (patch: ManagedPatch) => void;
  onMerchant: (id: string) => void;
  masked: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<Props> = ({
  data,
  onUpdateSettings,
  onMergeRestore,
  onUpdate, onMerchant, masked,
  onClose,
}) => {
  const sheet = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const startDay = data.settings.monthStartDay ?? 1;
  const mode = feedbackMode();

  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const handleExportJson = () => {
    const backup = {
      ...data,
      goals: data.goals.map(({ coverImage, ...goal }) => goal),
      transactions: data.transactions.map(({ receiptId, ...tx }) => tx),
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LedgerFlow-Backup-${new Date().toLocaleDateString('sv-SE')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('已產生 JSON 備份檔，不含目標照片與收據檔案。');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as LedgerStoreData;
      if (!Array.isArray(parsed.accounts)) throw new Error('格式不符');
      onMergeRestore(parsed);
      setNotice('已合併備份，其他紀錄會保留。');
    } catch {
      setNotice('無法還原，請確認這是有效的 LedgerFlow JSON 備份檔。');
    }
    e.target.value = '';
  };

  return (
    <dialog ref={sheet} className="acc-sheet" aria-labelledby="settings-title" onCancel={onClose}>
      <header className="acc-header">
        <button type="button" onClick={onClose} aria-label="關閉設定"><X size={26} /></button>
        <h2 id="settings-title">設定與資料備份</h2>
      </header>
      <div className="acc-body">
        <div className="acc-card">
          <label className="acc-row">
            <Moon size={20} /> 深色模式
            <input
              type="checkbox" role="switch" className="acc-switch"
              checked={data.settings.theme === 'dark'}
              onChange={(e) => onUpdateSettings({ theme: e.target.checked ? 'dark' : 'light' })}
            />
          </label>
          <label className="acc-row">
            <Coins size={20} /> 主幣別
            <select
              aria-label="主幣別" value={data.settings.primaryCurrency}
              onChange={(e) => onUpdateSettings({ primaryCurrency: e.target.value })}
            >
              {SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="acc-row">
            <CalendarDays size={20} /> 期間模式
            <select
              aria-label="期間模式" value={data.settings.periodMode}
              onChange={(e) => onUpdateSettings({ periodMode: e.target.value as PeriodMode })}
            >
              <option value="calendar">依日曆</option>
              <option value="last">往回推算</option>
            </select>
          </label>
          <label className="acc-row">
            <CalendarRange size={20} /> 每月起始日
            <select aria-label="每月起始日" value={startDay}
              onChange={e => onUpdateSettings({ monthStartDay: Number(e.target.value), periodMode: 'calendar' })}>
              {Array.from({length:31}, (_,i) => <option key={i} value={i+1}>每月 {i+1} 日</option>)}
            </select>
          </label>
          <div className="acc-padded acc-description">
            本期 {rangeLabel(monthRange(new Date(), startDay))}。當月沒有指定日期時，從月底起算。變更起始日會切回「依日曆」，同步更新月報與跟隨設定的月預算，定期交易日期維持不變。
            {data.settings.periodMode === 'last' && '「往回推算」的月報顯示最近 30 天。'}
          </div>
          <label className="acc-row">
            <Vibrate size={20} /> 按鍵觸覺回饋
            <input type="checkbox" role="switch" className="acc-switch" data-skip-haptic
              checked={data.settings.haptics !== false} onChange={e => {
                if (e.target.checked) pulse(sheet.current!);
                onUpdateSettings({ haptics:e.target.checked });
              }} />
          </label>
          <div className="acc-padded acc-description">
            {mode === 'visual' ? '此瀏覽器不支援震動，按鍵會以視覺效果回應。' :
             mode === 'switch' ? '使用系統開關的觸覺效果。是否震動取決於 iOS 版本與系統設定。' :
             '輕觸按鈕時短暫震動，實際效果由裝置設定決定。'}
          </div>
          <label className="acc-row">
            <Bell size={20} /> 定期交易前一天提醒
            <input type="checkbox" role="switch" className="acc-switch"
              checked={data.settings.recurringReminders !== false}
              onChange={e => onUpdateSettings({ recurringReminders:e.target.checked })} />
          </label>
          <label className="acc-row">
            <Percent size={20} /> 隱藏百分比
            <input type="checkbox" role="switch" className="acc-switch"
              checked={data.settings.hidePercentages}
              onChange={e => onUpdateSettings({ hidePercentages:e.target.checked })} />
          </label>
          <label className="acc-row">
            <Sparkles size={20} /> 自用解鎖全部功能
            <input
              type="checkbox" role="switch" className="acc-switch"
              checked={data.settings.isProUnlocked}
              onChange={(e) => onUpdateSettings({ isProUnlocked: e.target.checked })}
            />
          </label>
        </div>
        <ExchangeRates settings={data.settings} onUpdateSettings={onUpdateSettings} />
        <LedgerTools data={data} onUpdate={onUpdate} onMerchant={onMerchant} masked={masked} />
        <section className="acc-section">
          <h3>本機備份</h3>
          <div className="acc-card acc-padded">
            <p className="acc-description">
              帳本只存在這台裝置的瀏覽器。清除網站資料或換機前，請先匯出 JSON 備份。備份不含目標照片與收據檔案。
            </p>
            <div className="acc-actions">
              <button type="button" className="acc-primary" onClick={handleExportJson}>
                <Download size={18} /> 匯出備份
              </button>
              <button type="button" onClick={() => fileInputRef.current?.click()}>
                <Upload size={18} /> 合併還原
              </button>
            </div>
            <input
              ref={fileInputRef} type="file" accept=".json,application/json"
              onChange={handleImportJson} hidden
            />
            {notice && <p role="status" className="acc-description">{notice}</p>}
          </div>
        </section>
      </div>
    </dialog>
  );
};
