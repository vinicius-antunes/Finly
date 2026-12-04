# Fase 3 · Ajustes adicionais · Subetapa 4A · AJ-007

## Calendário dos cartões

No Calendário financeiro, **Tipo → Cartão** e **Situação → Informativo** ajudam a localizar fechamento, melhor dia estimado de compra e vencimento sem saldo pendente. Cada evento identifica o cartão. **Ver cartão** abre o cadastro correspondente em Configurações e posiciona o foco nele.

As datas informativas são calculadas a partir de hoje para o intervalo exibido, mesmo em meses sem compras. Cartões arquivados ficam fora dessa projeção. O calendário usa configuração atual e só mostra as datas que pode calcular. Por exemplo, um cartão com apenas o vencimento cadastrado mostra esse dia sem indicar fechamento ou melhor dia de compra.

- `dateInMonth` ajusta os dias que excedem o último dia do mês.
- A estimativa considera o dia do fechamento quando compras nessa data passam à próxima fatura. Quando elas ainda entram na fatura atual, considera o dia seguinte. `firstInvoice` confirma que a data candidata leva a um vencimento posterior. Se o ajuste dos dias mantiver o mesmo vencimento, o calendário omite a estimativa daquele fechamento.
- Quando existe saldo pendente, o calendário exibe apenas o vencimento da fatura naquele ciclo. Eventos de fechamento, compra estimada e vencimento sem saldo têm estado informativo e não contêm valor monetário.
- Pagamentos da AJ-011 seguem na data efetiva, com seus vínculos, filtros e estornos existentes. Compras, saldos e registros persistidos permanecem no motor financeiro atual.

A consulta em `calendar/events.ts` aceita um intervalo para os eventos projetados e retorna datas, tipos e IDs estáveis, com referência ao cartão. A geração é somente de leitura. A Central de notificações fica para etapa posterior.

## Revisão Unslop

A revisão manteve a estrutura do calendário e dos filtros. A lista prioriza o tipo da data, seguido do cartão, do estado e da data em formato brasileiro. Os rótulos foram conferidos em desktop e celular, incluindo a ação **Ver cartão** por teclado. Os eventos informativos usam as superfícies, tipografia e espaçamento existentes.

## Validação

- `npm run test:quick` aprovou 24/24 scripts e a verificação TypeScript. `npm run test:static` confirmou o scaffold. A validação de agentes e de publicação também passou.
- `npm run build` validou a produção.
- `check_calendar.mjs` cobriu múltiplos cartões, fevereiro comum e bissexto, viradas de mês e ano, ambas as regras de fechamento, cartões arquivados, cadastro incompleto, ausência de saldo, ausência de duplicidade, filtros e imutabilidade.
- `check_calendar_browser.py` verificou navegação, foco, filtros, modo privacidade, ausência de rolagem horizontal e acessibilidade via axe em 1440, 768 e 390 px, nos três temas.
- `check_installment_allocation.mjs` e `check_installment_payments_browser.py` validaram a integração anterior da AJ-011. `check_navigation_cards.py` verificou a navegação e a tela de cartões.

Dados sintéticos em todos os testes. A estimativa depende do cadastro e pode divergir de uma alteração de ciclo feita pelo emissor.
