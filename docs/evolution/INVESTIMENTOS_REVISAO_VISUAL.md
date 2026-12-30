# Revisão visual de Investimentos (30/12/2026)

Sexta etapa da revisão aba por aba. Os dados gravados e os cálculos de saldo, estimativa e imposto não mudaram.

1. **Aplicações:** lista e detalhe lado a lado no PC e um de cada vez no celular, como em Porquinhos. Editar e arquivar ficam em "Mais opções". Movimentações em lista, com "Estornar" sempre visível.
2. **Resumo:** "Saldo das aplicações" (saldo do último extrato mais as movimentações seguintes) em destaque, com a estimativa de resgate de hoje abaixo. Divisão por tipo recolhida.
3. **Se resgatar hoje:** aplicado, rendimento, imposto, IOF, custódia e "Você recebe", uma linha para cada. O rendimento exibido é o bruto estimado menos o aplicado, para a conta sempre fechar. Sem saldo, o quadro não aparece.
4. **Porquinho:** plano do mês com barra, dinheiro das metas em linhas com o que está livre, entradas na cor do tema.
5. **Simuladores:** o de aplicações vira uma lista da melhor para a pior opção, com o valor já sem imposto; Tesouro Prefixado e IPCA+ ficam recolhidos. O do porquinho compara dois valores lado a lado e o gráfico mostra só o rendimento, para as linhas não ficarem coladas. Se o CDI não carregar, a taxa diária aparece direto no formulário.
6. **Topo:** saem os subtítulos de Porquinhos e Aplicações.

Testes: `check_investments_browser.py`, `check_porquinho_browser.py`, `check_ux_empty_states_browser.py` e `experimental_seed_browser.py`.
