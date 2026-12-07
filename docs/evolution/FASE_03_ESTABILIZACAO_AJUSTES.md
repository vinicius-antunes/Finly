# Fase 3 · Estabilização dos ajustes adicionais

As três falhas foram reproduzidas no commit `15538a9` com dados sintéticos.

| Teste | Causa e correção |
| --- | --- |
| `check_entry_ui_management.py` | A máscara transforma os dígitos digitados em centavos. O teste preenche valores com as casas decimais correspondentes e verifica o salvamento direto de duplicação, reembolso e transferência. A conferência permanece nas edições auditadas. O cenário de concorrência usa uma edição auditada para invalidar a prévia, preservar o valor digitado e exigir nova revisão. |
| `check_planning_browser.py` | A retirada digitada como `50` representava R$ 0,50. O teste informa R$ 50,00 e conserva a asserção do saldo de 30.000 centavos. Também usa valores explícitos nas metas, aportes e simulações. |
| `check_navigation_ux.py` | A edição digitada como `55` representava R$ 0,55. O teste informa R$ 55,00 e verifica os mesmos 5.500 centavos, além de confirmar os 5.000 centavos do cadastro inicial. |

A conferência, a prevenção de duplicidade, a falha de quota, o controle concorrente e as asserções financeiras continuam cobertos. A revisão Unslop foi proporcional à alteração e conferiu a apresentação dos valores no Planejamento, inclusive na captura móvel, e os fluxos visuais existentes. As alterações ficaram nos testes e neste relatório.

Os três testes dirigidos passaram no Chromium. O teste de Gestão aguarda a persistência assíncrona do pagamento e do estorno antes de verificar o número de registros, o valor e o vínculo com o pagamento original.

A suíte crítica passou com 42 de 42 scripts em 292,5 segundos. TypeScript e build de produção passaram nas duas verificações de preparação.
