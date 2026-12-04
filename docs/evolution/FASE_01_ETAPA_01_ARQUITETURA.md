# Finly Evolution · Fase 1 · Etapa 1.1 — Arquitetura

**3 de dezembro de 2026 · Base `5dd632b0467cb49c514714e5879acb8b1b3c77e1` · Branch `codex/finly-evolution`**

A auditoria encontrou um ciclo de dependências de tipos entre o modelo financeiro e os validadores de comprovantes e vínculos de planejamento. A reorganização separa as declarações desses tipos e mantém o ponto de importação anterior para os consumidores existentes. A linha de base foi executada antes da mudança de código, em Node.js 24.22.1 e Chromium com perfis descartáveis e dados sintéticos.

## Estrutura atual

| Camada | Organização e responsabilidade |
| --- | --- |
| Entrada e composição | `App.tsx` entrega o controle a `FinanceRoot`, que carrega o estado inicial e oferece recuperação. `FinanceApp` reúne as telas, o estado React, as preferências, a gravação e a sincronização por eventos de armazenamento. Componentes de formulários e telas estão nos respectivos domínios. [Entrada](../../src/App.tsx) · [Composição](../../src/finance/FinanceApp.tsx) |
| Navegação e estado da interface | `useNavigation` mantém sete destinos, a aba de Configurações e o mês de referência no hash. A sidebar reutiliza os destinos. Filtros, formulários e preferências visuais têm estados próprios. [Navegação](../../src/finance/navigation.ts) · [Sidebar](../../src/components/navigation/FinanceSidebar.tsx) · [Temas](../../src/theme/theme.ts) |
| Domínio e contratos TypeScript | O modelo agrega o estado v2 e a compatibilidade com os registros anteriores. O ledger separa contratos, esquema estrutural, comandos, projeções, crédito, recorrências e reembolsos. Planejamentos tem regras próprias e valida vínculos de compra no nível do estado agregado. [Modelo](../../src/finance/model.ts) · [Ledger](../../src/finance/entry-system/) · [Planejamentos](../../src/finance/planning/) |
| Persistência | `storage.ts` inicializa somente uma chave ausente, valida e grava `finly-v2` comparando o JSON esperado com o armazenado. O legado `saldoclaro-v1` tem leitura defensiva. Comprovantes guardam metadados no estado e blobs por hash no IndexedDB `finly-receipts`. O diário e Web Locks coordenam a preparação dos blobs e a confirmação financeira. [Estado local](../../src/finance/storage.ts) · [Legado](../../src/lib/legacy.ts) · [Comprovantes](../../src/finance/receipts/storage.ts) |
| Backup e serviços | O JSON passa por validação e migração explícita quando aplicável. O ZIP agrega manifesto, JSON e comprovantes, com verificação dos vínculos e hashes antes da restauração. Downloads e seleção de período são reutilizados em mais de uma tela. O build é estático, com HTML legado separado. [JSON](../../src/finance/backup.ts) · [ZIP](../../src/finance/receipts/zip.ts) · [Contrato de recuperação](../new-entry/PHASE_6.md) |

## Achados e decisões

| Evidência na base | Impacto e decisão |
| --- | --- |
| `model.ts` importa os validadores de comprovantes e de vínculos de planejamento. Ambos importavam `State` do próprio modelo. | Havia um grupo circular com três módulos no grafo de tipos. Como as arestas de retorno eram `import type`, o ciclo não existia no grafo de execução. A mudança remove o acoplamento de tipos sem tocar nas validações. |
| `FinanceApp.tsx` tem 1.665 linhas e reúne navegação, impressão, formulários, modais, preferências, gravação e recuperação. | Um ponto de composição grande aumenta o impacto de mudanças locais. A extração de novos fluxos deve acompanhar necessidades comprovadas dos respectivos domínios. O componente atual foi preservado nesta etapa. |
| `model.ts` mistura dados legados, validação, migração e projeção. `navigation.ts` depende dele para `monthOK`; `periodOK` do esquema do ledger usa a mesma expressão de mês. | Existe duplicação de predicado e uma dependência ampla para uma função pequena. Convém caracterizar os dois contratos antes de unificá-los em uma tarefa delimitada. |
| `FinanceApp.tsx`, `BackupImport.tsx` e `backup.ts` têm leituras diretas da chave financeira, além de `storage.ts`. A coordenação de comprovantes usa IndexedDB e armazenamento financeiro separados. | Os pontos de leitura e gravação precisam de inventário nas próximas etapas. A leitura de recuperação pode consultar JSON inválido, enquanto a leitura normal valida o estado. Uma unificação indiscriminada pode ocultar a diferença e afetar a recuperação ou o token de concorrência. |

## Mudança e comparação

