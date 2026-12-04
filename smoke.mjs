// Teste real no navegador (Chromium headless) rodado pelo GitHub Actions.
// Simula 2 usuários no mesmo workspace e confere editor, sync em tempo real e terminal.
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://localhost:4000';
const errors = [];
const stamp = Date.now();

async function call(path, body, token) {
  const r = await fetch(BASE + '/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path} -> ${r.status} ${JSON.stringify(j)}`);
  return j;
}

function step(msg) { console.log('▶', msg); }

const browser = await chromium.launch();
let failed = false;

async function openAs(user, label, wsId) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${label}] ERRO NA PÁGINA: ${e.stack || e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(`[${label}] console.error: ${m.text()}`);
  });
  await page.goto(BASE + '/login');
  await page.evaluate((t) => localStorage.setItem('cs_token', t), user.token);
  await page.goto(`${BASE}/w/${wsId}`);
  return page;
}

const editorText = (page) => page.evaluate(() => document.querySelector('.monaco-editor .view-lines')?.textContent || '');
const termText = (page) => page.evaluate(() => document.querySelector('.xterm-rows')?.textContent || '');

try {
  step('Criando usuários e workspace pela API');
  const ana = await call('/auth/register', { name: 'Ana', email: `ana${stamp}@teste.com`, password: '12345678' });
  const beto = await call('/auth/register', { name: 'Beto', email: `beto${stamp}@teste.com`, password: '12345678' });
  const ws = await call('/workspaces', { name: 'Teste CI' }, ana.token);
  const full = await call('/workspaces/' + ws.id, null, ana.token);
  await call('/workspaces/join/' + full.invite_code, {}, beto.token);

  step('Abrindo o workspace com os 2 usuários');
  const a = await openAs(ana, 'Ana', ws.id);
  const b = await openAs(beto, 'Beto', ws.id);

  step('Esperando o editor aparecer');
  await a.waitForSelector('.monaco-editor .view-lines', { timeout: 30000 });
  await b.waitForSelector('.monaco-editor .view-lines', { timeout: 30000 });
  await a.waitForFunction(() => (document.querySelector('.monaco-editor .view-lines')?.textContent || '').includes('teste'), null, { timeout: 15000 });

  step('Ana digita, Beto tem que ver');
  await a.click('.monaco-editor .view-lines');
  await a.keyboard.press('Control+End');
  await a.keyboard.press('Enter');
  await a.keyboard.type('const ci = 123;');
  await b.waitForFunction(() => (document.querySelector('.monaco-editor .view-lines')?.textContent || '').includes('ci = 123'), null, { timeout: 10000 });

  step('Recarregando a página do Beto (persistência)');
  await a.waitForTimeout(1500);
  await b.reload();
  await b.waitForFunction(() => (document.querySelector('.monaco-editor .view-lines')?.textContent || '').includes('ci = 123'), null, { timeout: 20000 });

  step('Terminal compartilhado');
  await a.waitForSelector('.xterm', { timeout: 20000 });
  await b.waitForSelector('.xterm', { timeout: 20000 });
  await a.waitForTimeout(1500);
  await a.click('.xterm');
  await a.keyboard.type('echo terminal-$((40+2))');
  await a.keyboard.press('Enter');
  await b.waitForFunction(() => (document.querySelector('.xterm-rows')?.textContent || '').includes('terminal-42'), null, { timeout: 15000 });

  step('Chat');
  await a.fill('input[placeholder="Mensagem..."]', 'oi do CI');
  await a.press('input[placeholder="Mensagem..."]', 'Enter');
  await b.waitForSelector('text=oi do CI', { timeout: 10000 });

  console.log('\nEditor Ana :', (await editorText(a)).slice(0, 200));
  console.log('Terminal Beto:', (await termText(b)).slice(-200));
} catch (e) {
  failed = true;
  console.error('\n❌ FALHOU:', e.message);
}

await browser.close();

if (errors.length) {
  failed = true;
  console.error('\n❌ Erros capturados no navegador:\n' + errors.join('\n\n'));
}
if (failed) process.exit(1);
console.log('\n✅ Tudo certo: editor, sync em tempo real, persistência, terminal e chat funcionando.');
