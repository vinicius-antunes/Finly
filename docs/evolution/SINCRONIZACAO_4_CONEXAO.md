# Sincronização · Etapa 4 · Criptografia e conexão

Data: 22/12/2026. Branch: `codex/finly-sync`. A tela só existe no build com `FINLY_EXPERIMENT_SYNC=1`, aceito em `finly-lab-sync.pages.dev` e no endereço local de testes. Vem desligada. O `finly-app` e o `finly-lab-indexeddb` não mudam.

## Como funciona

- **Ligar:** no aparelho que já tem os dados, com o código de ativação do projeto de testes. O Finly mostra o código de recuperação e envia a primeira cópia.
- **Conectar o celular:** o PC mostra um QR code e o celular lê com a câmera, dentro do Finly. O código por escrito fica recolhido, para quando a câmera não funcionar.
- **Conectar o PC:** o celular mostra um código e o PC só digita, sem opção de câmera (pedido do Vinicius em 22/12).
- O código vale 5 minutos e uma vez, nos dois sentidos.
- **Aparelho com dados:** a pessoa confirma a troca, pode baixar um backup, e a base anterior vira ponto de recuperação.
- **Recuperar:** sem nenhum aparelho, só o código de recuperação abre a cópia.
- **Sair:** desconectar só este aparelho ou apagar a cópia do servidor para todos.

Nesta etapa a cópia é enviada ao ligar e ao conectar um aparelho. O que for lançado depois não passa sozinho; isso é a etapa 5.

## Segurança

| Item | Escolha |
|---|---|
| Segredo | 160 bits aleatórios, criados no aparelho. O código de recuperação é esse segredo escrito em 32 caracteres, mais 4 de conferência |
| Chaves | HKDF-SHA-256 separa o identificador do cofre, a senha de acesso e a chave da cópia |
| Cópia | gzip e AES-256-GCM, presa ao cofre e ao número da versão |
| Código de conexão | 80 bits aleatórios, com PBKDF2 de 600 mil rodadas. Cifra o segredo durante a entrega |
| Servidor | Guarda identificadores, tamanhos, datas e conteúdo cifrado. Ler um código de conexão o apaga. 10 erros em 15 minutos bloqueiam a rede |
| Cabeçalhos | Só este build libera `camera=(self)` e `connect-src 'self'` |

O segredo fica no IndexedDB do aparelho, em uma base separada, sem senha, como os próprios dados do Finly. Quem abre o Finly em um aparelho conectado também consegue ver o código de recuperação. Desconectar um aparelho não troca a chave: para tirar o acesso de um celular perdido, apague a cópia do servidor e ligue de novo.

## Arquivos

- `src/finance/sync/codes.ts`: segredo, códigos e cifra.
- `src/finance/sync/server.ts`: chamadas ao servidor.
- `src/finance/sync/connection.ts`: o que este aparelho guarda.
- `src/finance/sync/session.ts`: ligar, conectar, recuperar e sair.
- `src/finance/sync/ui/`: tela, QR code e câmera.
- `server/sync/handler.ts` e `schema.sql`: códigos de conexão, na tabela `pairings`.
- Biblioteca nova: `qr` 0.7.2 (MIT ou Apache-2.0), sem dependências. Licença em `docs/licenses/qr.txt`.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_sync_connection.mjs` | 2 lançamentos fictícios, banco em memória | Banco sem texto legível; código usado, vencido, trocado ou cancelado recusado; cópia alterada recusada; resposta perdida não cria outro cofre | Aprovado | Executado e aprovado |
| `check_sync_browser.py` | PC, celular e tablet simulados no Chromium | QR code lido por câmera simulada, PC conectado pelo código do celular, troca com backup, sem internet, recuperação, saída | Aprovado | Executado e aprovado |
| `check_experimental_build_policy.mjs` | Combinações de variáveis | Sincronização recusada fora do laboratório dela | Aprovado | Executado e aprovado |
| Build normal | Nenhum | Sem código da sincronização e com `_headers` idêntico | Aprovado | Executado e aprovado |

Câmera e instalação em um celular real ainda não foram testadas.

## Observações

- Base com comprovantes é recusada antes de qualquer envio, até a etapa 6.
- Se outro aparelho já enviou uma cópia mais nova, este não envia por cima. O aparelho novo recebe a mais nova.
- Cada aparelho guarda a última cópia em comum, que a etapa 5 usa na junção.
