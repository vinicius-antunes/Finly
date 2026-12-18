# F3: abas, chips e botões no celular (18/12)

Terceira etapa do facelift do celular, depois da [F1](F1_CABECALHO_COMPACTO_CELULAR.md) e da [F2](F2_CARDS_COMPACTOS_CELULAR.md). Só até 600 px; o PC, as cores e os 3 temas não mudam.

## O que mudou

- **Abas de Configurações:** de uma grade de 2 colunas (4 linhas de botões) para uma linha só, com rolagem para o lado (sem barra visível), 36 px de altura. A aba ativa fica sempre à vista: ao abrir por endereço (por exemplo, Sobre) a linha rola até ela, sem rolar a página (`SettingsPage.tsx`). Teclado (setas, Home, End) segue igual.
- **Chips de filtro de Lançamentos:** 44 → 34 px. Abas Parcelamentos/Recorrências: 36 px.
- **Botões de ação** (Filtros avançados, Exportar CSV, Detalhar totais, ações de cada lançamento, menu ⋯, ações das parcelas): mínimo de 44 → 40 px, inclusive no toque. Botões dos indicadores da Visão geral: 36 px.

Decisão aprovada pelo Vinicius no plano do facelift: alvo de toque mínimo de 40 px para botões (36 px para abas e chips). O teste `check_entries_refinement.py` passou a exigir 40 px em vez de 44 px no celular.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| Conferência visual | `buildSeed`, 390 px, Dark Aurora; Configurações (Financeiro e Sobre), Lançamentos, Parcelas | Abas numa linha, aba ativa visível, sem rolagem lateral da página | Conforme esperado | Aprovado |
| `check_entries_refinement.py` (ajustado para 40 px) | Fixture existente, 12 combinações de tema/tela | Alvos de toque ≥ 40 px, auditorias axe sem falha | Conforme esperado | Aprovado |
| `check_catalog_settings_browser.py`, `check_settings_search_browser.py`, `check_navigation_ux.py`, `check_pwa_mobile_browser.py`, `check_entries_browser.py`, `check_header_alignment.py` | Fixtures existentes | Abas, busca e teclado sem regressão | Conforme esperado | Aprovado |
| `tsc -b`, `vite build`, `tests/run.py critical` | Fixtures existentes | Sem regressão | 89/89 | Aprovado |
