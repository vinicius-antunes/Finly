# Finly · Etapa 7 — Validação final do experimento Unslop

**2 de dezembro de 2026 · Branch `codex/finly-unslop-experimento` · Base `b456800`**

## As sete etapas

| Etapa | Resultado |
| --- | --- |
| 1 | Auditoria da hierarquia, densidade, navegação e acessibilidade da Visão Geral. [Relatório](ETAPA_01_AUDITORIA.md) |
| 2 | Visão Geral compacta, gráfico de seis competências, cabeçalho e seletor de mês refinados. [Relatório](ETAPA_02_IMPLEMENTACAO.md) |
| 3 | Correção do vínculo entre cofrinho e compra, quebra de valores extensos e estabilização das regressões de calendário e seletores. [Relatório](ETAPA_03_ESTABILIZACAO.md) |
| 4 | Busca, filtros, totais, estados vazios e formulários de Lançamentos refinados, com regressão da paginação e do CSV. [Relatório](ETAPA_04_LANCAMENTOS.md) |
| 5 | Hierarquia das metas, atalhos com controle de foco e tabelas navegáveis em Planejamentos. [Relatório](ETAPA_05_PLANEJAMENTOS.md) |
| 6 | Faturas, cadastros, Configurações, Parcelas, Recorrências e Reembolsos alinhados em hierarquia de valores e comportamento em telas estreitas. [Relatório](ETAPA_06_TELAS_RESTANTES.md) |
| 7 | Revisão final da versão aprovada manualmente, otimização pontual da listagem e remoção de um componente órfão. |

## Revisão e ajustes finais

- A revisão de consistência reaproveitou as matrizes e evidências anteriores. Visão Geral, Lançamentos, Planejamentos e as telas restantes compartilham tipografia, tokens de tema, separadores e uma hierarquia de valores compatível com cada fluxo. A etapa preserva Graphite Green, Escuro Padrão, Claro, Light Rays e Sidebar por hover. [Matriz de Lançamentos](evidence/etapa-04/medicoes.json) · [Matriz de Planejamentos](evidence/etapa-05/validacao.json) · [Matriz das telas restantes](evidence/etapa-06/validacao.json)
- Em **Todos os meses**, Lançamentos conta os registros por competência em uma única passagem pelos resultados filtrados. Antes, cada grupo exibido percorria todo o conjunto e alocava uma lista só para obter sua contagem. A regressão compara a contagem exibida com o CSV do mês em um cenário que ocupa mais de uma página. [Componente](../../src/finance/EntriesWorkspace.tsx) · [Regressão](../../tests/check_entries_refinement.py)
- Removido `src/components/magicui/magic-card.tsx`, sem consumidores no aplicativo ou nos testes. A Visão Geral usa a implementação de `src/components/visual/MagicCard.tsx`. A remoção reduz código mantido em duplicidade. [Componente em uso](../../src/components/visual/MagicCard.tsx)
- A revisão de renderização confirmou a paginação de 50 registros e o carregamento sob demanda do gráfico e do Light Rays. O efeito usa DPR máximo de 1, pausa quando a página fica oculta e usa fundo estático em telas pequenas, com movimento reduzido ou economia de dados. O build mediu 140,60 kB gzip no módulo principal, 69,20 kB no runtime React, 110,69 kB no módulo de gráficos e 5,50 kB no módulo de Light Rays. [Light Rays](../../src/components/visual/LightRays.tsx) · [Fallback](../../src/components/visual/RaysBackdrop.tsx)

## Validação final

| Verificação | Resultado |
| --- | --- |
| Suíte completa — `tests/check_*.mjs` e `tests/check_*.py` | **46/46 aprovados** em uma rodada final, com 15 scripts Node e 31 Python. |
| TypeScript — `npm run check` | Aprovada. |
| Produção — `npm run build` | Aprovada. `dist/` contém a aplicação, os assets, o fallback legado e a identificação de branch e commit. |
| Verificação estática — `npm run test:static` e `node --check` no JS legado | Aprovada. |
| Verificação de publicação — `python3 tests/check_public_release.py` | Aprovada. Confirma a sintaxe, a instalação vazia e a chave legada. Os arquivos legados em `dist/legacy/` coincidiram byte a byte com a origem. |
| Identidade da versão de referência | O `build-info.json` no Cloudflare Pages confirmou `b456800` na branch experimental. [Publicação da Etapa 6](https://50610ca3.finly-unslop.pages.dev/build-info.json) |

Os scripts foram executados com Node.js 24 e Chromium 156. A validação dirigida de Lançamentos passou antes da suíte completa. A auditoria geral registrou zero violações nas 39 execuções de axe-core, e a regressão de Lançamentos registrou zero nas 24 verificações de lista e formulários. [Acessibilidade](../../tests/check_accessibility.py) · [Lançamentos](../../tests/check_entries_refinement.py)

## Limites e parecer técnico

- A cobertura de interação e acessibilidade usa Chromium, com toque emulado. O aceite manual foi informado pelo usuário para a versão da Etapa 6. As matrizes anteriores servem de evidência visual, e esta etapa usou somente as capturas produzidas pelos scripts existentes. A inspeção do desempenho foi pontual e o custo de GPU em dispositivos físicos permanece sem medição.
- A revisão abrange os cenários automatizados de cálculo em centavos, recarga e recuperação de dados, migração, restauração JSON e ZIP, integridade de comprovantes e exportação CSV. O diff desta etapa deixa intactos o motor financeiro, as chaves e os formatos de armazenamento.

**Parecer.** A versão experimental está pronta para revisão de uma futura integração à `main`. A suíte final passou integralmente e os ajustes desta etapa preservam o comportamento da interface aprovada. O experimento termina com a entrega na branch experimental e a integração depende da revisão do pull request.
