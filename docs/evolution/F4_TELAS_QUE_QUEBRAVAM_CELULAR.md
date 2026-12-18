# F4: telas que quebravam no celular (18/12)

Quarta etapa do facelift do celular ([F1](F1_CABECALHO_COMPACTO_CELULAR.md), [F2](F2_CARDS_COMPACTOS_CELULAR.md), [F3](F3_ABAS_E_BOTOES_CELULAR.md)). Junta as correções M1 a M4 da auditoria do celular.

## O que mudou

- **Novo cartão (tela Cartões):** botão "Novo cartão" ao lado de "Editar cartão" (em qualquer tamanho de tela). Abre Configurações > Financeiro com "Gerenciar cartões" aberto e o campo "Nome do cartão" em foco (`?cartao=novo`, `NEW_CARD` em `navigation.ts`). O "Cadastrar cartão" da base sem cartão usa o mesmo caminho.
- **"Cartões do novo motor" saiu de Configurações:** o quadro só repetia nome, fechamento, vencimento e regra do fechamento, que já aparecem em cada cartão de "Gerenciar cartões" (com limite e melhor dia de compra). Com isso as abas sobem para perto do topo. `CreditActivity.tsx` era usado só ali e foi removido.
- **Reembolsos (tabela antiga):** até 600 px, cada linha vira um card como em Lançamentos: descrição, mês e pessoa no topo, tipo e valor na mesma linha, situação e os botões Editar, Cancelar/regularizar e Gerenciar recebimentos à vista (antes ficavam cortados à direita). Mesma tabela no PC.
- **Calendário:** opção "Só dias com eventos" (o dia escolhido e hoje sempre aparecem). No celular começa ligada; no PC, desligada. Dias em 3 colunas mais baixas no celular. Corrigido "1 eventos" para "1 evento".

Altura a 390 px: Reembolsos 2.281 → 1.664 px; Calendário 2.093 → 1.007 px; Configurações perde o quadro inteiro de cartões.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_cards_screen_browser.py` (ampliado) | Fixture de cartões | "Novo cartão" abre Gerenciar cartões com o nome em foco e `cartao=novo`; base sem cartão idem | Conforme esperado | Aprovado |
| `check_credit_browser.py` (ajustado) | `synthetic-credit.json` | Cartões listados em Gerenciar cartões; quadro antigo ausente | Conforme esperado | Aprovado |
| `check_calendar_browser.py` (ampliado) | Fixture do calendário, 3 temas, 390/768/1440 px | Opção ligada no celular e desligada no PC; desligada mostra os 7 dias da semana; axe sem falhas | Conforme esperado | Aprovado |
| `check_reimbursements_browser.py`, `check_accessibility.py`, `check_privacy_browser.py`, `check_typography.py`, `check_catalog_settings_browser.py`, `check_settings_search_browser.py`, `check_navigation_ux.py`, `check_pwa_mobile_browser.py`, `check_header_alignment.py`, `check_empty_activation_browser.py`, `check_integration_browser.py` | Fixtures existentes | Sem regressão | Conforme esperado | Aprovado |
| Conferência visual | `buildSeed`, 390 px, Dark Aurora e Claro | Sem rolagem lateral, ações visíveis | Conforme esperado | Aprovado |
| `tsc -b`, `vite build`, `tests/run.py critical` | Fixtures existentes | Sem regressão | 89/89 | Aprovado |
