# Finly · Logo Design · Etapa 3 de 5

**3 de dezembro de 2026 · Branch `codex/finly-logo-design`**

![Comparativo do Intervalo original e refinado, com assinatura, reverso, escalas e simulações em Graphite Green.](refinamento-b/comparativo.png)

## Decisão

A versão final desta etapa é **Intervalo refinado**. Dois cantos de mesmo peso, em rotação de 180°, delimitam um espaço central aberto. A versão anterior já preservava esse espaço a 16 px, mas cobria menos área e dependia mais do nome para identificação. O refinamento aumenta a área visível, dá aos cortes um ângulo comum e repete esse ângulo discretamente no F de Finly. A assinatura usa a mesma base em Plus Jakarta Sans, com o símbolo mais próximo da palavra e equilibrado em altura. [Etapa 2](ETAPA_02_CONCEITOS.md) · [Símbolo original](conceitos/b-simbolo.svg) · [Assinatura original](conceitos/b-assinatura.svg)

A descoberta automática da skill permanece sem confirmação nesta sessão. Apliquei diretamente o procedimento de construção, renderização e revisão do `SKILL.md` local. [Logo Design Skill](../../.agents/skills/logo-design/SKILL.md)

## Refinamento

| Rodada | Alteração | Resultado |
| --- | --- | --- |
| 1 · Peso | A espessura das peças passou de 40 para 44 unidades na grade de 256. As margens diminuíram. | Obteve a maior cobertura a 16 px. As terminações retas aproximavam o desenho de cantos de enquadramento. [SVG](refinamento-b/iteracoes/01-peso.svg) |
| 2 · Chanfros | Os cortes principais passaram a 45°, com arcos de raios 42 e 8 nas quinas e chanfros mais longos nas hastes internas. | O ritmo dos cortes ficou mais claro. Os chanfros grandes abriam demais as extremidades no desenho ampliado. [SVG](refinamento-b/iteracoes/02-chanfros.svg) |
| Final · Intervalo | Reduzi os chanfros das hastes de 16 para 8 unidades e alinhei as terminações com as faces internas. | Mantém a cobertura da segunda rodada a 16 px e preserva o desenho dos dois cantos ampliado. [Símbolo final](refinamento-b/simbolo.svg) · [Assinatura final](refinamento-b/assinatura.svg) |

## Validação

- `svg_audit.py` avaliou o original, as duas rodadas e os SVGs finais. O símbolo final obteve **100/100** na heurística, sem ocorrências. A assinatura obteve **99/100**, com aviso informativo sobre a precisão decimal dos contornos tipográficos.
- Renderizei e inspecionei os quatro desenhos em preto sobre fundo claro com Inkscape. As 16 imagens tinham as dimensões esperadas, de 16 a 256 px, e preservaram duas regiões separadas com limiar alfa de 50%. A 16 px, o original ocupou 54 pixels e o refinado, 68, divididos igualmente entre os blocos. O dado mede cobertura, não reconhecimento por usuários.
- O comparativo mostra o positivo, o branco reverso e uma aproximação RGB do Graphite Green. A aba usa um desenho rasterizado a 16 px, e o ícone de aplicativo, a 64 px. A folha temporária do `preview_sheet.py` abriu no Chromium com 68 imagens incorporadas e nenhuma falha de carregamento.
- Os testes `check_agent_setup.py` e `check_public_release.py` passaram.

[Comparativo em PNG](refinamento-b/comparativo.png) · [Prévia do símbolo](refinamento-b/previa-simbolo.png) · [Prévia da assinatura](refinamento-b/previa-assinatura.png)

## Para a Etapa 4

Se a direção for aprovada, usar a assinatura para apresentar a marca em contextos novos e verificar se o símbolo isolado ganha associação com o nome. O comparativo oferece simulações, e o peso reverso, as cores definitivas nos três temas e os tamanhos mínimos podem ser definidos durante o kit. A instalação local contém metadados de referências, com os SVGs de terceiros excluídos. A comparação visual externa e a verificação formal de anterioridade seguem pendentes.
