import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, ChevronDown, ChevronUp } from 'lucide-react';
import type { AppSettings } from '../models/types';
import { fetchRatePreview, foreignCurrencies, validateRates } from '../engine/exchangeRates';

interface Props {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export function ExchangeRates({ settings, onUpdateSettings }: Props) {
  const [open, setOpen] = useState(false);
  const [rates, setRates] = useState(settings.exchangeRatesToPrimary);
  const [sourceDate, setSourceDate] = useState<Date>();
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const active = useRef<AbortController>();
  useEffect(() => () => active.current?.abort(), []);

  function toggle() {
    active.current?.abort();
    active.current = undefined;
    setLoading(false);
    setRates(settings.exchangeRatesToPrimary);
    setSourceDate(undefined);
    setNotice('');
    setOpen(!open);
  }

  async function preview() {
    const request = new AbortController();
    active.current = request;
    const timeout = window.setTimeout(() => request.abort(), 10000);
    setLoading(true);
    setNotice('');
    try {
      const result = await fetchRatePreview(request.signal);
      if (request.signal.aborted) return;
      setRates(result.rates);
      setSourceDate(result.date);
    } catch {
      if (active.current === request) setNotice('無法取得最新匯率，原有匯率未變更。可手動輸入或稍後再試。');
    } finally {
      window.clearTimeout(timeout);
      if (active.current === request) setLoading(false);
    }
  }

  function save() {
    try {
      onUpdateSettings({ exchangeRatesToPrimary: validateRates(rates) });
      setNotice('已套用匯率。');
      setSourceDate(undefined);
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  return <div className="acc-card">
    <button type="button" className="acc-row" style={{ width: 'calc(100% - 16px)' }}
      aria-expanded={open} aria-controls={open ? "fx-fields" : undefined} onClick={toggle}>
      <ArrowLeftRight size={20}/>匯率設定
      {open ? <ChevronUp className="ml-auto" size={18}/> : <ChevronDown className="ml-auto" size={18}/>}
    </button>
    {open && <div id="fx-fields">
      <div className="acc-padded">
        <p className="acc-description">每 1 單位外幣可兌換的台幣金額，TWD 固定為 1。儲存後會更新目前估值和報表，保留過往交易的入帳金額與匯率快照。</p>
        <div className="acc-actions">
          <button type="button" disabled={loading} onClick={preview}>{loading ? '取得匯率中…' : '預覽最新匯率'}</button>
        </div>
        <p className="acc-description">
          <a href="https://www.exchangerate-api.com" className="underline" target="_blank" rel="noopener noreferrer">Rates By ExchangeRate-API</a>
          {sourceDate && <span role="status"> · {sourceDate.toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' })} 參考價，尚未儲存</span>}
        </p>
      </div>
      {foreignCurrencies.map(code => <label className="acc-row" key={code}>
        1 {code}
        <input aria-label={code + ' 匯率'} inputMode="decimal" value={rates[code] ?? ''} maxLength={31} disabled={loading}
          onChange={e => {
            setRates({ ...rates, [code]: e.target.value });
            setSourceDate(undefined);
            setNotice('');
          }}/>
        TWD
      </label>)}
      <div className="acc-padded">
        {notice && <p className="acc-description" role="status">{notice}</p>}
        <div className="acc-actions">
          <button type="button" onClick={toggle}>取消</button>
          <button type="button" className="acc-primary" onClick={save} disabled={loading}>儲存匯率</button>
        </div>
      </div>
    </div>}
  </div>;
}
