# Sincronização · Etapa 5 · Atualização automática

Data: 22/12/2026. Branch: `codex/finly-sync`. Só existe no build com `FINLY_EXPERIMENT_SYNC=1`.

## Como funciona

- **Quando atualiza:** ao abrir o Finly, ao voltar para ele, quando a internet volta, 2 segundos depois de uma gravação e a cada 30 segundos com a tela visível. Com o Finly fechado, nada acontece.
- **Sem internet:** a gravação continua local. O envio acontece depois, com o Finly aberto.
- **Quem está digitando:** com uma janela aberta ou minimizada, um campo em uso ou um formulário não salvo, a novidade espera.
- **Mesmo item nos dois:** aparece um aviso em qualquer tela, e a escolha é feita em Sincronização. Nada muda antes da resposta.
- **Backup restaurado ou dados limpos:** pergunta qual cópia vale para todos. Limpar um aparelho nunca apaga o outro sozinho.
- **Cópia de segurança:** antes de cada mudança recebida. Ficam a primeira de todas, a primeira de cada um dos últimos 5 dias com recebimento e a mais recente.
- **Status:** a barra do topo mostra "Atualizado há 2 min" no lugar de "Armazenamento local". No celular, onde essa barra não tem o texto, o status fica na tela Sincronização.

## Aparelhos conectados

A lista viaja dentro da cópia cifrada, então o servidor não sabe os nomes. **Remover** troca a chave: o aparelho removido perde o acesso na hora, mesmo sem colaborar. Com três ou mais aparelhos, os que ficam precisam conectar de novo. O código de recuperação muda.

A troca usa `POST vaults/{id}/successor`, que abre o cofre da nova chave sem código de ativação e só para quem tem a atual. Se a cópia antiga não puder ser apagada na hora, o aparelho tenta de novo a cada sincronização.

## Arquivos

- `src/finance/sync/session.ts`: o que enviar, receber, juntar ou perguntar.
- `src/finance/sync/connection.ts`: conexão e cópias de segurança.
- `src/finance/sync/replaced.ts`: lembra que a base inteira foi trocada.
- `src/finance/sync/describe.ts`: texto das perguntas.
- `src/finance/sync/ui/controller.ts` e `SyncRunner.tsx`: quando sincronizar e o que mostrar.
- `src/finance/sync/ui/Conflicts.tsx`: escolhas.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_sync_devices.mjs` | 3 aparelhos, 30 rodadas com faltas de internet | Todos terminam iguais, sem repetir nem perder | Aprovado | Executado e aprovado |
| Respostas perdidas, corrida entre aparelhos e envio interrompido | Os mesmos aparelhos | Continua de onde parou | Aprovado | Executado e aprovado |
| Limpeza e backup restaurado | Base com 14 lançamentos | Pergunta antes de valer para os outros | Aprovado | Executado e aprovado |
| Troca de chave | PC e celular | Celular removido sem acesso, dados dele mantidos, cópia antiga apagada | Aprovado | Executado e aprovado |
| `check_sync_auto_browser.py` | PC e celular simulados no Chromium | Dois sentidos, espera, sem internet, duas abas, escolha, cópia de segurança e remoção | Aprovado | Executado e aprovado |

Tempo de junção e uso em um celular real ainda não foram medidos.

## Observações

- Base com comprovantes não sincroniza até a etapa 6. O aviso aparece na tela Sincronização.
- Lançamentos parecidos criados nos dois aparelhos ficam os dois, com um aviso para conferir.
- As cópias de segurança ficam só no aparelho, sem senha, como os próprios dados.
