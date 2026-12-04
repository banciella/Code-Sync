import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { del, patch, post } from '../lib/api';
import { FileRow } from '../lib/util';

interface Node {
  name: string;
  path: string;
  row?: FileRow;
  children: Map<string, Node>;
}

interface Props {
  wsId: string;
  files: FileRow[];
  activeId?: string;
  canEdit: boolean;
  onOpen: (f: FileRow) => void;
  reload: () => void;
}

function buildTree(files: FileRow[]): Node {
  const root: Node = {
    name: '',
    path: '',
    children: new Map(),
  };

  for (const f of files) {
    let cur = root;

    f.path.split('/').forEach((part, i, arr) => {
      const p = arr.slice(0, i + 1).join('/');

      if (!cur.children.has(part)) {
        cur.children.set(part, {
          name: part,
          path: p,
          children: new Map(),
        });
      }

      cur = cur.children.get(part)!;
    });

    cur.row = f;
  }

  return root;
}

const isFolder = (n: Node) => (n.row ? n.row.is_folder : true);

export default function Explorer({
  wsId,
  files,
  activeId,
  canEdit,
  onOpen,
  reload,
}: Props) {
  const tree = useMemo(() => buildTree(files), [files]);

  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [dir, setDir] = useState('');
  const [uploading, setUploading] = useState(false);

  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const run = (p: Promise<unknown>) =>
    p.then(reload).catch((e) => alert(e.message));

  const create = (folder: boolean) => {
    const p = prompt(
      folder ? 'Nome da pasta' : 'Nome do arquivo (ex: src/app.js)',
      dir ? dir + '/' : ''
    );

    if (p?.trim()) {
      run(
        post(`/workspaces/${wsId}/files`, {
          path: p.trim().replace(/^\/+|\/+$/g, ''),
          is_folder: folder,
        })
      );
    }
  };

  const rename = (n: Node) => {
    const p = prompt('Novo caminho (renomear ou mover)', n.path);

    if (p?.trim() && p !== n.path && n.row) {
      run(
        patch(`/workspaces/${wsId}/files/${n.row.id}`, {
          path: p.trim().replace(/^\/+|\/+$/g, ''),
        })
      );
    }
  };

  const remove = (n: Node) => {
    if (
      n.row &&
      confirm(
        `Excluir "${n.path}"${isFolder(n) ? ' e tudo dentro' : ''}?`
      )
    ) {
      run(del(`/workspaces/${wsId}/files/${n.row.id}`));
    }
  };

  const uploadFiles = async (
    e: ChangeEvent<HTMLInputElement>,
    folderUpload = false
  ) => {
    const selected = Array.from(e.target.files || []);

    if (!selected.length) return;

    setUploading(true);

    let imported = 0;
    let failed = 0;

    try {
      for (const file of selected) {
        try {
          const relativePath =
            folderUpload && (file as any).webkitRelativePath
              ? (file as any).webkitRelativePath
              : file.name;

          const cleanPath = relativePath
            .split('/')
            .filter(Boolean)
            .join('/');

          const finalPath = dir
            ? `${dir}/${cleanPath}`
            : cleanPath;

          if (!finalPath) continue;

          if (file.size > 2_000_000) {
            failed++;
            console.warn(
              `[CodeSync] Arquivo ignorado por exceder 2 MB: ${finalPath}`
            );
            continue;
          }

          const content = await file.text();

          const created = await post<{
            id: string;
            path: string;
            is_folder: boolean;
          }>(`/workspaces/${wsId}/files`, {
            path: finalPath,
            is_folder: false,
          });

          await patch(
            `/workspaces/${wsId}/files/${created.id}/content`,
            {
              content,
            }
          );

          imported++;
        } catch (error) {
          failed++;
          console.error('[CodeSync] Erro ao importar arquivo:', file.name, error);
        }
      }

      await Promise.resolve(reload());

      if (failed) {
        alert(
          `${imported} arquivo(s) importado(s).\n${failed} arquivo(s) não puderam ser importados.`
        );
      }
    } finally {
      setUploading(false);

      if (fileInput.current) {
        fileInput.current.value = '';
      }

      if (folderInput.current) {
        folderInput.current.value = '';
      }
    }
  };

  const render = (n: Node, depth: number): JSX.Element[] =>
    [...n.children.values()]
      .sort(
        (a, b) =>
          Number(isFolder(b)) -
            Number(isFolder(a)) ||
          a.name.localeCompare(b.name)
      )
      .flatMap((c) => {
        const folder = isFolder(c);
        const open = !closed.has(c.path);

        const row = (
          <div
            key={c.path}
            className={`group flex items-center text-sm cursor-pointer pr-1 ${
              c.row?.id === activeId
                ? 'bg-[#37373d] text-white'
                : 'hover:bg-vs-hover'
            } ${
              dir === c.path
                ? 'outline outline-1 outline-vs-accent/50'
                : ''
            }`}
            style={{
              paddingLeft: 8 + depth * 12,
            }}
            onClick={() => {
              if (folder) {
                setDir(c.path);

                setClosed((s) => {
                  const x = new Set(s);

                  x.has(c.path)
                    ? x.delete(c.path)
                    : x.add(c.path);

                  return x;
                });
              } else if (c.row) {
                setDir(
                  c.path
                    .split('/')
                    .slice(0, -1)
                    .join('/')
                );

                onOpen(c.row);
              }
            }}
          >
            <span className="w-4 text-xs text-gray-400">
              {folder ? (open ? '▾' : '▸') : ''}
            </span>

            <span className="truncate flex-1 py-0.5">
              {folder ? '📁' : '📄'} {c.name}
            </span>

            {canEdit && c.row && (
              <span className="hidden group-hover:flex gap-1 text-xs">
                <button
                  type="button"
                  title="Renomear/mover"
                  onClick={(e) => {
                    e.stopPropagation();
                    rename(c);
                  }}
                >
                  ✏️
                </button>

                <button
                  type="button"
                  title="Excluir"
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(c);
                  }}
                >
                  🗑️
                </button>
              </span>
            )}
          </div>
        );

        return folder && open
          ? [row, ...render(c, depth + 1)]
          : [row];
      });

  return (
    <div className="flex-1 overflow-auto">
      <input
        ref={fileInput}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => uploadFiles(e, false)}
      />

      <input
        ref={folderInput}
        type="file"
        multiple
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as any)}
        onChange={(e) => uploadFiles(e, true)}
      />

      <div className="flex items-center px-3 h-9 text-xs uppercase text-gray-400">
        <span
          className="flex-1 cursor-pointer"
          title="Clique para criar ou importar na raiz"
          onClick={() => setDir('')}
        >
          Explorer
        </span>

        {uploading && (
          <span className="mr-2 text-[10px] text-vs-accent normal-case">
            enviando...
          </span>
        )}

        {canEdit && (
          <>
            <button
              type="button"
              className="btn-ghost"
              title="Novo arquivo"
              disabled={uploading}
              onClick={() => create(false)}
            >
              📄+
            </button>

            <button
              type="button"
              className="btn-ghost"
              title="Nova pasta"
              disabled={uploading}
              onClick={() => create(true)}
            >
              📁+
            </button>

            <button
              type="button"
              className="btn-ghost"
              title="Importar arquivos do computador"
              disabled={uploading}
              onClick={() => fileInput.current?.click()}
            >
              ⬆️
            </button>

            <button
              type="button"
              className="btn-ghost"
              title="Importar pasta do computador"
              disabled={uploading}
              onClick={() => folderInput.current?.click()}
            >
              📦
            </button>
          </>
        )}
      </div>

      {render(tree, 0)}
    </div>
  );
}