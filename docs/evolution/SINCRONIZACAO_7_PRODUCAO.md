# Sincronização · Etapa 7 · Preparação para produção

Data: 22/12/2026. Branch: `codex/finly-sync`.

## Situação

O código está pronto para o `finly-app`, mas a sincronização **não foi ativada em produção**. Sem a variável `FINLY_STABLE_SYNC=1`, o build de produção não tem a tela, não chama o servidor e mantém câmera e conexão com o próprio endereço bloqueadas.

## O que mudou

- `FINLY_STABLE_SYNC=1` liga a sincronização no build estável. Exige `FINLY_STABLE_INDEXEDDB=1`, não combina com variáveis do laboratório e vem desligada.
- Ao clicar em **Já guardei o código** pela primeira vez, o QR code (no PC) ou o código (no celular) abre sozinho.
- README, privacidade e textos da tela explicam a opção.

## Homologação em aparelhos reais

| Item | Resultado |
|---|---|
| Conectar o iPhone ao PC pelo site de testes | Aprovado por Vinicius em 22/12 |
| PC para celular, celular para PC e lançamento sem internet | Aprovado por Vinicius em 22/12 |
| Foto anexada no iPhone abre no PC | Pendente |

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
