# Finly Evolution · Fase 3 · Etapa 3.1

O Calendário financeiro é um destino principal, com seleção de dia, visualizações mensal, semanal e lista, filtros de tipo e situação, navegação e ação Hoje. Usa os tokens existentes e máscara monetária global. Cada evento oferece acesso ao formulário da operação, à fatura ou à área de planejamento de origem.

## Fonte compartilhada

`src/finance/calendar/events.ts` produz eventos de leitura a partir do estado vigente. Identificadores são derivados da entidade de origem. O calendário usa as projeções existentes de liquidação e fatura. Compromissos pendentes exibem o valor restante. Liquidações efetivas são apresentadas nas datas registradas. Estornos anulam os eventos de pagamento correspondentes.

Datas de vencimento, previsão, operação e liquidação são identificadas em cada evento, ao lado do mês de referência. O vencimento da fatura usa a regra existente do cartão, incluindo ajuste ao último dia do mês. Parcelas e assinaturas de cartão aparecem no detalhamento da fatura e nos filtros correspondentes. A fatura e seu pagamento constituem eventos distintos de obrigação e histórico. A agenda não soma esses eventos como despesas.

Metas ativas com prazo explícito exibem a meta e o valor alvo na data final. A data da operação sem vencimento ou previsão não é usada para declarar atraso. Registros legados com apenas mês de referência, faturas sem dia de vencimento e recorrências ainda não geradas ficam fora da agenda. O calendário não materializa cobranças futuras.

## Interface e validação

A seleção de dias usa botões acessíveis e estado pressionado. Indicadores incluem texto de tipo e situação. Valores dos eventos e do detalhamento da fatura usam o formatador de privacidade. No celular, os dias se organizam em duas colunas. O calendário não altera dados durante consultas, filtros ou navegação.

Os testes dirigidos cobrem datas explícitas, datas ausentes, pagamentos parciais, estornos, cancelamentos, fevereiro bissexto, filtros e ausência de duplicação de parcelas com fatura. A automação Chromium cobre as três visualizações, filtros, Hoje, navegação, três temas, larguras 1440/768/390, privacidade e conservação exata da base sintética.

## Resultados executados

- A primeira execução de `npm run test:critical` aprovou 31/31 scripts e TypeScript/build em 232,6 s.
- A rodada final, com axe adicionado ao teste do calendário, aprovou 30/31 scripts. O teste novo esbarrou na CSP ao tentar injetar axe como script inline. Corrigida a instrumentação para executar o auditor via DevTools, `check_calendar_browser.py` passou isoladamente nos três temas, sem violações de acessibilidade no conteúdo testado. A política de produção permaneceu vigente.
- `npm run test:static`, infraestrutura de agentes e verificação pública passaram. Todos os dados de teste são sintéticos.
