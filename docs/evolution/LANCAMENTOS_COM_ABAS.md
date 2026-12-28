# Lançamentos com abas (28/12/2026)

Pedido do Vinicius: tirar "Parcelas e recorrências" e "Reembolsos" do menu e juntar tudo em Lançamentos.

- Lançamentos tem quatro abas: **Geral** (a tela de antes), **Parcelas**, **Recorrências** e **Reembolsos** (`EntryTabs.tsx`, lista em `entryTabs`, `navigation.ts`).
- Cada aba tem endereço próprio. `#/parcelas` e `#/reembolsos` continuam abrindo no lugar certo; `#/recorrencias` é novo.
- O menu do PC e a página "Mais" do celular não listam mais essas telas. Com qualquer aba aberta, "Lançamentos" fica marcado no menu e na barra de baixo.
- As abas internas Parcelamentos/Recorrências saíram, para não haver aba dentro de aba. "Importar" aparece nas quatro abas.
- Reembolsos: "Gerenciar recebimentos" não fica mais sozinho em uma linha no PC; no celular vem primeiro, em largura total.
- Filtros, ações, cálculos e dados gravados não mudaram.
- Testes: `tests/entry_views.py` troca de aba nos testes de navegador.
