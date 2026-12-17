# Importador: tabelas lado a lado e faturas sem data

Origem: teste com uma planilha real de gastos (não versionada). Ela tinha uma tabela por cartão, lado a lado na mesma aba, com cabeçalho `HISTORICO` / `VALORES`, sem coluna de data e com a parcela escrita na descrição. O Importador lia 0 candidatos e ignorava 1.016 linhas.

## O que mudou

| Área | Antes | Agora |
| --- | --- | --- |
| Cabeçalho | Só reconhecia o singular (`valor`) | Plural também (`valores`, `datas`, `historicos`) |
| Tabelas lado a lado | Já separadas por faixa de colunas, mas sem cabeçalho reconhecido | Cada tabela recebe o título da linha de cima (`VISA - FECHA DIA 06`) |
| Cartão | Só por coluna `cartão` | Título da tabela vira o cartão (o trecho "fecha dia NN" sai do nome) quando tem cara de cartão, corresponde a um cadastro ou há tabelas lado a lado |
| Parcela | Só `03/04` no fim da descrição | Também `7-8`, `02 02`, `-1/2`, `01/04 FULANO`, `01/02 33,99`; números soltos (`POSTO 7 ESTRELAS`) continuam à vista |
| TOTAL | Ignorado | Conferido com a soma das linhas da tabela ("Totais da planilha · N de N conferem"); anotações abaixo do TOTAL são ignoradas |
| Valor sem descrição | Ignorado | Em tabela nomeada, vira candidato para revisão |
| Sinal contrário | Virava compra (o valor absoluto) | Linha com sinal oposto ao da maioria das compras da tabela é crédito/estorno e fica bloqueada: o Finly ainda não lança crédito na fatura |
| Sem data | Bloqueado sem saída | "Falta só escolher" pergunta o cartão de cada tabela (ou cria o cartão com o fechamento do título) e o mês da fatura de cada tabela |
| Sem cadastros | Aviso no fim da lista | Aviso no topo; "Preparar cadastros" minimiza o Importador em vez de fechar |
| Janela | Só fechar | Minimizar para a bolinha, como no lançamento |
| Lançamentos | "Parcela 1/1" em toda compra à vista | Parcela só aparece quando há mais de uma; parcela avulsa importada ganha nota com o número original |

## Mês da fatura escolhido

- Vale para as compras no cartão sem data, mês ou fatura na origem. Uma pergunta por tabela de cartão.
- A competência e a fatura ficam no mês escolhido; o vencimento segue o dia do cartão.
- O dia da compra não existe no arquivo: fica como o último dia que ainda entra nessa fatura pelo fechamento do cartão, sem passar de hoje quando a fatura permite. Cartão sem regra de fechamento usa o dia 1 do mês.
- Parcela sozinha (`03/04` sem as outras partes) entra só com o valor desta fatura (`standalonePart`). As outras parcelas não são recriadas.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `tests/check_importer_side_by_side.mjs` | XLSX com resumo à esquerda e 2 tabelas de cartão lado a lado, sem datas | 2 tabelas, cartão pelo título, parcelas no texto, TOTAL conferido, crédito bloqueado, 8 compras na fatura escolhida, desfazer limpa | Igual | PASS |
| Planilha real (local, não versionada) | 5 cartões, 107 linhas | Antes 0 candidatos | 107 candidatos, 5 de 5 totais conferem; homologada no lab: 94 importadas (R$ 14.214,12), 13 fora (4 créditos, 3 sem descrição, 6 repetidas); soma confere com os TOTAIS | PASS |
| `python3 tests/run.py quick` | Suítes existentes | Sem regressão | 51/51 | PASS |
| `tests/check_importer_ui_browser.py` | Fluxos do Importador | Sem regressão | OK, axe nos três temas | PASS |

## Saldo de fatura anterior

