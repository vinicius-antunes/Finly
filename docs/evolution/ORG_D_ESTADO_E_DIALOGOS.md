# Organização · D: estado, gravação e diálogos fora do FinanceApp.tsx (16/12)

Última de quatro etapas para dividir o `src/finance/FinanceApp.tsx`. Nada muda na tela nem nas regras de gravação: o código foi movido, e os componentes recebem funções que chamam exatamente o que era chamado antes.

## O que mudou

| Bloco | Novo arquivo |
|---|---|
| Base atual, gravação confirmada (IndexedDB ou LocalStorage), aviso de outra aba, `acceptConfirmed`, `acceptImportReceipt`, `commit`, `undoDelete` | `workspace/useFinanceState.ts` (hook) |
| Excluir com desfazer, exclusão rápida do ledger, alternar situação | `workspace/entryActions.ts` |
| Janela de lançamento do ledger e ativação dos cadastros | `workspace/ComposerDialog.tsx` |
| Formulário de lançamento antigo (v2) com a conferência de filtros | `workspace/LegacyEntryDialog.tsx` |
| Boas-vindas e painel de notificações | `workspace/NotificationDialogs.tsx` |

- O hook recebe `setError`, porque o aviso de erro continua no `FinanceApp.tsx` (tema e aparência também usam).
- Comprovantes e restauração de backup ficaram no `FinanceApp.tsx`: são blocos curtos e ligados ao estado de importação.

## Resultado da divisão (etapas A a D)

- `FinanceApp.tsx`: de 2.016 para 579 linhas.
- 15 arquivos novos em `src/finance/workspace/` e `src/finance/settings/SettingsPage.tsx`, cada um com uma responsabilidade.

## Testes

| Teste | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|
| `tsc -b` e `vite build` | Sem erros | Sem erros | Aprovado |
| Conferência linha a linha | Só trocas de nome de função/prop diferem do original | Conforme esperado | Aprovado |
| Suíte completa (`tests/run.py all`) | Sem regressão | 111/112: `check_navigation_ux.py` esperou o menu lateral abrir no hover e estourou o tempo com 3 suítes em paralelo | Ver abaixo |
| `check_navigation_ux.py` sozinho, 3 vezes | Aprovado | 3/3 aprovados | Aprovado |

O tempo esgotado foi no hover do menu lateral, o mesmo tipo de intermitência já anotado para `check_navigation_cards.py`. Esta etapa não mexe no menu.
