# Tipos de lançamento no celular (29/12/2026)

Pedido do Vinicius: no iPhone, Despesa, Receita, Cartão, Reembolso e Transferência ficavam espremidos na barra do "Novo lançamento". Entre abreviar e deslizar, ficou a barra que desliza.

- Até 600 px, os nomes aparecem inteiros em uma linha que desliza para o lado. O respiro acompanha a largura da tela para sempre sobrar uma palavra cortada na ponta. A ponta com opção escondida fica esmaecida; no começo e no fim da linha, o esmaecido some daquele lado.
- Ao escolher uma opção, ela vai para o centro. Com "reduzir movimento" ligado no aparelho, a barra vai direto, sem animação.
- Vale também para o formulário aberto pela tela Lançamentos, que até 480 px usava duas linhas.
- No PC, nada muda.

Teste: `check_entry_type_tabs_browser.py` (oito larguras de celular, de 320 a 440 px, e 1440 px).
