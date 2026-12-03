// Documentos Yjs em memória (CRDT) + persistência com debounce de 500ms
import * as Y from 'yjs';
import fs from 'fs/promises';
import path from 'path';
import { q } from './db.js';

export const WORK_ROOT = process.env.CS_WORKDIR || '/tmp/codesync';
const docs = new Map();
let io;
export const initDocs = (_io) => { io = _io; };

export function safeJoin(wsId, rel) {
  const base = path.join(WORK_ROOT, wsId);
  const full = path.join(base, rel);
  return full.startsWith(base + path.sep) ? full : null;
}

async function writeToDisk(wsId, rel, content) {
  const full = safeJoin(wsId, rel);
  if (!full) return;
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
}

export function getDoc(fileId) {
  const existing = docs.get(fileId);
  if (existing) return existing.ready;
  const e = {};
  e.ready = (async () => {
    const { rows } = await q('SELECT content, workspace_id FROM files WHERE id=$1 AND NOT is_folder', [fileId]);
    if (!rows[0]) { docs.delete(fileId); throw new Error('arquivo não encontrado'); }
    const doc = new Y.Doc();
    doc.getText('monaco').insert(0, rows[0].content || '');
    Object.assign(e, { doc, wsId: rows[0].workspace_id, lastVersion: 0, lastEditor: null });
    doc.on('update', (update, origin) => {
      if (origin === 'restore') io.to('file:' + fileId).emit('yjs-update', fileId, update);
      scheduleSave(fileId);
    });
    return e;
  })();
  docs.set(fileId, e);
  return e.ready;
}

function scheduleSave(fileId) {
  const e = docs.get(fileId);
  if (!e) return;
  clearTimeout(e.timer);
  e.timer = setTimeout(() => save(fileId).catch(console.error), 500);
}

async function save(fileId) {
  const e = docs.get(fileId);
  if (!e?.doc) return;
  clearTimeout(e.timer);
  const content = e.doc.getText('monaco').toString();
  const { rows } = await q('UPDATE files SET content=$1, updated_at=now() WHERE id=$2 RETURNING path, workspace_id', [content, fileId]);
  if (!rows[0]) return;
  // Versão automática no máximo a cada 2 minutos de edição
  if (Date.now() - e.lastVersion > 120000) {
    await addVersion(fileId, content, e.lastEditor);
    e.lastVersion = Date.now();
  }
  writeToDisk(rows[0].workspace_id, rows[0].path, content).catch(() => {});
}

export async function addVersion(fileId, content, userId) {
  await q(
    `INSERT INTO file_versions(file_id, content, version_number, created_by)
     SELECT $1, $2, COALESCE(MAX(version_number),0)+1, $3 FROM file_versions WHERE file_id=$1`,
    [fileId, content, userId || null]
  );
}

export async function currentContent(fileId) {
  const e = docs.get(fileId);
  if (e?.doc) return e.doc.getText('monaco').toString();
  const { rows } = await q('SELECT content FROM files WHERE id=$1', [fileId]);
  return rows[0]?.content ?? '';
}

export async function restoreContent(fileId, content, userId) {
  const e = await getDoc(fileId);
  e.lastEditor = userId;
  e.doc.transact(() => {
    const t = e.doc.getText('monaco');
    t.delete(0, t.length);
    t.insert(0, content);
  }, 'restore');
  await save(fileId);
}

export function markEditor(fileId, userId) {
  const e = docs.get(fileId);
  if (e) e.lastEditor = userId;
}

// Libera da memória quando ninguém mais está com o arquivo aberto
export function release(fileId) {
  setTimeout(async () => {
    if (io.sockets.adapter.rooms.get('file:' + fileId)?.size) return;
    const e = docs.get(fileId);
    if (!e) return;
    await save(fileId).catch(console.error);
    if (!io.sockets.adapter.rooms.get('file:' + fileId)?.size) { e.doc?.destroy(); docs.delete(fileId); }
  }, 30000);
}

export function drop(fileId) {
  const e = docs.get(fileId);
  if (e) { clearTimeout(e.timer); e.doc?.destroy(); docs.delete(fileId); }
}
