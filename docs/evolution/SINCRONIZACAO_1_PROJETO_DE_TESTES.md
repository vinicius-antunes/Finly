# Sincronização · Etapa 1 · Projeto de testes

Data: 22/12/2026. Branch: `codex/finly-sync`, criada a partir da `codex/finly-evolution` (`7b191d6`), com autorização do Vinicius.

A sincronização entre PC e celular será opcional e virá desligada. Esta etapa só prepara o ambiente. O aplicativo ainda não envia nem recebe dados.

## O que foi criado

| Item | Valor |
|---|---|
| Projeto Cloudflare Pages | `finly-lab-sync`, em `https://finly-lab-sync.pages.dev` |
| Branch publicada | `codex/finly-sync`, sem deploys de preview |
| Banco D1 | `finly-sync-lab`, vazio, ligado ao projeto pelo nome `FINLY_SYNC_DB` |
| Variáveis | As mesmas do laboratório, com `FINLY_EXPERIMENT_ORIGIN=https://finly-lab-sync.pages.dev` |

## Mudanças no código

- `src/experimental/authority-origins.ts`: aceita o endereço novo. Cada laboratório só monta no próprio projeto do Cloudflare.
- `.github/workflows/react-check.yml`: push na `codex/finly-sync` roda a validação crítica.
- `README_TECNICO.md`: descreve o projeto.

O projeto usa o mesmo perfil de backup do laboratório (`finly-lab-v1`). Um backup do `finly-lab-indexeddb` pode ser restaurado nele, e nenhum dos dois aceita backup da produção. Use somente dados fictícios.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_experimental_build_policy.mjs` | Endereços e projetos trocados entre si | Cada laboratório monta só no próprio projeto; Seed Data e produção recusados | Aprovado | Executado e aprovado |
| Suíte rápida (`.mjs`, tipos, build e verificações estáticas) | Fixtures permanentes | Todos aprovados | 52 de 52 testes `.mjs`; tipos, build e estáticas aprovados | Executado e aprovado |
| Build do laboratório aberto no Chromium pelo endereço novo | Base vazia | Abre sem dados e sem erro; outro endereço é recusado | R$ 0,00 em todos os saldos, nenhum erro; endereço de deploy recusado | Executado e aprovado |
