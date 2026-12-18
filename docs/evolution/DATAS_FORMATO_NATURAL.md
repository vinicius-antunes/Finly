# Datas em formato natural (18/12/2026)

Pedido: datas como "2026-12" pareciam técnicas ("cara de IA").

## O que mudou
- Novo `src/lib/date-labels.ts` (Intl pt-BR, UTC): `monthLabel("2026-12")` = "dezembro de 2026", `shortMonthLabel` = "dez. de 2026", `dayLabel("2026-12-05")` = "05/12/2026". Valor fora do formato volta sem mudança.
- Os dados continuam em ISO (AAAA-MM e AAAA-MM-DD); só o texto mostrado muda.
- Parcelas: caixa "Com ocorrência em 2026-12" virou "Só com ocorrência em dezembro de 2026"; pagamentos, próxima ocorrência, término e tabela de ocorrências.
- Também: Visão geral, gráfico de gastos (tabela), widgets extras ("Previsto em dezembro de 2026"), Cartões (título), Fatura, Planejamentos (alocação, contribuição, previsão, simulador, movimentos), Porquinho, histórico do ledger, pagamentos, reembolsos, operações (confirmações), tabela de lançamentos antigos.

## Testes
- `check_dashboard_widgets.py`, `check_graphite.py`, `check_cards_screen_browser.py`, `experimental_seed_browser.py` ajustados ao texto novo.
- Suíte completa: 117/118. Falha só `check_financial_authority_browser.py`, que falha igual na main (pré-existente).
