# N1 · Página "Mais" no celular

Data: 18/12/2026 · Branch: `codex/finly-evolution` · Aprovado por Vinicius ("ok N1").

## Objetivo

No celular, tocar em "Mais" na barra de baixo abre uma página própria com as telas que
não estão na barra, em vez do menu lateral. Ao tocar numa delas, a tela abre e a barra
continua visível com "Mais" marcado.

## O que mudou

- `src/finance/navigation.ts`: destino novo `more` (`#/mais`), fora do menu lateral.
- `src/finance/more/MoreScreen.tsx` (novo): 7 cartões (Parcelas e recorrências,
  Reembolsos, Planejamentos, Porquinho, Investimentos, Calendário financeiro,
  Configurações), no mesmo estilo da página inicial de Configurações (N2).
- `src/components/navigation/MobileTabBar.tsx`: "Mais" virou link para `#/mais`
  (`aria-current` na página Mais; marcado também nas telas fora da barra).
- `src/finance/workspace/PageHeading.tsx`: a página Mais não mostra mês nem novo lançamento.
- `src/styles.css`: até 600 px o botão do menu lateral sai do topo. De 601 a 767 px
  (tablet em pé) e no PC o menu continua como antes.
- Testes: `tests/mobile_nav.py` (`mobile_nav`) e ajustes em navigation_ux, finance,
  global_rays, header, header_alignment, accessibility, settings_search e
  navigation_cards (a gaveta do menu passa a ser testada em 700 px).

## Validação

| Verificação | Dados | Esperado | Resultado | Situação |
|---|---|---|---|---|
| `tests/run.py all` | Fixtures sintéticas | Sem regressão | 117/118 após ajustes; `check_financial_authority_browser.py` falha igual na main (anotado na F6) | Aprovado |
| `check_navigation_ux.py` | Fixtures | Navegação pela barra e pela página Mais; "Mais" marcado; sem botão de menu a 390 px | ok | Aprovado |
| Prints iPhone 13 e Pixel 7 | `buildSeed` | Mais → Calendário com a barra visível | ok | Aprovado |
