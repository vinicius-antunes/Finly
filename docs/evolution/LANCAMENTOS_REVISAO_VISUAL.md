# Revisão visual de Lançamentos (30/12/2026)

Segunda tela da revisão aba por aba, só na aba Geral. Cálculos e dados gravados não mudaram.

1. **Ordem:** a lista começa pela data mais recente (data da operação ou, sem ela, a prevista). Sem data vai para o fim. "Descrição A–Z" continua nos filtros. O CSV segue a mesma ordem.
2. **Celular (até 1050 px):** cada lançamento vira um card de duas linhas. Tocar em qualquer ponto abre a edição. "Editar lançamento" e "Comprovantes" ficam no menu "⋯", com as ações que já existiam. Crédito na fatura segue sem edição.
3. **Entradas:** receita, reembolso recebido e crédito na fatura aparecem com "+" na cor de destaque do tema.
4. **Atrasada:** despesa não quitada com vencimento (ou data prevista) anterior a hoje. É só texto na tela: o filtro "Pendentes" continua incluindo essas despesas. Paga em parte mantém "Parcialmente paga", em vermelho.
5. **Topo:** busca e Filtros na mesma linha. Exportar CSV fica ao lado da contagem.
6. **Acabamento:** "Despesa" na lista, nome do cartão nas compras, sem "Eu", "Previsão" só enquanto não foi quitado, "Sem categoria" só em despesas e cartão, mês por extenso e quadro de Transferências alinhado.

Testes: `check_entries_list_browser.py` (novo), `check_entries.mjs` (ordem) e `check_entries_refinement.py`.
