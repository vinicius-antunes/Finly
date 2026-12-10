# Fase 4.1C.2A — Fundação da persistência transacional IndexedDB

A mudança arquitetural para IndexedDB foi autorizada. A fundação está implementada e isolada na branch `codex/finly-evolution`, a partir de `e2f198c`. A adoção de dados existentes e a ativação nos fluxos normais dependem das etapas de migração, integração e validação. O bloqueio de confirmação do Importador continua ativo.

## Auditoria inicial

- `storage.ts` e `FinanceApp.tsx` leem e gravam `finly-v2` no LocalStorage. O aplicativo inicializa por esse caminho e recebe eventos de armazenamento para atualizar a interface. A comparação entre JSONs locais pode ler uma revisão desatualizada, inclusive após adquirir uma Web Lock.
- `receipts/storage.ts` coordena arquivos pelo banco `finly-receipts` e a trava por perfil. O diário registra blobs preparados e a reserva específica para pagamentos de parcelas. A reserva não é a autoridade das gravações comuns. A [auditoria 4.1C.1](FASE_04_ETAPA_01C1_PROTECAO_TRANSACIONAL.md) demonstrou a sobrescrita entre módulos.
- `model.ts`, `state-types.ts` e `entry-system/` definem e validam o objeto v2 e seus vínculos financeiros. A nova camada reaproveita esses validadores. A gravação fica separada da criação de lançamentos e dos cálculos.
- `backup.ts` e `backup-advanced/` mantêm a compatibilidade e os limites de JSON, ZIP e `.finly`. Restaurar um backup pode reinstalar uma revisão financeira anterior. O novo token de commit resolve essa ambiguidade fora do JSON.
- `experimental/profile.ts` prefixa os nomes do laboratório e restringe sua origem. `importer/integration/` mantém a prévia separada da confirmação, que segue indisponível em produção.

## Arquitetura e contrato

| Elemento | Estrutura |
| --- | --- |
| Banco | `finly-financial-state` no perfil estável. `finly-lab-v1:finly-financial-state` no experimental. Schema IndexedDB 1. |
| `authority` | Um registro de chave `head` com o JSON compacto do estado v2, sua impressão SHA-256, origem da adoção, sequência, token e identificação do último commit. |
| `operations` | Recibos por `operationId`, com índice único de `sequence`. Incluem token, revisão financeira, tipo, origem e hash. Mantém até 128 confirmações. |
| Abertura | Valida stores, chaves e índice. Uma conexão fecha ao receber `versionchange`. Um pedido de abertura bloqueado retorna erro e aborta a atualização se for atendido depois. O schema inicial é criado apenas em banco novo. Uma versão futura exige código compatível. |
| Notificações | Canal por perfil e aviso simples `committed`, sem saldo, estado, token ou identificador. O consumidor consulta novamente o banco. A comunicação pode falhar sem alterar o resultado do commit. |

`openFinancialPersistence` fornece `read`, `initialize`, `commit`, `operationStatus`, `diagnostics`, `subscribe` e `close`. `createOperationId` prepara uma identidade vinculada ao token esperado, com UUID. A origem de uma inicialização explícita pode ser uma instalação nova, um v2 existente ou um backup. `initialize` aceita somente ausência de autoridade verificável. A abertura de um banco vazio cria o schema, sem inicializar um estado.

O token combina perfil, sequência e UUID e independe de `State.revision`. Uma restauração explícita recebe outro token mesmo se a revisão for inferior ou se o conteúdo for idêntico. O ID da operação carrega o token esperado e não pode ser reaproveitado com uma base nova. A pré-validação serializa o estado, aplica o limite de 4 MiB e os validadores existentes, e calcula a impressão fora da transação de escrita. A transação compara o token e o snapshot conferido, grava a autoridade e o recibo e, quando necessário, remove o recibo fora da janela. O resultado só é entregue após `oncomplete`. Não usa Web Locks para autorizar uma escrita nem possui fallback LocalStorage.

## Idempotência, falhas e recuperação

