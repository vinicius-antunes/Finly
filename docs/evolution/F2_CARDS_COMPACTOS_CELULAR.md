# F2: cards e espaçamentos compactos no celular (18/12)

Segunda etapa do facelift do celular, depois da [F1](F1_CABECALHO_COMPACTO_CELULAR.md). Só até 600 px, em `src/styles.css`; o PC, as cores e os 3 temas não mudam.

## O que mudou

- Painéis (`category-panel`, `refund-panel`, zona de perigo do Backup): padding de 22-26 para 14 px, raio 16 px, 12 px entre painéis; títulos dos painéis em 16 px.
- Porquinho, contratos de Parcelas e metas de Planejamentos: padding de 16 para 12 px.
- Visão geral: cards com 14 px de padding, 10 px entre eles, Saldo projetado de 32 para 26 px, Reserva protegida de 28 para 24 px, indicadores em 19 px e sempre 2 por linha (antes, 1 por linha abaixo de 420 px).
- Cartões: dados do cartão em 3 colunas (5 itens em 2 linhas em vez de 3).
- Cards de Lançamentos com 10-12 px de padding.

Altura total das telas a 390 px (antes → depois, já com a F1): Visão geral 1.838 → 1.742, Lançamentos 3.514 → 3.414, Cartões 1.332 → 1.208, Parcelas 4.685 → 4.589, Reembolsos 2.347 → 2.281, Configurações 2.449 → 2.282 px.

Fica para a revisão por aba: o texto explicativo longo de Parcelas e os dados repetidos do cartão (fechamento e limite já aparecem no próprio cartão).

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| Conferência visual e altura das telas | `buildSeed`, 390 px, Dark Aurora, 10 telas | Telas mais curtas, sem rolagem lateral, textos legíveis | Conforme esperado | Aprovado |
| `check_header_alignment.py`, `check_home.py`, `check_pwa_mobile_browser.py`, `check_navigation_ux.py`, `check_cards_screen_browser.py`, `check_entries_refinement.py`, `check_catalog_settings_browser.py` | Fixtures existentes, 3 temas, 360 a 1920 px | Sem estouro nem regressão | Conforme esperado | Aprovado |
| `tsc -b`, `vite build`, `tests/run.py critical` | Fixtures existentes | Sem regressão | 89/89 | Aprovado |
