# Sincronização · Etapa 6 · Comprovantes

Data: 22/12/2026. Branch: `codex/finly-sync`. Só existe no build com `FINLY_EXPERIMENT_SYNC=1`.

## Como funciona

- **Vai junto com o lançamento:** fotos e PDFs são enviados antes da cópia. O servidor só aceita a versão nova com todos os comprovantes completos, então um lançamento nunca chega com o arquivo faltando.
- **Viaja uma vez:** o arquivo fica separado das versões. O mesmo conteúdo anexado em dois aparelhos ocupa um lugar só.
- **Internet caiu no meio:** o próximo envio continua pelos arquivos que faltam.
- **Enquanto recebe:** o status mostra "Recebendo comprovante 2 de 5". O arquivo é conferido por SHA-256 antes de gravar.
- **Comprovante excluído:** sai do servidor na versão seguinte, depois de uma hora do envio.
- **Trocar a chave** (remover um aparelho) envia todos os comprovantes de novo com a chave nova.

## Privacidade

O arquivo, o nome e o SHA-256 vão cifrados. No servidor, cada comprovante tem um identificador calculado com a chave, que não revela qual é o arquivo. O servidor vê a quantidade e o tamanho.

Cada comprovante é cifrado com AES-GCM. O nonce vem do conteúdo, por HMAC com uma chave própria: cifrar o mesmo arquivo de novo dá o mesmo resultado. Assim, um envio retomado ou feito por dois aparelhos não mistura pedaços de cifras diferentes.

## Limites

- Os mesmos do Finly: 10 MiB por arquivo, 200 comprovantes e 100 MiB por aparelho.
- No servidor: 200 MiB de texto cifrado por cofre. O banco gratuito tem 500 MB no total, então ele comporta poucos cofres cheios. Rever antes de liberar para mais pessoas.

## Arquivos

- `server/sync/handler.ts` e `schema.sql`: tabela `file_parts` e rotas `vaults/{id}/files`.
- `src/finance/sync/codes.ts`: cifra dos arquivos.
- `src/finance/sync/session.ts`: o que enviar e receber.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_sync_server.mjs` | Partes aleatórias | Versão só entra com comprovantes completos; limites, limpeza e acesso | Aprovado | Executado e aprovado |
| `check_sync_devices.mjs` | 3 aparelhos, 7 PDFs | Arquivos iguais em todos, mesmo com falha no meio, exclusão e arquivo alterado no servidor | Aprovado | Executado e aprovado |
| `check_sync_receipts_browser.py` | Fotos e PDF gerados | Abrem iguais no outro aparelho, nos dois sentidos, sem internet e após troca de chave | Aprovado | Executado e aprovado |

## Observações

- As cópias de segurança do aparelho guardam os dados, não os arquivos. Depois de usar **Limpar arquivos órfãos**, uma cópia antiga com comprovante excluído não pode mais ser restaurada sem um backup completo.
- Comprovantes excluídos continuam ocupando espaço no aparelho até essa limpeza, como já era antes.
