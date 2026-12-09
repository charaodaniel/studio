# Guia: Como Funciona o "CMS Sem Banco de Dados" com GitHub

Este documento explica a arquitetura por trás do sistema de edição e persistência de conteúdo do aplicativo **CEOLIN Mobilidade Urbana**. Em vez de depender exclusivamente de um banco de dados tradicional, o projeto utiliza o próprio repositório do GitHub como fonte de dados para entidades principais, abordagem conhecida como **"Git as a CMS"**.

---

## O Conceito: "Git as a Database"

O arquivo `src/database/banco.json` dentro do repositório funciona como base de dados JSON (contendo `users`, `rides`, `documents`, `chats`, `messages` e `institutional_info`). As leituras e alterações feitas pelos painéis passam por uma API interna do Next.js, sem exigir interação manual com o Git.

---

## Fluxo de Funcionamento

O ciclo completo, gerenciado no cliente pelo hook `src/hooks/use-database-manager.ts` e no servidor por `src/app/api/save-content/route.ts`, ocorre em três etapas:

### 1. Cliente (`useDatabaseManager`)

- **Leitura inicial (`GET /api/save-content`):** Ao montar a tela, o hook solicita o conteúdo mais recente de `src/database/banco.json`.
- **Escrita segura (`POST /api/save-content`):** Antes de salvar, o hook busca novamente a versão mais atual do arquivo, aplica a função de transformação (`getNewData(currentData)`) e envia o JSON completo formatado para o servidor.
- **Retentativa automática em conflito:** Se duas alterações simultâneas gerarem conflito de versão (`409 CONFLICT`), o hook realiza até 3 tentativas com backoff progressivo.

### 2. API Interna no Servidor (`src/app/api/save-content/route.ts`)

A rota executada no servidor protege as credenciais do GitHub para que nunca sejam expostas no navegador:

1. Lê as variáveis de ambiente `GITHUB_TOKEN`, `GITHUB_REPO_OWNER` e `GITHUB_REPO_NAME`.
2. **No `GET`:** Busca `src/database/banco.json` na API do GitHub (com `cache: 'no-store'`), decodifica o conteúdo Base64, atualiza o cache local do `sha` e retorna `{ content }`.
3. **No `POST`:** Obtém o `sha` atual (via cache ou requisição ao GitHub), codifica o novo JSON em Base64 e envia um `PUT` para a API do GitHub criando um commit com a mensagem `CMS: Atualização em src/database/banco.json`.
   - Caso o GitHub retorne status `409`, o cache do `sha` é invalidado e a API responde com `error_code: 'CONFLICT'` para que o cliente tente novamente.

### 3. Deploy Automático (Hospedagem)

Quando conectado a uma plataforma com deploy contínuo (Vercel, Firebase App Hosting, etc.), o novo commit na branch principal dispara um novo build com o `banco.json` atualizado.

---

## Observações Importantes do Estado Atual

- **Variáveis obrigatórias para `/api/save-content`:** Consulte `.env.example` na raiz do projeto. Sem `GITHUB_TOKEN`, `GITHUB_REPO_OWNER` e `GITHUB_REPO_NAME` definidos, `GET` e `POST` em `/api/save-content` retornam HTTP `500`.
- **Leituras estáticas vs. API:** Alguns fluxos (como a validação de login em `src/contexts/AuthContext.tsx` e a lista inicial de motoristas em `PassengerDashboard.tsx`) ainda importam `src/database/banco.json` diretamente no bundle.
- **Recursos em PocketBase:** Funcionalidades em tempo real (chat de negociação, logs de status de motorista, verificação de documentos e redefinição de senha) ainda utilizam `src/lib/pocketbase.ts` (`NEXT_PUBLIC_POCKETBASE_URL`).

---

## Resumo Visual

`Componente (useDatabaseManager)` ➡️ `GET / POST /api/save-content` ➡️ `GitHub Contents API (SHA + Commit)` ➡️ `src/database/banco.json atualizado`
