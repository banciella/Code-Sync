import { z } from 'zod';

export const PALETTE = ['#3b82f6', '#22c55e', '#f97316', '#a855f7', '#ec4899', '#eab308', '#14b8a6', '#ef4444'];
export const colorFor = (id) => {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};

// Wrapper para rotas async no Express 4
export const a = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s));

export const pathSchema = z
  .string()
  .min(1)
  .max(300)
  .regex(/^[A-Za-z0-9._\- /]+$/, 'caracteres inválidos no caminho')
  .refine((p) => !p.split('/').some((s) => s === '' || s === '.' || s === '..' || s.trim() !== s), 'caminho inválido');
