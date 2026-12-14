# Fase 5 · Etapa 5B · Finly instalável

## O que foi entregue

- **Manifesto** em `public/manifest.webmanifest`. Define nome "Finly", abertura em janela própria (`standalone`), início em `/`, idioma pt-BR e as cores da marca.
- **Ícones** gerados do `favicon.svg` atual por `scripts/pwa-icons.py`, sem mudar a marca: 192 e 512 px, uma versão *maskable* de 512 px com margem (o Android pode recortar em círculo) e `apple-touch-icon` de 180 px para o iPhone.
- **iPhone:** o `index.html` ganhou o `apple-touch-icon` e as meta tags `apple-mobile-web-app-capable`, `apple-mobile-web-app-title` ("Finly") e `apple-mobile-web-app-status-bar-style` (`black`, para o conteúdo não ficar embaixo da barra de status).
- **CSP:** entrou `manifest-src 'self'`. O `connect-src` da página não mudou, porque o teste de segurança exige que a página não faça requisições ao próprio site. O service worker da 5C vai ter uma CSP própria no `_headers`.
- **Laboratório:** o build experimental reescreve o manifesto como "Finly Lab", para não ser confundido com o Finly estável quando instalado.

## Como instalar (depois do merge para a `main`)

- **Android (Chrome):** menu ⋮ → "Instalar app".
- **Computador (Chrome ou Edge):** ícone de instalar na barra de endereço.
- **iPhone (Safari):** Compartilhar → "Adicionar à Tela de Início". No iPhone, o app instalado tem uma base separada da do Safari, então é preciso restaurar um backup nele.

Ainda não abre sem internet. Isso fica para a 5C.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_pwa_install_browser.py` | Build público com `_headers` | Manifesto servido como `manifest+json`, ícones PNG com o tamanho declarado, ícone do iPhone 180×180, meta tags, sem bloqueio de CSP e `Page.getInstallabilityErrors` do Chromium vazio | Sem erros de instalação | Executado e aprovado |
| `check_security.mjs` | `_headers` | `manifest-src 'self'` presente e `connect-src` só com o Banco Central | Conferido | Executado e aprovado |
| `check_security_browser.py` | Build público | A página continua sem poder buscar o próprio site | Conferido | Executado e aprovado |
| Build do laboratório | `--mode experimental` | Manifesto com "Finly Lab" | Conferido | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 73 de 75 na primeira rodada (os 2 de segurança pegaram o `connect-src 'self'`, que foi revertido). Os 2 repetidos e aprovados | Executado e aprovado |
| Instalação no Android, no PC e no iPhone | Aparelhos do Vinicius | O app aparece com o ícone e o nome | Não executado | Dependente de homologação manual (5E) |
