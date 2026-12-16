# UX · U7: "Desfazer" depois de uma exclusão simples (16/12)

Última etapa das correções da auditoria de UX (item 13). Quando você exclui um lançamento simples, o aviso "Lançamento excluído" passa a trazer o botão **Desfazer** por 8 segundos.

## Regras combinadas

- **Só exclusão simples:** vale para o lançamento sem vínculos excluído pelo menu ⋯ da lista e para o lançamento antigo (formato v2) excluído pela lista. Compras parceladas, grupos, cancelamentos e estornos continuam com o fluxo próprio de histórico.
- **Desfazer é uma nova gravação:** o item volta igual e na mesma posição, mas como uma gravação nova a partir da versão atual da base (revisão +1). O histórico não volta no tempo, e o que foi feito depois da exclusão é mantido.
- **Recusa segura:**
  - Se o item já voltou, ele não é duplicado.
  - Se a conta, o cartão ou a categoria dele foi apagado nesse meio tempo, o desfazer é recusado com uma mensagem clara.
  - A mesma checagem de "dados mudaram em outra aba" das outras gravações continua valendo.
- No lançamento antigo, os vínculos de comprovante removidos voltam junto.
- A confirmação da exclusão rápida agora diz "Você poderá desfazer logo em seguida, pelo aviso." no lugar de "Não dá para desfazer."

## Código

- `restoreOperation(l, operação, posição)` em `src/finance/entry-system/commands.ts`, com as recusas acima e a validação do ledger.
- `undoDelete()` em `FinanceApp.tsx` lê a versão mais recente da base (ref `latest`), porque o clique no aviso acontece depois de outras gravações.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| check_undo_delete.mjs (novo) | Ledger sintético | Volta igual na mesma posição; não duplica; recusa sem conta, cartão ou categoria; mantém operação criada depois | Conforme esperado | Aprovado |
| check_quick_delete_browser.py | Ledger sintético | Desfazer no aviso devolve a linha, revisão +1, ledger igual ao original, aviso "Lançamento restaurado" | Conforme esperado | Aprovado |
| check_entries_browser.py | Lançamentos v2 sintéticos | Desfazer devolve o lançamento antigo igual | Conforme esperado | Aprovado |
| Suíte completa (`tests/run.py all`) | Todos os fixtures | Sem regressão | 112/112 | Aprovado |
