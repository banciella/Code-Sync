import { FormEvent, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { api } from '../lib/api';
import { colorFor } from '../lib/util';

interface Msg { id: number; content: string; created_at: string; user_id: string; name: string }

export default function Chat({ socket, wsId, meId }: { socket: Socket; wsId: string; meId?: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<Msg[]>(`/workspaces/${wsId}/messages`)
      .then((r) => setMsgs(Array.isArray(r) ? r : []))
      .catch(() => setMsgs([]));
    const on = (m: Msg) => setMsgs((x) => [...x.slice(-199), m]);
    socket.on('chat', on);
    return () => {
      socket.off('chat', on);
    };
  }, [socket, wsId]);

  // Chaves obrigatórias: o efeito NÃO pode retornar o resultado do scrollIntoView
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' });
  }, [msgs]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    socket.emit('chat', text, (r: any) => {
      if (r?.error) alert(r.error);
    });
    setText('');
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 overflow-auto p-3 space-y-2 text-sm">
        {msgs.map((m) => (
          <div key={m.id}>
            <span className="font-semibold" style={{ color: colorFor(m.user_id || '') }}>{m.user_id === meId ? 'Você' : m.name}</span>
            <span className="text-[10px] text-gray-500 ml-2">{new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
            <div className="whitespace-pre-wrap break-words">{m.content}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="p-2 border-t border-vs-border">
        <input className="input" placeholder="Mensagem..." value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
      </form>
    </div>
  );
}
