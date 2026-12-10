# Fase 4.1C — Integração financeira do Importador Inteligente

Base `82264c6` na branch `codex/finly-evolution`. A etapa entrega a prévia financeira e o contrato de confirmação transacional. A [auditoria 4.1C.1](FASE_04_ETAPA_01C1_PROTECAO_TRANSACIONAL.md) reproduziu o conflito entre escritores no Chromium. A confirmação no navegador continua bloqueada enquanto a mudança de autoridade da persistência aguarda aprovação.

## Preparação e impacto financeiro

- `importer/integration/prepare.ts` valida o estado, o perfil, as origens e a seleção. A prévia devolve linhas aptas, bloqueadas e ignoradas, diagnósticos, operações propostas, vínculos e capacidade. O resultado de uma seleção parcialmente bloqueada pode mostrar o impacto das linhas aptas. Para prosseguir, é preciso preparar uma nova seleção.
- `validate.ts`, `reconcile.ts` e `ledger.ts` exigem revisão de campos incertos e validam os centavos, as datas, a moeda e os vínculos com contas, cartões e categorias existentes. O comando `postFinancialBatch` faz a inclusão em memória e reaproveita o validador financeiro. As consultas da Visão Geral, Lançamentos, Calendário, notificações e Planejamentos leem o mesmo ledger.
- `impact.ts` compara os estados com `metrics`, `overviewDetails`, `invoiceBalance` e `accountVariation`. O resultado discrimina receitas realizadas e previstas, despesas fora da fatura, valores de fatura, reembolsos e caixa efetivo por mês. Inclui deltas anuais em centavos como strings exatas, deltas por conta e fatura e quantidades de transferências, liquidações e pagamentos de fatura.
- A competência da tela fica fora do contrato. Operações usam a data de origem e a competência comprovada ou confirmada. Liquidações registram a data efetiva. Nas transferências e nos vínculos que registram somente a data efetiva no ledger, os metadados guardam também a data original e a competência da origem. Uma indicação apenas de mês e ano exige confirmação do dia para os contratos que pedem data completa.

## Duplicidades e conciliação

O leitor calcula SHA-256 do arquivo. A identidade de cada linha combina o hash e sua posição na origem. O OFX também permite identificar o FITID no escopo da instituição, da conta ou cartão e do tipo de extrato. O importador registra hashes desses dados e dos campos que distinguem um conflito de origem. O conteúdo do extrato, nomes de arquivos, identificadores bancários em claro e diagnósticos detalhados ficam fora dos metadados persistidos.

O índice reúne linhas propostas, histórico, lançamentos manuais, legados, compras e parcelas, transferências, liquidações, pagamentos de fatura e estornos. Uma identidade já importada bloqueia a linha. Um FITID de mesmo escopo com conteúdo financeiro divergente exige revisão da origem. Semelhanças por valor, período, descrição e vínculos permitem uma decisão explícita quando forem transações distintas. Linhas ignoradas permanecem elegíveis. Em arquivos alterados, o confronto com as operações existentes continua disponível. IDs genéricos do CSV carecem de escopo bancário e recebem o tratamento por origem e características da movimentação.

| Movimento | Tratamento |
| --- | --- |
| Receita, despesa e reembolso | Operação em centavos, com liquidação vinculada quando confirmada. Recebimentos podem liquidar parcialmente um reembolso existente mediante vínculo explícito. |
| Transferência | A prévia sugere lados de valor e data compatíveis. Contas, descrição e referências bancárias disponíveis fornecem indícios adicionais. O pareamento exige revisão das duas linhas e contas próprias distintas. Um único lado exige comprovação ou confirmação das duas contas. |
| Compra com cartão | Usa a regra real de fechamento e exige confirmação das divergências de competência ou vencimento. Faturas existentes com histórico de pagamentos são protegidas contra inclusão de compras pelo importador. |
| Parcelamento | Exige sequência completa, vínculo confirmado, valor original e valores individuais comprovados. O total contratado vem da soma das parcelas observadas. Uma parcela histórica isolada permanece pendente. |
| Pagamento, antecipação e estorno | Pagamento é vinculado à fatura, respeitando saldo e data efetiva. Uma antecipação exige data anterior ao vencimento. Estorno pede referência explícita a uma liquidação ou pagamento original e valida conta, valor e unicidade. |
| Correções e cancelamentos | Ficam para revisão no registro de origem. Nenhuma correção OFX é aplicada automaticamente. |

