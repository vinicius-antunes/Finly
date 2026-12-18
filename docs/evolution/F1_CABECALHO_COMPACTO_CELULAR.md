# F1: cabeçalho compacto no celular (18/12)

Primeira etapa do facelift do celular (plano F1 a F8, aprovado aos poucos pelo Vinicius). Objetivo: liberar espaço no topo de todas as telas sem mudar o PC, as cores ou os temas.

## O que mudou (só até 600 px, em `src/styles.css`)

- Barra do topo mais baixa (sem altura mínima de 83 px, margem de 32 para 12 px).
- Some o "SEU ESPAÇO FINANCEIRO · LOCAL" e o subtítulo da tela; título de 30-34 para 24 px.
- O rótulo "Mês de referência" fica só para leitor de tela (o seletor já mostra o mês e continua com o mesmo nome acessível).
- Mês e "Novo lançamento" na mesma linha, com 40 px de altura.
- Lançamentos: mês e Importar na primeira linha, Novo lançamento inteiro embaixo.
- Até 400 px: sem o ícone do calendário no seletor, texto 13 px, e na Visão geral o Novo lançamento desce para a linha de baixo (mês e Personalizar dashboard em cima).
- Porquinho e Investimentos (sem Novo lançamento) ficam só com o mês.

Ganho medido a 390 px: o conteúdo começa cerca de 120 a 150 px mais acima, conforme a tela.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| Conferência visual | `buildSeed`, 390 e 360 px, Dark Aurora, Claro e Escuro Padrão, 6 telas | Sem rolagem lateral, mês legível sem cortar o ano, botões alinhados | Conforme esperado | Aprovado |
| `check_header_alignment.py` | Fixture existente, 3 temas, 7 telas, 7 larguras | Mês e botão com mesma altura, sem estouro, mês e formulário abrem | Conforme esperado | Aprovado |
| `check_header.py`, `check_month_picker.py`, `check_home.py`, `check_pwa_mobile_browser.py`, `check_navigation_ux.py`, `check_startup.py`, `check_entries_refinement.py` | Fixtures existentes | Sem regressão | Conforme esperado | Aprovado |
| `tsc -b`, `vite build`, `tests/run.py critical` | Fixtures existentes | Sem regressão | 89/89 | Aprovado |
