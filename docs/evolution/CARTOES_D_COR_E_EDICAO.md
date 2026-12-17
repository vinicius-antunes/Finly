# Cartões · D: cor do cartão e edição pela tela Cartões (17/12)

Pedido depois da etapa C ([A](CARTOES_A_TELA.md), [B](CARTOES_B_VISUAL.md), [C](CARTOES_C_EFEITO.md)): escolher a cor do cartão e editar os dados dele depois de cadastrado.

## O que mudou

- **Modelo:** `Card.color` opcional, só com uma das 8 cores prontas de `src/finance/entry-system/credit/colors.ts` (grafite, azul, verde, vinho, índigo, bronze, petróleo, roxo). Sem o campo, a cor é a automática da etapa B. `schema.ts` recusa qualquer outro valor ("Cor de cartão inválida"), inclusive em backup adulterado.
- **Backup:** a cor vai junto com o cartão no backup normal. Backups antigos, sem cor, continuam válidos e abrem com a cor automática.
- **Tela Cartões:** botão "Editar cartão" abaixo da faixa. Abre um diálogo com nome, limite, fechamento, vencimento, regra da compra no fechamento e cor. Salva por `configureCard`, o mesmo caminho de Gerenciar cartões. O aviso no diálogo lembra que fechamento e vencimento novos valem só para as próximas compras.
- **Gerenciar cartões:** o formulário de cadastro e edição ganhou o mesmo seletor de cor (`src/finance/cards/CardColorPicker.tsx`).
- A cor escolhida vale para o cartão em CSS e para o efeito metálico.
- A conta do cartão continua sem troca depois de ter lançamentos (regra existente).

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_card_color.mjs` (novo) | `syntheticCreditState` | Base sem cor válida; cada uma das 8 cores grava e sobrevive ao JSON do backup sem mudar outro campo nem lançamento; cor fora da lista e backup adulterado recusados; voltar para automática remove o campo | Conforme esperado | Aprovado |
| `check_cards_screen_browser.py` (ampliado) | Mesmos das etapas anteriores | "Editar cartão" com Automática marcada; escolher Vinho e limite R$ 600,00 grava `color: "vinho"` e `limitCents: 60000`, cartão fica vinho, disponível R$ 525,00, nenhum lançamento muda, cor fica após recarregar; Gerenciar cartões mostra Vinho e volta para Automática | Conforme esperado | Aprovado |
| Conferência visual | Dark Aurora 1280 px e Claro 390 px | Diálogo legível, cores em linhas que quebram no celular | Conforme esperado | Aprovado |
| `tsc -b`, `vite build`, suíte completa (`tests/run.py all`) | Fixtures existentes | Sem regressão | 118/118 | Aprovado |
