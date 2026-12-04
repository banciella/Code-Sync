import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import passport from 'passport';
import { runSchema } from './db.js';
import { authRouter, requireAuth } from './auth.js';
import { workspacesRouter } from './routes/workspaces.js';
import { assetsRouter } from './routes/assets.js';
import { initDocs } from './docs.js';
import { setupSocket } from './socket.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const corsOrigin = process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : false;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: corsOrigin }, maxHttpBufferSize: 2e6, pingInterval: 10000, pingTimeout: 20000 });

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: '2mb' }));
app.use(passport.initialize());

app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, limit: 50, standardHeaders: true, legacyHeaders: false }), authRouter());
app.use('/api/workspaces', requireAuth, assetsRouter(io)); // V2: imagens
app.use('/api/workspaces', requireAuth, workspacesRouter(io));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada' }));

// Frontend buildado (React) servido pelo mesmo serviço
const pub = path.join(__dirname, '../public');
if (fs.existsSync(pub)) {
  app.use(express.static(pub, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => res.sendFile(path.join(pub, 'index.html')));
}

app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Arquivo grande demais (máx. 5 MB por imagem)' });
  console.error(err);
  res.status(500).json({ error: 'Erro interno' });
});

initDocs(io);
setupSocket(io);

await runSchema();
const port = Number(process.env.PORT) || 4000;
server.listen(port, () => console.log(`CodeSync rodando na porta ${port}`));