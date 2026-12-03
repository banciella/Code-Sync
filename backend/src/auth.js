import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { Strategy as GitHubStrategy } from 'passport-github2';
import { z } from 'zod';
import { q } from './db.js';
import { a } from './util.js';

const SECRET = () => process.env.JWT_SECRET || 'dev-secret-troque-isso';
export const BASE_URL = () => process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173';

export const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, avatar_url: u.avatar_url });

export async function issueToken(user) {
  const { rows } = await q("INSERT INTO sessions(user_id, expires_at) VALUES ($1, now() + interval '7 days') RETURNING id", [user.id]);
  return jwt.sign({ sub: user.id, sid: rows[0].id }, SECRET(), { expiresIn: '7d' });
}

export async function verifyToken(token) {
  const p = jwt.verify(String(token || ''), SECRET());
  const { rows } = await q(
    `SELECT u.id, u.name, u.email, u.avatar_url FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND NOT s.revoked AND s.expires_at > now()`,
    [p.sid]
  );
  if (!rows[0]) throw new Error('sessão inválida');
  return { ...rows[0], sid: p.sid };
}

export async function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!t) return res.status(401).json({ error: 'Não autenticado' });
  try {
    req.user = await verifyToken(t);
    next();
  } catch {
    res.status(401).json({ error: 'Sessão expirada' });
  }
}

async function upsertOAuth(provider, profile) {
  const email = (profile.emails?.[0]?.value || `${provider}_${profile.id}@users.noreply.codesync`).toLowerCase();
  const name = profile.displayName || profile.username || email.split('@')[0];
  const avatar = profile.photos?.[0]?.value || null;
  let { rows } = await q('SELECT * FROM users WHERE (provider=$1 AND provider_id=$2) OR email=$3 LIMIT 1', [provider, String(profile.id), email]);
  if (rows[0]) return rows[0];
  ({ rows } = await q(
    'INSERT INTO users(email, name, provider, provider_id, avatar_url) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [email, name.slice(0, 80), provider, String(profile.id), avatar]
  ));
  return rows[0];
}

export function authRouter() {
  const r = Router();
  const enabled = {
    google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    github: !!(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
  };
  const verify = (provider) => (_a, _r, profile, done) => upsertOAuth(provider, profile).then((u) => done(null, u), done);

  if (enabled.google)
    passport.use(new GoogleStrategy({
      clientID: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: BASE_URL() + '/api/auth/google/callback',
    }, verify('google')));
  if (enabled.github)
    passport.use(new GitHubStrategy({
      clientID: process.env.GITHUB_CLIENT_ID, clientSecret: process.env.GITHUB_CLIENT_SECRET,
      callbackURL: BASE_URL() + '/api/auth/github/callback', scope: ['user:email'],
    }, verify('github')));

  const register = z.object({ name: z.string().trim().min(1).max(80), email: z.string().trim().email().max(200), password: z.string().min(8).max(200) });
  const login = z.object({ email: z.string().trim().email().max(200), password: z.string().min(1).max(200) });

  r.get('/providers', (_req, res) => res.json(enabled));

  r.post('/register', a(async (req, res) => {
    const p = register.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'Dados inválidos (senha com no mínimo 8 caracteres)' });
    const email = p.data.email.toLowerCase();
    const exists = await q('SELECT 1 FROM users WHERE email=$1', [email]);
    if (exists.rowCount) return res.status(409).json({ error: 'Email já cadastrado' });
    const hash = await bcrypt.hash(p.data.password, 12);
    const { rows } = await q('INSERT INTO users(email, name, password_hash) VALUES ($1,$2,$3) RETURNING *', [email, p.data.name, hash]);
    res.json({ token: await issueToken(rows[0]), user: publicUser(rows[0]) });
  }));

  r.post('/login', a(async (req, res) => {
    const p = login.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'Dados inválidos' });
    const { rows } = await q('SELECT * FROM users WHERE email=$1', [p.data.email.toLowerCase()]);
    const u = rows[0];
    if (!u?.password_hash || !(await bcrypt.compare(p.data.password, u.password_hash)))
      return res.status(401).json({ error: 'Email ou senha incorretos' });
    res.json({ token: await issueToken(u), user: publicUser(u) });
  }));

  r.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

  r.post('/logout', requireAuth, a(async (req, res) => {
    await q('UPDATE sessions SET revoked=true WHERE id=$1', [req.user.sid]);
    res.json({ ok: true });
  }));

  const finish = a(async (req, res) => res.redirect('/auth/callback#token=' + (await issueToken(req.user))));
  for (const prov of ['google', 'github']) {
    if (!enabled[prov]) continue;
    r.get(`/${prov}`, passport.authenticate(prov, { session: false, scope: prov === 'google' ? ['profile', 'email'] : ['user:email'] }));
    r.get(`/${prov}/callback`, passport.authenticate(prov, { session: false, failureRedirect: '/login?erro=oauth' }), finish);
  }
  return r;
}
