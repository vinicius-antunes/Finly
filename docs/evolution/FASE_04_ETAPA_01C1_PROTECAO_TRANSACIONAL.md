# Fase 4.1C.1 — Proteção transacional compartilhada

A auditoria em `89d34aa` confirmou que habilitar a importação exige uma mudança de autoridade da persistência financeira. A etapa mantém `confirmImport` bloqueado e registra a arquitetura proposta para aprovação. O estado v2, as chaves locais, os comprovantes e os backups continuam em uso pelos fluxos atuais.

## Auditoria dos escritores

| Caminho | Gravação disponível | Limite observado |
| --- | --- | --- |
| Inicialização estável | `FinanceRoot → initialize → save`. Cria uma base vazia apenas quando a chave está ausente | A leitura da ausência e a escrita são locais ao renderer. A inicialização precisa participar da mesma autoridade que os demais escritores |
| Lançamentos, transferências, reembolsos, compras e recorrências | `EntryComposer` e gerenciadores chamam `FinanceApp.commit → save`. Atalhos legados também chegam a `commit` | As validações financeiras operam sobre a revisão carregada. Duas abas podem aceitar a mesma revisão se uma ler o cache anterior |
| Contas, cartões, categorias e configurações financeiras | `CatalogSettings` e formulários de referências chamam `commit` | Alterações de catálogo ou de referências podem invalidar uma prévia e competir com qualquer outro escritor do v2 |
| Faturas | O status de fatura legada passa por `commit`. Pagamentos v2 usam `Payments → coordinatedSave` | O status legado fica fora da trava. A proteção de pagamentos v2 depende do caminho usado |
| Parcelas e estornos | `InstallmentPayments → coordinatedSave(intent: "installment")`. A reserva de hash em IndexedDB distingue duas tentativas sobre o mesmo snapshot | O código não registra no diário uma edição comum do mesmo snapshot. Uma reserva interrompida permanece até tratamento explícito |
| Planejamentos | As metas e compras vinculadas chegam a `commit`. O helper `persistPlannedPurchase` também grava, mas seus chamadores atuais são testes | A proteção local mantém os módulos juntos em um JSON. Uma gravação concorrente pode substituir o JSON completo |
| Porquinho | `savePorquinho → coordinatedSave`, após validar a operação proposta | Compartilha a Web Lock dos comprovantes. A revisão esperada ainda é conferida no LocalStorage e não usa a reserva de parcelas |
| Notificações | A central usa uma chave própria para preferências e leituras. `State.notificationReads` permanece no formato v2 e viaja com o estado e com restaurações | A chave da central não escreve em `finly-v2`. Campos de notificação presentes no estado exigem preservação quando um escritor substitui o v2 |
| Comprovantes | Inclusão por `coordinatedSave`, remoção de vínculo por `commit`, limpeza via `receiptLock`. Bytes e diário ficam em IndexedDB | O diário resolve blobs preparados ou órfãos. A limpeza compara referências de um snapshot local e não identifica uma revisão financeira de autoridade |
| Backups, recuperação e redefinição | `BackupImport → coordinatedSave(intent: "restore")` restaura estado e anexos. `protectReplacement` preserva o ponto anterior em chave própria. Redefinição segue `commit` | A restauração pode reinstalar conteúdo e número de revisão anteriores. O número interno não é um identificador único das gravações |
| Ativação e migração | `Activation` entrega o estado validado a `commit`. Recuperação legada via `BackupImport`. O helper `persistEntryLedger` tem uso nos testes | Validação e consentimento continuam necessários. O v1 tem a própria chave e a atualização precisa preservar a origem legada |
| Seed Data | `initializeExperiment` usa `save` sob a Web Lock com prefixo experimental e registra um marcador separado | A trava tem o escopo de perfil correto, mas a verificação do estado e do marcador ainda usa LocalStorage |
| Importador | `prepareImport` é somente leitura. `confirmWithAtomicStore` é o contrato para um escritor comum. `confirmImport` permanece bloqueado | A prévia pode detectar conflito aparente. Um snapshot local coincidente carece de comprovação de vigência |

`storage.save` é o único ponto de escrita de produção para a chave v2 no código React auditado, inclusive quando chamado por `coordinatedSave`. A aplicação HTML usa `saldoclaro-v1`. Preferências de tema, privacidade, dashboard e chaves auxiliares não escrevem no v2. O evento `storage` sincroniza a apresentação de forma assíncrona e não autoriza uma transação.