- A repetição explícita de uma confirmação dentro da janela devolve o recibo original. A mesma identidade com JSON, tipo ou origem inicial incompatível recebe erro. O hash corresponde ao JSON serializado. Diferenças na representação são tratadas como revisão da proposta.
- Sem recibo e com o token ainda vigente, `operationStatus` devolve `unconfirmed`. O consumidor sabe se chegou a chamar o commit. Na recuperação de uma aba encerrada, o banco sozinho não distingue uma operação nunca enviada de uma transação abortada. Uma tentativa encerrada durante a chamada recebe `aborted`. Validações, quota e conflitos têm códigos próprios. Uma operação ausente dentro do trecho ainda retido é `not-committed` se a revisão já avançou. Fora da janela, o resultado é `unknown` e o token antigo impede nova gravação sob o mesmo ID.
- A recuperação lê o recibo após reabrir o banco. Uma falha percebida antes da conclusão impede a troca do estado. Uma interrupção depois de confirmar só afeta a comunicação com o consumidor. O contrato não faz retries automáticos nem reemite movimentações ou um novo ID em nome do consumidor.
- A verificação rejeita inconsistências entre autoridade, recibo e conteúdo do estado. A indisponibilidade, a corrupção detectada e uma versão superior causam erro de armazenamento ou de metadados. Limpeza intencional do banco pelo navegador ou usuário perde também os recibos locais e exige recuperação pelo backup. O SHA-256 serve para conferir consistência do JSON.

## Fronteiras e preparação da adoção

O v2 exportado continua sendo `snapshot.state`. Os metadados da autoridade ficam no IndexedDB. Os formatos JSON, ZIP e `.finly` e seus limites não foram modificados. A métrica de capacidade desta camada verifica o estado JSON. A integridade dos blobs e o limite do ZIP pertencem ao preparo de comprovantes e restauração existentes.

O novo banco é independente do banco de comprovantes no ensaio, mantendo intacto seu schema atual. A decisão para a integração é executar, onde possível, a confirmação do estado e das referências de comprovantes numa transação sobre stores do mesmo banco de autoridade. Se os blobs permanecerem em um banco separado, será necessário comprovar um protocolo de preparação de blobs imutáveis, validação, interrupção, recuperação e proteção da limpeza de órfãos. A implementação isolada não presume atomicidade entre os dois bancos.

A 4.1C.2B deve ler e validar o v2 sem mudar as chaves existentes, registrar backup conferido e origem, obter confirmação explícita e comparar novamente o original antes de chamar `initialize`. Deve também tratar abas de versões antigas. A fundação protege conexões que usam o mesmo banco. Um build antigo ainda pode gravar no próprio LocalStorage. A etapa 4.1C.2C integra escritores, leitores, recuperação e sincronização antes da validação final 4.1C.2D. O procedimento de corte deve indicar quando o aplicativo passa a usar somente a nova autoridade.

## Resultados sintéticos

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Adoção, leitura e disputa inicial | Estado v2 com cartão, parcelas e meta, duas conexões e dois IDs | Um estado inicial, revisão financeira preservada, sequência 1 | Uma inicialização confirmada no Chromium e uma rejeitada. Estado, revisão, ID e sequência conferidos | Aprovado |
| Gravação concorrente e sem Web Locks | Duas receitas, mesmo token, IDs Alfa e Beta | Uma única nova receita de 1.200 centavos, um token novo, sequência 2 | Um vencedor identificado por ID, operação nova de 1.200 centavos, registros anteriores, parcelas, liquidações e meta preservados | Aprovado |
| Repetição, reutilização e retenção | Mesmo ID em paralelo, payload divergente e 132 commits | Um recibo reusado, conteúdo incompatível rejeitado, janela de 128 e IDs expirados bloqueados | Um commit por ID, replay do mesmo recibo, erro de reutilização, 128 recibos e rejeição de novo commit com ID expirado | Aprovado |
| Interrupção e recuperação | Abort após sucesso da requisição, novo envio explícito e falha de comunicação após commit | Sem escrita no abort, um único commit posterior consultável após reabrir | Transação abortada manteve estado e sequência. Reenvio explícito criou a sequência 3 e o recibo apareceu na nova aba sem duplicar a receita | Aprovado |
| Quota | Falha injetada ao adicionar recibo, depois de enfileirar a gravação do estado | Reverter escrita e recibo e preservar a autoridade após reabertura | Erro de quota em testes Node e Chromium. O token anterior e o estado completo persistiram e o ID não ganhou recibo | Aprovado |
| Restauração anterior, idêntica e ABA | Restauração v1 pelo validador atual, restauração v2 e repetição do conteúdo anterior | Dados preservados, cada token novo e token antigo rejeitado | Backup antigo manteve 2.500 centavos na primeira operação. Restaurações no Chromium geraram sequências 4 e 5 e tokens distintos. A tentativa baseada no token inicial falhou | Aprovado |
| Abertura e schema | IndexedDB ausente ou bloqueado, índice ausente e upgrade nativo de controle | Erro tipado, encerramento por mudança de versão e preservação do estado | Bloqueio reproduzido com conexões Chromium reais, abertura posterior preservou o token. Fake IndexedDB confirmou indisponibilidade, recusa do schema incompleto e preservação após atualização externa | Aprovado |
| Estado, metadados e capacidade | v2 inválido, perfil divergente, JSON acima de 4 MiB, recibo adulterado e hash incompatível | Bloquear gravação e não iniciar base substituta | Todos rejeitados. Ausência de `head` com recibos permaneceu erro. Token válido conferido após retirar a adulteração sintética | Aprovado |
| Isolamento e persistência ativa | Perfil estável e experimental na mesma origem de teste, chaves legadas de controle | Dois bancos e canais, IDs incompatíveis entre perfis, chaves locais intactas | Banco, token, notificações e estados ficaram isolados. `finly-v2`, `saldoclaro-v1` e a chave experimental continuaram byte a byte | Aprovado |

