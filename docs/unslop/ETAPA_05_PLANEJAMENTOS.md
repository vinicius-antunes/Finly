# Finly · Etapa 5 — Refinamento de Planejamentos

**2 de dezembro de 2026 · Branch `codex/finly-unslop-experimento` · Base `94a0dd7`**

## Auditoria e ajustes

| Achado | Ajuste |
| --- | --- |
| **Simular compra** abria o detalhe sem posicionar o usuário na simulação. O plano mensal aparecia como um parágrafo entre as ações do objetivo e o formulário do cofrinho. | A lista **Metas** abre o cofrinho ou a simulação. No detalhe, os atalhos **Cofrinho**, **Plano mensal** e **Simulações** levam o foco ao título correspondente. Voltar à lista devolve o foco ao título **Metas**. |
| O brilho dos cartões competia com os valores. Situação, prazo e previsão apareciam em linhas muito parecidas. | O resumo usa uma superfície contínua. Cada meta destaca o valor reservado e o progresso, agrupa prazo e aporte mensal, e distingue a previsão da data desejada. Os valores extensos podem quebrar entre grupos de dígitos. |
| A composição da disponibilidade ocupava espaço na abertura móvel. Uma lista sem resultados e um cofrinho sem movimentações ficavam visualmente vazios. | A disponibilidade estimada mantém o valor visível e deixa a composição em um detalhe expansível. A interface distingue a primeira meta, o filtro sem resultados e o histórico vazio. |
| Os botões dos formulários ocupavam células independentes e as tabelas largas eram difíceis de percorrer por teclado. | Os formulários agrupam as ações, o seletor personalizado permanece disponível e as tabelas de histórico e simulação recebem regiões rotuladas e foco para rolagem local. |

O Finly ajuda a separar dinheiro para compras futuras. A direção para Planejamentos foi calma e precisa, com superfícies grafite, separadores finos e os mesmos tokens de tema e tipografia das outras telas. O destaque fica no saldo reservado e no progresso, com o compromisso mensal e o prazo logo abaixo. [Unslop, de Damir Sokolovsky, CC BY 4.0](../../.agents/skills/unslop/SKILL.md) · [Estabilização da Etapa 3](ETAPA_03_ESTABILIZACAO.md) · [Lançamentos na Etapa 4](ETAPA_04_LANCAMENTOS.md)

## Evidências comparativas

As capturas usam builds de produção, o tema Graphite Green, novembro de 2026 e a mesma base sintética com preferência de movimento reduzido. A base inclui uma meta ativa com título e valores extensos, além de uma compra vinculada no histórico. [Fixture de origem](../../tests/fixtures/reimbursement-ledger.mjs)

| Tela | Antes | Depois |
| --- | --- | --- |
| Metas · 1440 × 900 | [Captura](evidence/etapa-05/metas-1440-antes.webp) | [Captura](evidence/etapa-05/metas-1440-depois.webp) |
| Metas · 390 × 844 | [Captura](evidence/etapa-05/metas-390-antes.webp) | [Captura](evidence/etapa-05/metas-390-depois.webp) |
| Simulação · 390 × 844 | [Captura](evidence/etapa-05/simulacao-390-antes.webp) | [Captura](evidence/etapa-05/simulacao-390-depois.webp) |

## Arquivos

- Hierarquia das metas, atalhos, foco, plano mensal, estados vazios e estilos locais. [PlanningPage.tsx](../../src/finance/planning/PlanningPage.tsx) · [planning.css](../../src/finance/planning/planning.css)
- Formulários, ações, histórico e tabelas navegáveis. [GoalForm.tsx](../../src/finance/planning/GoalForm.tsx) · [Movements.tsx](../../src/finance/planning/Movements.tsx) · [Simulator.tsx](../../src/finance/planning/Simulator.tsx)
- Remoção das regras anteriores de Planejamentos e atualização do índice. [styles.css](../../src/styles.css) · [typography.css](../../src/theme/typography.css) · [README](../../README.md)
- Regressão de foco, edição, cancelamento, arquivamento e estados vazios. [check_planning_browser.py](../../tests/check_planning_browser.py)

## Validação e limites

- O fluxo funcional cobre criação, edição, descarte, contribuição mensal e seu bloqueio de duplicidade, retirada e estorno, adiamento, simulação à vista e com juros, compra autorizada e persistência após recarregar e restaurar backup. A regressão da Etapa 3 confere a abertura da compra vinculada e o retorno do foco. [Regras de planejamento](../../tests/check_planning.mjs) · [Regressão de vínculos](../../tests/check_reimbursements_browser.py)
- Para retirar uma meta da lista de ativos, a interface oferece **Cancelado** e **Arquivado**, ações existentes que preservam saldos, vínculos e histórico. A verificação compara a base sintética completa, admitindo a situação selecionada e o incremento normal da revisão.
- A navegação móvel foi emulada no Chromium. As tabelas largas mantêm rolagem interna quando a largura disponível é menor que a necessária para comparar as colunas.
- Graphite Green, Escuro Padrão e Claro passaram nas quatro resoluções solicitadas, de 1440 × 900 a 390 × 844. A lista e o detalhe ficaram dentro da largura em todas as 12 combinações. As 24 auditorias axe-core específicas registraram zero violações nas regras executadas. Os atalhos passaram por teclado no desktop e por toque emulado no tablet e no celular. A navegação preservou a base sintética byte a byte. [Matriz de validação](evidence/etapa-05/validacao.json)
- `npm run check`, `npm run build` e `npm run test:static` passaram.
- A suíte completa terminou com **46/46 scripts aprovados após reexecução**. Os 15 scripts Node e 30 dos 31 Python passaram na primeira execução. `check_entries_browser.py` atingiu o limite de espera ao abrir um menu de Lançamentos na primeira rodada e passou na reexecução, com o mesmo build e as mesmas asserções. A auditoria geral registrou zero violações em 39 execuções axe-core.
