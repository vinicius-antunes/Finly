# Finly Evolution · Etapa 3.4B · Motor de rendimentos

O módulo `src/finance/indicators/yield.ts` calcula projeções em memória. Ele aceita cotações no contrato do módulo CDI já existente. O consumidor escolhe se usa a série diária 12 ou converte a anualizada 4389. O motor não consulta a rede e não lê nem grava dados financeiros.

## Convenções

- A taxa diária equivalente de uma taxa anual decimal `a` é `(1 + a)^(1/252) − 1`. O cálculo usa `log1p` e `expm1` para preservar precisão em taxas pequenas.
- A taxa diária contratada é a taxa diária do CDI multiplicada pelo percentual contratado dividido por 100. Cada dia capitaliza com o fator `1 + taxa contratada`. No histórico, a série deve conter uma taxa por dia útil, da mais antiga para a mais recente. Ausências, datas e feriados ficam sob responsabilidade de quem fornece a série.
- As estimativas usam 1, 21 e 252 dias úteis à taxa diária constante. O mês de 21 dias úteis é uma aproximação. Os aportes mensais podem ocorrer **no início**, rendendo no mês da contribuição, ou **no fim**, rendendo a partir do mês seguinte.
- O motor recebe capital e aportes em centavos inteiros. Usa IEEE 754 de dupla precisão nos cálculos intermediários. Arredonda o saldo final ao centavo mais próximo e calcula o rendimento pela diferença entre saldo final e capital total. A validação limita o saldo a 2⁵¹ centavos e o prazo a 100.000 períodos. Projeções extremas e valores na fronteira de meio centavo estão sujeitos à precisão de ponto flutuante.
- As projeções são brutas. Tributos, tarifas e regras particulares de produtos ficam fora deste cálculo.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| CDI de três dias | R$ 1.000,00 a 110% de 0,04% a.d. | R$ 1,32 de rendimento | R$ 1,32 | Aprovado |
| Aportes com taxa zero | R$ 1.000,00 e seis aportes de R$ 300,00 | R$ 2.800,00 de saldo | R$ 2.800,00 | Aprovado |
| Capitalização | R$ 1.000,00 a 1% por dois períodos | R$ 1.020,10 | R$ 1.020,10 | Aprovado |
| Série variável | R$ 1.000,00 a 1%, −2% e 3% | R$ 1.019,49 | R$ 1.019,49 | Aprovado |
| Início e fim do mês | R$ 1.000,00, dois aportes de R$ 300,00 e 0,04% a.d. | Início R$ 1.624,55 e fim R$ 1.619,47 | R$ 1.624,55 e R$ 1.619,47 | Aprovado |
| Centavo e período zero | 1 centavo a 20% por três períodos e saldo inicial zero sem prazo | 2 centavos e zero | 2 centavos e zero | Aprovado |
| Percentuais contratados | 0%, 100% e 110% de 0,04% a.d. sobre R$ 1.000,00 | 0, 40 e 44 centavos em um dia | 0, 40 e 44 centavos | Aprovado |
| Validação | Taxas não finitas, prazos fracionários, valores inválidos e excesso de saldo | Rejeitar entradas inválidas | Erros de faixa nos casos testados | Aprovado |

Os resultados foram obtidos comparando os valores do motor com produtos e somas independentes. A conversão de 10% a.a. e os dois cenários de aporte com juros também tiveram suas referências conferidas em Python com `Decimal`.

A revisão Unslop foi restrita à consistência dos nomes, unidades e convenções do contrato. As alterações abrangem somente o motor, o tipo de cotação compartilhado, testes e documentação.
