# Finly Evolution · 4.1C.2D · Validação IndexedDB

## Parecer de ativação

O laboratório local com IndexedDB em perfil de origem isolada é o ambiente autorizado para executar `confirmImport`. Uma base adotada na própria origem antiga pode preparar a prévia, com a confirmação bloqueada. A API e os ensaios usam o mesmo adaptador transacional. A interface do Importador pertence à etapa 4.1D. O build estável e o laboratório hospedado atual seguem com a confirmação bloqueada.

O experimento do corte em Chromium demonstrou isolamento entre duas origens locais do mesmo navegador. A restauração explícita do ZIP é o caminho de transição para uma origem nova. Na origem hospedada atual, uma aba ou cópia em cache do build anterior pode continuar escrevendo no LocalStorage. O opt-in de IndexedDB continua restrito a `127.0.0.1:4174` e `localhost:4174`, em modo experimental e com conferência da origem exata.

## Arquitetura e confirmação

- Receitas, despesas, lançamentos, faturas, parcelas, estornos, transferências, reembolsos, recorrências, metas, Planejamentos, Porquinho e configurações financeiras usam o token do estado exibido. Comprovantes, restauração e ponto de recuperação participam da mesma gravação quando aplicáveis. Painéis, calendário, diagnóstico e vistas financeiras consomem o estado confirmado.
- A auditoria `check_indexeddb_writers.mjs` revisa gravações diretas em chaves financeiras, guarda o caminho de Seed legado, verifica o roteamento dos comprovantes e exige um único adaptador na confirmação do Importador. O LocalStorage financeiro legado é usado para conferência da origem e pelo perfil com IndexedDB desativado. Preferências e dados operacionais auxiliares continuam separados.
- O resultado da confirmação separa o recibo da leitura para atualizar a tela. Se a resposta do commit se perder, a autoridade é consultada por ID. Com recibo confirmado e leitura indisponível, o Finly mantém a versão gravada e pede a reabertura para conferir. Se outra aba já gravou depois, a interface usa o estado recente e conserva o recibo da operação original. Um resultado indeterminado mantém o ID na sessão e impede nova gravação. A recuperação automática depende da sessão preservada e da janela vigente de 128 recibos.
- A transação compara o token e revê a origem imediatamente antes de gravar. A interface nunca incorpora o LocalStorage que divergiu. A conferência no retorno à aba complementa a comunicação por BroadcastChannel. Uma releitura assíncrona atrasada é comparada pela sequência do IndexedDB.
- Para reduzir trabalho repetido, a conexão reaproveita a validação de conteúdo idêntico, conferindo bytes, hash e revisão. A metadata continua sendo lida do IndexedDB. Cada leitor recebe seu próprio objeto. Um snapshot novo ou alterado passa pela validação completa. As gravações continuam persistindo o estado completo e comparam o conteúdo validado dentro da transação.

## Migração, backups e comprovantes

O schema 2 adiciona `financial-files` sem remover os stores de autoridade e recibos. Uma conexão antiga pode bloquear a atualização. Encerrar a conexão permite retomar a abertura e preservar o ID, o token e o estado. Se um schema 1 tiver comprovantes na origem anterior e a coleção nova estiver incompleta, o aplicativo bloqueia a entrada. O estado e os arquivos originais ficam disponíveis para recuperação.

JSON preserva estado e metadados. ZIP e `.finly` incluem os arquivos e os vinculam por SHA-256. Antes de uma restauração no modo ativo, o Finly verifica os binários que serão referenciados. Um ZIP completo pode reparar um blob anterior corrompido no mesmo endereço de conteúdo. O banco histórico de comprovantes continua intacto. Uma restauração explícita recebe token novo mesmo quando os dados e a revisão são idênticos. A limpeza de órfãos mantém as referências vigentes e as do ponto de recuperação.

Para recuperar um schema 1 com referências incompletas, exporte um ZIP completo ou `.finly` na versão compatível com a origem original. Confira o manifesto e mantenha a cópia externa. Em origem isolada com perfil experimental compatível, use **Configurações → Backup**, confira a prévia e confirme a restauração. Compare IDs, valores, competências, faturas, metas, Porquinho, histórico de importação e documentos. Se faltar algum arquivo original, obtenha um backup íntegro antes de prosseguir. Em caso de divergência, preserve as duas bases para conferência manual.

## Procedimento de Cloudflare Pages

