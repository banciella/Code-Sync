// Terminal compartilhado por workspace (node-pty + broadcast via Socket.IO)
import fs from 'fs/promises';
import path from 'path';
import { q } from './db.js';
import { WORK_ROOT, safeJoin } from './docs.js';

let pty = null;
try { pty = (await import('node-pty')).default; } catch { console.warn('[terminal] node-pty indisponível — terminal desabilitado'); }

const terms = new Map();
export const terminalEnabled = () => !!pty && process.env.ENABLE_TERMINAL !== 'false';

export async function ensureTerminal(wsId, io) {
  if (!terminalEnabled()) throw new Error('Terminal desabilitado no servidor');
  if (terms.has(wsId)) return terms.get(wsId);
  const dir = path.join(WORK_ROOT, wsId);
  await fs.mkdir(dir, { recursive: true });
  const { rows } = await q('SELECT path, is_folder, content FROM files WHERE workspace_id=$1', [wsId]);
  for (const f of rows) {
    const full = safeJoin(wsId, f.path);
    if (!full) continue;
    if (f.is_folder) await fs.mkdir(full, { recursive: true });
    else { await fs.mkdir(path.dirname(full), { recursive: true }); await fs.writeFile(full, f.content || ''); }
  }
  if (terms.has(wsId)) return terms.get(wsId);
  // Ambiente limpo: NÃO repassa DATABASE_URL, JWT_SECRET etc. para o shell
  const proc = pty.spawn(process.env.SHELL_BIN || 'bash', [], {
    name: 'xterm-256color', cols: 100, rows: 24, cwd: dir,
    env: { PATH: process.env.PATH, HOME: dir, TERM: 'xterm-256color', LANG: 'C.UTF-8' },
  });
  const t = { proc, history: '' };
  terms.set(wsId, t);
  proc.onData((d) => { t.history = (t.history + d).slice(-50000); io.to('ws:' + wsId).emit('term-data', d); });
  proc.onExit(() => { terms.delete(wsId); io.to('ws:' + wsId).emit('term-data', '\r\n[processo encerrado — clique em reabrir]\r\n'); });
  return t;
}

export const getTerminal = (wsId) => terms.get(wsId);
export function killTerminal(wsId) { terms.get(wsId)?.proc.kill(); terms.delete(wsId); }
