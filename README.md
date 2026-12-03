# ⚡ CodeSync

Colaboração de código em tempo real pelo navegador — sem Git, sem instalar nada.
Abra um workspace num computador e veja cada tecla aparecer instantaneamente em outro.

## Stack
- **Frontend:** React + TypeScript + Tailwind + Monaco Editor + xterm.js
- **Backend:** Node.js + Express + Socket.IO + PostgreSQL + node-pty
- **Sync:** Yjs (CRDT) transportado via Socket.IO — edições simultâneas no mesmo arquivo nunca se sobrescrevem
- **Deploy:** Render (Blueprint `render.yaml`)

## Funcionalidades
| Área | O que tem |
|---|---|
| Login | Email/senha (bcrypt), Google, GitHub, JWT com sessão revogável |
| Workspaces | Criar, renomear, excluir |
| Editor | Monaco, multiarquivo, pastas, sync em tempo real |
| Presença | Usuários online, cursor + nome + cor por usuário |
| Compartilhar | Link `/join/<código>`, permissões Owner / Editor / Viewer, regenerar link |
| Persistência | Salva automático (debounce 500 ms), reconexão reenvia edições feitas offline |
| Histórico | Versão automática a cada ~2 min de edição, versão manual, restaurar |
| Chat | Lateral, tempo real, histórico salvo |
| Terminal | Compartilhado por workspace (node-pty), viewers só assistem |
| Arquivos | Criar, renomear, mover (renomeando o caminho), excluir, criar pasta |
| Segurança | JWT, rate limit (HTTP e chat), bcrypt, validação com zod, checagem de permissão em toda rota e evento |

## Estrutura
```
codesync/
├── .github/workflows/ci.yml   # CI: instala, valida e builda tudo (inclusive a imagem Docker)
├── Dockerfile                 # build do frontend + backend numa imagem só
├── render.yaml                # Blueprint: web service + PostgreSQL
├── backend/
│   └── src/
│       ├── index.js           # Express + Socket.IO + serve o frontend
│       ├── schema.sql         # tabelas (criadas automaticamente no start)
│       ├── auth.js            # registro, login, OAuth, JWT
│       ├── docs.js            # documentos Yjs em memória + save com debounce
│       ├── socket.js          # eventos tempo real (edição, cursor, chat, terminal)
│       ├── terminal.js        # node-pty
│       └── routes/workspaces.js
└── frontend/src/
    ├── pages/                 # Login, Dashboard, Workspace, Join, AuthCallback
    └── components/            # Explorer, EditorPane, Chat, TerminalPane, Versions, ShareModal
```

## Deploy no Render
1. Render → **New → Blueprint** → selecione este repositório → **Apply**.
2. O Render cria o banco `codesync-db` e o serviço `codesync`. Tabelas são criadas no primeiro start.
3. (Opcional) Login social — preencha no painel do serviço:
   - Google: `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, callback `https://SEU-APP.onrender.com/api/auth/google/callback`
   - GitHub: `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`, callback `https://SEU-APP.onrender.com/api/auth/github/callback`
   Sem essas chaves, os botões somem e o login por email continua funcionando.

Cada `git push` na `main` roda o CI no GitHub Actions e o Render faz o deploy automático.

## Rodar local (opcional)
```bash
cd backend && npm install && cp ../.env.example .env && npm run dev
cd frontend && npm install && npm run dev   # http://localhost:5173
```

## ⚠️ Avisos
- **Terminal:** quem é Editor executa comandos no servidor (dentro do container, usuário sem root e sem as variáveis secretas). Para desligar: `ENABLE_TERMINAL=false`.
- **Plano free do Render:** o serviço "dorme" após inatividade (primeiro acesso demora ~1 min) e tem pouca RAM; para 100 usuários simultâneos use um plano pago.
- Estado dos documentos fica em memória de **uma instância**; escalar horizontalmente exigiria adapter Redis para o Socket.IO.
