import { useEffect, useState } from 'react';
import { Asset, downloadAsset, fetchAssetBlob, formatSize } from '../lib/assets';

export default function AssetPreview({ wsId, asset }: { wsId: string; asset: Asset }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [fit, setFit] = useState(true);

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    setUrl(null);
    setErr('');
    fetchAssetBlob(wsId, asset.id)
      .then((b) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(b);
        setUrl(objectUrl);
      })
      .catch((e) => {
        if (alive) setErr(e.message);
      });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [wsId, asset.id]);

  return (
    <div className="h-full flex flex-col">
      <div className="h-8 flex items-center gap-3 px-3 text-xs text-gray-400 border-b border-vs-border shrink-0">
        <span>{formatSize(asset.size)}</span>
        <span>{asset.uploaded_by_name || '—'}</span>
        <span>{new Date(asset.created_at).toLocaleString('pt-BR')}</span>
        <button type="button" className="btn-ghost ml-auto" onClick={() => setFit(!fit)}>
          {fit ? '🔍 Tamanho real' : '↔️ Ajustar à tela'}
        </button>
        <button type="button" className="btn-ghost" onClick={() => downloadAsset(wsId, asset).catch((e) => alert(e.message))}>
          📥 Baixar
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-4 bg-[#181818]">
        {err && <span className="text-red-400 text-sm">{err}</span>}
        {!err && !url && <span className="text-gray-500 text-sm">Carregando imagem...</span>}
        {url && (
          <img
            src={url}
            alt={asset.name}
            className={fit ? 'max-w-full max-h-full object-contain' : 'max-w-none'}
          />
        )}
      </div>
    </div>
  );
}