A configuração atual continua em `https://finly-evolution.pages.dev`, na branch `codex/finly-evolution`. Use Node.js 24, `npm run build -- --mode experimental`, saída `dist` e `FINLY_EXPERIMENT_ORIGIN=https://finly-evolution.pages.dev`. O opt-in `FINLY_EXPERIMENT_INDEXEDDB=1` deve permanecer ausente nessa origem.

Para uma futura ativação hospedada:

1. Autorize um projeto ou domínio HTTPS experimental exclusivo, sem histórico de servir o build que grava finanças no LocalStorage.
2. Revise e autorize o hostname exato na verificação de build e em execução. Preserve a recusa para origens arbitrárias.
3. Use Node.js 24, branch `codex/finly-evolution`, comando de build experimental, saída `dist`, `FINLY_EXPERIMENT_ORIGIN` com a nova origem e `FINLY_EXPERIMENT_INDEXEDDB=1`.
4. Confirme `build-info.json` no deploy, teste a origem exata com perfil descartável, restaure um ZIP sintético e verifique estado, anexos, recibos e isolamento antes de transferir qualquer backup pessoal.

A etapa validou a alternativa local. O hostname exclusivo e o deploy correspondente aguardam autorização e verificação. O laboratório existente e a edição estável conservam seu protocolo.

## Verificações

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Dois lançamentos e lançamento × parcela | R$ 14,20/R$ 35,10 e parcela de R$ 10,00 | Um token por disputa, rascunho obsoleto preservado | Uma mudança por disputa e 1.000 centavos no pagamento | Aprovado |
| Leitura legada obsoleta | Cópia antiga devolvida na primeira leitura do LocalStorage e origem v2 diferente no commit | Recusar a proposta e preservar as duas bases | Guard transacional recusou a escrita com token vigente e a origem divergente permaneceu intacta | Aprovado |
| Disputas no adaptador em Chromium | Transferências, aporte, Porquinho, conta, pagamento, estorno, importações e restauração | Um vencedor financeiro e vínculos do vencedor preservados | Sequência, valores e identificadores conferidos entre duas páginas | Aprovado |
| Comunicação interrompida | R$ 23,45 confirmados antes de outra aba lançar R$ 1,10 | Recibo do primeiro e snapshot com ambos os lançamentos | Dois IDs financeiros, recibo original e snapshot subsequente | Aprovado |
| Resultado incerto do Importador | Lote de uma linha e falha injetada na consulta de recibo | Recuperar uma gravação após reabrir | Um registro e um lote, recibo recuperado pelo mesmo ID | Aprovado |
| Importação multianual e seletiva | 24 meses e dois lotes de 12 | R$ 148,08 por ano, 24 duplicidades detectáveis e histórico recuperável | Contagens, centavos, competências e restauração conferidos | Aprovado |
| Navegação e falhas injetadas | Aplicativo carregado offline, quota, aborto e leitura posterior indisponível | Gravação local, aborto preserva snapshot e recibo confirmado permanece válido | Dois lançamentos da interface, um por intenção, sem escrita financeira no LocalStorage | Aprovado |
| Atualização de schema e recuperação | Schema 1 com e sem PDF, segunda origem e ZIP verificado | Preservar estado e token no upgrade, bloquear arquivo ausente, restaurar em origem separada | Upgrade confirmado, arquivo ausente e hash corrompido detectados, recuperação comprovada com o ZIP | Aprovado |
| Seed e temas | Perfis descartáveis e telas de 1440 × 900 e 390 × 844 | Inicialização única, três temas, armazenamento isolado | Seed preservado e ausência de rolagem lateral nos tamanhos verificados | Aprovado |
| Suíte rápida | Fixtures Node e verificações estáticas | Passar TypeScript e todos os scripts rápidos | 38/38 em 22,7 s | Aprovado |
| Suíte crítica | Fixtures e perfis de Chromium | Passar build, TypeScript e testes críticos | 59/59 em 332,7 s | Aprovado |
| Suíte completa | Fixtures, laboratório ativo e Chromium | Aprovar todos os scripts na mesma execução | 87/87 em 557,1 s, incluindo o teste do laboratório IndexedDB e as verificações de preparo | Aprovado |

A suíte Node de integração do Importador verifica compras semelhantes legítimas, deduplicação entre arquivos, transferências, faturas, liquidações, parcelas completas e incompletas, reembolsos, estornos, impactos nos módulos existentes e capacidade de backup. Os ensaios Chromium verificam a persistência efetiva em cenários concorrentes. Falhas de quota, perda de resposta, leitura indisponível e corrupção são injetadas. A navegação offline foi exercitada com a página já carregada.

