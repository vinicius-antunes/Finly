# Revisão visual de Planejamentos (30/12/2026)

Quinta etapa da revisão aba por aba. Os dados gravados não mudaram.

1. **Meta:** o destaque é o total guardado (cofrinho + Porquinho) sobre o valor da meta, com onde o dinheiro está e quanto falta. Meta comprada mostra o preço e "Compra realizada".
2. **Previsão (correção):** quando só parte de um porquinho era da meta, a previsão ignorava esse dinheiro. Agora usa o mesmo total do progresso. Se a previsão passa do prazo, a meta diz quanto guardar por mês; no mês do prazo, quanto falta neste mês; depois dele, que o prazo passou.
3. **Resumo:** Guardado nas metas, Falta guardar, Aportes do mês e Livre no mês. Os dois primeiros contam as metas em andamento, com o Porquinho. O cálculo de "Livre no mês" é o mesmo da antiga "Disponibilidade livre estimada".
4. **Ações:** filtro e "Nova meta" na mesma linha; editar, levar para um porquinho e histórico no menu "⋯", o mesmo de Lançamentos (`src/hooks/use-entry-menus.ts`).
5. **Dentro da meta:** abas "Guardar e retirar" e "Simular compra", as duas montadas para não perder o que foi digitado. Histórico em lista, do mais recente ao mais antigo, sem códigos. Tabela mês a mês da simulação recolhida.
6. **Projeção de gastos:** média por mês e porcentagem de cada categoria. O gráfico some quando a diferença entre os meses é de até 5%.

Testes: `check_planning_goals_browser.py` (novo), `check_planning_browser.py`, `check_spending_projection_browser.py` e `check_porquinho_browser.py`.