A revisão financeira de análise apontou a necessidade de validar o esquema e a posição de um recibo de replay em relação à autoridade. Ambas foram incorporadas e testadas. A revisão Unslop limitou-se à clareza dos contratos e mensagens de conflito, indisponibilidade, operação incerta e capacidade.

### Execução e limites da validação

- `npm run check`, `npm run build` e `npm run test:static` passaram. A suíte `npm run test:quick` aprovou 36/36 scripts, incluindo o teste unitário em `fake-indexeddb`, a verificação de agentes e a de publicação.
- Oito ensaios Chromium dirigidos passaram em um build fixo. Foram executados inicialização, pagamentos de parcelas, backup, backup criptografado, comprovantes, integração financeira, importador e persistência IndexedDB. A persistência foi reexecutada isoladamente com a validação final de quota e o inventário dos cinco recibos do ensaio em duas abas. O Seed Data passou separadamente no build experimental.
- O ensaio de quota força a exceção dentro de uma transação real em Chromium. A tentativa de impor 1 byte de quota por CDP não alterou o limite observado nesse runtime. Não houve teste de disco cheio. O cenário de interrupção usa abort nativo antes de `oncomplete` e perda da confirmação pelo consumidor após persistir. Firefox, WebKit e queda de energia física ficaram fora dos ensaios.

## Desempenho

Tempo em milissegundos no Chromium, em contextos descartáveis e com IndexedDB real. A abertura e a inicialização usam uma amostra por volume. As demais colunas são medianas de três amostras com a fixture sintética existente. A corrida usa duas conexões e mede vitória mais rejeição sobre o mesmo token. Recuperação mede abrir outra conexão e consultar o recibo.

| Registros iniciais | Abertura | Inicialização | Leitura | Validação isolada | Commit de 1 | Commit de 25 | Corrida | Recuperação |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 7,7 | 9,5 | 1,4 | 0,5 | 5,8 | 5,8 | 6,2 | 1,5 |
| 1.000 | 4,5 | 27,4 | 10,1 | 3,4 | 14,7 | 15,2 | 29,8 | 2,5 |
| 10.000 | 10,6 | 102,7 | 56,6 | 19,0 | 162,1 | 156,4 | 192,4 | 6,0 |

A [linha de base 4.1C.1](FASE_04_ETAPA_01C1_PROTECAO_TRANSACIONAL.md#desempenho) mediu carregamento de 6,30 e 75,81 ms e gravação de 6,32 e 43,23 ms para 1.000 e 10.000 registros em Node com armazenamento em memória. As medições Chromium incluem serialização, leitura, digest e transação durável do estado completo. As condições diferem e os valores não representam ganho ou perda isolada de disco. Os 20 arquivos JS e CSS de produção têm os mesmos SHA-256 da base `e2f198c` e totalizam 1.605.947 bytes ou 494.433 bytes gzip no comparativo local. O módulo isolado fica fora do bundle ativo.
