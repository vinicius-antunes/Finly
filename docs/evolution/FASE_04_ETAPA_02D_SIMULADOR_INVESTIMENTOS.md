# Fase 4 · Etapa 4.2D · Simulador de Investimentos

## O que foi entregue

- Botão "Simular e comparar" na tela Investimentos. Ele alterna com "Voltar aos investimentos", igual ao Porquinho.
- Entradas: valor inicial, aporte mensal, prazo em meses (1 a 600), % do CDI do CDB (padrão 100), % do CDI da LCI/LCA (padrão 90). Tesouro Prefixado (% a.a.) e Tesouro IPCA+ (taxa acima do IPCA) são opcionais e só entram quando preenchidos.
- Comparação: Poupança, CDB, LCI/LCA, Tesouro Selic e os opcionais. A tabela mostra aplicado, bruto, IR e IOF, custódia, líquido e ganho líquido. A ordem vai do maior líquido para o menor, e a primeira linha leva "melhor resultado".
- `investments/simulate.ts` monta aplicações hipotéticas (o valor inicial na data de hoje e um aporte por mês nos meses seguintes) e chama a mesma `estimate` da 4.2C. Assim, as regras de IR, IOF, isenção e custódia são as mesmas da estimativa dos investimentos cadastrados.
- Usa os índices já consultados na tela, com data. Quando um índice falta, a linha mostra o motivo ("CDI indisponível") e as outras continuam.
- Nada é gravado.

## Limitações declaradas na tela e aqui

- O índice mais recente vale para todo o prazo.
- Dias úteis contam só os dias da semana, sem feriados.
- O IR usa a idade da primeira aplicação, não a de cada aporte.

## Correção de teste intermitente

`check_importer_integration.mjs` falhou 1 vez na suíte crítica. Na disputa entre duas confirmações da mesma prévia, desde a 7B (impressão SHA-256 assíncrona) qualquer uma das duas pode ganhar. O teste exigia que a primeira ganhasse. Agora exige que exatamente uma ganhe e que a terceira, de outra seleção, seja recusada. A regra do produto não mudou: 25 execuções seguidas aprovadas.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_investment_simulator.mjs` | Taxas fixas (CDI 0,05% a.d., poupança 0,6% a.m., IPCA 0,4% a.m.) | Cálculo independente: poupança, CDB com IR 17,5% em 12 meses, LCI isenta, Tesouro Selic com custódia acima de R$ 10.000, prefixado e IPCA+, aportes mensais, índice ausente, entradas inválidas | Conferido | Executado e aprovado |
| `check_investments_browser.py` | `entry-ledger` + respostas SGS interceptadas | R$ 10.000 por 12 meses: 4 linhas, LCI/LCA 90% em primeiro e poupança por último; prefixado adiciona 5ª linha; prazo 0 recusado; estado salvo igual. Celular sem rede: linhas do CDI indisponíveis, prefixado em primeiro, sem rolagem lateral | Conferido | Executado e aprovado |
| `check_importer_integration.mjs` | Fixture anual | Uma única confirmação vence a disputa | 25 de 25 | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 70 de 71; a falha foi o teste intermitente acima, corrigido e repetido | Executado e aprovado |
| `check_public_release.py`, `test:static` | Build público | OK | OK | Executado e aprovado |
| Revisão visual | Capturas desktop e celular | Mesmo visual do Porquinho | Removido o "desatualizados" repetido quando não há índice | Executado e aprovado |
| Consulta real ao Banco Central | Rede | O proxy deste ambiente bloqueia `api.bcb.gov.br` | Não executado | Dependente de homologação manual |
