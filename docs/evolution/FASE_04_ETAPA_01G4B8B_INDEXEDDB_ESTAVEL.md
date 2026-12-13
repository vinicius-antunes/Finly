# Fase 4 · Etapa 4.1G.4B · 8B · IndexedDB separado do modo laboratório

Decisão do Vinicius (13/12): a produção passa a usar IndexedDB em um **endereço novo**. O backup é exportado no endereço atual e restaurado no novo uma única vez. Esta etapa prepara o código. Nada foi alterado na `main` nem no Cloudflare.

## O que mudou

- **Duas chaves de build para a produção:** `FINLY_STABLE_INDEXEDDB=1` e `FINLY_STABLE_AUTHORITY_ORIGIN`. Sem elas, `npm run build` gera exatamente o mesmo Finly de hoje, com LocalStorage.
- **Lista de endereços aprovados:** `approvedStableAuthorityOrigins` em `src/experimental/authority-origins.ts`. Ela começa vazia, então nenhum endereço real liga o IndexedDB antes da 8D. Só o loopback `127.0.0.1:4175` e `localhost:4175` é aceito, para testes.
- **A política de build (`build-policy.ts`) recusa:**
  - as chaves estáveis junto com qualquer variável `FINLY_EXPERIMENT_*`;
  - o modo `experimental`;
  - um endereço fora da lista, sem HTTPS, com subdomínio de preview, ou o próprio endereço do lab;
  - um projeto do Cloudflare (`CF_PAGES_URL`) que não corresponda ao endereço aprovado.
- **Perfil (`profile.ts`):** com as chaves, `authorityEnabled` liga sem o modo laboratório. O perfil é o estável (sem o prefixo `finly-lab-v1:`), não há Seed, e o Finly só abre no endereço aprovado ("Esta versão do Finly só pode ser aberta no endereço aprovado.").
- **Textos que citavam o laboratório no fluxo estável:**
  - título da migração: "Migração para IndexedDB";
  - aviso da reversão no Importador: "A reversão exige a base no IndexedDB.";
  - erro ao salvar cadastro no Importador: "A base mudou. Recarregue a página antes de salvar o cadastro."

## Comportamento esperado na restauração

Ao restaurar por cima de uma base maior que 768 KiB, o Finly não consegue guardar o ponto de recuperação local. Por isso pede confirmação de que você já tem um backup externo. Esse comportamento já existia e foi mantido.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_experimental_build_policy.mjs` | Variáveis de build | Chaves estáveis aceitas só juntas, com endereço aprovado e sem variáveis do lab | Todas as recusas e aceites conferidos | Executado e aprovado |
| `check_stable_indexeddb_browser.py`: trava | Build estável em loopback | Outro host recusa a abertura | Alerta "endereço aprovado" | Executado e aprovado |
| Mesmo teste: início | Instalação nova | Base vazia no IndexedDB, sem `finly-v2` nem chaves `finly-lab-v1:` | Conferido | Executado e aprovado |
| Mesmo teste: restauração | Backup estável do LocalStorage (`credit-ledger`) | Contas iguais ao backup, gravadas no IndexedDB | Conferido | Executado e aprovado |
| Mesmo teste: Importador | CSV de 1 linha de R$ 12,34 | Confirma depois da restauração, +1 na sequência, 1.234 centavos | Conferido | Executado e aprovado |
| Mesmo teste: volume | JSON de 3,2 MiB e ZIP de 10,3 MiB | Restaura todas as linhas. Acima de 768 KiB, pede backup externo uma vez | 15 mil e 19 mil linhas restauradas | Executado e aprovado |
| Artefato sem Seed | Build estável | Sem `buildSeed` e `initializeExperiment` | Ausentes | Executado e aprovado |
| `check_public_release.py` | Build comum | Instalação vazia, sem exemplos | OK | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 67 de 67 | Executado e aprovado |
| Perfil do laboratório (`FINLY_IMPORTER_LAB_DIST`) | Seed do lab | Fluxos do Importador inalterados | Concluído | Executado e aprovado |
| Endereço real no Cloudflare | Nenhum | Depende da 8D | Não executado | Dependente de homologação manual |

## Limitação encontrada (fora do escopo)

O modelo antigo de lançamentos (`transactions`) aceita até 20 mil itens no backup. Bases maiores usam o novo motor (`entryLedger`), que vai até 100 mil itens por coleção.

## Próxima etapa (8D)

- Você cria o projeto Pages novo e escolhe o endereço.
- Eu adiciono esse endereço à lista aprovada e testo no endereço real.
- O merge na `main` e as variáveis no Cloudflare só acontecem com a sua autorização.
