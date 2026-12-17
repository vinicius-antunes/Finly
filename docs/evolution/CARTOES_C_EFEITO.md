# Cartões · C: efeito reflexivo no cartão escolhido (17/12)

Última etapa da tela Cartões ([A](CARTOES_A_TELA.md), [B](CARTOES_B_VISUAL.md)). O cartão escolhido ganha metal escovado em WebGL que inclina e brilha seguindo o mouse, adaptado do React Bits Reflective Card (David Haz, `src/ts-tailwind/Components/ReflectiveCard`, consultado em 17/12/2026; licença MIT + Commons Clause em `docs/licenses/react-bits.txt`).

## O que foi adaptado

- `src/components/visual/ReflectivePlate.tsx`, carregado só quando a tela Cartões abre em condições de usar o efeito (arquivo separado de cerca de 4 KB compactado).
- Mantido do original: o shader da placa (sala de estúdio, softbox, chanfro, grão escovado, brilho no ponteiro) e a mola da inclinação.
- Retirado: webcam, vídeo de fundo, as passagens de captura e desfoque que só servem a eles, a animação de entrada, os ícones Hugeicons e o conteúdo de exemplo. Nada pede câmera nem baixa arquivo.
- A cor do metal é a mesma da etapa B (pelo id do cartão), e o texto do cartão continua em HTML por cima do canvas, então leitor de tela, privacidade e testes não mudam.

## Quando o efeito aparece

- Só no cartão escolhido (um único contexto WebGL; o Light Rays do Dark Aurora segue com o dele).
- Só em tela com mais de 600 px e mouse (`pointer: fine`), sem economia de dados, sem reduzir movimento (sistema ou Configurações) e com WebGL2.
- Em qualquer outro caso, ou se o contexto WebGL se perder, fica o cartão em CSS da etapa B. No celular e no PWA do iPhone o efeito não carrega.

## Desempenho

- Desenha só enquanto algo se move: parado, zero quadros. Ao passar o mouse, desenha até a mola e o brilho assentarem (cerca de 3 s depois de sair) e para.
- Pausa quando o cartão sai da tela ou a aba fica oculta. Resolução limitada a 1,5x.
- Medição local (Chromium sem GPU): 0 quadros em 3 s parado; cerca de 200 quadros durante 1 s de mouse mais a volta; depois volta a 0.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_cards_screen_browser.py` (ampliado) | Mesmos das etapas A e B | Um único canvas no cartão escolhido a 1440 px; mouse inclina o cartão e ele volta ao sair; trocar de cartão leva o efeito junto | Conforme esperado | Aprovado |
| Mesmo teste, reservas | Reduzir movimento, `WebGL2RenderingContext` removido, celular 390 px com toque | Nenhum canvas, os dois cartões em CSS, sem erro | Conforme esperado | Aprovado |
| Contagem de quadros | Mesmos dados | Nenhum desenho com a tela parada | 0 em 3 s | Aprovado |
| Conferência visual | Dark Aurora, Escuro Padrão e Claro | Metal legível e inclinação visível | Conforme esperado | Aprovado |
| `tsc -b`, `vite build`, suíte completa (`tests/run.py all`) | Fixtures existentes | Sem regressão | 114/117 na rodada com 3 em paralelo; as 3 que falharam (`check_security_browser.py` por falha de rede na cotação, `check_entries_browser.py` e `check_finance_browser.py` por tempo esgotado em telas fora de Cartões) passaram ao rodar de novo sozinhas | Aprovado, com intermitência anotada |
