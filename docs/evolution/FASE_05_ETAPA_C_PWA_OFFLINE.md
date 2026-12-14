# Fase 5 · Etapa 5C · Abrir sem internet

## O que foi entregue

- **Service worker** (`src/pwa/sw.template.js`). O build gera `dist/sw.js` com a lista de todos os arquivos do build e uma versão, que é o SHA-256 dos arquivos. A versão só muda quando algum arquivo muda.
- **O que ele guarda:** somente os arquivos do app (HTML, JS, CSS, ícones e legado). Os dados financeiros continuam no IndexedDB/localStorage. As consultas ao Banco Central não passam por ele, e `build-info.json` sempre vem da rede.
- **Como responde:** arquivos do app saem do cache. Uma navegação sem internet abre a página guardada. `/x/index.html` é guardado como `/x/`, porque o Cloudflare redireciona e uma resposta redirecionada não pode responder a uma navegação.
- **Registro:** só no build de produção, depois do carregamento e da conferência de endereço. Se o registro falhar, o app segue normal.
- **Cabeçalhos:** `/sw.js` ganhou uma CSP própria (`connect-src 'self'`, para baixar os arquivos do site) e `Cache-Control: no-cache`, com o `! Content-Security-Policy` documentado pelo Cloudflare Pages. A CSP da página não mudou.
- **Testes locais:** `tests/pages_headers.py` agora aplica as regras por caminho na ordem do arquivo, juntando valores e respeitando o `!`, como o Cloudflare.
- **Atualização:** por enquanto vale o padrão do navegador. A versão nova entra quando todas as abas do Finly forem fechadas. O aviso "Nova versão disponível · Atualizar" fica para a 5D.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_pwa_offline_browser.py` | `entry-ledger` | O service worker controla a página e guarda exatamente os 48 arquivos do build. Sem internet: recarregar e abrir Visão geral, Lançamentos, Investimentos, Configurações, o legado e uma aba nova. Dados iguais antes e depois. `sw.js` com CSP própria e sem cache | Conferido | Executado e aprovado |
| Build do laboratório | `--mode experimental` | `sw.js` sem os arquivos que o laboratório remove | Conferido | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas, agora com o service worker ativo em todos os testes de navegador | 75 de 76. O teste novo usava uma espera que a CSP bloqueia; ajustado e repetido 3 vezes | Executado e aprovado |
| `check_security.mjs`, `check_security_browser.py`, `check_public_release.py` | `_headers` e build público | A página continua sem buscar o próprio site | Conferido | Executado e aprovado |
| Uso sem internet no celular e no PC | Aparelhos do Vinicius | Abrir com o modo avião | Não executado | Dependente de homologação manual (5E) |
