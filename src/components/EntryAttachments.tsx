import { useEffect, useRef, useState } from 'react';
import { Camera, Check, FileText, ImagePlus, LocateFixed, MapPin, ReceiptText, Share2, Target, Trash2, X } from 'lucide-react';
import { readReceipt, receiptError, type Attachments } from '../engine/attachments';

interface Props {
  receiptId?: string;
  attachments: Attachments;
  onChange: (value: Attachments) => void;
  budget: boolean;
  onToggle: () => void;
}

function ReceiptPreview({ file, onRemove }: {file: File; onRemove: () => void}) {
  const [url,setUrl] = useState('');
  const [error,setError] = useState('');
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  async function share() {
    try { await navigator.share({ files: [file] }); }
    catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setError('無法分享，請點檔名開啟。');
    }
  }
  return <div className="attach-preview">
    <a href={url || undefined} target="_blank" rel="noopener noreferrer">
      {file.type === 'application/pdf' ? <FileText/> : <img src={url || undefined} alt=""/>}
      <span>{file.name}</span>
    </a>
    {navigator.canShare?.({files:[file]}) &&
      <button type="button" aria-label={'分享 ' + file.name} onClick={share}><Share2 size={19}/></button>}
    <button type="button" aria-label={'移除 ' + file.name} onClick={onRemove}><Trash2 size={19}/></button>
    {error && <small role="alert">{error}</small>}
  </div>;
}

function AttachmentDialog({ receiptId, mode, attachments, onClose, onChange }:
  Pick<Props, 'receiptId'|'attachments'|'onChange'> & { mode:'receipt'|'place'; onClose:()=>void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [files, setFiles] = useState(attachments.files);
  const storedFiles = useRef<File[]>();
  const [loading, setLoading] = useState(!!receiptId && !files && mode === 'receipt');
  const [placeName,setPlace] = useState(attachments.placeName ?? '');
  const [coords, setCoords] = useState({ latitude: attachments.latitude, longitude: attachments.longitude });
  const [locating,setLocating] = useState(false);
  const [error, setError] = useState('');
  const title = mode === 'receipt' ? '收據' : '地點';

  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    let cancelled = false;
    if (loading && receiptId) {
      readReceipt(receiptId).then(stored => {
        if (!cancelled && stored?.length) {
          storedFiles.current = stored;
          setFiles(stored);
        }
      }).catch(() => { /* Preserve the original reference until explicitly replaced. */ })
        .finally(() => { if (!cancelled) setLoading(false); });
    }
    return () => { cancelled = true; dialog.close(); };
  }, []);

  function add(input: HTMLInputElement) {
    if (!input.files?.length) return;
    const next = [...files ?? [], ...Array.from(input.files)];
    input.value = '';
    const message = receiptError(next);
    setError(message);
    if (!message) setFiles(next);
  }

  function locate() {
    if (!navigator.geolocation) return setError('瀏覽器不支援定位，請輸入地點名稱。');
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(({coords}) => {
      setCoords({ latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) });
      setLocating(false);
    }, () => {
      setError('未能取得位置，請檢查定位權限或輸入地點名稱。');
      setLocating(false);
    }, {timeout:10000, maximumAge:0});
  }

  function done() {
    if (mode === 'place') onChange({...attachments, placeName: placeName.trim() || undefined, ...coords});
    else if (files !== storedFiles.current) onChange({ ...attachments, files });
    onClose();
  }

  return <dialog className="attach-sheet" ref={sheet} aria-label={title}
    onKeyDown={e => e.stopPropagation()} onCancel={e => {e.stopPropagation(); onClose();}}>
    <header className="entry-header">
      <button type="button" aria-label={'取消' + title} onClick={onClose}><X/></button>
      <h2>{title}</h2>
      <button type="button" aria-label={'完成' + title} disabled={loading || locating} onClick={done}><Check/></button>
    </header>
    <section>
      {mode === 'receipt' ? <>
        <p>最多 5 個檔案，每個上限 15 MB。只存於此裝置，不含在 JSON 備份內。</p>
        {loading ? <p>正在讀取收據…</p> : <>
          {receiptId && !files && <p>此裝置找不到原收據。可以保留紀錄、重新附加或
            <button type="button" onClick={() => setFiles([])}>移除收據紀錄</button>。
          </p>}
          {files?.map((file,i) => <ReceiptPreview key={file.name + i} file={file}
            onRemove={() => {setFiles(files.filter((_,j) => j !== i));setError('');}}/>)}
          {(files?.length ?? 0) < 5 && <div className="attach-sources">
            <label><Camera/>拍照<input aria-label="拍照" type="file" accept="image/*" capture="environment" onChange={e=>add(e.target)}/></label>
            <label><ImagePlus/>相片或 PDF<input aria-label="選擇相片或 PDF" type="file" accept="image/*,application/pdf" multiple onChange={e=>add(e.target)}/></label>
          </div>}
        </>}
      </> : <>
        <input className="attach-name" aria-label="地點名稱" type="text" placeholder="地點名稱" value={placeName}
          onChange={e => setPlace(e.target.value)}/>
        <p>可只填寫名稱。按下定位才會要求權限，座標會存入帳本與備份。</p>
        <button className="attach-locate" type="button" disabled={locating} onClick={locate}>
          <LocateFixed size={19}/> {locating ? '正在定位…' : '使用目前位置'}
        </button>
        {coords.latitude && coords.longitude && <>
          <div className="attach-preview">
            <a rel="noopener noreferrer" target="_blank" href={'https://www.google.com/maps/search/?api=1&query=' +
              encodeURIComponent(coords.latitude + ',' + coords.longitude)}>
              <MapPin/>在 Google 地圖開啟
            </a>
            <button type="button" aria-label="移除座標" onClick={() => setCoords({latitude:undefined, longitude:undefined})}><Trash2 size={19}/></button>
          </div>
          <p>{coords.latitude}, {coords.longitude}</p>
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
    </section>
  </dialog>;
}

export function EntryAttachments(props:Props) {
  const [mode,setMode] = useState<'receipt'|'place'>();
  const { receiptId, attachments, budget, onToggle } = props;
  const receipt = attachments.files ? !!attachments.files.length : !!receiptId;
  const place = !!(attachments.placeName || attachments.latitude);
  return <div className="entry-row entry-extras">
    <button type="button" data-active={receipt} onClick={() => setMode('receipt')}>
      <span><ReceiptText/></span>{receipt ? '已附收據' : '收據'}
    </button>
    <button type="button" data-active={place} onClick={() => setMode('place')}>
      <span><MapPin/></span>{place ? attachments.placeName || '已定位' : '地點'}
    </button>
    <button type="button" role="switch" aria-checked={budget} data-active={budget} onClick={onToggle}>
      <span><Target/></span>計入預算
    </button>
    {mode && <AttachmentDialog {...props} mode={mode} onClose={() => setMode(undefined)}/>}
  </div>;
}
