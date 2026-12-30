# Tela em branco depois de uma publicação

Relatado pelo Vinicius em 30/12/2026 no `finly-lab-indexeddb.pages.dev`, logo depois da publicação de `b989e2c`: tela vazia em toda abertura normal; com Ctrl + Shift + R abria.

**Causa.** O Console mostrou `zip-BrheOR6H.js` respondido como `text/html`. O nome é da própria versão `b989e2c`. O Cloudflare Pages responde a página inicial, com status 200, quando não encontra um arquivo. Enquanto a publicação ainda se espalha, um arquivo novo pode receber essa resposta. O service worker aceitava e guardava no cache da versão, e a tela ficava vazia até a versão seguinte. Os dados do IndexedDB não são afetados.

**Correção em `src/pwa/sw.template.js`.**

- A instalação confere tudo antes de guardar: página no lugar de arquivo, ou página que pede arquivos de outra versão, cancela a instalação. A versão em uso continua e o navegador tenta de novo na próxima checagem.
- Se a versão instalada já guardou essa mistura, a nova entra sem esperar o clique. A abertura seguinte funciona. Nenhuma página é recarregada por isso.
- Se o navegador troca de versão enquanto a página anterior ainda abre, o arquivo principal dela não existe mais. A página abre de novo uma vez, só com a tela vazia.

O Finly oficial usa o mesmo service worker e fica sujeito ao problema até receber esta correção.

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_pwa_mixed_deploy_browser.py` | Página antiga com lista nova, depois página nova sem o arquivo principal | A versão em uso continua abrindo; a nova entra quando completa | Conforme esperado em 6 rodadas | Aprovado |
| `check_pwa_mixed_deploy_browser.py` | Service worker anterior com o arquivo trocado pela página | Tela vazia reproduzida; a versão corrigida entra e a abertura seguinte funciona | Conforme esperado em 6 rodadas | Aprovado |
| `check_pwa_open_update`, `update`, `offline`, `install`, `mobile`, `check_security` | Base sintética | Sem regressão | Conforme esperado | Aprovado |

## Faixa de nova versão que não aparecia (30/12)

Depois de Ctrl + Shift + R, a página abre sem o service worker. A versão nova era baixada, mas a faixa só aparecia em páginas controladas por ele. O defeito é anterior à correção acima. Agora basta existir uma versão já instalada. O Finly também procura versão nova ao voltar para a janela e a cada 10 minutos (antes, só ao trocar de aba e a cada hora).

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_pwa_hard_reload_browser.py` | Página recarregada sem cache e versão nova publicada | A faixa aparece e o clique troca a versão | Falhava antes da mudança; conforme esperado depois | Aprovado |
