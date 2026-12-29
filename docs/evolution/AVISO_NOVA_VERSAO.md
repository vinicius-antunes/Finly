# Aviso de nova versão mais visível (28/12)

## Por que passava despercebido

- O aviso ficava no canto de baixo, com o mesmo visual dos outros avisos, e atrás da janela de lançamento.
- Recarregar a página não trocava a versão: a nova só entrava no clique ou ao fechar todas as abas.

## O que mudou

- **Faixa no topo de todas as telas** (`src/pwa/UpdateNotice.tsx`), abaixo da barra do topo e visível durante a rolagem. Substitui o aviso do canto. Telas sem barra do topo, como um erro ao abrir os dados, mostram a mesma faixa fixa.
- **Rascunho primeiro:** com um lançamento ou uma importação minimizados, o botão vira "Abrir lançamento" ou "Abrir importação". Campo digitado direto na tela e não salvo (Configurações e formulários) pede confirmação (`src/pwa/unsaved.ts`).
- **Atualização ao abrir** (`updateOnOpen` em `src/pwa/register.ts`): se a versão já terminou de baixar e só há uma aba do Finly, ela entra antes de a tela aparecer. Com outra aba aberta, ou em qualquer dúvida, nada muda e a faixa continua oferecendo o clique.

## Limites

- A primeira abertura depois de uma publicação ainda mostra a versão anterior enquanto a nova baixa; em seguida a faixa aparece.
- A versão que traz esta mudança ainda entra pelo aviso antigo.
- O Chrome às vezes segura a versão antiga até a página recarregar de novo. O Finly espera 1,5 s e faz essa recarga uma única vez, antes de mostrar a tela. Se ainda assim não trocar, abre normalmente e a faixa oferece o botão, sem recarregar sozinho depois.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_pwa_update_browser.py` | `entry-ledger`; `sw.js` trocado durante o uso | Duas abas: nada muda sem clique. Rascunho e campo digitado protegidos. Dados iguais | Conferido | Executado e aprovado |
| `check_pwa_open_update_browser.py` | `entry-ledger`; cinco versões seguidas, uma aba, Chrome sem depuração | Recarregar traz a versão nova sem clique, com no máximo uma recarga extra. Dados iguais | Conferido | Executado e aprovado |
| `check_pwa_mobile_browser.py` | Mesmo cenário, iPhone 13 e Pixel 7 simulados | Faixa cabe na tela e atualiza no toque | Conferido | Executado e aprovado |
| Revisão visual | Base fictícia | Três temas no PC, iPhone e Android, com e sem rolagem | Conferido | Executado e aprovado |
| iPhone e Android reais | Aparelhos | Faixa e atualização ao abrir | Não executado | Dependente de homologação manual |
