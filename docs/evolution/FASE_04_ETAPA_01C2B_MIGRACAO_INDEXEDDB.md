# 4.1C.2B — Migração segura dos dados para IndexedDB

A etapa entrega um mecanismo isolado de adoção, validado com dados sintéticos a partir de `e62a7f5`. Nos fluxos normais, o Finly segue usando LocalStorage e o Importador mantém a confirmação bloqueada. [Fundação transacional](FASE_04_ETAPA_01C2A_FUNDACAO_INDEXEDDB.md)

## Preparação, backup e confirmação

| Contrato em `src/finance/persistence/migration/` | Resultado |
| --- | --- |
| `prepareMigration(build)` | Verifica perfil e origem, distingue v2, base legada, instalação vazia, corrupção, capacidade excedida e indisponibilidade. Consulta a autoridade e gera prévia com contagens, competências, totais nas regras atuais e situação do backup. A abertura do IndexedDB pode criar o schema vazio. A prévia não cria um estado financeiro. |
| `generateMigrationBackup` e `verifyMigrationBackup` | Usam os exportadores e restauradores atuais. Verificam o mesmo conjunto de bytes que recebe SHA-256. A comparação aceita diferenças de formatação e de ordem das chaves dos objetos. Preserva ordem e conteúdo das coleções. |
| `prepareMigrationRecovery` | Entrega para recuperação o estado e os anexos interpretados pelo fluxo de backup existente. Uma origem somente v1 exige restauração explícita para v2 antes de uma nova prévia. Uma instalação vazia permanece sem autoridade. |
| `authorizeMigration` | Vincula a prévia, o perfil, o SHA-256 bruto da origem, o arquivo verificado e a identidade da operação. Exige confirmação da cópia guardada, do build em uso e do encerramento das outras abas na sessão dedicada. |
| `adoptMigration` e `recoverMigration` | Adotam uma única vez pelo `initialize` transacional. Depois da confirmação real, comparam origem e estado persistido. A recuperação consulta a autoridade e o recibo pelo ID original. |

A prévia e as confirmações usam evidência em memória, vinculada às instâncias emitidas pelo módulo. Uma alteração de bytes em `finly-v2`, mesmo se apenas de formatação, exige nova verificação da origem. A comparação estrutural após a adoção cobre o v2 integral, incluindo centavos, IDs, datas, competências, vínculos, histórico de importações e migrações, comprovantes e revisão. Os totais da prévia usam `metrics` e os validadores financeiros existentes.

JSON é aceito para uma base sem comprovantes. Para uma base com anexos, ZIP e `.finly` precisam restaurar todos os blobs com tamanho, hash e vínculo conferidos. Além disso, a preparação, a adoção e a recuperação verificam os blobs que continuam no banco de comprovantes, em leitura. A verificação do conteúdo do arquivo e a declaração explícita de cópia guardada são requisitos distintos. A camada não tenta comprovar a localização física de um download.

## Adoção, concorrência e recuperação

1. O consumidor confirma o backup verificado e conserva a identidade da operação até resolver o resultado. O contrato recebe o identificador do build e exige correspondência com a prévia. A integração futura deve fornecê-lo a partir do metadado do bundle ativo, pelo mesmo caminho de diagnóstico do aplicativo.
2. A adoção confere os comprovantes e o JSON novamente. O IndexedDB verifica a ausência de autoridade e chama o guard síncrono de origem imediatamente antes de enfileirar a escrita.
3. O registro `adoption` da store `authority` acompanha o estado e o recibo na mesma transação. Registra versão, perfil, build, estratégia, hashes da origem, backup e estado serializado, formato do backup e recibo inicial com ID, revisão e token. Fica fora do `State v2` exportado. O registro permanece recuperável após a janela geral de recibos.
4. Após `oncomplete`, a leitura normal da fundação valida o fingerprint do estado persistido. O mecanismo compara a origem bruta e o estado adotado, incluindo referências e blobs. Um conflito observado marca a adoção como bloqueada para commits posteriores. Se falhar a própria gravação do bloqueio, a execução já retorna divergência e deixa as duas bases disponíveis para nova conferência.
5. Quota, abort e origem alterada antes do guard preservam a ausência de autoridade. Falha de comunicação ou leitura posterior pode deixar o resultado pendente. O fluxo usa `operationStatus` e o registro de adoção para recuperar pelo ID original. Uma autoridade criada por outra operação é relatada separadamente. A camada não gera novo ID como retry e não usa rollback destrutivo.

