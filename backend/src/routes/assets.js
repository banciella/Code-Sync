// V2: imagens/prints do workspace (PNG, JPG, GIF, WebP)
import express, { Router } from 'express';
import { z } from 'zod';
import { q } from '../db.js';
import { a, isUuid } from '../util.js';
import { roleOf } from './workspaces.js';

const RANK = { viewer: 1, editor: 2, owner: 3 };
const MAX_ASSET_SIZE = 5 * 1024 * 1024; // 5 MB por imagem
const MAX_WORKSPACE_TOTAL = 50 * 1024 * 1024; // 50 MB por workspace
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

// Confere o tipo real pelos primeiros bytes (não confia na extensão)
function detectMime(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 6 && buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function cleanName(raw, mime) {
  const name = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._\- ]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  const base = (name.replace(/\.[A-Za-z0-9]+$/, '') || 'imagem').slice(0, 100).trim() || 'imagem';
  return `${base}.${EXT[mime]}`;
}

const withSuffix = (name, n) => name.replace(/(\.[a-z0-9]+)$/i, ` (${n})$1`);

const need = (min) => a(async (req, res, next) => {
  const role = await roleOf(req.params.id, req.user.id);
  if (!role || RANK[role] < RANK[min]) return res.status(403).json({ error: 'Sem permissão' });
  req.role = role;
  next();
});

export function assetsRouter(io) {
  const r = Router();
  const notify = (wsId) => io.to('ws:' + wsId).emit('assets-changed');

  // Listar imagens do workspace (sem o binário)
  r.get('/:id/assets', need('viewer'), a(async (req, res) => {
    const { rows } = await q(
      `SELECT a.id, a.name, a.mime, a.size, a.created_at, u.name AS uploaded_by_name
       FROM assets a LEFT JOIN users u ON u.id = a.uploaded_by
       WHERE a.workspace_id = $1 ORDER BY a.created_at DESC`,
      [req.params.id]
    );
    res.json(rows);
  }));

  // Upload: corpo da requisição é o próprio arquivo; nome vem em ?name=
  r.post('/:id/assets', need('editor'), express.raw({ type: () => true, limit: MAX_ASSET_SIZE }), a(async (req, res) => {
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'Arquivo vazio' });

    const mime = detectMime(buf);
    if (!mime) return res.status(415).json({ error: 'Formato não suportado. Use PNG, JPG, GIF ou WebP.' });

    const { rows: t } = await q('SELECT COALESCE(SUM(size), 0)::bigint AS total FROM assets WHERE workspace_id = $1', [req.params.id]);
    if (Number(t[0].total) + buf.length > MAX_WORKSPACE_TOTAL)
      return res.status(413).json({ error: 'Limite de 50 MB de imagens neste workspace atingido' });

    const base = cleanName(req.query.name, mime);
    for (let i = 1; i <= 50; i++) {
      const name = i === 1 ? base : withSuffix(base, i);
      try {
        const { rows } = await q(
          `INSERT INTO assets(workspace_id, name, mime, size, data, uploaded_by)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, name, mime, size, created_at`,
          [req.params.id, name, mime, buf.length, buf, req.user.id]
        );
        notify(req.params.id);
        return res.json({ ...rows[0], uploaded_by_name: req.user.name });
      } catch (e) {
        if (e.code !== '23505') throw e; // nome repetido: tenta "nome (2).png"
      }
    }
    res.status(409).json({ error: 'Já existem imagens demais com esse nome' });
  }));

  // Conteúdo da imagem (preview e download)
  r.get('/:id/assets/:assetId/raw', need('viewer'), a(async (req, res) => {
    if (!isUuid(req.params.assetId)) return res.status(404).json({ error: 'Imagem não encontrada' });
    const { rows } = await q('SELECT name, mime, data FROM assets WHERE id = $1 AND workspace_id = $2', [req.params.assetId, req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Imagem não encontrada' });
    res.set({
      'Content-Type': rows[0].mime,
      'Content-Length': String(rows[0].data.length),
      'Content-Disposition': `inline; filename="${rows[0].name}"`,
      'Cache-Control': 'private, max-age=300',
    });
    res.send(rows[0].data);
  }));

  // Renomear
  r.patch('/:id/assets/:assetId', need('editor'), a(async (req, res) => {
    const p = z.object({ name: z.string().trim().min(1).max(120) }).safeParse(req.body);
    if (!p.success || !isUuid(req.params.assetId)) return res.status(400).json({ error: 'Nome inválido' });
    const { rows } = await q('SELECT mime FROM assets WHERE id = $1 AND workspace_id = $2', [req.params.assetId, req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Imagem não encontrada' });
    try {
      await q('UPDATE assets SET name = $1 WHERE id = $2', [cleanName(p.data.name, rows[0].mime), req.params.assetId]);
    } catch (e) {
      if (e.code === '23505') return res.status(409).json({ error: 'Já existe uma imagem com esse nome' });
      throw e;
    }
    notify(req.params.id);
    res.json({ ok: true });
  }));

  // Excluir
  r.delete('/:id/assets/:assetId', need('editor'), a(async (req, res) => {
    if (!isUuid(req.params.assetId)) return res.status(404).json({ error: 'Imagem não encontrada' });
    await q('DELETE FROM assets WHERE id = $1 AND workspace_id = $2', [req.params.assetId, req.params.id]);
    notify(req.params.id);
    res.json({ ok: true });
  }));

  return r;
}