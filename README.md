# CEOLIN Mobilidade Urbana

Aplicação web e PWA de mobilidade urbana (**CEOLIN LTDA — Manoel Viana, RS**) construída com **Next.js 14 (App Router)**, **React 18**, **TypeScript**, **Tailwind CSS** e **shadcn/ui**. O projeto contempla painéis dedicados para passageiros, motoristas, atendentes (operadores) e administradores.

---

## 🚀 Stack Tecnológica

- **Framework:** Next.js `14.2.35` (App Router, `output: 'standalone'`)
- **UI & Estilo:** React 18, Tailwind CSS 3, Radix UI / shadcn/ui, Lucide Icons
- **Formulários & Validação:** React Hook Form + Zod
- **Recursos Adicionais:**
  - Alertas sonoros com `howler` (`public/sounds/`)
  - Exportação de relatórios de corridas em PDF com `jspdf` e `jspdf-autotable`
  - Gráficos com `recharts`
  - Suporte a PWA (`public/manifest.json` e `public/sw.js`)

---

## 🗺️ Rotas da Aplicação

| Rota | Descrição |
| :--- | :--- |
| `/` | Painel principal do **Passageiro** (solicitação de corrida, motoristas online, status em tempo real). |
| `/passenger` | Perfil, histórico de corridas e conversas do passageiro. |
| `/driver` | Painel do **Motorista** (status online/offline/em viagem, solicitações, corrida manual, chat, histórico e perfil/tarifas). |
| `/operator` | Painel do **Atendente** (monitoramento em tempo real de motoristas, listas de usuários e central de conversas). |
| `/admin` | Painel do **Administrador** (visão geral e gerenciamento de usuários). |
| `/admin/conversations` | Central de conversas e gerenciamento administrativo de atendimentos. |
| `/docs` | Central de Ajuda, documentação de uso e informações institucionais. |
| `/reset-password` | Redefinição de senha via token do PocketBase. |
| `/api/save-content` | API Route (`GET` / `POST`) para leitura e atualização de `src/database/banco.json` via GitHub API. |

---

## 🏗️ Arquitetura de Dados (Modelo Híbrido)

O projeto opera atualmente em um modelo híbrido entre persistência via arquivo JSON versionado no Git ("Git as a CMS") e integrações parciais com PocketBase:

1. **Persistência Principal (`src/database/banco.json` + `/api/save-content`):**
   - Armazena `users`, `rides`, `documents`, `chats`, `messages` e `institutional_info`.
   - O hook `useDatabaseManager` consulta e grava dados por meio de `/api/save-content`, que lê e cria commits diretamente no repositório GitHub usando `GITHUB_TOKEN`, `GITHUB_REPO_OWNER` e `GITHUB_REPO_NAME` (com tratamento de conflito de SHA `409`).
   - Consulte os detalhes em [`docs/painel-edicao-sem-banco.md`](./docs/painel-edicao-sem-banco.md).
2. **Autenticação (`src/contexts/AuthContext.tsx`):**
   - Valida credenciais (e-mail ou telefone + senha) contra `src/database/banco.json` e mantém a sessão do usuário no `localStorage` (`ceolin-auth-user`).
3. **Integração Parcial com PocketBase (`src/lib/pocketbase.ts`):**
   - Módulos como chat de negociação (`NegotiationChat`), histórico de status (`DriverStatusLogModal`), verificação de documentos (`DocumentVerification`), recuperação de senha (`ForgotPasswordForm` e `/reset-password`) e painel de diagnóstico (`DeveloperPage`) comunicam-se com uma instância PocketBase via `NEXT_PUBLIC_POCKETBASE_URL`.

---

## ⚙️ Configuração e Execução Local

### 1. Pré-requisitos

- **Node.js 22** (ou 18+) e **npm**

### 2. Instalar Dependências

```bash
npm install
```

### 3. Configurar Variáveis de Ambiente

Copie `.env.example` para `.env.local` e preencha conforme os recursos que deseja utilizar:

```env
# PocketBase (opcional — necessário para chat em tempo real, logs de status e reset de senha)
NEXT_PUBLIC_POCKETBASE_URL=
POCKETBASE_URL=
POCKETBASE_ADMIN_EMAIL=
POCKETBASE_ADMIN_PASSWORD=

# GitHub Content Sync API (necessário para leitura/gravação em /api/save-content)
GITHUB_TOKEN=
GITHUB_REPO_OWNER=
GITHUB_REPO_NAME=
```

> **Atenção:** Sem `GITHUB_TOKEN`, `GITHUB_REPO_OWNER` e `GITHUB_REPO_NAME`, a rota `/api/save-content` retorna HTTP `500`. Funcionalidades que importam `src/database/banco.json` localmente (como login e listagem inicial de motoristas) continuam operando sem essas variáveis.

### 4. Scripts Disponíveis

```bash
npm run dev        # Inicia o servidor de desenvolvimento na porta 3000 (0.0.0.0)
npm run build      # Gera o build de produção (Next.js standalone)
npm run start      # Inicia o servidor de produção
npm run typecheck  # Executa verificação de tipos TypeScript (tsc --noEmit)
npm run lint       # Executa o linter do Next.js
npm run pb:setup   # Importa pocketbase_schema.json para uma instância PocketBase
```

Acesse **`http://localhost:3000`**.

---

## 📁 Estrutura Principal

```text
├── docs/
│   ├── blueprint.md                  # Especificação de funcionalidades e design
│   └── painel-edicao-sem-banco.md    # Fluxo "Git as a CMS" (/api/save-content)
├── public/                           # Ícones, manifest PWA, service worker e áudios
├── src/
│   ├── app/                          # Rotas App Router e API /api/save-content
│   ├── components/
│   │   ├── admin/                    # Painel admin, gestão de usuários e diagnóstico
│   │   ├── auth/                     # Modais e formulários de login por perfil
│   │   ├── driver/                   # Painel, corridas, chat e perfil do motorista
│   │   ├── operator/                 # Monitoramento de frota e suporte
│   │   ├── passenger/                # Dashboard, solicitação e histórico do passageiro
│   │   ├── shared/                   # Header, layout, footer, logo e modais comuns
│   │   └── ui/                       # Componentes base shadcn/ui
│   ├── contexts/                     # AuthContext (sessão via localStorage)
│   ├── database/                     # banco.json e banco.csv
│   ├── hooks/                        # useAuth, useDatabaseManager, sons e toast
│   ├── lib/                          # Cliente PocketBase e utilitários
│   └── scripts/                      # Scripts de setup do schema PocketBase
├── MOBILE_APP_GUIDE.md               # Requisitos para versão mobile nativa
└── src/UML_GUIDE.md                  # Entidades e relacionamentos de dados
```

---

## 📚 Documentação Complementar

- [Fluxo CMS sem Banco de Dados (`docs/painel-edicao-sem-banco.md`)](./docs/painel-edicao-sem-banco.md)
- [Blueprint do Produto (`docs/blueprint.md`)](./docs/blueprint.md)
- [Guia de Entidades / UML (`src/UML_GUIDE.md`)](./src/UML_GUIDE.md)
- [Guia para Aplicativo Móvel (`MOBILE_APP_GUIDE.md`)](./MOBILE_APP_GUIDE.md)
