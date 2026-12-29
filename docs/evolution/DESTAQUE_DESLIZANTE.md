# Destaque que desliza entre opções (29/12/2026)

Pedido do Vinicius: ao trocar a opção escolhida, o destaque deve ir até a nova em vez de pular. O visual parado não muda.

- **Onde:** objetivo do porquinho e "Onde esse dinheiro está hoje?", lista de porquinhos, abas de Lançamentos, Investimentos e Planejamentos, tipos do Novo lançamento, filtros por tipo de Lançamentos e de Cartões, período e categorias da Projeção de gastos, dias do Calendário, cor do cartão, tipo de conta no primeiro acesso e barra de baixo do celular.
- **Como:** `useSlidingSelection` (`src/hooks/use-sliding-selection.ts`) entra como `ref` do grupo de opções. Ele observa `aria-pressed`, `aria-selected`, `aria-current`, `data-active` e rádios, move uma cópia do destaque por 240 ms e a remove. As cores vêm do CSS da própria tela, então valem para os 3 temas.
- **Tipos:** `fill` (fundo atrás do texto), `ring` (contorno em opções com fundo próprio) e `line` (traço das abas).
- **Movimento reduzido:** com a opção do sistema ou "Reduzir animações" do Finly, a troca é imediata.
- **Fora:** calendário de escolher data e mês (fecham ao escolher), faixa de cartões (já tem animação própria) e menu lateral.

Teste: `check_sliding_selection_browser.py`.

Validação em 29/12: suíte completa 137/137 antes da barra de tipos; com ela, 56 de 57 suítes ligadas aos seletores. A que falhou (`check_settings_help_browser`, instável com a máquina cheia) passou 3 vezes ao repetir.
