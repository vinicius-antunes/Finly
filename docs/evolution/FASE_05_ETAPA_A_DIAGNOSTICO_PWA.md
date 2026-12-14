# Fase 5 · Etapa 5A · Diagnóstico da PWA (só leitura)

Data: 14/12/2026. Nenhum arquivo do app foi alterado nesta etapa.

## Situação atual

| Item | Hoje | O que falta para a PWA |
| --- | --- | --- |
| Manifesto (`manifest.webmanifest`) | Não existe | Nome, cores, `display: standalone`, `start_url` e ícones |
| Ícones | Só `favicon.ico` e `favicon.svg` em `public/brand` | PNG 192 e 512, versão "maskable" para Android e `apple-touch-icon` 180 para iPhone |
| Service worker | Não existe | Guardar os arquivos do app para abrir sem internet e controlar as atualizações |
| CSP em `public/_headers` | `default-src 'none'`, `worker-src 'self' blob:`, `connect-src` só com o Banco Central | Falta `manifest-src 'self'`, senão o navegador bloqueia o manifesto. O service worker precisa de `connect-src 'self'` para baixar os arquivos do próprio site |
| Tamanho do build | 2,5 MB em 44 arquivos (`dist`) | Cabe inteiro no cache do service worker |
| Persistência dos dados | IndexedDB no `finly-app`, sem `navigator.storage.persist()` | Pedir armazenamento persistente para o navegador não apagar os dados quando faltar espaço |
| Indicadores (BCB) | Já funcionam sem internet: usam cache e mostram "indisponível" | Nada; o service worker não deve guardar respostas do Banco Central |
| Várias abas | O IndexedDB já avisa quando outra aba bloqueia a abertura | A atualização não pode trocar a versão com outra aba gravando |
| Build de laboratório | Origem própria (`finly-lab-indexeddb`) | Pode ter a PWA também; cada endereço tem seu próprio cache, sem misturar |
| Versão publicada | `build-info.json` com commit e data | Usar o commit como versão do cache |

## Decisões propostas

1. **Service worker próprio, sem biblioteca nova.** Um plugin pequeno no `vite.config.ts` gera a lista de arquivos do build (com o commit como versão). Assim não entra Workbox nem outra dependência, e o comportamento fica todo no código do Finly.
2. **Atualização só com o seu clique.** A versão nova baixa em segundo plano e fica esperando. O Finly mostra "Nova versão disponível · Atualizar". Nada troca no meio de uma gravação, e a troca só acontece quando não há outra aba gravando.
3. **Sem cache de dados.** O service worker guarda só os arquivos do app. Os dados continuam no IndexedDB, e as consultas ao Banco Central não passam pelo cache.
4. **Pedir armazenamento persistente** ao abrir o app instalado, e mostrar o resultado no Diagnóstico.
5. **Ícones a partir do `favicon.svg` atual**, sem mudar a marca.

## Riscos

- **Versão presa:** um service worker com erro pode manter uma versão antiga aberta. Mitigação: o `sw.js` nunca entra no cache (`Cache-Control: no-cache` no `_headers`), e há um teste que publica uma versão nova e confere a troca.
- **Duas versões ao mesmo tempo:** uma aba antiga e uma nova gravando juntas. Mitigação: a troca espera o clique e usa o bloqueio de abas que já existe.
- **Safari no iPhone:** a instalação é pelo menu "Adicionar à Tela de Início", sem botão automático. O Finly vai mostrar essa instrução.

## Plano das próximas etapas

| Etapa | Entrega |
| --- | --- |
| 5B | Manifesto, ícones e CSP. O Finly fica instalável |
| 5C | Service worker: abre sem internet |
| 5D | Atualização segura com aviso e armazenamento persistente |
| 5E | Validação: testes de navegador offline e de atualização, e homologação manual no seu celular |

## Testes desta etapa

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Leitura do código e do build | Build público atual | Levantar o que falta | Tabela acima | Executado e aprovado |
