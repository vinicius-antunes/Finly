# Finly Evolution · 4.1C.2C · Integração ao IndexedDB

## Ativação e transição

A autoridade integrada requer `FINLY_EXPERIMENT_INDEXEDDB=1`, modo `experimental` e a origem exata `http://127.0.0.1:4174` ou `http://localhost:4174`. O build do Cloudflare e a edição estável continuam no protocolo disponível antes desta etapa. Consulte o [procedimento de laboratório](SEED_DATA_TEMPORARIO.md#ensaio-local-com-indexeddb).

Uma base experimental v2 existente sem autoridade passa pela prévia da 4.1C.2B. O fluxo mostra contagens, oferece JSON ou ZIP conforme os comprovantes, verifica uma cópia JSON, ZIP ou `.finly` equivalente e exige confirmação explícita antes de adotar. A evidência registra o commit obtido do build, o hash da origem e o hash do backup. A operação pode ser consultada pelo mesmo identificador após uma interrupção. Bancos indisponíveis, origens inválidas e divergências interrompem a entrada e mantêm a opção de exportar a origem existente.

A orientação para fechar outras abas depende da ação do usuário. Um executável antigo continua capaz de gravar no LocalStorage. O laboratório verifica o conteúdo original na adoção, na abertura e ao acessar a autoridade. Uma divergência detectada bloqueia a adoção. O isolamento entre versões continua sendo um requisito para liberar a integração em uma implantação compartilhada. Para essa validação, use uma origem exclusiva com migração ou restauração explícita de uma cópia conferida. Preserve os dois armazenamentos se houver divergência.

No laboratório vazio, o Seed usa a inicialização transacional disputada entre abas, com marcador separado para identificar uma inicialização anterior. Reabrir a aplicação utiliza a revisão confirmada. Dados pessoais e chaves do legado permanecem fora do perfil.

## Leitores e escritores

| Área | Leitura e gravação com a autoridade habilitada |
| --- | --- |
| Receitas, despesas, edição e exclusão, pagamentos, transferências, reembolsos, compras, recorrências e parcelamentos | `FinanceApp` recebe o snapshot vinculado ao token. Formulários, gestores e pagamentos aguardam `FinancialCommit` ou `coordinatedSave`. O protocolo confirma o estado completo e mantém os validadores do ledger. |
| Contas, cartões, categorias e opções financeiras | `CatalogSettings` e as configurações de `FinanceApp` compartilham o callback transacional. |
| Planejamentos, simulações, metas e Porquinho | `PlanningPage`, `GoalForm`, `Movements` e `Simulator` aguardam a gravação. O comando do Porquinho parte do estado e do token que o formulário recebeu. |
| Ativação de ledger e notificações financeiras | O fluxo de ativação confirma pelo callback comum. O campo histórico `State.notificationReads` é preservado no snapshot. A Central mantém suas preferências e seu histórico operacional nas chaves próprias existentes. |
| Dashboard, calendário, faturas, listas e diagnóstico | Os leitores financeiros consomem o mesmo snapshot. A ação de diagnóstico consulta a autoridade no modo ativo. |
| Comprovantes e backups | O modo ativo usa os arquivos e pontos de recuperação do IndexedDB. Importar, restaurar e limpar exigem revisão da base e o token esperado. |
| Importador | `prepareImport` captura o token junto à prévia. `confirmExperimentalImport` revalida fora da transação e confirma o estado com histórico no mesmo commit. A API pública de confirmação segue bloqueada. |

A auditoria `tests/check_indexeddb_writers.mjs` verifica as gravações diretas identificáveis em TypeScript, incluindo remoção de chaves, o acesso legado em `storage.ts`, o bloqueio de `profileStorage`, o desvio de comprovantes, a inicialização e a confirmação pública do Importador. Na execução ativa, `load` e `save` síncronos recusam uso. A leitura da origem legada fica reservada à migração e à conferência de divergência. Temas, opções visuais, privacidade, preferências de notificações, histórico de exportações e lembretes continuam em suas chaves próprias.

## Concorrência e recuperação

A transação faz a comparação por token e produz um recibo associado ao identificador da operação. A revisão numérica pode voltar em uma restauração explícita, que sempre recebe um token novo. Os formulários aguardam a confirmação antes de atualizar campos, fechar o modal ou anunciar sucesso. Conferências que perdem uma disputa retornam à revisão. Uma aba avisada consulta o banco, preserva o snapshot do rascunho e oferece **Abrir versão atual**. Foco e visibilidade consultam o banco quando a aba retorna. O aviso entre abas funciona como sinal de consulta.

O identificador pendente da última tentativa é guardado na sessão. Se a confirmação for interrompida, a reabertura consulta `operationStatus`. Uma conexão encerrada ou um estado inconsistente exige conferência. A aplicação evita repetição automática e fallback financeiro para o LocalStorage.

Os sinais de outras abas são comparados pela sequência persistida. Uma leitura antiga que termine depois de uma gravação local bem-sucedida é descartada como aviso. O token continua sendo a autorização de escrita, inclusive quando a restauração reutiliza um número de revisão anterior.

## Comprovantes e backups

O schema 2 do laboratório adiciona `financial-files` e mantém os stores financeiros anteriores. Ao adotar uma nova migração, a origem dos comprovantes é somente leitura. Tamanho, assinatura e SHA-256 são verificados antes de gravar. Uma única transação persiste os arquivos novos, os vínculos, o estado, o ponto de recuperação aplicável e o recibo. A limpeza exige o token atual e protege os hashes do estado vigente e do ponto de recuperação. O banco original permanece disponível para auditoria e recuperação.

JSON, ZIP e `.finly` reutilizam os validadores atuais. A exportação consulta um estado confirmado. Uma restauração que perdeu a revisão é recusada antes de publicar o novo estado. Os arquivos são verificados antes da restauração do ZIP ou do pacote criptografado. Mantêm-se os limites de 4 MiB para JSON, 106 MiB para ZIP, 10 MiB por comprovante, 100 MiB no catálogo de arquivos e 768 KiB para o ponto local. Uma base acima do limite local exige confirmação explícita de backup externo para substituição sem ponto.

## Revisão Unslop

Revisão limitada à tela de adoção e às mensagens sobre concorrência e recuperação. O formulário reutiliza controles do Finly, rótulos associados, estados de operação anunciáveis e ações que distinguem gerar, verificar e confirmar um backup. A mensagem da outra aba informa a ação que abre a revisão atual. Os fluxos financeiros preservam a estrutura visual existente.

## Verificações

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Seed e adoção em Chromium | Perfil vazio e fixture de crédito com PDF sintético | Inicialização única, adoção conferida e conteúdo v2 preservado | Uma inicialização, ZIP conferido e igualdade do estado adotado | Aprovado |
| Abertura sem IndexedDB | Bloqueio sintético de `indexedDB.open` | Aviso de indisponibilidade, zero dados financeiros ou Seed no LocalStorage | Aviso apresentado, duas chaves esperadas ausentes | Aprovado |
| Temas e sincronização em Chromium | Seed em 1440 × 900 e 390 × 844, aba com `BroadcastChannel` desabilitado | Três temas sem rolagem horizontal, aviso ao retornar à aba e estado financeiro preservado | Temas renderizados nos dois tamanhos e revisão detectada pelo foco | Aprovado |
| Lançamento × pagamento em Chromium | Parcela sintética de R$ 10,00 e rascunho de R$ 123,45 | Um pagamento, nenhum lançamento concorrente e rascunho preservado | Um avanço de sequência e exatamente 1.000 centavos alocados | Aprovado |
| Duas gravações manuais | Duas abas, lançamentos de R$ 14,20 e R$ 35,10 | Uma operação financeira e um token novo | Uma operação com valor e descrição da proposta vencedora | Aprovado |
| Transferências, Planejamentos e Porquinho | Duas transferências de R$ 3,12 e aporte de R$ 4,44 disputado com novo Porquinho | Uma proposta financeira por token | IDs, sequência e efeitos do vencedor conferidos | Aprovado |
| Importador e restauração | Prévia de R$ 12,34, lançamento de R$ 18,75, parcela de R$ 0,50 e backup v2 | Somente uma proposta financeira vence; confirmação pública continua bloqueada | Uma gravação efetiva por disputa; confirmação pública recusada | Aprovado |
| Limpeza concorrente e backups | Um comprovante PDF, JSON, ZIP e `.finly` | Preservar vínculo e blob e restaurar sob token novo; senha errada falha | Hash vinculado preservado, recuperação existente e restauração com token novo | Aprovado |
| Falhas e repetição | Quota simulada, abortamento e resposta interrompida após commit | Nenhuma gravação em quota/abortamento; recuperar um único recibo após a reabertura | Tokens intactos nas falhas anteriores à confirmação; repetição e recuperação da operação confirmada sem duplicação | Aprovado |
| Escritores de produção | Análise de código-fonte | Escrita legada inacessível no modo ativo e confirmação pública bloqueada | Verificação nova aprovada | Aprovado |
| Seed experimental anterior | Fixture existente do laboratório | Edição, exclusão, backup, isolamento e combinações de tema preservados | `experimental_seed_browser.py` passou | Aprovado |
| Suíte rápida | Fixtures sintéticas existentes | TypeScript e todos os scripts rápidos | 38/38 scripts | Aprovado |
| Suíte crítica final | Fixtures unitárias e perfis descartáveis de navegador | TypeScript, build e regressões da suíte | 59/59 scripts e 2/2 verificações de preparação, em 319,9 s | Aprovado |

`npm run test:static` passou. Os builds experimentais habilitado e anterior passaram. A tentativa de habilitar a nova autoridade para a origem do Cloudflare foi recusada na configuração do build.

Planejamentos e Reembolsos passaram nos testes dirigidos de navegador. O teste de Lançamentos teve um timeout na primeira tentativa no menu de ações. A reexecução isolada passou no commit-base e na integração, com as asserções originais.

Uma execução da suíte crítica falhou na recuperação da migração após fechar a aba. O teste usava uma condição assíncrona para decidir o momento do fechamento, com possibilidade de agir antes do commit. A verificação passou a aguardar o evento `complete` da transação e continua exigindo o estado integral, a sequência e o identificador de adoção esperados. O teste passou em três reexecuções dirigidas em Chromium.

## Desempenho

O build de laboratório do commit-base `023540d` somava 1.614.179 bytes de JS e CSS, ou 499.261 bytes em gzip. O build equivalente com a autoridade ativa passou a 1.643.505 bytes, ou 509.551 bytes em gzip. O aumento foi de cerca de 29 KiB brutos e 10 KiB em gzip. A aplicação carrega a tela de transição por demanda. O aviso do Vite para chunks acima de 500 kB continua aparecendo.

A [linha de base da 4.1C.1](FASE_04_ETAPA_01C1_PROTECAO_TRANSACIONAL.md#desempenho) mediu validação e serialização em Node, com armazenamento em memória. Os tempos abaixo são observações únicas em Chromium local. Incluem disco, fila e renderização conforme a operação. São sensíveis à carga do ambiente. As bases reutilizam a fixture de desempenho. A navegação vai de Lançamentos a Parcelas. O cadastro e a importação em lote são medidos pelo adaptador real. O heap é o usado pelo renderer após navegar, obtido pelo Chrome DevTools Protocol.

| Registros | Inicialização anterior → IndexedDB | Navegação anterior → IndexedDB | Leitura IndexedDB | Cadastro | Prévia / confirmação de 25 linhas | Exportar / verificar / confirmar ZIP | Heap IndexedDB |
| ---: | --- | --- | ---: | ---: | --- | --- | ---: |
| 100 | 840 → 636 ms | 65 → 27 ms | 4 ms | 25 ms | 25 / 22 ms | 3 / 5 / 10 ms | 8,4 MiB |
| 1.000 | 1.108 → 1.021 ms | 58 → 35 ms | 14 ms | 32 ms | 54 / 92 ms | 8 / 9 / 32 ms | 12,2 MiB |
| 10.000 | 480 → 1.069 ms | 48 → 47 ms | 111 ms | 356 ms | 372 / 713 ms | 42 / 64 / 254 ms | 11,4 MiB |

Em uma execução, o pagamento pelo formulário levou 176 ms incluindo a interação do Playwright. O sinal de revisão disponível na outra aba apareceu em 194 ms a partir do mesmo clique. Outra execução com testes paralelos levou aproximadamente 2 s em ambos os pontos. A maior base evidencia o custo de validar e serializar o snapshot completo. CPU, memória total e latência em disco lento ainda precisam de medições repetidas antes da liberação.

## Limitações e requisitos de liberação

- Se uma autoridade criada no schema 1 contiver referências a comprovantes e a nova coleção estiver incompleta, a inicialização bloqueia o módulo financeiro. A cópia antiga permanece disponível. A 4.1C.2D deve validar o procedimento de recuperação em origem exclusiva para esse caso.
- A cobertura do teste dirigido abrange o protocolo novo e operações representativas no navegador. As regressões dos demais módulos exercitam os contratos já existentes. A liberação precisa estender a cobertura à matriz de versões em simultâneo, navegadores, suspensões prolongadas e falhas de disco/quota do ambiente real.
- O deployment e a confirmação pública do Importador continuam sujeitos à validação 4.1C.2D.