## Capacidade, histórico e compatibilidade

O estado proposto e os metadados são validados em conjunto. Continuam vigentes os limites de 20.000 itens por coleção do ledger, menos de 20.000 lançamentos legados, 4 MiB no JSON, 106 MiB no ZIP e 106 MiB mais 52 bytes no `.finly`. Com comprovantes, a prévia verifica integridade e tamanho por meio da exportação e inspeção do ZIP. Sem comprovantes, o JSON validado e a sobrecarga do manifesto cabem nos formatos existentes. O orçamento de leitura de arquivos é independente da capacidade de armazenamento. O navegador pode recusar gravações pela quota disponível.

`State.importHistory` é opcional e versionado. Cada lote identifica a sessão, os arquivos, as linhas aceitas ou ignoradas, as entidades criadas e as referências a entidades existentes. O histórico serve para reimportação e futura reversão. Backups anteriores continuam válidos. Em uma gravação futura, um único estado precisa carregar o ledger e a proveniência para recuperação conjunta.

## Concorrência e recuperação

`storage.save` faz a comparação síncrona no LocalStorage. Há usos diretos em `FinanceApp.tsx` e nos fluxos de lançamentos e planejamento. `receipts/storage.ts` já dispõe de uma reserva em IndexedDB para operações específicas de pagamento de parcelas, além da Web Lock compartilhada. Esses caminhos ainda não compartilham uma autoridade de revisão. A aquisição da trava na presença de um cache obsoleto pode fazer a comparação local passar mesmo depois de outra gravação.

`confirmImport` exige confirmação explícita e acusa uma revisão alterada quando visível. Quando a revisão parece coincidir, também bloqueia a gravação. Após a 4.1C.1, a recusa funciona mesmo sem Web Locks ou IndexedDB. A ponte `confirmWithAtomicStore` revalida a prévia no snapshot fornecido por um escritor transacional que precisa proteger todos os escritores. Esse contrato foi exercitado com armazenamento sintético e não tem adaptador ativo no navegador. Antes de habilitar a confirmação, a revisão comum precisa cobrir alteração manual, outros módulos e reservas interrompidas.

## Desempenho, dependência e revisão

