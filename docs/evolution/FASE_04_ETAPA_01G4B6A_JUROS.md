# Finly Evolution · 4.1G.4B · Etapa 6A · Juros em planilhas externas

Planilhas geradas por outras ferramentas trazem a taxa de juros do parcelamento (por exemplo `juros_pct`) e, às vezes, o valor à vista. O Importador ignorava essas colunas: ao agrupar parcelas, o valor à vista ficava igual à soma das parcelas.

## Decisão do usuário (13/12/2026)

Quando a planilha só informa a taxa, o Finly calcula o valor à vista pela tabela Price e pede confirmação antes de usar.

## O que mudou

- Duas colunas novas reconhecidas:
  - **Taxa de juros ao mês (%)**: "juros pct", "taxa de juros", "juros ao mês", "percentual de juros", "interest rate".
  - **Valor à vista**: "valor à vista", "valor original", "valor sem juros", "preço à vista", "cash price".
- A taxa é lida como percentual ao mês ("1,99", "1.99%" ou 1,99). Zero significa sem juros.
- Ao agrupar parcelas completas (etapa 5), o valor à vista da compra segue esta ordem:
  1. Valor à vista escrito na origem, igual em todas as parcelas e não maior que o total. Valores divergentes ou acima do total deixam o grupo para revisão individual.
  2. Valor calculado pela taxa, só com a opção **Calcular pela taxa de juros da origem** e a confirmação própria. Fórmula: soma de cada parcela dividida por (1 + taxa) elevado ao número da parcela, com a primeira parcela um mês após a compra. Taxas diferentes entre parcelas deixam o grupo para revisão individual.
  3. Sem nenhum dos dois, a soma das parcelas (comportamento anterior).
- O total contratado continua sendo a soma das parcelas observadas. Nenhuma parcela é alterada ou criada.
- A prévia mostra "Juros calculados · N compra(s) · valor", com o valor ocultado no modo privacidade.

## Resultados

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Colunas reconhecidas | `juros_pct;valor_a_vista` | Taxa e valor à vista mapeados | Mapeados | Executado e aprovado |
| Sem a regra de juros | Geladeira 4 × R$ 263,03 a 2% | À vista igual à soma | 105.212 centavos | Executado e aprovado |
| Regra sem autorização | Mesma compra | Nada calculado | 105.212 centavos | Executado e aprovado |
| Taxa com autorização | Mesma compra | P × (1 − 1,02⁻⁴) / 0,02 = 100.155 centavos | À vista 100.155, total 105.212, juros 5.057; soma das parcelas igual ao total contratado | Executado e aprovado |
| Valor à vista escrito | Fogão 3 × R$ 100,00, à vista R$ 280,00, taxa 1,5% | Coluna vence a taxa, com ou sem a regra | 28.000 centavos nos dois casos | Executado e aprovado |
| Valor à vista divergente | Micro-ondas com R$ 280,00 e R$ 270,00 | Não agrupar | Sem compra agrupada | Executado e aprovado |
| Valor à vista acima do total | Ventilador 3 × R$ 100,00, à vista R$ 350,00 | Não agrupar | Sem compra agrupada | Executado e aprovado |
| Planilha de 185 linhas do usuário (fora do repositório) | Notebook 10 × R$ 426,23 a 1,99% | Juros de R$ 431,65 (à vista R$ 3.830,65); continuar com 182 aptos | Prévia "Juros calculados · 1 compra(s) · R$ 431,65"; 182 aptos e 3 bloqueados com o relógio em 25/12 | Executado e aprovado |
| Suítes | quick, critical e perfil de laboratório do Importador | Todas aprovadas | 43/43, 66/66 e laboratório aprovado | Executado e aprovado |

Teste permanente: cenário 6 de `tests/check_importer_nonstandard.mjs`.

## Limitações

- A tabela Price supõe parcelas iguais e a primeira um mês após a compra. Se o contrato for diferente, use a coluna de valor à vista ou ajuste na revisão.
- Juros informados em reais por parcela ainda não são lidos.
- Reembolso fica para a etapa 6B.

## Revisão visual (Unslop)

Um seletor e uma confirmação a mais, nos mesmos componentes da edição coletiva, que só aparecem quando há parcelas com taxa e o agrupamento está escolhido.
