import { useEffect, useRef } from 'react';
import type { Socket } from 'socket.io-client';
import * as monaco from 'monaco-editor';
import * as Y from 'yjs';
import { MonacoBinding } from 'y-monaco';
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness';
import { colorFor, FileRow, languageFor, User } from '../lib/util';

interface Props { socket: Socket; file: FileRow; me: User; readOnly: boolean; joined: number }

const toU8 = (d: any) => (d instanceof Uint8Array ? d : new Uint8Array(d));

// Injeta CSS com a cor + nome de cada cursor remoto (classes geradas pelo y-monaco)
function paintCursors(awareness: Awareness, styleEl: HTMLStyleElement) {
  let css = '';
  awareness.getStates().forEach((st: any, clientId) => {
    if (clientId === awareness.clientID || !st.user) return;
    const { color, name } = st.user;
    css += `.yRemoteSelection-${clientId}{background:${color}40}
.yRemoteSelectionHead-${clientId}{position:absolute;border-left:2px solid ${color};height:100%;box-sizing:border-box}
.yRemoteSelectionHead-${clientId}::after{content:${JSON.stringify(String(name))};position:absolute;top:-1.3em;left:-2px;background:${color};color:#fff;font-size:10px;line-height:1.3em;padding:0 4px;border-radius:2px;white-space:nowrap;z-index:10;pointer-events:none}\n`;
  });
  styleEl.textContent = css;
}

export default function EditorPane({ socket, file, me, readOnly, joined }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const openRef = useRef<() => void>(() => {});

  useEffect(() => {
    const fileId = file.id;
    const editor = monaco.editor.create(host.current!, {
      theme: 'vs-dark', automaticLayout: true, fontSize: 14, minimap: { enabled: true }, readOnly, tabSize: 2,
    });
    editorRef.current = editor;
    const model = monaco.editor.createModel('', languageFor(file.path));
    editor.setModel(model);

    const doc = new Y.Doc();
    const ytext = doc.getText('monaco');
    const awareness = new Awareness(doc);
    awareness.setLocalStateField('user', { name: me.name, color: colorFor(me.id) });
    const styleEl = document.createElement('style');
    document.head.appendChild(styleEl);
    let binding: MonacoBinding | null = null;

    // Local -> servidor (CRDT: edições simultâneas nunca se perdem)
    const onDocUpdate = (u: Uint8Array, origin: unknown) => { if (origin !== 'remote') socket.emit('yjs-update', fileId, u); };
    doc.on('update', onDocUpdate);
    awareness.on('update', ({ added, updated, removed }: any, origin: unknown) => {
      if (origin !== 'remote') socket.emit('awareness', fileId, encodeAwarenessUpdate(awareness, [...added, ...updated, ...removed]));
      paintCursors(awareness, styleEl);
    });

    // Abre (e reabre após reconexão): recebe estado do servidor e reenvia o local (edições offline)
    const open = () => socket.emit('open-file', fileId, (r: any) => {
      if (r?.error) return;
      Y.applyUpdate(doc, toU8(r.state), 'remote');
      if (!binding) binding = new MonacoBinding(ytext, model, new Set([editor]), awareness);
      if (!readOnly) socket.emit('yjs-update', fileId, Y.encodeStateAsUpdate(doc));
      socket.emit('awareness', fileId, encodeAwarenessUpdate(awareness, [doc.clientID]));
      socket.emit('awareness-query', fileId);
    });
    openRef.current = open;

    const onRemote = (fid: string, u: any) => { if (fid === fileId) Y.applyUpdate(doc, toU8(u), 'remote'); };
    const onAw = (fid: string, u: any) => { if (fid === fileId) applyAwarenessUpdate(awareness, toU8(u), 'remote'); };
    const onQuery = (fid: string) => { if (fid === fileId) socket.emit('awareness', fileId, encodeAwarenessUpdate(awareness, [doc.clientID])); };
    socket.on('yjs-update', onRemote);
    socket.on('awareness', onAw);
    socket.on('awareness-query', onQuery);
    if (socket.connected) open();

    return () => {
      socket.off('yjs-update', onRemote); socket.off('awareness', onAw); socket.off('awareness-query', onQuery);
      removeAwarenessStates(awareness, [doc.clientID], 'local');
      socket.emit('close-file', fileId);
      binding?.destroy(); awareness.destroy(); doc.destroy();
      editor.dispose(); model.dispose(); styleEl.remove();
      openRef.current = () => {};
    };
  }, [file.id]); // eslint-disable-line

  useEffect(() => { if (joined) openRef.current(); }, [joined]);
  useEffect(() => { editorRef.current?.updateOptions({ readOnly }); }, [readOnly]);
  useEffect(() => {
    const m = editorRef.current?.getModel();
    if (m) monaco.editor.setModelLanguage(m, languageFor(file.path));
  }, [file.path]);

  return <div ref={host} className="h-full w-full" />;
}