- A identificação usa mapas por origem e características financeiras. Os hashes são calculados em grupos limitados e o ledger é validado em lote. Em Node 24, uma execução preparou 2.000 linhas pendentes de um mês em 118 ms com um estado proposto de 746.015 bytes. Em Chromium, a leitura de 40.000 linhas levou 309 ms e a interpretação em worker, 4.725 ms em uma execução. Esses números dependem da máquina, da base e da distribuição dos períodos.
- O build normal continua sem carregar os leitores ou a interface de importação. A prova em Chromium carrega o módulo sob demanda, com CSP de produção, sem requisições externas.
- `@e965/xlsx@0.20.3` permanece fixado. O SHA-512 do pacote baixado coincide com o lockfile. O npm expõe uma atestação de proveniência SLSA para o pacote do publicador e `npm audit --omit=dev` registrou zero alertas. A validação de assinaturas do npm retornou `Failed to download`. Os dois avisos upstream consultados atingem versões anteriores a 0.19.3 e 0.20.2. A verificação integral do artefato upstream e da publicação do espelho permanece pendente. [Repositório do publicador](https://github.com/e965/sheetjs-npm-publisher) · [GHSA-4r6h-8v6p-xvw6](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6) · [GHSA-5pgg-2g8v-p4x9](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9)
- Revisão Unslop concentrada nas mensagens. Prévia obsoleta orienta a preparar outra, vínculo incompleto indica o campo a conferir e excesso de capacidade indica seleção menor. A etapa não introduz telas.

## Resultados sintéticos

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Distribuição cronológica e seleção | 24 linhas de 2025 e uma despesa paga em 2024 | Em 2025, 127.800 centavos recebidos e 19.800 de despesas pendentes. Na conta B, saída de 3.100 em julho de 2024 | 25 operações, 13 liquidações, totais mensais e contas conferidos. A seleção complementar somou 117.700 de receita e 19.800 de despesas em 2025 | Aprovado |
| Identidade e reimportação | Arquivo alterado, arquivos iguais, duas compras semelhantes, edição posterior e dois OFX | Identidades repetidas bloqueadas. Linhas ignoradas e compras distintas elegíveis. FITID em contas diferentes não conflita | Reimportação integral bloqueada, parcial preservada, duas compras aceitas após revisão e conflito detectado para FITID com valor divergente | Aprovado |
| Transferências | Saída de 5.000 e duas entradas candidatas | Exigir escolha. Registrar um par sem receita ou despesa | Um registro, caixa de −5.000 e +5.000 nas contas, receita e despesa zeradas | Aprovado |
| Parcelas e faturas | Parcelas de 10.001 e 10.000, antecipação de 4.000 e estorno | Recusar parcela isolada, proteger fatura com pagamento e preservar a despesa única | Saldo da primeira fatura de 6.001 após pagamento e 10.001 após estorno. Conta voltou a zero. Pagamento acima do saldo bloqueado | Aprovado |
| Reembolsos | Previsão de 5.000, recebimento avulso de 3.000 e liquidação parcial de 2.000 | Em setembro, 3.000 previstos, 5.000 recebidos e duas operações | 3.000 previstos, 5.000 recebidos e duas operações | Aprovado |
| Validação e capacidade | USD, mês sem dia, centavos inseguros, 20.000 operações e estado acima de 4 MiB | Bloquear candidatos e estado excedente | Casos bloqueados antes de confirmar. O valor em USD continuou bloqueado após tentativa de trocar a moeda | Aprovado |
| Backup e restauração | Estado anterior e lote com parcelas, pagamento e estorno | Restaurar estado antigo e manter a proveniência no JSON, ZIP e `.finly` | Dados equivalentes nos três formatos | Aprovado |
| Confirmação e falhas | Três confirmações do mesmo snapshot, falha de quota, cancelamento e escritor manual no adaptador sintético | Uma revisão e um ID vencedor. Falhas mantêm dados válidos | Uma gravação na revisão 1 e ID conferido. Quota e cancelamento sem gravação. A edição manual venceu no ensaio separado | Aprovado |
| Navegador em duas abas | Edição manual sintética, snapshot obsoleto forçado e duas confirmações | Preservar edição e impedir gravação do importador | Zero gravações pelo importador. ID `edicao-manual` preservado. As mensagens distinguiram revisão alterada e confirmação indisponível | Aprovado |

## Próxima integração

A interface da 4.1D poderá consumir `prepareImport`, `ImportSelection`, `ConfirmedFields`, `ImportPreview` e `suggestTransferPairs` pelo módulo `src/finance/importer/integration/index.ts`. O estado `canConfirm` representa a elegibilidade financeira. A interface deverá observar também `persistence.available`, que hoje fica desativado. Aprendizado, revisão de correções históricas e reversão ficam para etapas posteriores.

## Validação executada

- `npm run test:quick` aprovou 35/35 scripts. `npm run check`, `npm run build`, `npm run test:static`, o teste dirigido da integração e o teste Chromium do importador passaram. O Vite sinalizou um chunk principal acima de 500 kB.
- `npm run test:critical` aprovou 53/54 scripts e 2/2 verificações de preparação. Durante uma recompilação concorrente de `dist`, `check_porquinho_browser.py` recebeu a listagem do diretório antes de o Vite gerar `index.html`. O script passou integralmente na reexecução isolada com o build pronto. Os 54 scripts tiveram aprovação em pelo menos uma execução.
- O build experimental e `tests/experimental_seed_browser.py` passaram com registros sintéticos. O ensaio verificou isolamento do armazenamento estável, rejeição de origem divergente, edição, backup, sincronização entre abas e navegação.