TypeScript, build de produção, build experimental com IndexedDB, build experimental anterior, `test:static`, validação de agentes e auditoria de publicação passaram. A regressão do Seed no build experimental anterior passou em execução dirigida. O build com opt-in apontado para a origem atual do Cloudflare foi recusado como esperado.

A revisão Unslop manteve os componentes, estilos, rótulos e hierarquia do aplicativo. O aviso de sucesso distingue a gravação confirmada da reabertura necessária. Os testes preservam o formulário após conflito e verificam a saída após recibo confirmado. Chromium 156 foi usado no terminal com contextos descartáveis. Firefox e WebKit não foram encontrados entre os navegadores instalados do executor.

## Desempenho

A medição da 4.1C.2C é a referência anterior para os custos observados, com uma amostra por tamanho. A 4.1C.2D mede três perfis novos por tamanho, no Chromium. A faixa mínimo–máximo acompanha a mediana. Três amostras são insuficientes para estimar p95 representativo. O cenário de desempenho acrescenta o contrato de cartão sintético à fixture para medir pagamentos. O heap é o do renderer, coletado pelo DevTools Protocol.

Os tempos abaixo são mediana e faixa entre parênteses. A sincronização mede desde o envio do comando até a observação do token pela segunda página, incluindo Playwright.

| Métrica | ~100 | ~1.000 | ~10.000 |
| --- | ---: | ---: | ---: |
| Inicialização (ms) | 577 (532–1.114) | 952 (623–1.164) | 1.027 (1.013–1.030) |
| Navegação (ms) | 36 (33–40) | 34 (33–35) | 42 (32–48) |
| Leitura (ms) | 4 (4–4) | 9 (8–11) | 65 (62–69) |
| Cadastro (ms) | 7 (6–8) | 24 (21–24) | 174 (155–202) |
| Pagamento (ms) | 8 (7–8) | 23 (19–24) | 182 (148–187) |
| Sincronização (ms) | 14 (13–25) | 35 (32–39) | 266 (230–324) |
| Preparação de 25 linhas (ms) | 21 (20–31) | 47 (43–124) | 259 (259–260) |
| Confirmação de 25 linhas (ms) | 14 (12–16) | 48 (46–60) | 378 (348–425) |
| Exportar ZIP (ms) | 2 (2–3) | 7 (7–10) | 51 (48–53) |
| Conferir ZIP (ms) | 3 (3–4) | 7 (7–8) | 71 (53–134) |
| Confirmar restauração (ms) | 5 (4–6) | 15 (13–16) | 115 (109–148) |
| Heap do renderer (MiB) | 10,6 (8,1–10,7) | 14,5 (14,1–14,6) | 25,5 (16,0–26,2) |

A amostra anterior de 10.000 registros registrou 1.069 ms de abertura e 713 ms para o lote de 25 linhas. Nesta etapa, a abertura segue em torno de um segundo. A leitura e a abertura percorrem os registros e renderizam a primeira tela. A confirmação em lote ainda valida e serializa um snapshot completo. A variação de carga e o contrato de cartão adicional limitam a comparação direta.

O bundle experimental contém 1.645.197 bytes de JS e CSS, ou 510.101 bytes em gzip. A referência da 4.1C.2C era 1.643.505 bytes e 509.551 bytes em gzip. As prévias e os probes de teste ficam fora da distribuição. O aviso de chunks acima de 500 kB permanece.

## Preparação da 4.1D

A prévia expõe `persistence.available` para a autoridade experimental válida. `confirmImport` exige autorização explícita e retorna `CommitReceipt`. O consumidor futuro deverá distinguir o token da operação da revisão atual, mostrar a necessidade de recuperação quando houver dúvida e solicitar nova revisão se o token da prévia expirar. O módulo de interpretação e as regras financeiras são reutilizados.

## Arquivos da etapa

- `src/finance/persistence/` contém o protocolo de recibos, a conferência da origem, a validação dos binários e o reaproveitamento do snapshot validado.
- `src/finance/importer/integration/` contém a autorização do adaptador e o contrato de confirmação.
- `src/finance/FinanceApp.tsx`, `BackupImport.tsx` e `receipts/storage.ts` integram o resultado confirmado e a recuperação dos comprovantes.
- `tests/check_financial_authority_browser.py`, `tests/fixtures/authority-browser.mjs` e `tests/check_indexeddb_writers.mjs` cobrem transações, migração, isolamento, desempenho e caminhos de escrita.
- O README, o roadmap e o procedimento de Seed registram o escopo da ativação.
