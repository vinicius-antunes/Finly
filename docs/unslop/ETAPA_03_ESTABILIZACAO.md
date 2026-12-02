# Finly · Etapa 3 — Estabilização da Visão Geral

**2 de dezembro de 2026 · Branch `codex/finly-unslop-experimento`**

A suíte ampla passou de **37/45 para 45/45**. A investigação corrigiu a preparação dos cenários sintéticos, atualizou os testes conforme os controles atuais e restaurou a consulta à compra vinculada ao cofrinho. A revisão visual detectou e corrigiu o corte do percentual de comprometimento em cards com valores monetários extensos. [Etapa 1](ETAPA_01_AUDITORIA.md) · [Etapa 2](ETAPA_02_IMPLEMENTACAO.md)

## Diagnóstico das oito falhas

As falhas da tabela foram reproduzidas na base `e133b2c`, antes da alteração correspondente. Os testes mantêm as verificações de valores, registros e navegação aplicáveis a cada fluxo.

| Verificação | Classificação e causa raiz | Correção e evidência do resultado |
| --- | --- | --- |
| `check_integration.mjs` | **Dados sintéticos.** Os reembolsos de recebimento único herdavam a data e o mês do relógio ao criar cada responsável. O teste consultava novembro de 2026, mas as obrigações ficavam no mês da execução. Por isso, o resultado de novembro era 0 em vez de 3.000 centavos. | Fixei datas previstas e meses de referência no cenário. O teste confirma o mês de cada obrigação antes dos recebimentos e preserva as asserções de 3.000 centavos recebidos, 4.000 pendentes e recusa de recebimento excessivo. [Teste](../../tests/check_integration.mjs) |
| `check_integration_browser.py` | **Dados sintéticos.** O formulário mantinha os campos previstos dos responsáveis no mês atual. As obrigações existiam, mas o teste procurava seus IDs na listagem de novembro. | Informei as datas e os meses pelos controles reais. O teste voltou a registrar duas liquidações em contas distintas, conferir 3.000 centavos e completar os demais cenários de integração. [Teste](../../tests/check_integration_browser.py) |
| `check_reimbursements_browser.py` | **Defeito real da aplicação.** O cofrinho enviava qualquer compra vinculada à tela genérica de Parcelamentos. Compras à vista ficam fora dessa lista. A tela também já usava descrições de compras, e o teste aguardava um título construído com o ID antigo. | O botão do vínculo abre o lançamento à vista ou a primeira parcela no formulário existente. No card e nos detalhes do cofrinho, o teste verifica a descrição, o valor, o retorno de foco e o armazenamento idêntico após fechar. Também conferi por teclado uma compra parcelada vinculada. [Teste](../../tests/check_reimbursements_browser.py) · [Planejamentos](../../src/finance/planning/PlanningPage.tsx) |
| `check_entry_ui_browser.py` | **Dados sintéticos e asserção desatualizada.** A busca pelo nome também encontrava os dois reembolsos quando seus meses padrão coincidiam com a primeira fatura. O cartão do cenário fecha no dia 25 e vence no dia 5. A entrada de novembro, a fatura de dezembro e os acordos têm períodos próprios. | Fixei os meses dos acordos e comparei os IDs, além dos valores. O teste verifica a primeira parcela em dezembro, as outras duas em janeiro e fevereiro, e as três operações de novembro, compostas pela entrada e pelos dois reembolsos. [Teste](../../tests/check_entry_ui_browser.py) |
| `check_finance_browser.py` | **Seletor incompatível com a interface atual.** A ação **Excluir grupo** do legado está dentro do menu **Ações**, fechado por padrão. | O teste abre as ações no card correto e mantém os dois casos, cancelar preservando os sete registros e confirmar removendo apenas o grupo vinculado. [Teste](../../tests/check_finance_browser.py) |
| `check_entries_browser.py` | **Seletor incompatível.** O rótulo **Mês de referência** resolve para o botão do seletor personalizado. `input_value()` exige um campo de formulário. | A leitura ISO usa o input de mês associado ao botão. A edição continua pelo seletor visível e verifica a preservação de filtros, parcelas e metadados no mesmo fluxo. [Teste](../../tests/check_entries_browser.py) · [Helper](../../tests/month_picker_helpers.py) |
| `check_navigation_ux.py` | **Seletor incompatível e teste desatualizado.** O teste lia o botão como input. Depois disso, ainda esperava um texto antigo de contagem de vínculos que foi substituído pelos detalhes do agrupamento legado. | Validei o mês pelo input associado. O teste agora abre **Consultar registros e vínculos**, verifica os registros visíveis e confirma os três IDs do grupo no armazenamento. Mantém as verificações de voltar, avançar e preservar o mês. [Teste](../../tests/check_navigation_ux.py) |
| `check_startup.py` | **Seletor incompatível.** A seleção de janeiro de 2024 funcionava, mas a confirmação tentava ler o valor diretamente do botão. | O teste verifica o mês no input associado e segue para o cadastro, a recarga, a recuperação explícita e as condições de corrupção, armazenamento bloqueado e quota. [Teste](../../tests/check_startup.py) |

