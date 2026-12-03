import * as Y from 'yjs';
import { q } from './db.js';
import { verifyToken } from './auth.js';
import { colorFor } from './util.js';
import { roleOf } from './routes/workspaces.js';
import { getDoc, markEditor, release } from './docs.js';
import { ensureTerminal, getTerminal, killTerminal } from './terminal.js';

export function setupSocket(io) {
  io.use(async (socket, next) => {
    try { socket.data.user = await verifyToken(socket.handshake.auth?.token); next(); }
    catch { next(new Error('unauthorized')); }
  });

  const presence = async (wsId) => {
    const sockets = await io.in('ws:' + wsId).fetchSockets();
    const users = new Map();
    for (const s of sockets) {
      const u = s.data.user;
      users.set(u.id, { id: u.id, name: u.name, color: colorFor(u.id), role: s.data.role });
    }
    io.to('ws:' + wsId).emit('presence', [...users.values()]);
    if (!sockets.length) setTimeout(async () => {
      if (!(await io.in('ws:' + wsId).fetchSockets()).length) killTerminal(wsId);
    }, 10 * 60 * 1000);
  };

  io.on('connection', (socket) => {
    const user = socket.data.user;
    let ws = null;
    const openFiles = new Set();
    let chatWindow = Date.now(), chatCount = 0;

    socket.on('join-workspace', async (wsId, cb) => {
      try {
        const role = await roleOf(wsId, user.id);
        if (!role) return cb?.({ error: 'Sem acesso a este workspace' });
        if (ws && ws !== wsId) { socket.leave('ws:' + ws); presence(ws); }
        ws = wsId;
        socket.data.role = role;
        socket.join('ws:' + wsId);
        cb?.({ role, color: colorFor(user.id) });
        presence(wsId);
      } catch { cb?.({ error: 'Erro ao entrar' }); }
    });

    socket.on('open-file', async (fileId, cb) => {
      try {
        if (!ws) throw new Error();
        const e = await getDoc(String(fileId));
        if (e.wsId !== ws) throw new Error();
        socket.join('file:' + fileId);
        openFiles.add(fileId);
        cb?.({ state: Y.encodeStateAsUpdate(e.doc) });
      } catch { cb?.({ error: 'Não foi possível abrir o arquivo' }); }
    });

    socket.on('close-file', (fileId) => {
      if (!openFiles.delete(fileId)) return;
      socket.leave('file:' + fileId);
      release(fileId);
    });

    socket.on('yjs-update', async (fileId, update) => {
      if (!openFiles.has(fileId) || socket.data.role === 'viewer') return;
      try {
        const e = await getDoc(fileId);
        markEditor(fileId, user.id);
        Y.applyUpdate(e.doc, new Uint8Array(update), socket.id);
        socket.to('file:' + fileId).emit('yjs-update', fileId, update);
      } catch (err) { console.error('yjs-update', err.message); }
    });

    socket.on('awareness', (fileId, update) => {
      if (openFiles.has(fileId)) socket.to('file:' + fileId).emit('awareness', fileId, update);
    });
    socket.on('awareness-query', (fileId) => {
      if (openFiles.has(fileId)) socket.to('file:' + fileId).emit('awareness-query', fileId);
    });

    socket.on('chat', async (text, cb) => {
      if (!ws) return;
      if (Date.now() - chatWindow > 10000) { chatWindow = Date.now(); chatCount = 0; }
      if (++chatCount > 10) return cb?.({ error: 'Calma aí, muitas mensagens seguidas' });
      const content = String(text || '').trim().slice(0, 2000);
      if (!content) return;
      const { rows } = await q('INSERT INTO messages(workspace_id,user_id,content) VALUES ($1,$2,$3) RETURNING id, created_at', [ws, user.id, content]);
      io.to('ws:' + ws).emit('chat', { ...rows[0], content, user_id: user.id, name: user.name });
      cb?.({ ok: true });
    });

    socket.on('term-open', async (cb) => {
      if (!ws) return cb?.({ error: 'Entre no workspace primeiro' });
      try { const t = await ensureTerminal(ws, io); cb?.({ history: t.history }); }
      catch (e) { cb?.({ error: e.message }); }
    });
    socket.on('term-input', (data) => {
      if (ws && socket.data.role !== 'viewer') getTerminal(ws)?.proc.write(String(data).slice(0, 10000));
    });
    socket.on('term-resize', (cols, rows) => {
      const c = Math.min(Math.max(Number(cols) || 80, 20), 300), r = Math.min(Math.max(Number(rows) || 24, 5), 100);
      if (ws && socket.data.role !== 'viewer') try { getTerminal(ws)?.proc.resize(c, r); } catch {}
    });

    socket.on('disconnect', () => {
      for (const f of openFiles) release(f);
      if (ws) presence(ws);
    });
  });
}