## Falha reproduzida e limites das alternativas

Com dois renderers em Chromium, o teste deixou o pagamento de parcela na fila da Web Lock. Enquanto a trava estava ocupada, a edição manual gravou 250 centavos pela função `storage.save`. Depois da liberação, a aba de pagamento entrou em `coordinatedSave` com uma leitura anterior forçada. O IndexedDB aceitou a reserva de parcelas porque a edição manual não deixara um registro ali. As duas escritas partiram da revisão 0 e produziram a revisão 1. Em uma terceira aba, o pagamento de 3.333 centavos apareceu como único registro novo. A edição manual desapareceu.

- **Adotar apenas Web Locks em todos os fluxos.** Serializaria as chamadas participantes. O cache obsoleto dentro da trava continuaria possível, como demonstrado na Fase 3. [Correção anterior](FASE_03_VALIDACAO_FINAL.md#correção-de-concorrência-após-o-github-actions)
- **Ampliar a reserva atual para um diário de hashes comum.** Um token transacional rejeitaria concorrentes do mesmo snapshot enquanto a reserva existisse. Uma queda depois de gravar no LocalStorage e antes de confirmar no IndexedDB deixaria a mesma marca pendente que uma queda anterior à gravação. Uma leitura com o hash anterior caberia nos dois casos por causa do cache. Liberar ou repetir a operação com essa evidência poderia descartar uma gravação válida. Bloquear indefinidamente evitaria sobrescrita, mas não entregaria recuperação operacional.
- **Aceitar abas antigas pelo evento `storage` ou por aviso de atualização.** Uma aba carregada antes da atualização já possui código capaz de escrever diretamente em `finly-v2`. Nem o aviso nem uma trava no código novo interrompem essa aba. Um escritor antigo deve ficar fora da base de autoridade ou ser encerrado durante o corte.

## Arquitetura proposta para aprovação

Usar IndexedDB como fonte de autoridade de **um único estado completo por perfil**. A migração é necessária porque os escritores normais de LocalStorage precisam passar a ler e gravar o estado vigente pela mesma API assíncrona. A chave `finly-v2` já existente serviria como origem da adoção e seria preservada, assim como `saldoclaro-v1`. O objeto `State` e os formatos JSON, ZIP e `.finly` manteriam o contrato. A mudança exige aprovação antes de migrar dados ou ativar o protocolo.

1. **Transição.** Exportar e validar um backup, encerrar todas as abas antigas e confirmar a adoção do snapshot verificado em uma aba dedicada. Gravar o primeiro estado em uma transação de criação que falha se o perfil já foi adotado. Se não houver garantia de que a origem deixou de servir a versão antiga, considerar uma origem separada e restauração explícita. Escritas de um build antigo no LocalStorage seriam divergências a recuperar manualmente. A base adotada não aceitaria uma mesclagem automática dessas escritas.
2. **Revisão e gravação.** Usar um token de commit externo ao v2, independente de `State.revision`, e um ID de operação. Preparar validações fora da transação. Dentro de uma transação curta, ler a autoridade, verificar o token esperado e gravar o estado completo, o novo token e a confirmação do ID, em conjunto. Comunicar mudanças à apresentação local depois da confirmação. Eventos continuam úteis para atualizar a tela. A autorização vem da transação.
3. **Recuperação.** Se a transação abortar ou exceder quota, conservar o estado anterior. Se a aba fechar depois do commit, consultar o ID da operação para resolver a confirmação. Uma nova operação usa nova prévia e ID. Sem IndexedDB, bloquear escrituras com opção de abrir a recuperação. Definir a política de retenção dos IDs antes de habilitar repetição segura.
4. **Comprovantes e restauração.** Avaliar guardar o estado e as referências no mesmo banco dos comprovantes. Se houver armazenamento prévio de blobs, preparar e validar blobs imutáveis antes do commit e excluir órfãos apenas contra referências da autoridade e do ponto de recuperação. Na restauração validada, gravar um novo token mesmo que o backup traga revisão inferior ou conteúdo idêntico. Distinguir falha de limpeza de falha de commit. Se a coordenação de arquivos continuar exigindo Web Locks, bloquear os caminhos de gravação envolvidos quando essa API estiver indisponível.
5. **Importador.** Acrescentar o adaptador de produção apenas quando todos os escritores participarem. A confirmação usa o estado verificado, os validadores financeiros e a checagem de capacidade junto do histórico. A prévia associa a seleção ao token vigente. Um conflito exige nova revisão e não dispara repetição automática.

O custo principal é atualizar inicialização, callbacks de gravação, UI, recuperação, Seed Data e leitores operacionais para o contrato assíncrono. É preciso proteger o isolamento de perfis, preservar o acesso aos backups antigos e decidir se o corte ocorrerá na mesma origem ou em uma origem separada. As duas opções requerem orientação de atualização e um teste com versão antiga realmente aberta.

## Validação e comunicação

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Concorrência entre edição e pagamento, protocolo atual | Operação manual de 250 centavos, pagamento de 3.333 centavos, mesmo snapshot inicial | Com cache obsoleto, reproduzir duas escritas na mesma revisão e identificar qual permaneceu | Duas gravações na revisão inicial + 1. O pagamento permaneceu em `cash-a` com seu ID. As parcelas existentes, as liquidações e a meta foram preservadas, mas o lançamento manual não permaneceu | Impedimento reproduzido |
| Confirmação com leitura atualizada | Prévia anterior ao lançamento manual e snapshot já atualizado | Exibir conflito. Zero gravações do importador | Aviso de base alterada. Zero gravações e lançamento manual intacto | Aprovado |
| Confirmação com leitura desatualizada e APIs ausentes | Segunda aba com snapshot anterior, Web Locks e IndexedDB indisponíveis | Manter indisponibilidade e registros intactos | Zero gravações. A mensagem indicou que a prévia pode ser revisada sem alterar dados | Aprovado |
| Nova autoridade e confirmação no navegador | Matriz de concorrência, quota, interrupção, instalação e transição do escopo 4.1C.1 | Uma confirmação e revisão vencedora real por snapshot | A migração proposta não foi aplicada. Não houve ensaio de sucesso de gravação do importador no navegador | Pendente de aprovação |

A revisão Unslop tratou a mensagem de indisponibilidade. A confirmação bloqueada prescinde de Web Locks e IndexedDB. A mensagem permite rever a prévia e a mensagem de conflito continua indicando uma nova preparação quando a versão observada mudou. O diagnóstico de perda por gravação concorrente pertence a este relatório. Nenhuma tela foi redesenhada.

O teste dirigido do importador foi executado três vezes em Chromium. A reprodução constatou a sobrescrita em todas e verificou o bloqueio da confirmação em duas abas com zero gravações do importador. O build experimental e o teste `experimental_seed_browser.py` passaram, incluindo isolamento entre perfis e rejeição de origem não autorizada. A análise estática passou com `npm run test:static`.

`npm run test:all` aprovou 81/81 scripts e as duas verificações de preparação, TypeScript e build, em 510 segundos. O diretório `dist` permaneceu sem recompilação durante os testes de navegador. Passaram as regressões de pagamentos concorrentes de parcelas, lançamentos, transferências, reembolsos, planejamentos, Porquinho, calendário, notificações, comprovantes, privacidade, backups e recuperação. A execução do teste do importador na suíte também reproduziu o impedimento.

## Desempenho

O desempenho do futuro commit transacional permanece por medir. A alteração atual elimina uma solicitação de Web Lock no caminho que já termina em recusa. Tempos de inicialização, salvamento normal, pagamentos e backups não medem o custo de um protocolo novo. Arquivos extensos continuam sujeitos aos mesmos limites e validadores da 4.1C.

| Base sintética | JSON compacto | Carregamento com validação | Gravação com validação | Prévia de restauração JSON |
| --- | ---: | ---: | ---: | ---: |
| 1.000 registros | 301.033 bytes | 6,30 ms | 6,32 ms | 8,03 ms |
| 10.000 registros | 3.005.183 bytes | 75,81 ms | 43,23 ms | 86,52 ms |
| 50.000 registros | 15.063.583 bytes | Rejeitada no limite de operações | — | — |

Os valores são medianas do benchmark existente `tests/measure_performance.mjs` em Node 24, com armazenamento em memória. Servem como linha de base para custo de validação e serialização, sem incluir latência de disco, fila do IndexedDB ou renderização.
