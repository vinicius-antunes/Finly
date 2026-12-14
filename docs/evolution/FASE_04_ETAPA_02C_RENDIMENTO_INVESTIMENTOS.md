# Fase 4 · Etapa 4.2C · Rendimento estimado dos Investimentos

## Regras conferidas em 14/12/2026

| Regra | Valor usado | Fonte |
| --- | --- | --- |
| IR regressivo | 22,5% até 180 dias, 20% até 360, 17,5% até 720, 15% acima | [Daycoval: a MP 1.303 caducou e a tabela continua](https://blog.daycoval.com.br/mp-1303/), [Calculadora de Investimentos](https://calculadoradeinvestimentos.com.br/guias/tabela-ir-renda-fixa) |
| IOF | Tabela regressiva do Decreto 6.306/2007 (96% no 1º dia até 0% no 30º), cobrada sobre o rendimento antes do IR | [Calculadora de Investimentos](https://calculadoradeinvestimentos.com.br/guias/tabela-ir-renda-fixa) |
| Isenções (pessoa física) | Poupança, LCI e LCA | Mesmas fontes |
| Custódia do Tesouro | 0,20% a.a. Tesouro Selic isento até R$ 10.000 | [Tesouro Direto](https://www.tesourodireto.com.br/b/entenda-a-nova-taxa-de-custodia) |
| Poupança | Série SGS 195, rentabilidade no período, por aniversário mensal | [Dados abertos BCB, série 195](https://dadosabertos.bcb.gov.br/sk/dataset/195-depositos-de-poupanca-a-partir-de-04052012---rentabilidade-no-periodo) |

## O que foi entregue

- `indicators/sgs.ts`: cliente das séries Selic diária (11), Meta Selic (432), IPCA (433) e poupança (195). Tem as mesmas garantias do CDI: cotação com data, cache local, aviso de desatualizado e nenhuma gravação financeira. O cliente do CDI não mudou.
- `investments/returns.ts`: estimativa de hoje em centavos.
  - CDI: (1 + CDI diário × %)^dias úteis.
  - Selic: (1 + Selic diária)^dias úteis × (1 + taxa)^(dias úteis/252).
  - IPCA+: (1 + IPCA do mês)^(dias úteis/21) × (1 + taxa)^(dias úteis/252).
  - Prefixado: (1 + taxa)^(dias úteis/252).
  - Poupança: (1 + rendimento do período)^aniversários.
  - Base do cálculo: o último extrato mais as aplicações posteriores. Os resgates consomem primeiro as aplicações mais antigas.
  - Desconto, nesta ordem: IOF, IR (pela idade da primeira aplicação) e custódia do Tesouro.
- Tela:
  - resumo "Estimado hoje" com o líquido se resgatar;
  - em cada investimento, bruto e líquido com a data do índice;
  - no histórico, o detalhamento (bruto, rendimento, IOF, IR, custódia e líquido);
  - botão "Atualizar índices".
- Sem conexão e sem cache, a tela mostra "Estimativa indisponível · CDI indisponível" e não inventa valor.

## Limitações declaradas na tela e aqui

- O índice mais recente é aplicado a todo o período. Não há histórico diário.
- Dias úteis contam só os dias da semana, sem feriados.
- O IR usa a idade da primeira aplicação, não a de cada aporte.
- O saldo do extrato sempre prevalece. A estimativa não grava nada.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_investment_returns.mjs` | Taxas fixas | Cálculo independente para CDI, prefixado e poupança. IR, IOF, isenção, custódia, extrato com novo lote, índice ausente sem valor. Cliente SGS com data, cache, falha e resposta inválida | Conferido | Executado e aprovado |
| `check_investments_browser.py` | `entry-ledger` + respostas SGS interceptadas | Estimativa com "índice de 04/12/2026" e "IR 22,5%". Sem rede: "Estimativa indisponível" e resumo oculto | Conferido | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 70 de 70 | Executado e aprovado |
| Revisão visual | Capturas desktop e celular | Mesmo visual | Rótulo ajustado para "líquido se resgatar" | Executado e aprovado |
| Consulta real ao Banco Central | Rede | O proxy deste ambiente bloqueia `api.bcb.gov.br` | Não executado | Dependente de homologação manual |
