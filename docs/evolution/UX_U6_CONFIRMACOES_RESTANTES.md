# UX · U6 (parte 2): demais confirmações no visual do Finly (16/12)

Continuação da U6 (item 12 da auditoria). Depois das exclusões (parte 1, 871d551), as confirmações restantes também saem do `confirm()` do navegador e passam a usar `confirmDialog()` (AlertDialog do shadcn/ui), com título curto, explicação em texto menor e botão com o nome da ação.

## Confirmações trocadas (21)

- **Descartar alterações:** formulário de lançamento, formulário simples, pagamento ainda não registrado, cadastro não salvo, comprovantes não salvos.
- **Parcelas:** trocar a modalidade, mudar a quantidade ou desmarcar os ajustes individuais.
- **Tipo de lançamento:** trocar o tipo com campos específicos preenchidos.
- **Reembolso:** trocar a modalidade com cronograma preenchido.
- **Pagamentos:** cancelar obrigação e estornar registro.
- **Operações:** efetivar transferência, cancelar compra, pausar/retomar/cancelar/alterar recorrência, gerar previsões.
- **Catálogo:** reclassificar categoria.
- **Planejamentos:** alterar situação da meta, desfazer movimentação do cofrinho, confirmar compra no simulador.
- **Fatura:** lançar pendência sem mês de referência.
- **Notificações:** restaurar preferências padrão.

Ações que apagam ou cancelam algo (descartar, estornar, cancelar) ficam com o botão em vermelho. As demais usam o botão padrão. Onde o botão de confirmar já diz "Cancelar ...", o outro botão vira "Voltar".

Correção junto: em "Reclassificar", recusar a confirmação mostrava o erro "Selecione uma categoria ativa existente.". Agora o erro só aparece quando a categoria digitada não existe.

Fora do escopo: os `prompt()` que pedem texto (motivo do cancelamento, nome da categoria) continuam nativos. Trocar por um campo no diálogo é outra mudança.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| check_ux_confirm_browser.py | Lançamento com comprovante fictício | Além da parte 1, nenhum `confirm(` nativo no código de `src/` | Conforme esperado | Aprovado |
| check_entry_ui_browser.py | Formulário novo | Trocar tipo: Cancelar mantém Receita, confirmar muda para Cartão | Conforme esperado | Aprovado |
| check_entry_ui_management.py | Ledger sintético | Esc no pagamento pede descarte e Cancelar mantém; estorno e recorrência confirmados | Conforme esperado | Aprovado |
| check_integration_browser.py | Recorrência sintética | Revisar, pausar, retomar e cancelar recorrência pela confirmação nova | Conforme esperado | Aprovado |
| check_planning_browser.py | Metas sintéticas | Desfazer movimentação, compra realizada e troca de situação confirmadas | Conforme esperado | Aprovado |
| check_entries_browser.py, check_receipts_browser.py | Ledger e comprovantes fictícios | Cancelar edição suja e concluir com comprovante pendente pedem descarte | Conforme esperado | Aprovado |
| check_accessibility.py | Ledger de reembolso | 0 violações do axe; troca de tipo confirmada pelo teclado | Conforme esperado | Aprovado |
| Suíte completa (`tests/run.py all`) | Todos os fixtures | Sem regressão | 111/111 | Aprovado |
