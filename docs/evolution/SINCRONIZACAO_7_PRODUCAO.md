# Sincronização · Etapa 7 · Preparação para produção

Data: 22/12/2026. Branch: `codex/finly-sync`.

## Situação

A sincronização **está ativa no `finly-app` desde 22/12/2026**, com banco próprio e código de ativação. Sem a variável `FINLY_STABLE_SYNC=1`, o build de produção não tem a tela, não chama o servidor e mantém câmera e conexão com o próprio endereço bloqueadas.

## O que mudou

- `FINLY_STABLE_SYNC=1` liga a sincronização no build estável. Exige `FINLY_STABLE_INDEXEDDB=1`, não combina com variáveis do laboratório e vem desligada.
- Ao clicar em **Já guardei o código** pela primeira vez, o QR code (no PC) ou o código (no celular) abre sozinho.
- README, privacidade e textos da tela explicam a opção.

## Homologação em aparelhos reais

| Item | Resultado |
|---|---|
| Conectar o iPhone ao PC pelo site de testes | Aprovado por Vinicius em 22/12 |
| PC para celular, celular para PC e lançamento sem internet | Aprovado por Vinicius em 22/12 |
| Foto anexada no iPhone abre no PC | Aprovado em 22/12/2026 |

## Ativar no `finly-app`

Só com autorização. A ordem evita que a tela apareça antes de o servidor funcionar.

1. Baixar um backup completo (ZIP) no Finly de cada aparelho com dados.
2. Mesclar o PR na `main` e conferir que nada mudou no `finly-app`.
3. Criar um banco D1 só para produção e aplicar `server/sync/schema.sql`.
4. No projeto `finly-app`, ligar o banco com o nome `FINLY_SYNC_DB`, criar o segredo `FINLY_SYNC_ACTIVATION` e definir `FINLY_STABLE_SYNC=1`.
5. Publicar de novo, atualizar o app nos aparelhos e ligar no que já tem os dados.

**Voltar atrás:** remover `FINLY_STABLE_SYNC` e publicar. Os dados continuam nos aparelhos.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_sync_stable_browser.py` | Base com lançamentos, cartões e metas | Atualizar mantém a base igual; desligada, nenhuma chamada ao servidor; ligada, PC e celular trocam mudanças | Aprovado | Executado e aprovado |
| `check_experimental_build_policy.mjs` | Variáveis fictícias | Combinações erradas são recusadas | Aprovado | Executado e aprovado |
| `check_stable_indexeddb_browser.py` | Backup de 3,2 MiB e 10,3 MiB | Produção sem a variável continua sem sincronização | Aprovado | Executado e aprovado |

## Ativação em 22/12/2026

- PR 24 mesclado na `main` (3e76afa). Antes de ligar, o `finly-app` foi conferido no ar sem a tela e com o servidor respondendo 404.
- Conferido no ar com dados fictícios e navegadores simulados: base vazia, código errado recusado, mudança do PC para o celular e do celular para o PC, e foto idêntica nos dois.
- As cópias de teste foram apagadas e o banco de produção ficou vazio.
- O código de ativação continua: poucas pessoas vão usar, e cada uma tem a própria cópia. Os limites de comprovantes não mudaram.

## Fim do projeto de testes em 28/12/2026

O projeto `finly-lab-sync` e o banco `finly-sync-lab` foram excluídos a pedido do responsável. O endereço saiu da lista aprovada, e no laboratório a sincronização só pode ser ligada no build local. O `finly-app` e o banco `finly-sync` não mudaram. Os registros das etapas 1 a 6 citam o projeto como ele existia na época.
