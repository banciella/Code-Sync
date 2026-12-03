import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, clearToken, del, patch, post } from '../lib/api';

interface Ws { id: string; name: string; role: string; members: number; updated_at: string }

export default function Dashboard() {
  const nav = useNavigate();
  const [list, setList] = useState<Ws[]>([]);
  const [name, setName] = useState('');
  const [me, setMe] = useState('');
  const load = () => api<Ws[]>('/workspaces').then(setList);

  useEffect(() => { load(); api('/auth/me').then((r) => setMe(r.user.name)); }, []);

  async function create() {
    if (!name.trim()) return;
    const w = await post<Ws>('/workspaces', { name });
    setName(''); nav(`/w/${w.id}`);
  }
  async function rename(w: Ws) {
    const n = prompt('Novo nome', w.name);
    if (n?.trim()) { await patch(`/workspaces/${w.id}`, { name: n }); load(); }
  }
  async function remove(w: Ws) {
    if (confirm(`Excluir "${w.name}"? Isso apaga todos os arquivos.`)) { await del(`/workspaces/${w.id}`); load(); }
  }
  async function logout() {
    await post('/auth/logout').catch(() => {});
    clearToken(); nav('/login');
  }

  return (
    <div className="max-w-3xl mx-auto p-8 space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl text-white font-semibold">⚡ CodeSync</h1>
        <div className="text-sm flex items-center gap-3"><span>{me}</span><button className="btn-ghost" onClick={logout}>Sair</button></div>
      </header>
      <div className="flex gap-2">
        <input className="input" placeholder="Nome do novo workspace (ex: Sistema ERP)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
        <button className="btn whitespace-nowrap" onClick={create}>+ Criar</button>
      </div>
      <ul className="space-y-2">
        {list.map((w) => (
          <li key={w.id} className="bg-vs-side border border-vs-border rounded p-4 flex items-center justify-between hover:border-vs-accent">
            <Link to={`/w/${w.id}`} className="flex-1">
              <div className="text-white">{w.name}</div>
              <div className="text-xs text-gray-500">{w.role} · {w.members} membro(s) · {new Date(w.updated_at).toLocaleString('pt-BR')}</div>
            </Link>
            {w.role === 'owner' && (
              <div className="flex gap-1">
                <button className="btn-ghost" onClick={() => rename(w)}>Renomear</button>
                <button className="btn-ghost text-red-400" onClick={() => remove(w)}>Excluir</button>
              </div>
            )}
          </li>
        ))}
        {!list.length && <p className="text-gray-500 text-sm">Nenhum workspace ainda. Crie o primeiro acima.</p>}
      </ul>
    </div>
  );
}
