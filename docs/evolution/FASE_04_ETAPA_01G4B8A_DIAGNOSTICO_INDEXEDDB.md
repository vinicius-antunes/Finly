# Fase 4 · Etapa 4.1G.4B · 8A · Diagnóstico do IndexedDB em produção

Etapa só de leitura. Nenhum código, configuração ou publicação foi alterado.

## Como funciona hoje

- O IndexedDB só liga quando três coisas acontecem juntas: build `--mode experimental`, `FINLY_EXPERIMENT_ORIGIN` definida e `FINLY_EXPERIMENT_INDEXEDDB=1`. Isso fica em `src/experimental/profile.ts` (`authorityEnabled = experimental && __FINLY_INDEXEDDB__`).
- `src/experimental/build-policy.ts` recusa o IndexedDB fora do loopback ou das origens listadas em `authority-origins.ts`. Hoje a lista tem só `finly-lab-indexeddb.pages.dev`.
- No modo laboratório, todas as chaves ganham o prefixo `finly-lab-v1:` e os backups precisam ter `experimentalProfile = finly-lab-v1`. Por isso, os backups do lab e os da produção não são aceitos um no outro.
- Hoje a produção (`npm run build`, branch `main`) usa LocalStorage com limite de 4 MiB. O banco IndexedDB financeiro (`finly-financial-state`) não é aberto em produção. Os comprovantes usam um banco próprio (`receipts/storage.ts`), que não muda.

## Arquivos acoplados ao modo laboratório

São 41 arquivos que importam algo de `experimental/profile.ts`. Os que decidem o comportamento são:

| Arquivo | Usos | Papel |
| --- | --- | --- |
| `FinanceApp.tsx` | 13 | Escolhe `AuthorityRoot`, sincroniza abas e decide como limpar a base |
| `receipts/storage.ts` | 9 | Comprovantes ficam no IndexedDB financeiro quando a autoridade está ativa |
| `persistence/database.ts` | 8 | Versão do esquema (1 ou 2), nome do banco e trava de origem |
| `persistence/index.ts`, `migration/index.ts` | 7 cada | Perfil (`finly-lab-v1` ou `stable`), adoção da base antiga |
| `main.tsx`, `storage.ts`, `runtime.ts`, `AuthorityRoot.tsx` | 5 cada | Trava de origem, Seed, leitura e gravação |
| `state-limits.ts` | 2 | Teto de 32 MiB só com autoridade |

Os outros arquivos só usam `profileStorage` ou `scopedName`. Eles continuam funcionando se o perfil estável não tiver prefixo.

## Duas formas de ligar em produção

### A. Nova origem estável (proposta já registrada em `INDEXEDDB_ATIVACAO_HOSPEDADA.md`)

- Um projeto Pages novo para a `main`, com IndexedDB desde o primeiro acesso e base vazia.
- Você exporta um backup no endereço atual e restaura no novo, uma única vez.
- O endereço antigo continua no ar só para exportar e conferir.
- Vantagem: um só escritor, porque uma aba antiga com o build velho nunca grava na mesma base.
- Vantagem: a base restaurada não é uma "adoção", então o Importador confirma normalmente. Isso ainda precisa ser conferido na 8B.
- Custo: um passo manual de exportar e restaurar, e um endereço novo para salvar nos favoritos.

### B. Mesma origem com adoção automática

- O build novo da `main` encontra o LocalStorage, gera um backup e adota a base no IndexedDB. Esse fluxo já existe no lab.
- Se uma aba antiga gravar no LocalStorage depois da adoção, `runtime.ts` detecta a mudança e bloqueia a base (`source-changed`). Isso é seguro, mas exige recuperação manual.
- Limitação atual: o Importador recusa confirmar em base adotada ("A confirmação exige um perfil experimental em origem isolada"). Liberar isso exige uma mudança e testes próprios.
- Esse fluxo de adoção não foi homologado por você no lab: backups e duas abas ficaram "não executado" na etapa 4.

## Riscos encontrados

| Risco | Onde | Mitigação proposta |
| --- | --- | --- |
| Perfil e autoridade presos ao modo laboratório | `profile.ts` | 8B: chaves separadas para "IndexedDB ligado" e "perfil de laboratório" |
| Build de produção pode receber variáveis do lab por engano | `build-policy.ts` | 8B: a política recusa variáveis experimentais em modo produção e exige a origem estável aprovada |
| Seed no artefato de produção | `main.tsx`, `AuthorityRoot.tsx` | Já excluído hoje. Manter o teste que confere o artefato |
| Backups do lab recusados na produção e vice-versa | `ensureBackupProfile` | Esperado. Documentar para você |
| Abas antigas abertas | Opção B | A opção A elimina o risco |
| Importador bloqueado em base adotada | `importer/integration/index.ts` | A opção A evita o problema |

## Cloudflare

Só consultei o que está documentado no README e no lab. O conector do Cloudflare disponível aqui só lista Workers e não mostra projetos Pages, então não confirmei a configuração atual do projeto estável. Nada foi alterado.

## Testes

| Teste | Status |
| --- | --- |
| Nenhum teste novo nesta etapa (só leitura) | Não executado |
