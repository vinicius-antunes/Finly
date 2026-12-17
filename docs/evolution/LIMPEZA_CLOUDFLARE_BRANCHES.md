# Limpeza de branches e projetos Cloudflare (17/12/2026)

## Levantamento

- GitHub: só existem `main` e `codex/finly-evolution`. Nenhuma branch antiga para excluir.
- Cloudflare Pages: `finly-app` (produção, `main`), `finly-lab-indexeddb` (laboratório, `codex/finly-evolution`) e `finly-evolution` (Evolution só leitura com Seed Data). O antigo `finly-main` já tinha sido removido.
- `finly-evolution` falhava a cada merge na `main`: o preview monta em modo experimental sem `FINLY_EXPERIMENT_ORIGIN`, e a política de build recusa.
- `react-check.yml` disparava push só em `Finly-React` e `codex/finly-navegacao-ux`, branches que não existem mais.

## Decisão

Aprovada pelo Vinicius: excluir `finly-evolution`. O fluxo passa a ser:

1. Testes e melhorias na `codex/finly-evolution`, validados no `finly-lab-indexeddb.pages.dev`.
2. Depois de aprovados, PR para a `main`, que publica no `finly-app.pages.dev`.

Os deploys de preview do `finly-app` e do `finly-lab-indexeddb` foram desligados: cada projeto monta só a própria branch.

## Mudanças no código

- `src/experimental/build-policy.ts`: `finly-evolution.pages.dev` deixa de ser uma origem experimental aceita.
- `tests/check_experimental_build_policy.mjs`: o endereço removido agora é recusado.
- `.github/workflows/react-check.yml`: push na `codex/finly-evolution` roda a validação crítica.
- `README_TECNICO.md`: instruções de publicação descrevem o laboratório no lugar do projeto removido.
- `MIGRACAO_REACT.md` foi para `docs/`, marcado como histórico.

Os registros anteriores em `docs/evolution/` citam `finly-evolution.pages.dev` e ficam como estão, por serem histórico.
