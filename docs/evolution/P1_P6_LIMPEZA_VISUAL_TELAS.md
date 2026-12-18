# P1-P6 · Limpeza visual das telas fora da barra de baixo

Data: 18/12/2026 · Branch: `codex/finly-evolution` · Pedido do Vinicius ("unslop" nas
telas fora da barra; "não tem como aplicar tudo?" = P1 a P6 em sequência).

## O que mudou

- **P1 Parcelas e recorrências** (`InstallmentsWorkspace.tsx`): texto explicativo
  recolhido em "Como os totais são calculados"; sem "Exibindo todos os períodos";
  cartões sem "não informada", uma linha "3 de 6 pagas · R$ X por parcela · Ativa",
  compra de 1 parcela = "À vista" sem barra; "Ver parcelas" e "Ações" lado a lado.
  Parcelamentos abre no filtro novo **"Em aberto"** (ativos + registros antigos);
  Recorrências continuam em "Todas". No celular, ícone some e o cartão fica compacto.
- **P2 Reembolsos** (`AgreementActivity.tsx`): acordos como cartões curtos (nome e
  valor, pessoa e situação, recebido/falta, barra fina); origem e IDs no histórico.
  Ações dos itens menores no celular.
- **P3 Planejamentos** (`PlanningPage.tsx`): aporte, prazo e previsão numa linha;
  cartões mais baixos; "Gerenciar cofrinho" e "Mais ações" lado a lado no celular.
- **P4 Porquinho e Investimentos**: ações do topo numa linha; aviso de CDI
  indisponível curto e discreto; painéis mais baixos no celular.
- **P5 Calendário** (`CalendarPage.tsx`): explicação recolhida; no celular, navegação
  em 3 colunas e os três filtros lado a lado.
- **P6 Configurações > Financeiro**: referências 2 por linha no celular.
- CSS em blocos P1-P6 no fim de `src/styles.css`.

## Alturas no iPhone 13 (390 px, dados `buildSeed`)

| Tela | Antes | Depois |
|---|---|---|
| Parcelas | 4.667 px | 1.238 px |
| Planejamentos | 1.408 px | 1.257 px |
| Porquinho | 1.121 px | 1.049 px |
| Calendário | 1.116 px | 1.019 px |
| Config. Financeiro | 1.751 px | 1.472 px |

## Validação

| Verificação | Resultado | Situação |
|---|---|---|
| `tests/run.py all` + reexecução dos ajustados | 117/118; `check_financial_authority_browser.py` falha igual na main | Aprovado |
| Testes ajustados | installment_payments, financial_authority (texto "Ver parcelas"), reimbursements (cartão do acordo) | Aprovado |

Reversível: o filtro inicial "Em aberto" é uma linha (`useState(... "open")`).
