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

## Limitações conhecidas

- Crédito/estorno no cartão ainda não é lançado (o ledger não tem crédito de fatura).
- Parcela sozinha não projeta as parcelas futuras.
- Linhas iguais na mesma fatura (ex.: duas assinaturas de mesmo valor) pedem confirmação individual de duplicidade.