- [`state-types.ts`](../../src/finance/state-types.ts) concentra `State` e as declarações de entrada, configuração e pendências. [`model.ts`](../../src/finance/model.ts) continua exportando os mesmos tipos e funções.
- [`receipts/types.ts`](../../src/finance/receipts/types.ts) concentra os contratos de comprovantes. [`receipts/model.ts`](../../src/finance/receipts/model.ts) preserva as exportações anteriores. Os validadores de [comprovantes](../../src/finance/receipts/model.ts) e [vínculos de planejamento](../../src/finance/planning/entry-links.ts) passam a depender do contrato do estado.
- As declarações mantêm os mesmos campos, e nenhuma função financeira, validação de backup, chave, migração, dependência de produção, marca ou estilo foi alterado.

| Medida | Antes | Depois |
| --- | ---: | ---: |
| Arquivos TS/TSX analisados em `src/` | 85 | 87 |
| Arestas estáticas locais com tipos | 288 | 292 |
| Grupos fortemente conexos com tipos | 1 | 0 |
| Arestas estáticas locais de execução | 251 | 251 |
| Grupos fortemente conexos de execução | 0 | 0 |

O levantamento usou a AST do TypeScript para encontrar imports e reexports estáticos em `src/`, resolver caminhos relativos e o alias `@/`, deduplicar arestas e agrupar módulos mutuamente alcançáveis. A segunda leitura excluiu declarações explicitamente de tipo. As métricas não incluem imports dinâmicos, CSS, bibliotecas externas ou o HTML legado.

## Como encaixar novos módulos

1. **Interface.** Manter telas, formulários e estado efêmero junto ao domínio. Usar o catálogo da navegação para novos destinos e o ponto de composição para ligar telas ao estado e aos comandos.
2. **Regras financeiras.** Centralizar invariantes de dinheiro, datas, projeções e vínculos nos módulos que hoje os calculam. Calendário, notificações e dashboard devem consumir resultados de leitura comuns, sem duplicar cálculos ou registrar movimentações.
3. **Estado.** Referenciar contratos de tipo independentes. O ponto de composição coordena comandos com o estado vigente e a revisão esperada. Mudanças no formato persistido precisam de decisão e testes específicos.
4. **Persistência e serviços compartilhados.** Reutilizar a validação e gravação de `finly-v2` e o protocolo de comprovantes. Extrair serviços pequenos quando houver consumidores concretos e sem misturar leitura validada, leitura bruta para recuperação e exportação.
5. **Integrações externas.** Tratar leituras de arquivos e dados econômicos como entradas externas. Validar, normalizar e expor a origem antes de chamar comandos financeiros. Importação deve passar por prévia e confirmação, e integrações futuras devem preservar o funcionamento local. O roadmap registra a sequência. [Roadmap](ROADMAP.md)

## Validação

| Verificação | Linha de base | Resultado final |
| --- | --- | --- |
| `npm run check`, `npm run build`, `npm run test:static` | Passou | Passou |
| `node tests/check_integration.mjs` e `python3 tests/check_integration_browser.py` | Passou | Passou |
| `python3 tests/check_accessibility.py` | 39 auditorias, zero violações | 39 auditorias, zero violações |
| `python3 tests/check_navigation_cards.py` | Passou | Passou nas sete rotas e nos três temas, com teclado, hover, toque emulado e zero gravações financeiras após a preparação |
| `python3 tests/check_agent_setup.py` e `python3 tests/check_public_release.py` | Passou | Passou |
| `node tests/check_finance.mjs`, `node tests/check_entry_finance.mjs` e `node tests/check_backup.mjs` | Passou | Passou |
| `node tests/check_planning.mjs` e `node tests/check_receipts.mjs` | Suítes dirigidas executadas na validação final | Passou, incluindo vínculos, legados, IndexedDB, concorrência e restauração ZIP |

O build transformou 3.070 módulos antes e depois. A saída teve 21 arquivos; o JS principal ficou em 437,16 kB (140,61 kB gzip) e o CSS principal em 131,40 kB (24,34 kB gzip), conforme Vite. Os arquivos de saída coincidiram byte a byte, exceto `build-info.json`, que registra a branch. As declarações de tipo extraídas também foram comparadas textualmente com a base. Na comparação de 24 capturas produzidas pelo teste existente, 22 foram idênticas. Nas outras duas, ambas de formulário a 1440 px, houve 100 e 14 pixels distintos de 1.296.000 por imagem. O build visual é idêntico e as verificações de layout passaram.

## Limites e recomendações para a Etapa 1.2

A revisão não é uma auditoria de segurança. A matriz de navegador foi executada em Chromium com toque emulado. O snapshot atual tem salvaguardas para falhas e gravação concorrente; o protocolo entre IndexedDB e a serialização financeira continua sujeito aos limites descritos na documentação de comprovantes.

A próxima etapa deve inventariar os pontos de leitura, gravação, exportação e recuperação, com atenção aos dados brutos usados para detectar mudanças entre abas e aos limites de arquivos importados. Convém validar casos de falha de quota, arquivo inválido e restauração interrompida com dados sintéticos antes de alterar os serviços. A documentação histórica de migração descreve intenções futuras à época e deve ser consultada junto com os contratos vigentes do React. [Privacidade](../SECURITY_PRIVACY.md) · [Migração histórica](../MIGRATION_v1_to_v2.md) · [Validação do motor vigente](../new-entry/PHASE_7.md)
