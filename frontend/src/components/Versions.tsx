import { useEffect, useState } from 'react';
import { api, post } from '../lib/api';
import { FileRow } from '../lib/util';

interface V { id: number; version_number: number; created_at: string; author: string | null; size: number }

export default function Versions({ wsId, file, canEdit }: { wsId: string; file: FileRow | null; canEdit: boolean }) {
  const [list, setList] = useState<V[]>([]);
  const base = file ? `/workspaces/${wsId}/files/${file.id}/versions` : '';
  const load = () => { if (base) api<V[]>(base).then(setList).catch(() => setList([])); };
  useEffect(load, [base]); // eslint-disable-line

  if (!file) return <p className="p-3 text-sm text-gray-500">Abra um arquivo para ver o histórico.</p>;
  return (
    <div className="h-full flex flex-col text-sm">
      <div className="p-2 flex gap-2 border-b border-vs-border">
        {canEdit && <button className="btn flex-1" onClick={() => post(base).then(load)}>Salvar versão agora</button>}
        <button className="btn-ghost" onClick={load}>↻</button>
      </div>
      <ul className="flex-1 overflow-auto">
        {list.map((v) => (
          <li key={v.id} className="px-3 py-2 border-b border-vs-border flex items-center">
            <div className="flex-1">
              <div className="text-white">Versão {v.version_number}</div>
              <div className="text-xs text-gray-500">{new Date(v.created_at).toLocaleString('pt-BR')} · {v.author || '—'} · {v.size} chars</div>
            </div>
            {canEdit && <button className="btn-ghost text-vs-accent" onClick={() => confirm(`Restaurar a versão ${v.version_number}? (o estado atual vira uma nova versão de backup)`) && post(`${base}/${v.id}/restore`).then(load).catch((e) => alert(e.message))}>Restaurar</button>}
          </li>
        ))}
        {!list.length && <li className="p-3 text-gray-500">Sem versões ainda. Versões automáticas são criadas a cada ~2 min de edição.</li>}
      </ul>
    </div>
  );
}