Linhas como "fatura passada", "fatura anterior", "saldo da fatura anterior", "saldo remanescente" e "resto da fatura" (e "saldo anterior" dentro de uma tabela de cartão nomeada) ficam fora da importação com o aviso "Saldo de fatura anterior: não é compra nova.". A conferência do TOTAL continua somando esse valor, e o resumo mostra quanto ficou fora. Teste: cenário 7 de `tests/check_importer_side_by_side.mjs`. Planilha real: 106 candidatos, 5 de 5 totais conferem, R$ 300,00 do VISA FREE fora.

## Variações de planilhas (17/12)

Lista de variações aprovada pelo Vinicius, feita item a item na `codex/finly-evolution`. Teste: `tests/check_importer_variations.mjs` (dados sintéticos, 10 cenários).

| Item | O que o Importador faz agora | Commit |
| --- | --- | --- |
| 1. Cabeçalhos abreviados | Dt., Hist., Vlr (R$), Venc., Categ, Qtd parc, "Valor R$" e palavras truncadas | cbabf31 |
| 2. Datas em outros formatos | "13 de out", "14/out/26", "15-outubro-2026", ano com 2 dígitos, coluna só com o dia completada pela aba | c25a8df |
| 3. Data na descrição | "13/10/2026 MERCADO", "COMPRA 14/10/26", "20/10 CX" viram data com aviso; "01/04 LOJA" segue parcela | 2c8df9f |
| 4. Aba só com o mês | Aba "Outubro": dia e mês guardados, "Falta só escolher" pergunta só o ano | 9996c90 |
| 5. Aba como cartão ou conta | Aba "Cartão Azul" ou "Nubank" sem coluna própria; Plan1, Gastos e meses não contam | b9d1f93 |
| 6. Parcela no meio | "PARC 03/04 LOJA", "PARCELA 2 DE 5"; "Parcela 2" sem total entra só com o valor da fatura, com anotação | b6b38f1 |
| 7. Valor na descrição | Valor escrito na descrição diferente da coluna gera aviso | 95736d2 |
| 8. Compras iguais | Linhas repetidas seguem fora; ação "São compras diferentes: importar todas" | 5f8546e |
| 9. Tarifas do cartão | IOF, anuidade, juros e encargos sugerem a categoria Tarifas/Taxas/Encargos quando existe | b0a418a |
| 11. Arquivo ODS | Lê .ods com a mesma proteção do XLSX; célula com valor repetida milhões de vezes é recusada | este commit |

| 10. Crédito e estorno na fatura | Linha com sinal contrário numa tabela de cartão (ou "ESTORNO" com cartão) entra como crédito na fatura, abate o total e sai no desfazer | 10A 6422310, 10B 21cdb03, 10C este commit |

### Crédito na fatura (item 10, aprovado em 17/12)

- Modelo: lançamento de cartão com `credit: true`; o valor segue positivo e é subtraído da fatura (`cardAmount`). Abate total da fatura, limite usado, projeção do mês, gasto da categoria (quando tem categoria), calendário e Parcelas e recorrências.
- Crédito maior que a fatura deixa "saldo a favor" (restante negativo, situação paga); nada vai sozinho para a próxima fatura. Pagamento novo não passa do que resta; pagamentos já feitos nunca passam das compras.
- Crédito não vira parcela, compra agrupada, reembolso nem recebe pagamento associado. Em Lançamentos aparece como "Crédito no cartão", sem Editar: corrige excluindo (com desfazer).
- Testes: `tests/check_card_credit.mjs`, `tests/check_card_credit_browser.py`, cenário 5 de `check_importer_side_by_side.mjs` (fatura do Azul bate com o TOTAL incluindo o crédito) e cenário 10 de `check_importer_variations.mjs`.

## Limitações conhecidas

- Crédito na fatura ainda não tem botão próprio em Novo lançamento (entra pelo Importador); a tela Cartões vem depois.
- Parcela sozinha não projeta as parcelas futuras.
- Ano de dia e mês sem ano é um só por importação.
