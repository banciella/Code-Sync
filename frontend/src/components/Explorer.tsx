import { useMemo, useState } from 'react';
import { del, patch, post } from '../lib/api';
import { FileRow } from '../lib/util';

interface Node { name: string; path: string; row?: FileRow; children: Map<string, Node> }
interface Props { wsId: string; files: FileRow[]; activeId?: string; canEdit: boolean; onOpen: (f: FileRow) => void; reload: () => void }

function buildTree(files: FileRow[]): Node {
  const root: Node = { name: '', path: '', children: new Map() };
  for (const f of files) {
    let cur = root;
    f.path.split('/').forEach((part, i, arr) => {
      const p = arr.slice(0, i + 1).join('/');
      if (!cur.children.has(part)) cur.children.set(part, { name: part, path: p, children: new Map() });
      cur = cur.children.get(part)!;
    });
    cur.row = f;
  }
  return root;
}
const isFolder = (n: Node) => (n.row ? n.row.is_folder : true);

export default function Explorer({ wsId, files, activeId, canEdit, onOpen, reload }: Props) {
  const tree = useMemo(() => buildTree(files), [files]);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [dir, setDir] = useState('');
  const run = (p: Promise<unknown>) => p.then(reload).catch((e) => alert(e.message));

  const create = (folder: boolean) => {
    const p = prompt(folder ? 'Nome da pasta' : 'Nome do arquivo (ex: src/app.js)', dir ? dir + '/' : '');
    if (p?.trim()) run(post(`/workspaces/${wsId}/files`, { path: p.trim().replace(/^\/+|\/+$/g, ''), is_folder: folder }));
  };
  const rename = (n: Node) => {
    const p = prompt('Novo caminho (renomear ou mover)', n.path);
    if (p?.trim() && p !== n.path && n.row) run(patch(`/workspaces/${wsId}/files/${n.row.id}`, { path: p.trim().replace(/^\/+|\/+$/g, '') }));
  };
  const remove = (n: Node) => {
    if (n.row && confirm(`Excluir "${n.path}"${isFolder(n) ? ' e tudo dentro' : ''}?`)) run(del(`/workspaces/${wsId}/files/${n.row.id}`));
  };

  const render = (n: Node, depth: number): JSX.Element[] =>
    [...n.children.values()]
      .sort((a, b) => Number(isFolder(b)) - Number(isFolder(a)) || a.name.localeCompare(b.name))
      .flatMap((c) => {
        const folder = isFolder(c);
        const open = !closed.has(c.path);
        const row = (
          <div key={c.path}
            className={`group flex items-center text-sm cursor-pointer pr-1 ${c.row?.id === activeId ? 'bg-[#37373d] text-white' : 'hover:bg-vs-hover'} ${dir === c.path ? 'outline outline-1 outline-vs-accent/50' : ''}`}
            style={{ paddingLeft: 8 + depth * 12 }}
            onClick={() => {
              if (folder) { setDir(c.path); setClosed((s) => { const x = new Set(s); x.has(c.path) ? x.delete(c.path) : x.add(c.path); return x; }); }
              else if (c.row) { setDir(c.path.split('/').slice(0, -1).join('/')); onOpen(c.row); }
            }}>
            <span className="w-4 text-xs text-gray-400">{folder ? (open ? '▾' : '▸') : ''}</span>
            <span className="truncate flex-1 py-0.5">{folder ? '📁' : '📄'} {c.name}</span>
            {canEdit && c.row && (
              <span className="hidden group-hover:flex gap-1 text-xs">
                <button title="Renomear/mover" onClick={(e) => { e.stopPropagation(); rename(c); }}>✏️</button>
                <button title="Excluir" onClick={(e) => { e.stopPropagation(); remove(c); }}>🗑️</button>
              </span>
            )}
          </div>
        );
        return folder && open ? [row, ...render(c, depth + 1)] : [row];
      });

  return (
    <div className="flex-1 overflow-auto">
      <div className="flex items-center px-3 h-9 text-xs uppercase text-gray-400">
        <span className="flex-1 cursor-pointer" title="Clique para criar na raiz" onClick={() => setDir('')}>Explorer</span>
        {canEdit && <>
          <button className="btn-ghost" title="Novo arquivo" onClick={() => create(false)}>📄+</button>
          <button className="btn-ghost" title="Nova pasta" onClick={() => create(true)}>📁+</button>
        </>}
      </div>
      {render(tree, 0)}
    </div>
  );
}
