# Organização · A: peças soltas fora do FinanceApp.tsx (16/12)

Primeira de quatro etapas para dividir o `src/finance/FinanceApp.tsx` (2.016 linhas) em arquivos menores. Nada muda na tela: o código foi só movido de lugar, sem alterar classes, textos ou comportamento.

## Plano aprovado

- **A (esta):** peças soltas em `src/finance/workspace/`.
- **B:** tela de Configurações em arquivo próprio.
- **C:** telas (Fatura, Reembolsos), cabeçalho e modais em componentes próprios.
- **D:** gravação, sincronização entre abas, excluir e desfazer em um hook.

## O que mudou

| Antes (FinanceApp.tsx) | Agora |
|---|---|
| `SettingInput`, `Field`, `Modal` | `src/finance/workspace/ui.tsx` |
| `EntryForm` | `src/finance/workspace/EntryForm.tsx` |
| `PendingRow` | `src/finance/workspace/PendingRow.tsx` |
| `LegacyBackupOption` | `src/finance/workspace/LegacyBackupOption.tsx` |

`FinanceApp.tsx` passou de 2.016 para 1.554 linhas. `FinanceRoot` e `LegacyFinanceRoot` ficaram no lugar (o teste `check_indexeddb_writers.mjs` confere o import preguiçoso do `AuthorityRoot` nesse arquivo).

## Testes

| Teste | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|
| `tsc -b` e `vite build` | Sem erros | Sem erros | Aprovado |
| Conferência linha a linha | Todo código movido existe igual no original | Conforme esperado | Aprovado |
| Suíte completa (`tests/run.py all`) | Sem regressão | 112/112 | Aprovado |