As causas de calendário estavam na preparação das fixtures. Os cenários agora distinguem mês da obrigação, previsão e data efetiva. As regras de cálculo, os contratos dos registros e os formatos de armazenamento permanecem os mesmos. [Regras de reembolso](../new-entry/PHASE_4.md) · [Regras de migração](../MIGRATION_v1_to_v2.md)

## Segunda avaliação visual

A revisão seguiu o modo de refinamento pontual do Unslop, avaliando espaçamento, hierarquia, superfícies, estados e movimento sobre a direção aprovada. O saldo projetado e a reserva ainda organizam a primeira leitura. O mês em foco permanece legível no gráfico e os nove cards usam superfícies e bordas consistentes nos três temas. Com a base da auditoria, o painel coube acima da dobra em 1440 × 900 e 1366 × 768. Em tablet e celular, os cards mantiveram a ordem de leitura e não houve rolagem horizontal. [Unslop, de Damir Sokolovsky, CC BY 4.0](../../.agents/skills/unslop/SKILL.md)

A correção visual ficou concentrada no card **Comprometimento do orçamento**. Em 768 × 1024 e 390 × 844, o percentual ficava parcialmente cortado ao lado de um valor sintético extenso. Quando falta espaço horizontal, o percentual passa para uma segunda linha alinhada à direita. O valor e o percentual calculados são idênticos aos do build anterior. O teste específico reproduziu o corte na base e passou nas quatro resoluções após a correção. [Regressão](../../tests/check_dashboard_widgets.py) · [Fixture de valores extensos](../../tests/fixtures/overview-stress.mjs)

| Evidência | Capturas |
| --- | --- |
| Percentual de 50% com valor extenso, em 390 px | [Antes](evidence/etapa-03/comprometimento-390-antes.webp) · [Depois](evidence/etapa-03/comprometimento-390-depois.webp) |
| Estado vazio, sem movimentações sintéticas cadastradas | [1440 × 900](evidence/etapa-03/vazia-1440.webp) · [390 × 844](evidence/etapa-03/vazia-390.webp) |
| Consulta ao lançamento à vista a partir do cofrinho | [Formulário aberto](evidence/etapa-03/compra-vinculada.webp) |

## Validação

- **Antes e depois.** A Etapa 2 registrou 37 aprovações em 45 scripts. Reproduzi as 8 falhas na base `e133b2c`. Após os ajustes, executei **15 scripts Node e 30 scripts Python**, incluindo Playwright, todos aprovados. TypeScript, build de produção, `npm run test:static` e a verificação de publicação também passaram. [Testes do projeto](../../tests/)
- **Matriz visual.** Verifiquei **36 cenários por versão**, com três temas, três bases sintéticas (auditoria, vazia e valores extensos) e quatro resoluções. A inspeção por limites do texto encontrou seis cortes do percentual antes e zero depois. Os textos monetários foram idênticos entre as versões nas 36 comparações. [Medições](evidence/etapa-03/medicoes.json)
- **Acessibilidade e interação.** A suíte fez 39 verificações axe-core, com zero violações nas regras executadas. Na Visão Geral, o menor contraste medido dos rótulos do gráfico foi 6:1 no Graphite Green, 7,43:1 no Escuro Padrão e 7,49:1 no Claro. Confirmei o hover da Sidebar, o drawer por toque em 768 e 390 px, Escape e foco restaurado. O Light Rays manteve o fallback estático em 390 px e com movimento reduzido. [Acessibilidade](../../tests/check_accessibility.py) · [Navegação](../../tests/check_navigation_cards.py) · [Light Rays](../../tests/check_global_rays.py)
- **Integridade financeira.** Os cenários visuais preservaram a base sintética byte a byte. A suíte manteve os testes de operações, faturas, recorrências, reembolsos, migração, backups e comprovantes. A revisão foi feita em perfis isolados do Chromium e a navegação móvel foi emulada. [Integração](../../tests/check_integration_browser.py) · [Backups](../../tests/check_backup_browser.py)

## Arquivos modificados

- A consulta à compra vinculada foi corrigida em Planejamentos e reutiliza a abertura de lançamentos no aplicativo. [PlanningPage.tsx](../../src/finance/planning/PlanningPage.tsx) · [FinanceApp.tsx](../../src/finance/FinanceApp.tsx)
- O ajuste de quebra de linha do percentual está nos estilos da Visão Geral. [styles.css](../../src/styles.css)
- Os oito testes da tabela, o helper do seletor, o teste dos widgets e a fixture de valores extensos foram atualizados ou adicionados. [Testes](../../tests/) · [Fixture](../../tests/fixtures/overview-stress.mjs)
- O README passou a apontar para o relatório e para a série de validação. [README](../../README.md)

## Parecer técnico

A Visão Geral está pronta para servir de base ao refinamento gradual de outras telas. As oito falhas reproduzidas foram resolvidas, e o único ajuste visual desta etapa tem regressão automatizada e comparação em navegador. A matriz cobre Chromium com emulação de toque. A verificação em dispositivos físicos e outros motores permanece fora da cobertura desta rodada.
