# Fase 4 · Etapa 4.1G.4B · 8D · Endereço estável com IndexedDB

## Situação

- `finly-main.pages.dev`: produção atual com LocalStorage. Os dados reais estão nela. Continua no ar para exportar o backup.
- `finly-app.pages.dev`: projeto Pages novo, criado pelo Vinicius em 14/12, na branch `main`, com `npm run build`, saída `dist` e `NODE_VERSION=24`. Vai receber o IndexedDB.

## Parte 1 (este commit)

- `https://finly-app.pages.dev` entrou em `approvedStableAuthorityOrigins`.
- O teste de política confere:
  - o build com `CF_PAGES_URL` do projeto `finly-app` é aceito;
  - o build no projeto `finly-main` com as mesmas variáveis é recusado;
  - o endereço `finly-main.pages.dev` não pode receber IndexedDB.
- O build local com as variáveis reais e `CF_PAGES_URL=https://abc123.finly-app.pages.dev` passou.

## Pendente de autorização

1. Variáveis no projeto `finly-app`: `FINLY_STABLE_INDEXEDDB=1` e `FINLY_STABLE_AUTHORITY_ORIGIN=https://finly-app.pages.dev`. Elas não têm efeito enquanto a `main` não tiver o código da 8B.
2. Pull request `codex/finly-evolution` → `main`. O merge leva **tudo** o que está na Evolution também para `finly-main.pages.dev`, que continua com LocalStorage.
3. Depois do merge: homologação em `finly-app.pages.dev`. Abrir vazio, conferir `/build-info.json`, exportar o backup em `finly-main`, restaurar em `finly-app`, conferir os totais e fazer uma importação pequena.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_experimental_build_policy.mjs` | Variáveis de build | Aceita `finly-app` e recusa `finly-main` | Conferido | Executado e aprovado |
| Build com variáveis reais | Nenhum | Build conclui e embute o endereço | Concluído | Executado e aprovado |
| Suíte rápida | Fixtures | Todas aprovadas | 43 de 43 | Executado e aprovado |
| Homologação em `finly-app.pages.dev` | Backup do Vinicius | Depois do merge | Não executado | Dependente de homologação manual |

## Resultado (14/12)

- O Vinicius aprovou o PR 10, mesclado na `main` em 92cf4d5 depois de todos os testes passarem.
- O Vinicius colocou `FINLY_STABLE_INDEXEDDB=1` e `FINLY_STABLE_AUTHORITY_ORIGIN=https://finly-app.pages.dev` no projeto `finly-app` e refez o deploy.
- O `/build-info.json` mostra o commit 92cf4d5, a branch `main`, `production` e builtAt 2026-12-14T13:59:22Z.
- Em Configurações → Diagnóstico, o `finly-app` mostra as 4 verificações operacionais e "Leitura concluída pela autoridade IndexedDB", com a base vazia.
- O `finly-main` não tinha dados, então não houve backup para migrar. O projeto `finly-main` no Cloudflare fica sem uso.

| Teste | Dados | Resultado obtido | Status |
| --- | --- | --- | --- |
| IndexedDB ativo em `finly-app.pages.dev` | Instalação vazia | Diagnóstico pela autoridade IndexedDB | Executado e aprovado (manual, Vinicius) |
| Exportar e restaurar backup | Nenhum dado no endereço antigo | Não se aplica | Não executado |
| Importação pequena no endereço novo | Nenhum | Não feito | Não executado |
