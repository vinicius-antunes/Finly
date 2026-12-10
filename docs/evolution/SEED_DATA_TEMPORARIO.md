# Base fictícia temporária do Finly

O build do laboratório preenche automaticamente um perfil vazio. A data do primeiro acesso define a janela, com o mês atual, cinco meses anteriores e três meses seguintes de previsões. A base usa os comandos e validadores de lançamentos, faturas, acordos, recorrências e Porquinho. Taxas históricas fictícias de rendimentos são movimentações confirmadas do cenário. O cache público de CDI é consultado pelo fluxo normal.

## Build e acesso

Node.js 24, dependências instaladas e origem explícita. Para testar neste computador:

```sh
FINLY_EXPERIMENT_ORIGIN=http://127.0.0.1:4174 npm run build -- --mode experimental --outDir /tmp/finly-lab-dist --emptyOutDir
npm run preview -- --host 127.0.0.1 --port 4174 --strictPort --outDir /tmp/finly-lab-dist
```

O endereço local autorizado é `http://127.0.0.1:4174`. No Cloudflare Pages, o projeto experimental usa `https://finly-evolution.pages.dev` com a branch `codex/finly-evolution`. Defina `FINLY_EXPERIMENT_ORIGIN=https://finly-evolution.pages.dev`, Node.js 24, build `npm run build -- --mode experimental` e saída `dist`. Outros projetos de laboratório podem usar uma origem no formato `https://finly-lab-<nome>.pages.dev`. O build recusa outra origem em execução. O build comum usa `npm run build`.

Se a prévia do GitHub Actions exibir o aviso de origem, abra o endereço canônico `https://finly-evolution.pages.dev`. A URL de prévia por commit tem outro hostname. No endereço canônico, use `/build-info.json` para conferir a branch, o commit e o ambiente `experimental`.

## Isolamento

A base e as preferências usam chaves com prefixo `finly-lab-v1:`. Comprovantes usam o IndexedDB `finly-lab-v1:finly-receipts`. Eventos entre abas e a trava de escrita usam o mesmo escopo. O código ignora a chave legada sem lê-la, e a distribuição do laboratório omite a página legada e seu script de tema. Os backups incluem identidade de perfil. O importador atual rejeita arquivos de outro perfil, inclusive no build estável.

A inicialização usa Web Locks e o marcador `finly-lab-v1:seed-initialized-v1`. Se a base experimental já existir, mantém a versão que encontrou. Alterações e exclusões pela interface não recriam os registros iniciais. O build de produção normal conserva suas chaves originais e sua inicialização vazia.

## Ensaio local com IndexedDB

A 4.1C.2C adiciona um opt-in para testes sintéticos locais. Em um perfil descartável do navegador, execute:

```sh
FINLY_EXPERIMENT_INDEXEDDB=1 FINLY_EXPERIMENT_ORIGIN=http://127.0.0.1:4174 npm run build -- --mode experimental --outDir /tmp/finly-indexeddb-lab --emptyOutDir
npm run preview -- --host 127.0.0.1 --port 4174 --strictPort --outDir /tmp/finly-indexeddb-lab
```

Use um perfil separado para comparar o build experimental anterior na mesma origem. O modo ativo emprega o banco `finly-lab-v1:finly-financial-state`. Se encontrar uma base experimental v2, solicite e verifique o backup pelo fluxo de adoção. O opt-in continua exclusivo do laboratório local. Nesse modo, a API de confirmação do Importador usa a autoridade transacional. A configuração atual do Cloudflare mantém o modo experimental anterior. Para testar a transição, use duas origens do laboratório e restaure explicitamente um ZIP sintético verificado, preservando a base de origem. [Validação e procedimento para ativação hospedada](FASE_04_ETAPA_01C2D_VALIDACAO_INDEXEDDB.md)

## Retirada ao final da Fase 5

Feche as abas do laboratório após exportar apenas o que for necessário para registro do experimento. Remova o modo experimental do build, o inicializador de `src/experimental/seed.ts` e as referências específicas à base temporária. Preserve os testes sintéticos permanentes e seus cenários. Na origem de laboratório autorizada, descarte apenas chaves iniciadas por `finly-lab-v1:` e os bancos IndexedDB `finly-lab-v1:finly-receipts` e `finly-lab-v1:finly-financial-state` quando presentes. Em origem compartilhada, preserve todas as outras chaves e bancos, inclusive `finly-v2` e `saldoclaro-v1`. Verifique uma instalação estável vazia e outra com dados antes da entrega definitiva.
