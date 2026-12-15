# Importador nos Investimentos · Etapa 9C · Gravação

Ao confirmar a importação, a aplicação ou o resgate entra no investimento escolhido. A conta muda como numa transferência, sem contar como receita ou despesa.

## O que mudou

- **Gravação:** `buildAdditions` cria a movimentação (`deposit` ou `withdrawal`) com id `imp:<lote>:<n>`, a conta da linha, a data efetiva (ou a da operação) e o valor sem sinal. `prepare.ts` acrescenta as movimentações ao investimento em ordem de data. `validate()` confere ordem, conta e saldo de novo.
- **Histórico versão 3:** alvo novo `investmentMovement`, sempre com o id do investimento. Só os lotes com investimento gravam a versão 3; as versões 1 e 2 continuam válidas.
- **Prévia:** a conta da linha entra nas contas afetadas, e aparece "Investimentos: +R$ X · não conta como receita nem despesa".
- **Duplicidade:** reimportar o mesmo arquivo é "Duplicidade comprovada". Uma aplicação ou resgate já lançado à mão, com o mesmo investimento, a mesma conta, a mesma data e o mesmo valor, aparece como "Possível duplicidade". Movimentação estornada não conta.
- **Desfazer:** um lote com investimento é recusado com o motivo "ainda não está disponível". A reversão de verdade chega na 9D.
- **Ajuste da 9B:** o aviso temporário saiu. A situação "Pendente" vinda da planilha deixou de bloquear essas linhas, porque o campo nem aparece para esse tipo.

Arquivos: `integration/history.ts`, `integration/ledger.ts`, `integration/prepare.ts`, `integration/impact.ts`, `integration/duplicates.ts`, `integration/reversal.ts`, `integration/contracts.ts`, `integration/validate.ts`, `ui/Panels.tsx`, `ui/ImportManagement.tsx`.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_importer_investments.mjs` | CSV de 5 linhas; CDB com saldo R$ 1.005,00 | Aplicação R$ 300,00 e resgate R$ 900,00 gravados; conta +R$ 600,00; receita e despesa iguais; backup restaura igual; histórico v3 | Aprovado | Executado e aprovado |
| Mesmo teste · duplicidade | Mesmo arquivo depois de gravado; aplicação manual igual | Comprovada; possível com o id da manual | Aprovado | Executado e aprovado |
| Mesmo teste · desfazer | Lote gravado | Recusado com motivo | Aprovado | Executado e aprovado |
| Mesmo teste · histórico | Lote v3 rebaixado para v2 | Recusado | Aprovado | Executado e aprovado |
| `check_importer_ui_browser.py` · `test_investment_review` | Estado sintético com 1 CDB | Prévia mostra "Investimentos: +R$ 300,00" | Aprovado | Executado e aprovado |
| Testes do Importador e dos Investimentos (`.mjs`) | Fixtures permanentes | Todos aprovados | 12 de 12 | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 79 de 79 | Executado e aprovado |
| Confirmar a importação no lab (IndexedDB) | — | A confirmação refaz a mesma simulação testada acima | — | Dependente de homologação manual (9E) |