O armazenamento antigo é lido como origem e referência de recuperação. As chaves `finly-v2`, `saldoclaro-v1` e as chaves experimentais permanecem com os mesmos bytes durante uma adoção. O prefixo `finly-lab-v1`, o guard de origem, os bancos, os IDs e os backups continuam separados por perfil.

## Corte entre versões e comprovantes

O procedimento exige uma sessão dedicada em build identificado, backup validado e outras abas encerradas. LocalStorage e IndexedDB não compartilham uma transação nativa. Uma aba antiga na mesma origem pode gravar no LocalStorage antes, durante ou depois do commit. Nenhuma Web Lock, notificação ou evento de armazenamento comprova sua ausência. O teste cobre a escrita antes do guard, depois do guard e após a adoção. A divergência posterior preserva os dois conteúdos. O cache de uma aba pode atrasar a detecção, e uma alteração seguida de reversão entre leituras pode ficar invisível. Se não for possível excluir builds antigos da mesma origem durante o corte, a alternativa é restaurar um backup verificado em origem separada e autorizada.

O banco `finly-receipts` mantém os blobs, o diário e as referências existentes. A migração não modifica o schema desse banco e não limpa órfãos. A 4.1C.2C deve usar a nova autoridade antes de permitir limpeza, coordenação de blobs e restauração. A alternativa de manter dois bancos exige demonstrar preparação de blobs imutáveis, verificação de vínculos, recuperação de interrupções e proteção da limpeza concorrente. A atualização para um banco comum exige uma migração de schema preservando os blobs até a conferência. A migração financeira desta etapa não supõe uma transação partilhada entre bancos.

## Cobertura sintética

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Instalação vazia, legado, invalidez e indisponibilidade | Perfil vazio, backup v1 preservado, JSON inválido, v2 acima de 4 MiB e acesso bloqueado | Diagnóstico distinto e nenhuma autoridade criada | Prévia classificou os casos, a recuperação v1 conferiu 2.500 centavos e o IndexedDB vazio permaneceu sem estado | Aprovado |
| Histórico anual e plurianual | Registros de 2024 a 2026, cartão, parcelas, fatura, liquidações, transferências, meta, Porquinho e importação | Manter estado, IDs e centavos, sem nova movimentação | Estrutura integral preservada. Em 2025, 1.440.078 centavos de receita e 240.078 de despesas. Pagamento de 2.000, transferência de 1.000, reembolso de 500 e destinação de 2.500 conferidos | Aprovado |
| JSON equivalente e arquivo inválido ou antigo | JSON reordenado, arquivo inválido, revisão anterior e mudança da origem após prévia e backup | Aceitar mesma estrutura, recusar origem modificada e backup divergente | Apenas a cópia equivalente ficou elegível. Mudança do byte original bloqueou a confirmação | Aprovado |
| ZIP, .finly e comprovantes | Recibo PDF sintético vinculado a uma liquidação, ausência inicial de blob e senha errada | Exigir os binários e preservar vínculo e bytes | JSON bloqueado com anexo. ZIP e .finly restauráveis confirmados, senha errada rejeitada, PDF e hash mantidos no banco de origem | Aprovado |
| Duas adoções, repetição e reabertura | Dois IDs sobre a mesma origem em Chromium, resposta de uma adoção sem consumidor e consulta posterior | Uma autoridade e um único recibo de inicialização | Vencedor verificado por token, ID, revisão 17 e inventário de um recibo. A mesma identidade manteve o token e foi recuperada em nova aba | Aprovado |
| Quota, abort e comunicação | Falha injetada ao gravar evidência, abort após requisição e canal indisponível | Sem commit após falhas prévias, recibo recuperável após commit | Quota e abort preservaram a ausência de autoridade. Falha de comunicação após commit não duplicou estado ou recibo | Aprovado |
| Escritor anterior | Escrita antiga antes do guard, no limite entre guard e commit, e em outra aba após adoção | Recusar quando detectável antes de gravar. Preservar duas bases e bloquear ativação se posterior | Antes do guard, zero commits. Depois, marcou a autoridade como divergente. O histórico no IndexedDB e a modificação do LocalStorage ficaram acessíveis separadamente | Aprovado |
| Isolamento e aplicativo ativo | Origem de teste comum, perfis estável e laboratório, aplicação em execução normal | Rejeitar backup e IDs cruzados. Sem migração no fluxo normal | Perfis adotaram em bancos distintos. Chaves e dados intocados pela adoção. A inicialização normal criou a chave v2 sem abrir o banco de autoridade | Aprovado |

