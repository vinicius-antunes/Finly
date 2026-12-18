# F5: sem zoom no celular (18/12)

Quinta etapa do facelift do celular ([F1](F1_CABECALHO_COMPACTO_CELULAR.md) a [F4](F4_TELAS_QUE_QUEBRAVAM_CELULAR.md)). Pedido do Vinicius: travar o zoom para o Finly instalado parecer um app.

## O que mudou

- **Duplo toque:** `html { touch-action: manipulation }` (em qualquer modo). O toque continua rápido e não amplia mais.
- **Zoom ao tocar num campo (iPhone):** com tela de toque (`pointer: coarse`), campos, listas e áreas de texto ficam com 16 px, o mínimo para o iOS não ampliar ao focar. No PC, nada muda.
- **Pinça, só no app instalado** (`display-mode: standalone` ou `navigator.standalone`): a viewport ganha `maximum-scale=1, user-scalable=no` (vale no Android) e os eventos `gesturestart/gesturechange/gestureend` são cancelados (o Safari do iOS ignora `user-scalable=no`). Código em `src/pwa/no-zoom.ts`, chamado em `main.tsx`.

## Decisão de acessibilidade

Travar a pinça em qualquer modo reprova a regra `meta-viewport` do axe (WCAG 1.4.4, redimensionar texto). Por isso a trava fica só no app instalado, que é onde o Vinicius pediu a sensação de app. No navegador comum o zoom continua disponível, e no app instalado o tamanho de texto do sistema continua valendo.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_pwa_mobile_browser.py` (ampliado) | `syntheticLedgerState`, iPhone 13 e Pixel 7 emulados | Navegador comum: viewport sem trava e pinça livre; `touch-action: manipulation`; busca e todos os campos do Novo lançamento com ≥ 16 px. App instalado (simulado com `navigator.standalone`): viewport travada e `gesturestart` cancelado | Conforme esperado | Aprovado |
| `check_accessibility.py` | Fixtures existentes, 7 larguras | axe WCAG 2.2 AA sem violações (inclusive `meta-viewport`) | Conforme esperado | Aprovado |
| `check_entries_refinement.py`, `check_pwa_install_browser.py`, `check_pwa_update_browser.py`, `check_pwa_offline_browser.py`, `check_security_browser.py` | Fixtures existentes | Sem regressão | Conforme esperado | Aprovado |
| Conferência visual | `buildSeed`, iPhone 13 emulado | Lançamentos, Novo lançamento e Configurações legíveis com campos de 16 px, sem rolagem lateral | Conforme esperado | Aprovado |
| `tsc -b`, `vite build`, `tests/run.py critical` | Fixtures existentes | Sem regressão | 89/89 | Aprovado |

Validação manual pendente no iPhone real com o app instalado (pinça, duplo toque e foco em campo).
