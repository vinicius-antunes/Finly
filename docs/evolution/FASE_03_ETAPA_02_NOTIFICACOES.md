# Finly Evolution · Fase 3 · Etapa 3.2

## Central e preferências

O sino existente abre a Central no cabeçalho. A lista separa avisos ativos do histórico, reúne lembretes da mesma origem, diferencia atrasos e oferece filtros de leitura e categoria. Ações permitem marcar cada aviso ou todos como lidos e abrir o registro de origem. Cartões retornam ao cadastro exato, operações abrem o formulário e faturas, metas, backup e resumo abrem a respectiva tela.

O primeiro acesso exibe seis grupos de preferências. Os 12 tipos começam ligados. Backup e resumo permanecem ligados por padrão e ficam disponíveis para edição em Configurações. A subaba Notificações permite alterar a ativação global, os tipos, as antecedências, os percentuais de crédito e a frequência de backup. A restauração dos padrões pede confirmação e preserva o histórico. A busca das Configurações leva aos controles.

## Geração e dados locais

- `notifications/rules.ts` usa os eventos do Calendário, os saldos de fatura, as metas e os indicadores mensais existentes. Pagamentos encerram avisos ativos e estornos podem reativá-los. Parcelas de cartão ficam representadas na fatura. Cartões arquivados e operações canceladas ficam fora da geração ativa.
- O limite estima o saldo das faturas registradas em relação ao limite cadastrado. Aportes previstos continuam sendo previsões. Avisos mensais de aporte e de uso do limite exibem o mês de referência.
- A geração usa a última antecedência aplicável, com até 12 avisos atrasados e 100 avisos ativos por atualização. O resumo é gerado no primeiro dia após um mês com lançamentos. O lembrete de backup usa o último registro de exportação ou a data de início da Central.
- `notifications/storage.ts` mantém preferências, conclusão da apresentação e até 150 registros no `finly-notifications-v1`. Identificadores de origem, data e marco preservam leitura e agrupamento. Valores e descrições são obtidos da origem ativa e ficam fora do histórico persistido. A Central não reescreve os registros financeiros nem muda os formatos de backup.
- A Central atualiza ao carregar, ao retornar à aba, ao mudar a data ou os registros e ao registrar exportações. A preferência visual global oculta valores e descrições específicas no painel.

## Revisão Unslop

Foram inspecionados o onboarding, a Central e as preferências nos temas Graphite Green, Escuro Padrão e Claro, em desktop, tablet e celular. A revisão retirou o botão genérico de cancelamento da apresentação, que competia com a ação principal, e trocou prioridade genérica por texto explícito em avisos atrasados. O campo de percentuais recebeu rótulo visível. Os controles e tokens existentes preservam a hierarquia do cabeçalho e das subabas.

Capturas com dados sintéticos. [Onboarding em desktop](notificacoes-evidencias/onboarding-desktop.png) · [Central em tablet](notificacoes-evidencias/central-tablet.png) · [Preferências em celular](notificacoes-evidencias/preferencias-celular.png)

## Escopo e limitações

Os avisos funcionam enquanto o Finly está aberto. Compromissos sem data financeira utilizável são omitidos. O histórico é local a este perfil e separado dos backups financeiros. Faturas e planejamentos abrem na página de origem, com o mês pertinente quando disponível. O lembrete da Central pode ser configurado independentemente do aviso exibido na página de Backup.

## Validação

- `npm run test:quick` aprovou 27/27 scripts. `npm run test:critical` aprovou 44/44 em 228,3 segundos, com TypeScript e build. A marcação individual dentro de grupos passou no teste dirigido após o ajuste final, com novo TypeScript e build de produção.
- Os testes em `tests/check_notifications.mjs` cobrem os 12 tipos, configurações inválidas, agrupamento, pagamentos e estornos. `tests/check_notifications_browser.py` cobre onboarding, recarga, preferências, painel, filtros, leitura individual e em grupo, origem, busca, modo privacidade, responsividade e axe. Os cenários de navegação confirmam a preservação de `finly-v2`.
- O teste do cabeçalho e as verificações estáticas também passaram. Os testes de outras áreas iniciam com a apresentação concluída para exercitar seus fluxos originais.
- O Vite concluiu o build com aviso de tamanho do chunk principal, de aproximadamente 511 kB minificados.