A revisão Unslop limitou-se a contratos e mensagens de preparação, impedimento, recuperação e conflito. `FinanceApp`, a navegação, o Seed Data, o Importador e as regras financeiras seguem os fluxos existentes.

## Verificações executadas

- `npm run check`, `npm run build`, `npm run test:static` e `npm run test:quick` passaram. A suíte rápida aprovou 37/37 scripts. Os testes dirigidos Node usaram `fake-indexeddb` e foram reexecutados após os ajustes de diagnóstico.
- Nove ensaios dirigidos em Chromium passaram sobre o mesmo `dist`. Incluíram migração, fundação IndexedDB, startup, backups JSON/ZIP e criptografado, comprovantes, bloqueio do Importador, parcelas e integração financeira. O Seed Data passou no build experimental em diretório separado.
- As falhas de quota e a interrupção antes de `oncomplete` foram injetadas de modo controlado. A disputa, a gravação pelo caminho antigo do LocalStorage e a recuperação em outra aba usaram conexões Chromium reais. Não houve teste de disco cheio, corte de energia ou avaliação em Firefox e WebKit.

## Desempenho

Uma execução isolada de Chromium mediu cada volume com um backup JSON e sem blobs. Leitura e validação foram também medidas separadamente. A coluna total cobre prévia, geração, verificação, consentimento e adoção com conferência. A transação está contida na adoção. A consulta posterior repete a conferência por ID e fica fora do total.

| Registros | Leitura (ms) | Validação (ms) | Prévia (ms) | Geração JSON (ms) | Verificação do backup (ms) | Transação (ms) | Adoção com conferência (ms) | Consulta posterior (ms) | Total (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 0,0 | 5,0 | 15,0 | 0,6 | 2,4 | 3,4 | 21,1 | 8,8 | 39,4 |
| 1.000 | 0,2 | 12,3 | 49,1 | 2,0 | 27,9 | 4,2 | 38,2 | 18,9 | 118,0 |
| 10.000 | 0,2 | 59,7 | 142,9 | 7,6 | 83,8 | 7,5 | 211,6 | 108,7 | 446,5 |

`performance.memory` indicou variações de aproximadamente 1,15, 7,24 e 67,87 MiB no heap. A medição sofre influência do coletor e inclui alocações transitórias durante a comparação integral. ZIP e `.finly` passaram nos ensaios de compatibilidade, e seus custos em volumes grandes não foram medidos. O módulo de migração ficou fora do bundle ativo. A opção de leitura de comprovantes acrescentou 9 bytes gzip ao arquivo de entrada e 14 bytes gzip no conjunto JS/CSS, sem nova dependência.

## Arquivos

- `src/finance/persistence/migration/` contém contratos, origem, prévia, backup, confirmação e recuperação.
- `src/finance/persistence/contracts.ts` e `src/finance/persistence/index.ts` acrescentam evidência atômica e bloqueio por divergência. `src/finance/receipts/storage.ts` e `src/finance/receipts/zip.ts` permitem exportar comprovantes lendo apenas um banco de arquivos já existente.
- `tests/check_persistence_migration.mjs`, `tests/check_persistence_migration_browser.py`, `tests/fixtures/persistence-migration.mjs` e `tests/run.py` adicionam os ensaios permanentes e incluem a suíte Chromium na execução crítica.
