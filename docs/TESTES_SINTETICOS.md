# Testes sintéticos no Finly

Use o menor conjunto de registros capaz de demonstrar a regra. Procure primeiro em `tests/fixtures/`, por exemplo `entry-ledger.mjs` para lançamentos e `credit-ledger.mjs` para cartões. Execute o navegador em perfil descartável e simule respostas externas. Fixe a data, o fuso quando relevante e as taxas. Preserve as asserções que protegem regras financeiras.

Calcule a expectativa fora da função exercitada. Para parcelar 10.000 centavos em três parcelas, por exemplo, compare o vetor esperado e a soma com valores explícitos. Para testar o CDI, compare os valores retornados pelo leitor com os textos exatos da fixture de cada série. A taxa anualizada vem da própria série 4389.

Exemplos de registro:

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Centavo residual | 10.000 centavos em três parcelas | 3.333 + 3.333 + 3.334 = 10.000 centavos | 10.000 centavos com o residual na última parcela | Aprovado |
| CDI indisponível | Respostas 503, cache vazio e relógio fixado | Estado indisponível sem cotação | Estado indisponível sem cotação | Aprovado |
