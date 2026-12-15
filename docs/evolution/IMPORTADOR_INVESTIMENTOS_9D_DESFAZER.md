# Importador nos Investimentos · Etapa 9D · Desfazer

Desfazer uma importação agora também remove as aplicações e os resgates que ela gravou. O investimento e a conta voltam exatamente ao que eram antes.

## O que mudou (`integration/reversal.ts`)

- As movimentações criadas pelo lote (alvo `investmentMovement`) são apagadas do investimento, sem criar estorno. Foi a escolha aprovada em 15/12.
- O desfazer só é permitido enquanto essas movimentações forem as últimas do investimento. Ele é recusado, com o nome do investimento e o motivo, quando houver depois delas:
  - outra aplicação ou resgate;
  - um estorno;
  - um saldo do extrato que já as contou.
- A impressão digital do lote (9C) recusa o desfazer se a movimentação importada tiver sido alterada.
- A prévia do desfazer mostra a conta afetada e "Investimentos: ±R$ X".
- Depois de desfeito, o mesmo arquivo volta a ser uma importação nova.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_importer_investments.mjs` · desfazer | Lote com aplicação R$ 300,00 e resgate R$ 900,00 no CDB | Investimentos e lançamentos iguais aos de antes; conta −R$ 600,00; prévia +R$ 600,00 em Investimentos | Aprovado | Executado e aprovado |
| Mesmo teste · bloqueios | Aplicação, saldo do extrato ou estorno depois do lote; movimentação alterada | Recusado com motivo | Aprovado nos 4 casos | Executado e aprovado |
| Mesmo teste · reimportar | Mesmo arquivo depois de desfazer | Linha nova e apta | Aprovado | Executado e aprovado |
| Testes do Importador e dos Investimentos (`.mjs`) | Fixtures permanentes | Todos aprovados | 12 de 12 | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 79 de 79 | Executado e aprovado |
| Desfazer no lab (IndexedDB) | — | Mesma simulação testada acima | — | Dependente de homologação manual (9E) |
