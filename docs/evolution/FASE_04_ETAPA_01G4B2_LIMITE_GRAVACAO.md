# Finly Evolution · 4.1G.4B · Etapa 2 · Limite de gravação

Decisões do usuário em 12 e 13/12/2026, depois da [linha de base](FASE_04_ETAPA_01G4B1_LINHA_DE_BASE.md): teto de 32 MiB somente com a autoridade IndexedDB, backup em ZIP comprimido automático acima de 4 MiB e limite de 400 mil células por arquivo no Importador.

## Causa raiz

O Finly guarda a base como um único documento JSON. O limite de 4 MiB do backup JSON era conferido em todos os pontos: gravação da autoridade IndexedDB, validação de backup, ZIP, .finly e prévia do Importador. Além disso, o contrato do ledger aceitava no máximo 20 mil registros por coleção. Por isso a gravação parava em cerca de 10.200 lançamentos, mesmo com espaço livre no navegador.

## Alterações

- `src/finance/state-limits.ts` centraliza os limites. `BACKUP_LIMIT` continua em 4 MiB para JSON puro e para o perfil LocalStorage. `AUTHORITY_STATE_LIMIT` vale 32 MiB. `STATE_LIMIT` escolhe o limite do perfil ativo.
- Persistência IndexedDB, validação de backup e `migrate` usam `STATE_LIMIT`. A migração a partir do LocalStorage mantém 4 MiB, porque a origem continua limitada pelo navegador.
- ZIP: o `backup.json` interno passa a ser comprimido (deflate nível 6) e aceita até 32 MiB. Os comprovantes continuam sem compressão. A validação existente (proporção máxima de 200:1, tamanhos e hashes) foi mantida. O .finly herda o ZIP.
- Exportar backup JSON: acima de 4 MiB, o arquivo é gerado como `Finly-v2-backup.zip`, com aviso discreto. O botão e o layout não mudaram.
- Importador: a prévia confere o limite do perfil e, com IndexedDB, o espaço livre informado por `navigator.storage.estimate` (exige o dobro do estado proposto). Se o navegador não informar, a cota continua protegida pela própria transação.
- Contrato do ledger: até 100 mil registros por coleção (`LEDGER_COLLECTION_LIMIT`). Lançamentos legados (`transactions`) mantêm 20 mil.
- Leitura de planilhas: 400 mil células por arquivo e por lote.
- Teste de desempenho atualizado para dados aptos (8 colunas com conta cadastrada), voltando a medir seleção e preparação.

## Validação sintética

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Gravação transacional 40.000 (`import-volume`) | 40.000 despesas de 1.234 centavos, 8 colunas | Gravar, conferir 40.000 IDs únicos e 49.360.000 centavos, reverter e restaurar a base | Estado de 16.493.899 bytes; confirmar 2.964 ms; reverter 1.120 ms; base restaurada | Aprovado |
| Gravação transacional 100, 1.000 e 10.000 | Mesmo padrão | Sem regressão | Aprovados, tempos equivalentes à linha de base | Aprovado |
| Revisão 40.000 no Chromium | CSV de 40.000 linhas e 8 colunas | Ler, filtrar, selecionar e preparar 40.000 aptos | 40.000 aptos e 0 impedimentos; ler e interpretar 9,5 s; preparar 3,7 s | Aprovado |
| Backup grande no navegador (`check_backup_large_browser.py`) | Base LocalStorage com 15.000 lançamentos legados | JSON até 4 MiB; ZIP comprimido acima, restaurável | Estado de 3.329.629 bytes exportado em ZIP de 86.812 bytes, aceito pela restauração | Aprovado |
| ZIP de 40.000 operações (Node) | 7,4 MB de JSON | Passar na inspeção, inclusive proporção de compressão | ZIP de 405.738 bytes, proporção 18:1 | Aprovado |
| Espaço do navegador | Estimativas sintéticas | Bloquear sem espaço; seguir quando o navegador não informa | Bloqueio com mensagem; demais casos seguem | Aprovado |
| Limites por perfil | Node sem IndexedDB | LocalStorage continua em 4 MiB | `STATE_LIMIT` = 4 MiB; backup de 4 MiB + 1 byte recusado | Aprovado |
| Suíte crítica (`tests/run.py critical`) | Fixtures permanentes | Todos aprovados | 64 de 64 | Aprovado |
| Perfil de laboratório do Importador | Cenários de 114 linhas, cartão, lote misto | Sem regressão | Aprovado | Aprovado |
| Autoridade IndexedDB completa | Seed, transações, concorrência, migração e medições | Sem regressão | Aprovado | Aprovado |
| Edição coletiva em volume | 1.000 e 10.000 linhas | Sem regressão | Prévias em 76 e 109 ms | Aprovado |

## Riscos e limites

- Memória: após gravar 40.000 lançamentos, o heap da página chegou a 874 MiB no ensaio transacional. Funciona em desktop. Em celulares com pouca memória, lotes desse tamanho podem falhar; a recomendação é importar em partes até a medição em dispositivo real.
- O ZIP total continua limitado a 106 MiB. Com 100 MiB de comprovantes, sobra cerca de 6 MiB para o JSON comprimido, o que cobre o teto de 32 MiB em dados típicos.
- O perfil público (LocalStorage) não muda: 4 MiB e confirmação do Importador indisponível.
- Firefox, WebKit, celular real e o deployment HTTPS ainda não foram testados com volumes grandes. Isso fica para a etapa de homologação.

## Revisão Unslop

Sem mudança visual. O único texto novo é o aviso "A base passou de 4 MiB. O backup foi gerado em ZIP comprimido.", exibido na notificação existente. As mensagens de limite passaram a informar o valor do perfil ativo.
