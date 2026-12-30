# Revisão visual do Calendário (30/12/2026)

Sétima etapa da revisão aba por aba. Os dados gravados não mudaram.

1. **Mês:** dias da semana no topo e só o número em cada dia, em 7 colunas também no celular. No PC a célula mostra o nome dos eventos; no celular, até três bolinhas. "Só dias com eventos" saiu.
2. **Dia escolhido:** ao lado do calendário no PC e abaixo no celular. A linha inteira abre a origem do evento. No dia, o que está atrasado vem primeiro. Dia vazio mostra o próximo evento do período.
3. **Resumo:** Falta pagar (com o que está em atraso), Falta receber e Já pago, no mês ou na semana. Soma despesas, faturas, recorrências, receitas e reembolsos. Metas, Porquinho e avisos de cartão ficam fora. Os filtros não alteram o resumo.
4. **Cores:** atrasado, previsto, entrada, pago e aviso do cartão, com legenda só do que aparece no período.
5. **Topo:** setas, Hoje e Mês/Semana/Lista em uma linha; Tipo e Situação em "Filtros". A Lista é separada por dia.
6. **Nomes:** receita recorrente (salário) passa de "Assinatura" para "Receita"; as outras recorrências aparecem como "Recorrência".

Testes: `check_calendar_browser.py`, `check_calendar.mjs`, `check_sliding_selection_browser.py`, `check_catalog_settings_browser.py` e `experimental_seed_browser.py`.
