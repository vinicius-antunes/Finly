# Cartões · B: cartão visual em CSS (17/12)

Segunda de três etapas da tela Cartões ([etapa A](CARTOES_A_TELA.md)). Os botões de seleção viraram uma faixa de cartões desenhados só com CSS. Não há WebGL, animação contínua nem biblioteca nova. Este visual também é a reserva do efeito reflexivo da etapa C (celular, reduzir movimento, falha de WebGL).

## O que mudou

- `src/finance/cards/CardStrip.tsx` e `src/finance/cards/cards.css`.
- Cada cartão mostra o estado (Ativo, Limite baixo abaixo de 20% livre, Arquivado ou Formato antigo), "Fecha X · vence Y", o chip, o nome e, quando há limite cadastrado, o disponível e o limite. O Finly não guarda número de cartão, então nenhum número aparece.
- O cartão escolhido fica em tamanho cheio; os outros ficam menores e esmaecidos. No celular a faixa desliza de lado e o escolhido fica centralizado.
- Cor do metal: o modelo não tem campo de cor, então o tom sai de uma lista fixa de seis, escolhido pelo id do cartão (o mesmo cartão sempre tem a mesma cor). Nenhum dado novo é gravado.
- Os três temas usam o mesmo cartão (texto claro sobre metal colorido, como um cartão físico); no Claro a sombra fica mais suave. A moldura da tela, os textos e a barra de limite seguem os tokens de cada tema.
- Acessibilidade: cada cartão é um botão com o nome do cartão, `aria-pressed` no escolhido, foco visível e setas esquerda/direita para trocar. O desenho é decorativo (`aria-hidden`). O modo privacidade oculta os valores no cartão.
- Reduzir movimento (do sistema ou das Configurações) tira a transição de tamanho.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_cards_screen_browser.py` (ampliado) | Mesmos da etapa A | Dois cartões desenhados; o escolhido maior e com "Fecha 25 · vence 5" e disponível R$ 425,00; o outro sem limite; setas do teclado trocam o cartão; restante da etapa A igual | Conforme esperado | Aprovado |
| Conferência visual | Mesmos dados, Dark Aurora e Claro a 1440 px e Escuro Padrão a 390 px | Cartão legível nos três temas, sem rolagem lateral da página | Conforme esperado | Aprovado |
| `tsc -b`, `vite build`, suíte completa (`tests/run.py all`) | Fixtures existentes | Sem regressão | 117/117 | Aprovado |
