# UX · U6 (parte 1): confirmações de exclusão no visual do Finly (16/12)

Sexta etapa das correções da auditoria de UX (item 12). As exclusões deixam de usar o `confirm()` nativo do navegador e passam a usar um diálogo de confirmação no tema do Finly, baseado no AlertDialog do shadcn/ui (Radix).

## O que mudou

- Novo `src/components/ui/alert-dialog.tsx` (componentes do shadcn/ui) e `src/components/ui/confirm-dialog.tsx`, com `confirmDialog({ title, description, confirmLabel, destructive })`, que devolve uma promessa com `true` ou `false`.
- `ConfirmHost` fica montado em `App.tsx`. Quando há um diálogo do Finly aberto (`<dialog>` modal), a confirmação abre dentro dele, para continuar clicável.
- O foco começa em "Cancelar". Esc e "Cancelar" mantêm o dado. Clicar fora não fecha a confirmação nem o diálogo de baixo.
- Botão de confirmar em vermelho (`--destructive`) nas exclusões. Sombra e fundo escurecido usam os tokens da U4.
- Exclusões trocadas (9):
  - Lançamento pela lista, exclusão rápida no menu ⋯ e grupo inteiro.
  - Compra e lançamento dentro do formulário.
  - Categoria no catálogo.
  - Comprovante.
  - Arquivos órfãos no Armazenamento.
  - Limpar todos os dados v2 e descartar pendência.
- Os demais `confirm()` (descartar rascunho, estorno, recorrências, reclassificar etc.) ficam para a parte 2.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| check_ux_confirm_browser.py (novo, crítica) | Lançamento com comprovante fictício | Confirmação dentro do formulário, foco em Cancelar, Esc cancela, clique fora mantém, confirmar exclui, nenhum diálogo nativo | Conforme esperado | Aprovado |
| check_quick_delete_browser.py | Ledger sintético | Exclusão rápida pede confirmação e exclui | Conforme esperado | Aprovado |
| check_entries_browser.py, check_finance_browser.py, check_integration_browser.py | Ledger sintético | Exclusões continuam funcionando com a confirmação nova | Conforme esperado | Aprovado |
| check_backup_advanced_browser.py | Backup sintético | "Limpar dados" pede confirmação antes de apagar | Conforme esperado | Aprovado |
| check_ux_feedback_browser.py | Ledger sintético | Aviso de exclusão aparece depois de confirmar | Conforme esperado | Aprovado |
| Suíte completa (`tests/run.py all`) | Todos os fixtures | Sem regressão | 111/111 | Aprovado |

Helper `tests/confirm_helpers.py` (`confirm_app`) aceita ou cancela a confirmação nos testes.

## Conferência visual

Claro e Dark Aurora conferidos em 1280×800: título "Excluir Despesa avulsa?", texto "Não dá para desfazer.", "Cancelar" e "Excluir" em vermelho.
