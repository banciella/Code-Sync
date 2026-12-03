import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';

export default function TerminalPane({ socket, joined, readOnly }: { socket: Socket; joined: number; readOnly: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const term = new Terminal({ fontSize: 13, theme: { background: '#1e1e1e' }, cursorBlink: true, convertEol: false });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current!);
    termRef.current = term; fitRef.current = fit;
    const onData = (d: string) => term.write(d);
    socket.on('term-data', onData);
    const sub = term.onData((d) => { if (!readOnly) socket.emit('term-input', d); });
    const ro = new ResizeObserver(() => {
      try { fit.fit(); if (!readOnly) socket.emit('term-resize', term.cols, term.rows); } catch {}
    });
    ro.observe(host.current!);
    return () => { socket.off('term-data', onData); sub.dispose(); ro.disconnect(); term.dispose(); };
  }, [socket, readOnly]);

  useEffect(() => {
    if (!joined || !termRef.current) return;
    socket.emit('term-open', (r: any) => {
      if (r?.error) return setErr(r.error);
      setErr('');
      termRef.current!.reset();
      termRef.current!.write(r.history || '');
      try { fitRef.current?.fit(); } catch {}
    });
  }, [joined, tick, socket, readOnly]);

  return (
    <div className="h-full flex flex-col bg-vs-bg">
      <div className="h-7 flex items-center px-3 text-xs uppercase text-gray-400 gap-3">
        Terminal compartilhado {readOnly && <span className="normal-case">(somente leitura)</span>}
        {err && <span className="text-yellow-400 normal-case">{err}</span>}
        <button className="btn-ghost ml-auto normal-case" onClick={() => setTick((t) => t + 1)}>reabrir</button>
      </div>
      <div ref={host} className="flex-1 min-h-0 px-2" />
    </div>
  );
}
