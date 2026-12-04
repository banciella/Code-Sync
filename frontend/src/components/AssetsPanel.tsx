import { DragEvent, useEffect, useRef, useState } from 'react';
import { ALLOWED_TYPES, Asset, MAX_ASSET_SIZE, deleteAsset, formatSize, printName, renameAsset, uploadAsset } from '../lib/assets';

interface Props {
  wsId: string;
  assets: Asset[];
  activeId?: string;
  canEdit: boolean;
  onOpen: (a: Asset) => void;
  reload: () => void;
}

export default function AssetsPanel({ wsId, assets, activeId, canEdit, onOpen, reload }: Props) {
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const send = async (files: File[]) => {
    const imgs = files.filter((f) => ALLOWED_TYPES.includes(f.type));
    if (!imgs.length) {
      alert('Envie imagens PNG, JPG, GIF ou WebP.');
      return;
    }
    setBusy(true);
    const errors: string[] = [];
    for (const f of imgs) {
      if (f.size > MAX_ASSET_SIZE) {
        errors.push(`${f.name}: maior que 5 MB`);
        continue;
      }
      try {
        await uploadAsset(wsId, f, f.name || printName(f.type));
      } catch (e: any) {
        errors.push(`${f.name}: ${e.message}`);
      }
    }
    setBusy(false);
    reload();
    if (input.current) input.current.value = '';
    if (errors.length) alert('Algumas imagens não foram enviadas:\n' + errors.join('\n'));
  };

  // Ctrl+V com print copiado: envia direto para Assets
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (!canEdit) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files || []).filter((f) => ALLOWED_TYPES.includes(f.type));
      if (!files.length) return; // texto normal: deixa o editor/chat colar
      e.preventDefault();
      sendRef.current(files.map((f) => new File([f], printName(f.type), { type: f.type })));
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [canEdit]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (canEdit) send(Array.from(e.dataTransfer.files || []));
  };

  const rename = (a: Asset) => {
    const n = prompt('Novo nome da imagem', a.name);
    if (n?.trim() && n !== a.name) renameAsset(wsId, a.id, n.trim()).then(reload).catch((e) => alert(e.message));
  };
  const remove = (a: Asset) => {
    if (confirm(`Excluir "${a.name}"?`)) deleteAsset(wsId, a.id).then(reload).catch((e) => alert(e.message));
  };

  return (
    <div
      className={`border-t border-vs-border shrink-0 ${drag ? 'bg-vs-accent/20' : ''}`}
      onDragOver={(e) => { if (canEdit) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
    >
      <input
        ref={input}
        type="file"
        multiple
        accept={ALLOWED_TYPES.join(',')}
        className="hidden"
        onChange={(e) => send(Array.from(e.target.files || []))}
      />
      <div className="flex items-center px-3 h-8 text-xs uppercase text-gray-400">
        <button type="button" className="flex-1 text-left uppercase" onClick={() => setOpen(!open)}>
          {open ? '▾' : '▸'} 📎 Assets ({assets.length})
        </button>
        {busy && <span className="mr-2 text-[10px] text-vs-accent normal-case">enviando...</span>}
        {canEdit && (
          <button type="button" className="btn-ghost" title="Enviar imagens" disabled={busy} onClick={() => input.current?.click()}>
            🖼️+
          </button>
        )}
      </div>
      {open && (
        <div className="max-h-52 overflow-auto pb-1">
          {assets.map((a) => (
            <div
              key={a.id}
              className={`group flex items-center text-sm cursor-pointer px-3 ${a.id === activeId ? 'bg-[#37373d] text-white' : 'hover:bg-vs-hover'}`}
              onClick={() => onOpen(a)}
              title={`${a.name} · ${formatSize(a.size)}`}
            >
              <span className="truncate flex-1 py-0.5">🖼️ {a.name}</span>
              <span className="text-[10px] text-gray-500 ml-1 group-hover:hidden">{formatSize(a.size)}</span>
              {canEdit && (
                <span className="hidden group-hover:flex gap-1 text-xs">
                  <button type="button" title="Renomear" onClick={(e) => { e.stopPropagation(); rename(a); }}>✏️</button>
                  <button type="button" title="Excluir" onClick={(e) => { e.stopPropagation(); remove(a); }}>🗑️</button>
                </span>
              )}
            </div>
          ))}
          {!assets.length && (
            <p className="px-3 py-1 text-[11px] text-gray-500">
              {canEdit ? 'Arraste imagens aqui, clique em 🖼️+ ou cole um print com Ctrl+V.' : 'Nenhuma imagem ainda.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}