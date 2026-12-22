# Sincronização · Etapa 2 · Servidor

Data: 22/12/2026. Branch: `codex/finly-sync`. O aplicativo ainda não usa o servidor e nada muda na tela.

## Como funciona

O servidor guarda uma cópia cifrada da base, com um número de versão. Ele não recebe a chave de criptografia. A cifra acontece no aparelho e entra na etapa 4.

| Chamada em `/api/sync/` | O que faz |
|---|---|
| `POST vaults` | Cria um cofre. Exige o código de ativação |
| `GET vaults/{id}` | Informa a versão atual e as 10 últimas |
| `PUT vaults/{id}/uploads/{envio}/{parte}` | Envia uma parte da cópia, sem mudar a versão atual |
| `POST vaults/{id}/versions` | Transforma o envio completo na próxima versão |
| `GET vaults/{id}/versions/{versão}/{parte}` | Baixa uma parte |
| `DELETE vaults/{id}` | Apaga o cofre e todas as versões |

- **Envios simultâneos:** o aparelho informa a versão de onde partiu. Se ela não for a mais recente, o servidor recusa com `conflict` e o aparelho precisa juntar as mudanças antes de reenviar.
- **Resposta perdida:** repetir o mesmo envio confirma a versão já salva, sem criar outra.
- **Acesso:** cada cofre tem um segredo de 256 bits. O banco guarda só o hash dele.
- **Limites:** 256 KB por parte, 64 partes por envio (16 MB), 10 versões, 20 cofres e 10 tentativas recusadas por rede a cada 15 minutos. O endereço IP só é guardado como hash.
- **Projetos sem banco:** no `finly-app` e no `finly-lab-indexeddb`, a rota responde 404, porque eles não têm `FINLY_SYNC_DB` nem `FINLY_SYNC_ACTIVATION`.

## Arquivos

- `server/sync/handler.ts` e `server/sync/schema.sql`: regras e tabelas.
- `functions/api/sync/[[path]].ts`: entrada do Cloudflare Pages.
- `tests/check_sync_server.mjs`: teste local, com SQLite em memória.
- `tests/live_sync_server.mjs`: mesmo roteiro contra o projeto publicado.

O código de ativação é um segredo do projeto no Cloudflare e não fica no repositório.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| Quatro envios simultâneos, 5 rodadas | Texto aleatório | Só um entra por rodada; os outros recebem conflito e entram depois | Aprovado | Executado e aprovado |
| Acesso sem segredo, com segredo errado ou código errado | Cofre fictício | Recusado; bloqueio depois de 10 tentativas | Aprovado | Executado e aprovado |
| Envio incompleto, repetido, grande demais ou legível | Partes de até 256 KB | Recusado ou confirmado sem duplicar | Aprovado | Executado e aprovado |
| Versões antigas, envios abandonados e exclusão | 13 versões | Ficam 10; nada sobra depois de apagar | Aprovado | Executado e aprovado |
| Mesmo roteiro no `finly-lab-sync.pages.dev` | Cofre fictício apagado no fim | Igual ao local | Aprovado, 86 chamadas em 6 s; banco vazio no fim | Executado e aprovado |
| Consumo com envio e leitura de 16 MB, 6 rodadas | Texto aleatório | Até 10 ms de processamento por chamada, limite do plano gratuito | Mediana de 2,3 ms e percentil 99 entre 5,3 e 8,1 ms | Executado e aprovado |

## Observações

- Com partes de 1 MB, o percentil 99 chegou a 12,9 ms. Por isso o limite caiu para 256 KB.
- Logo depois de uma publicação, o Cloudflare responde por cerca de um minuto ora com a versão nova, ora com a antiga. Na etapa 5, o aparelho deve tratar qualquer resposta fora do formato esperado como "servidor indisponível" e tentar depois.
- A cada 10 tentativas recusadas em 15 minutos, a rede fica bloqueada. O roteiro publicado usa 6 delas, então espere 15 minutos para repeti-lo.
