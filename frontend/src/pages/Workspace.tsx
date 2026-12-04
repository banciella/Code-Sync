import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { createSocket } from '../lib/socket';
import { FileRow, PresenceUser, Role, User } from '../lib/util';
import { Asset, listAssets } from '../lib/assets';
import Explorer from '../components/Explorer';
import EditorPane from '../components/EditorPane';
import Chat from '../components/Chat';
import TerminalPane from '../components/TerminalPane';
import Versions from '../components/Versions';
import ShareModal from '../components/ShareModal';
import ErrorBoundary from '../components/ErrorBoundary';
import AssetsPanel from '../components/AssetsPanel';
import AssetPreview from '../components/AssetPreview';

export default function Workspace() {
  const { id = '' } = useParams();
  const socket = useMemo(() => createSocket(), []);
  const [me, setMe] = useState<User | null>(null);
  const [ws, setWs] = useState<any>(null);
  const [role, setRole] = useState<Role>('viewer');
  const [joined, setJoined] = useState(0);
  const [connected, setConnected] = useState(false);
  const [files, setFiles] = useState<FileRow[]>([]);
  const [active, setActive] = useState<FileRow | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [activeAsset, setActiveAsset] = useState<Asset | null>(null);
  const [online, setOnline] = useState<PresenceUser[]>([]);
  const [side, setSide] = useState<'chat' | 'versions'>('chat');
  const [showTerm, setShowTerm] = useState(true);
  const [share, setShare] = useState(false);
  const [err, setErr] = useState('');

  const loadFiles = useCallback(() => api<FileRow[]>(`/workspaces/${id}/files`).then(setFiles), [id]);
  const loadAssets = useCallback(() => listAssets(id).then(setAssets).catch(() => setAssets([])), [id]);
  const loadWs = useCallback(
    () => api(`/workspaces/${id}`).then((w) => { setWs(w); setRole(w.role); }).catch((e) => setErr(e.message)),
    [id]
  );

  useEffect(() => {
    api('/auth/me').then((r) => setMe(r.user));
    loadWs();
    loadFiles();
    loadAssets();
    const join = () =>
      socket.emit('join-workspace', id, (r: any) => {
        if (r?.error) return setErr(r.error);
        setRole(r.role);
        setJoined((n) => n + 1);
      });
    socket.on('connect', () => { setConnected(true); join(); loadAssets(); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('presence', setOnline);
    socket.on('tree-changed', loadFiles);
    socket.on('assets-changed', loadAssets);
    socket.on('members-changed', () => { join(); loadWs(); });
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [id, socket, loadFiles, loadWs, loadAssets]);

  // Se o arquivo ativo for apagado/renomeado, atualiza a referência
  useEffect(() => {
    if (!active) {
      const first = files.find((f) => !f.is_folder);
      if (first) setActive(first);
      return;
    }
    const cur = files.find((f) => f.id === active.id);
    if (!cur) setActive(null);
    else if (cur.path !== active.path) setActive(cur);
  }, [files]); // eslint-disable-line

  // Se a imagem aberta for apagada/renomeada por alguém, atualiza
  useEffect(() => {
    if (!activeAsset) return;
    const cur = assets.find((a) => a.id === activeAsset.id);
    if (!cur) setActiveAsset(null);
    else if (cur.name !== activeAsset.name) setActiveAsset(cur);
  }, [assets]); // eslint-disable-line

  const openFile = (f: FileRow) => { setActiveAsset(null); setActive(f); };
  const openAsset = (a: Asset) => setActiveAsset(a);

  if (err) return <div className="p-8 text-red-400">{err} — <Link to="/" className="text-vs-accent">voltar</Link></div>;

  const canEdit = role !== 'viewer';

  return (
    <div className="h-full flex flex-col">
      <header className="h-10 bg-vs-bar flex items-center px-3 gap-3 text-sm border-b border-vs-border shrink-0">
        <Link to="/" className="text-white font-semibold">⚡ CodeSync</Link>
        <span className="text-gray-400">/ {ws?.name}</span>
        <span className={`text-xs ${connected ? 'text-green-400' : 'text-yellow-400'}`}>{connected ? '● conectado' : '● reconectando...'}</span>
        <span className="text-xs text-gray-500">({role})</span>
        <div className="ml-auto flex items-center gap-1">
          {online.map((u) => (
            <span key={u.id} title={`${u.name} (${u.role})`} className="w-7 h-7 rounded-full flex items-center justify-center text-xs text-white font-bold" style={{ background: u.color }}>
              {u.name.slice(0, 1).toUpperCase()}
            </span>
          ))}
          {role === 'owner' && <button type="button" className="btn ml-2" onClick={() => setShare(true)}>Compartilhar</button>}
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        <aside className="w-60 bg-vs-side border-r border-vs-border flex flex-col shrink-0">
          <ErrorBoundary name="Explorer">
            <Explorer wsId={id} files={files} activeId={activeAsset ? undefined : active?.id} canEdit={canEdit} onOpen={openFile} reload={loadFiles} />
          </ErrorBoundary>
          <ErrorBoundary name="Assets">
            <AssetsPanel wsId={id} assets={assets} activeId={activeAsset?.id} canEdit={canEdit} onOpen={openAsset} reload={loadAssets} />
          </ErrorBoundary>
          <div className="border-t border-vs-border p-2 text-xs shrink-0">
            <div className="uppercase text-gray-500 mb-1">Online ({online.length})</div>
            {online.map((u) => (
              <div key={u.id} className="flex items-center gap-2 py-0.5"><span className="w-2 h-2 rounded-full" style={{ background: u.color }} />{u.name}</div>
            ))}
          </div>
        </aside>

        <main className="flex-1 flex flex-col min-w-0">
          <div className="h-9 bg-vs-side flex items-center px-3 text-sm border-b border-vs-border shrink-0">
            <span className="text-white">
              {activeAsset ? `🖼️ ${activeAsset.name}` : active?.path || 'Nenhum arquivo aberto'}
            </span>
            {activeAsset && (
              <button type="button" className="btn-ghost ml-3 text-xs" onClick={() => setActiveAsset(null)}>✕ fechar imagem</button>
            )}
            <button type="button" className="btn-ghost ml-auto text-xs" onClick={() => setShowTerm(!showTerm)}>{showTerm ? 'Ocultar' : 'Mostrar'} terminal</button>
          </div>
          <div className="flex-1 min-h-0">
            {activeAsset ? (
              <ErrorBoundary name="Imagem" key={'asset-' + activeAsset.id}>
                <AssetPreview wsId={id} asset={activeAsset} />
              </ErrorBoundary>
            ) : (
              <ErrorBoundary name="Editor" key={active?.id || 'vazio'}>
                {active && me ? (
                  <EditorPane key={active.id} socket={socket} file={active} me={me} readOnly={!canEdit} joined={joined} />
                ) : (
                  <div className="h-full flex items-center justify-center text-gray-500">Selecione ou crie um arquivo</div>
                )}
              </ErrorBoundary>
            )}
          </div>
          {showTerm && (
            <div className="h-56 border-t border-vs-border shrink-0">
              <ErrorBoundary name="Terminal">
                <TerminalPane socket={socket} joined={joined} readOnly={!canEdit} />
              </ErrorBoundary>
            </div>
          )}
        </main>

        <aside className="w-72 bg-vs-side border-l border-vs-border flex flex-col shrink-0">
          <div className="flex text-xs uppercase border-b border-vs-border">
            {(['chat', 'versions'] as const).map((t) => (
              <button type="button" key={t} className={`flex-1 py-2 ${side === t ? 'text-white border-b-2 border-vs-accent' : 'text-gray-500'}`} onClick={() => setSide(t)}>
                {t === 'chat' ? 'Chat' : 'Histórico'}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0">
            <ErrorBoundary name="Chat/Histórico" key={side}>
              {side === 'chat' ? <Chat socket={socket} wsId={id} meId={me?.id} /> : <Versions wsId={id} file={activeAsset ? null : active} canEdit={canEdit} />}
            </ErrorBoundary>
          </div>
        </aside>
      </div>
      {share && ws && <ShareModal ws={ws} onClose={() => setShare(false)} reload={loadWs} />}
    </div>
  );
}