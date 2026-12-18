# F6: barra de abas embaixo no celular (18/12)

Sexta etapa do facelift do celular ([F1](F1_CABECALHO_COMPACTO_CELULAR.md) a [F5](F5_SEM_ZOOM_CELULAR.md)). Abas escolhidas pelo Vinicius: Início, Lançamentos, "+", Cartões e Mais.

## O que mudou (só até 600 px)

- **Barra fixa embaixo** (`src/components/navigation/MobileTabBar.tsx`): flutuante, cantos arredondados, cor de card do tema. Início, Lançamentos e Cartões são links (`aria-current="page"` na tela atual); "+" abre o Novo lançamento do tipo da tela (Reembolso em Reembolsos, Cartão em Cartões, Despesa nas outras); "Mais" abre o menu lateral com todas as telas e fica marcado quando a tela atual não está na barra. Só é montada quando o menu lateral está no modo celular.
- **Novo lançamento do topo** some até 600 px (o "+" assume). Importar e Personalizar dashboard continuam no topo.
- **Espaço reservado** (`--tabbar-space: 92px`): o conteúdo ganha folga embaixo; avisos (Sonner e "Nova versão disponível") e o botão do rascunho minimizado sobem para ficar acima da barra.
- O vidro (Liquid Glass) fica para a F7; o visual do Android para a F8.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_header_alignment.py` (ajustado) | Fixture existente, 3 temas, 7 telas, 7 larguras | Até 600 px o Novo lançamento é o "+" da barra, dentro da tela e embaixo; acima disso, alinhado ao mês como antes | Conforme esperado | Aprovado |
| `check_navigation_ux.py`, `check_pwa_mobile_browser.py`, `check_entries_refinement.py`, `check_home.py`, `check_cards_screen_browser.py`, `check_ux_feedback_browser.py`, `check_ux_first_use_browser.py`, `check_accessibility.py`, `check_navigation_cards.py`, `check_startup.py`, `check_header.py` | Fixtures existentes | Navegação, avisos e acessibilidade sem regressão | Conforme esperado | Aprovado |
| Conferência visual | `buildSeed`, 390 px, Dark Aurora, Claro e Escuro Padrão | Barra legível nos 3 temas, Mais abre o menu, Cartões navega, "+" abre Novo lançamento de cartão | Conforme esperado | Aprovado |
| `tsc -b`, `vite build`, `tests/run.py all` | Fixtures existentes | Sem regressão | 117/118; check_financial_authority_browser.py falha igual na main (ordem de chaves no backup), sem relação com a barra | Aprovado |
