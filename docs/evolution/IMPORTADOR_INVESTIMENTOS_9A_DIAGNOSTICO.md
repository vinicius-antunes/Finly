# Importador nos Investimentos · Etapa 9A · Diagnóstico (só leitura)

Objetivo: o Importador registra aplicações e resgates direto no investimento, e o desfazer devolve o investimento ao estado anterior. Escolhas aprovadas pelo Vinicius em 15/12: só usa investimentos que já existem; o desfazer apaga a movimentação em vez de criar estorno.

Nenhum código foi alterado nesta etapa.

## Como funciona hoje

| Parte | Arquivo | O que faz hoje |
|---|---|---|
| Reconhecer a linha | `importer/interpretation/classify.ts` (`investmentMovement`) | Texto com "aplicação/resgate" e "CDB/LCI/LCA/Tesouro/poupança/investimento" fica com natureza "unknown" e o aviso "Registre em Investimentos". |
| Validar | `importer/integration/validate.ts` | Recusa receita, despesa ou cartão nessas linhas. A linha precisa ficar fora do lote. |
| Gravar | `importer/integration/ledger.ts` (`buildAdditions`) | Só cria registros do `entryLedger` (operações, liquidações, transferências, compras, faturas, pagamentos, reembolsos). Não conhece `state.investments`. |
| Histórico do lote | `importer/integration/history.ts` | Cada linha guarda `targets` com `kind` entre 8 tipos do `entryLedger`. Não existe tipo para movimentação de investimento. |
| Desfazer | `importer/integration/reversal.ts` | Confere uma impressão digital (SHA-256) dos registros do lote, remove os criados e recusa se algo depender deles. Só olha o `entryLedger`. Exige IndexedDB, que a produção `finly-app` já tem. |
| Duplicidade | `importer/integration/duplicates.ts` | Reimportar o mesmo arquivo é pego pelo histórico (`knownRows`). Uma aplicação já lançada à mão em Investimentos não é comparada. |
| Prévia | `importer/integration/impact.ts` | O saldo das contas já soma `state.investments` (`accountVariation`), mas as contas afetadas vêm só dos registros do `entryLedger`. |
| Investimento | `investments/model.ts` e `commands.ts` | Movimentações precisam estar em ordem de data. Cada saldo do extrato guarda quantas movimentações já existiam. Resgate não pode passar do saldo informado. |

## Desenho das próximas etapas

**9B · Revisão**
- Natureza nova `investment` (aplicação ou resgate), sugerida quando `investmentMovement` reconhece a linha. O sentido vem do débito ou crédito.
- Campo "Investimento" na linha e na edição coletiva, listando só os ativos. A conta vem do campo Conta que já existe.
- Bloqueios críticos: investimento arquivado; data anterior à última movimentação ou ao último saldo do extrato; resgate maior que o saldo informado (somando as outras linhas do mesmo lote, em ordem de data).

**9C · Gravação**
- `buildAdditions` passa a devolver também as movimentações de investimento, com id `imp:<lote>:...` como os demais registros.
- Tipo novo `investmentMovement` no histórico (`targets`), com o id do investimento. Histórico sobe para a versão 3 e continua lendo as versões 1 e 2.
- Prévia: a conta entra nas contas afetadas e aparece "Investimentos +R$ X / −R$ X". Receita e despesa não mudam.
- Duplicidade: além do histórico, comparar com movimentações já lançadas à mão (mesmo investimento, data, valor e conta).

**9D · Desfazer**
- A impressão digital passa a incluir as movimentações do lote e o investimento onde estão.
- Remove as movimentações do lote. Só é permitido se elas ainda forem as últimas do investimento: se houver movimentação ou saldo do extrato registrado depois, o desfazer é recusado com o motivo. Isso evita quebrar a contagem guardada em cada saldo do extrato.

## Riscos

| Risco | Como fica tratado |
|---|---|
| Linhas antigas importadas depois de movimentações mais novas quebram a ordem de datas | Bloqueio na revisão (9B), com mensagem clara. |
| Resgate líquido na planilha (já sem IR) | Grava o valor da planilha como resgate, sem retenção. O saldo do extrato continua sendo a referência. Fica anotado no roteiro manual. |
| Desfazer depois de registrar saldo do extrato | Recusado (9D). Para desfazer, a pessoa remove o saldo antes. |
| Backup antigo sem o tipo novo no histórico | Versões 1 e 2 continuam válidas; só lotes novos usam a 3. |

## Testes desta etapa

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| Nenhum (etapa só de leitura) | — | Nenhum código alterado | `git diff` mostra só este relatório | Executado e aprovado |
