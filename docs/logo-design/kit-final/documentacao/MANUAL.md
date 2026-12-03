# Identidade visual do Finly

## Marca e construção

**Intervalo** representa organização pelo espaço entre dois cantos abertos. O símbolo usa uma grade de 256 × 256, com dois blocos de 44 unidades em rotação de 180°, arcos externos de raio 42 e internos de raio 8, cortes a 45° e chanfros internos de 8 unidades. A assinatura usa a Plus Jakarta Sans em peso 700, com o recorte aprovado na letra F. Nos SVGs, cada letra é um contorno vetorial independente de fontes instaladas. A assinatura horizontal mantém a composição aprovada. A vertical centraliza os mesmos contornos tipográficos sob o símbolo. [Aprovação geométrica](../../ETAPA_03_REFINAMENTO_B.md) · [Licença da fonte](PLUS_JAKARTA_SANS_OFL.txt)

## Paleta

Os pares abaixo foram obtidos dos tokens reais `--primary` e `--background` em Chromium. HEX e RGB são as conversões renderizadas em sRGB. OKLCH registra os tokens de origem. O contraste é a razão de luminância relativa do par sRGB.

| Tema e função | HEX | RGB | OKLCH | Contraste do par |
| --- | --- | --- | --- | --- |
| Graphite Green · marca | `#00FF96` | 0, 255, 150 | `oklch(.8786 .216 155.299)` | 12,91:1 |
| Graphite Green · fundo | `#1A1B1E` | 26, 27, 30 | `oklch(.2223 .006 271.1393)` | |
| Escuro Padrão · marca | `#BECBC2` | 190, 203, 194 | `oklch(.83 .02 155)` | 10,98:1 |
| Escuro Padrão · fundo | `#141414` | 20, 20, 20 | `oklch(.19 0 0)` | |
| Claro · marca | `#006133` | 0, 97, 51 | `oklch(.43 .11 155)` | 7,49:1 |
| Claro · fundo | `#FDFDFD` | 253, 253, 253 | `oklch(.994 0 0)` | |
| Monocromático preto | `#000000` | 0, 0, 0 | `oklch(0 0 0)` | 21:1 sobre branco |
| Monocromático branco | `#FFFFFF` | 255, 255, 255 | `oklch(1 0 0)` | 21:1 sobre preto |

## Proteção, escala e fundos

Reserve ao redor da arte pelo menos um quarto da largura visível do símbolo, medido a partir do contorno mais externo. Nas assinaturas, use o mesmo módulo de folga também ao redor do nome. Os favicons têm enquadramento próprio para escala reduzida.

Use o símbolo isolado a partir de 16 px de tamanho nominal em mídia digital. Como ponto de partida para a integração, use pelo menos 112 px de largura para a assinatura horizontal, 80 px para a vertical e 64 px para a tipográfica. Confira a leitura no contexto final antes de reduzir esses tamanhos. Preserve a proporção, a orientação, o intervalo e o peso dos blocos. Evite esticar, inclinar, redesenhar, cercar com contorno, adicionar sombra ou aplicar sobre imagem com pouco contraste. Em fotografia, coloque a versão positiva ou reversa sobre uma superfície sólida adequada.

## Aplicações

- **Finly.** Para a futura integração, selecione o SVG com sufixo `graphite`, `dark` ou `light` conforme o tema. Use texto alternativo `Finly` quando a imagem identificar o produto sozinha e texto alternativo vazio quando o mesmo nome já estiver ao lado. O favicon verde sobre grafite conserva o contraste do desenho em abas claras e escuras. Para uma futura versão instalável, use as versões com fundo e reserve `maskable-512.png` para a finalidade maskable. A arte colorida transparente é destinada a superfícies escuras.
- **GitHub.** A assinatura horizontal é a opção para o README. Use a versão Claro para fundos claros e a branca para fundos escuros, ou adote uma superfície sólida de contraste previsível. Prefira caminho relativo para assets no mesmo repositório e texto alternativo `Finly`. Para avatar em contexto de recorte, use o ícone de fundo com folga. A prancha inclui uma simulação. [Apresentação](../apresentacoes/identidade-finly.png)
