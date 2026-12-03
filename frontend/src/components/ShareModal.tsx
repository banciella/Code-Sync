import { useState } from 'react';
import { del, patch, post } from '../lib/api';

export default function ShareModal({ ws, onClose, reload }: { ws: any; onClose: () => void; reload: () => void }) {
  const [invite, setInvite] = useState({ code: ws.invite_code, role: ws.invite_role });
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/join/${invite.code}`;

  const update = async (role: string, regenerate = false) => {
    const r = await post(`/workspaces/${ws.id}/invite`, { role, regenerate });
    setInvite({ code: r.invite_code, role: r.invite_role });
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-vs-side border border-vs-border rounded-lg p-6 w-[480px] space-y-4" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-white text-lg">Compartilhar "{ws.name}"</h2>
        <div className="flex gap-2">
          <input className="input" readOnly value={link} onFocus={(e) => e.target.select()} />
          <button className="btn" onClick={() => { navigator.clipboard.writeText(link); setCopied(true); }}>{copied ? 'Copiado!' : 'Copiar'}</button>
        </div>
        <div className="flex items-center gap-2 text-sm">
          Quem entrar pelo link será:
          <select className="input !w-auto" value={invite.role} onChange={(e) => update(e.target.value)}>
            <option value="editor">Editor</option>
            <option value="viewer">Viewer</option>
          </select>
          <button className="btn-ghost text-xs ml-auto" onClick={() => update(invite.role, true)}>Gerar novo link</button>
        </div>
        <div>
          <div className="text-xs uppercase text-gray-500 mb-2">Membros</div>
          {ws.members.map((m: any) => (
            <div key={m.id} className="flex items-center gap-2 text-sm py-1">
              <span className="flex-1">{m.name} <span className="text-gray-500 text-xs">{m.email}</span></span>
              {m.role === 'owner' ? <span className="text-xs">Owner</span> : <>
                <select className="input !w-auto !py-1" value={m.role} onChange={(e) => patch(`/workspaces/${ws.id}/members/${m.id}`, { role: e.target.value }).then(reload)}>
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button className="btn-ghost text-red-400 text-xs" onClick={() => del(`/workspaces/${ws.id}/members/${m.id}`).then(reload)}>Remover</button>
              </>}
            </div>
          ))}
        </div>
        <div className="text-right"><button className="btn" onClick={onClose}>Fechar</button></div>
      </div>
    </div>
  );
}
