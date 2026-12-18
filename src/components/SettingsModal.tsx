import React, { useRef, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type AppSettings,
  type LedgerStoreData,
  type PeriodMode,
} from '../models/types';

interface Props {
  data: LedgerStoreData;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onMergeRestore: (incoming: LedgerStoreData) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<Props> = ({
  data,
  onUpdateSettings,
  onMergeRestore,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LedgerFlow-Backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('已匯出本機 JSON 備份檔（不含收據圖片）');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LedgerStoreData;
      if (!Array.isArray(parsed.accounts)) throw new Error('格式不符');
      onMergeRestore(parsed);
      setNotice('已完成合併式還原（新增與更新紀錄，未刪除既有資料）');
    } catch {
      setNotice('讀取備份檔失敗，請確認檔案格式為 LedgerFlow JSON');
    }
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center">
      <div className="bg-slate-900 w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2 className="font-semibold text-base">設定與資料備份</h2>
          <button type="button" onClick={onClose} className="text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {notice && (
            <div className="p-3 rounded-xl bg-blue-500/15 text-blue-300 text-xs">{notice}</div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm">主幣別 (Primary Currency)</span>
              <select
                value={data.settings.primaryCurrency}
                onChange={(e) => onUpdateSettings({ primaryCurrency: e.target.value })}
                className="bg-slate-800 rounded-xl px-3 py-1.5 text-sm border border-slate-700"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm">期間模式 (Period Mode)</span>
              <select
                value={data.settings.periodMode}
                onChange={(e) => onUpdateSettings({ periodMode: e.target.value as PeriodMode })}
                className="bg-slate-800 rounded-xl px-3 py-1.5 text-sm border border-slate-700"
              >
                <option value="calendar">依日曆 (Calendar)</option>
                <option value="last">往回推算 (Last)</option>
              </select>
            </div>

            <label className="flex items-center justify-between">
              <span className="text-sm">自用解鎖全部功能上限</span>
              <input
                type="checkbox"
                checked={data.settings.isProUnlocked}
                onChange={(e) => onUpdateSettings({ isProUnlocked: e.target.checked })}
                className="w-5 h-5 accent-blue-500"
              />
            </label>
          </div>

          <div className="pt-4 border-t border-slate-800 space-y-2.5">
            <p className="text-xs text-slate-400">
              本網頁版將資料儲存在裝置本機，建議定期匯出 JSON 備份以防瀏覽器清理快取。
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="py-2.5 rounded-xl bg-blue-500/20 text-blue-300 text-sm font-medium flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" /> 匯出備份
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="py-2.5 rounded-xl bg-slate-800 text-slate-200 text-sm font-medium flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4" /> 合併還原
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportJson}
              className="hidden"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
