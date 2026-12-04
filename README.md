# ⚡ CodeSync

> Código sincronizado em tempo real entre computadores diferentes, direto no navegador. Sem Git, sem commit, sem instalar nada.

![CI](https://github.com/banciella/Code-Sync/actions/workflows/ci.yml/badge.svg)

## 🚀 Teste agora

👉 **[Entrar no workspace de demonstração](httpssync-hazn.onrender.com/join/RMjncTwc)**

1. Abra o link e crie uma conta com email e senha (leva 10 segundos).
2. Abra o mesmo link em **outro computador, no celular ou numa aba anônima**, com outra conta.
3. Digite numa tela e veja aparecer na outra na hora. ✨

> ⏳ O app roda no plano gratuito do Render. Se ficar parado, ele "dorme", e o primeiro acesso pode levar cerca de 1 minuto.

---

## 💼 Contexto de negócio

### 😩 O problema
Passar código de um computador para outro parece simples, mas no dia a dia vira atrito:
- 🔒 **Máquinas corporativas** costumam bloquear a instalação de Git, VSCode, extensões e ferramentas de linha de comando.
- 🔁 Mesmo com Git, o fluxo **commit → push → pull** é pesado para uma alteração rápida ou para mostrar código ao vivo.
- 📎 O que sobra é colar código em chat ou mandar arquivo por email, perdendo formatação, histórico e o controle de qual versão é a certa.

### 💡 A solução
O CodeSync é a forma mais rápida de **abrir um projeto num computador e ver cada alteração em outro**, usando só o navegador:
- 🌐 **Zero instalação:** basta um link.
- ⚡ **Tempo real:** cada tecla aparece para todos os participantes, com o cursor e o nome de cada pessoa.
- 💾 **Salvamento automático:** sem botão de salvar e sem perder o trabalho ao reconectar.
- 🕓 **Histórico de versões:** dá para voltar no tempo com um clique.

### 🎯 Para quem
- 👨‍💻 Quem trabalha em **mais de um computador** (empresa e casa) e quer o código sincronizado sem Git.
- 🤝 **Pair programming** e revisão de código ao vivo.
- 🎓 **Aulas, mentorias e trabalhos em grupo**, em que todos editam o mesmo arquivo.

> O foco não é ser um IDE online completo. É ser o caminho mais curto entre o seu código e outra tela.

---

## ✨ Funcionalidades

| | Recurso | Detalhes |
|---|---|---|
| 🔐 | **Login** | Email e senha (bcrypt), Google e GitHub (opcionais), JWT com sessão revogável |
| 📁 | **Workspaces** | Criar, renomear e excluir |
| 📝 | **Editor** | Monaco (o editor do VSCode), vários arquivos e árvore de pastas |
| ⚡ | **Sincronização** | Yjs (CRDT) via Socket.IO, então edições simultâneas não se sobrescrevem |
| 👥 | **Presença** | Usuários online, com cursor, nome e cor exclusiva por pessoa |
| 🔗 | **Compartilhar** | Link `/join/<código>` e permissões **Owner / Editor / Viewer** |
| 💾 | **Auto-save** | Debounce de 500 ms no PostgreSQL e reenvio das edições feitas offline |
| 🕓 | **Histórico** | Versão automática a cada ~2 min de edição, versão manual e restauração |
| 💬 | **Chat** | Lateral, em tempo real, com histórico salvo |
| 🖥️ | **Terminal** | Compartilhado por workspace (xterm.js + node-pty); viewers só assistem |
| 🗂️ | **Explorer** | Criar, renomear, mover e excluir arquivos e pastas |
| 🛡️ | **Segurança** | Rate limit, validação com zod e checagem de permissão em toda rota e evento |

---

## 🧱 Stack

**Frontend:** React · TypeScript · Tailwind CSS · Monaco Editor · xterm.js
**Backend:** Node.js · Express · Socket.IO · Yjs · node-pty
**Banco:** PostgreSQL
**Infra:** Docker · Render (Blueprint) · GitHub Actions

## 🏗️ Arquitetura

```
Navegador A ─┐                          ┌─ PostgreSQL (arquivos, versões, chat)
             ├─ Socket.IO ─ Node/Express ┤
Navegador B ─┘   (Yjs CRDT)              └─ node-pty (terminal compartilhado)
```

- Cada arquivo aberto vira um documento **Yjs** em memória no servidor.
- As alterações são transmitidas para os outros participantes e salvas no banco **500 ms** depois da última tecla.
- Ao reconectar, o cliente recebe o estado do servidor e reenvia o que foi editado offline.

---

## 🔄 CI/CD

Todo `push` na `main` passa por:
1. ✅ **Build:** checagem do backend, tipagem e build do frontend e build da imagem Docker.
2. 🧪 **Teste E2E:** sobe um PostgreSQL e o servidor, e abre o Chromium com **2 usuários** para validar a edição em tempo real, a persistência após recarregar, o terminal e o chat.
3. 🚀 **Deploy automático** no Render.

> Todo o desenvolvimento foi feito **pelo navegador** (github.dev + GitHub Actions + Render), sem instalar nada localmente.

---

## ☁️ Deploy no Render

1. Render → **New → Blueprint** → selecione este repositório → **Apply**.
2. O `render.yaml` cria o web service e o banco PostgreSQL. As tabelas são criadas no primeiro start.
3. *(Opcional)* Login social: preencha `GOOGLE_CLIENT_ID`/`SECRET` e `GITHUB_CLIENT_ID`/`SECRET`.
   - Callback do Google: `https://SEU-APP.onrender.com/api/auth/google/callback`
   - Callback do GitHub: `https://SEU-APP.onrender.com/api/auth/github/callback`

## 💻 Rodar localmente (opcional)

```bash
cd backend && npm install && cp ../.env.example .env && npm run dev
cd frontend && npm install && npm run dev   # http://localhost:5173
```

---

## ⚠️ Limitações conhecidas

- 💤 **Plano free do Render:** o serviço dorme sem uso, e o banco gratuito tem prazo de validade.
- 🖥️ **Terminal:** editores executam comandos no container do servidor (usuário sem root e sem variáveis secretas). Pode ser desligado com `ENABLE_TERMINAL=false`.
- 📈 **Escala:** os documentos ficam na memória de uma única instância. Escalar horizontalmente exigiria um adapter Redis para o Socket.IO.

## 🗺️ Próximos passos

- [ ] Banco PostgreSQL sem prazo de validade (Neon/Supabase)
- [ ] Download do workspace em `.zip`
- [ ] Destaque de quem editou cada linha
- [ ] Links de convite com validade

---

👤 Desenvolvido por **Felipe Banciella** · [GitHub](https://github.com/banciella)
