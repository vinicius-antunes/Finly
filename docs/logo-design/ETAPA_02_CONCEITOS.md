# Finly · Logo Design · Etapa 2 de 5

**3 de dezembro de 2026 · Branch `codex/finly-logo-design`**

![Comparativo das propostas F em Corte, Intervalo e Traço final. Cada coluna mostra símbolo, assinatura, versão reversa, escalas e aplicações simuladas.](conceitos/comparativo.png)

## 1. Briefing

Finly é um aplicativo local de controle financeiro pessoal para quem organiza dinheiro, compromissos e metas. A marca deve parecer moderna, organizada, confiável, minimalista e sofisticada. A premissa foi que a aba do navegador seria o teste mais exigente de identificação. A assinatura usa a Plus Jakarta Sans do projeto como base, e os símbolos precisam funcionar nos temas Graphite Green, Escuro Padrão e Claro.

A descoberta automática da skill segue sem confirmação neste ambiente. A etapa aplicou diretamente o `SKILL.md`, as referências de construção e os scripts locais, conforme o procedimento da Etapa 1. [Instalação](ETAPA_01_INSTALACAO.md) · [Logo Design Skill](../../.agents/skills/logo-design/SKILL.md)

## 2. Pesquisa

No recorte `payments-fintech`, a consulta retornou 37 referências. Dessas, 11 eram classificadas como azuis, 8 como abstratas e 8 como marcas tipográficas. A busca por “window” ajudou a excluir janelas em quatro painéis. O mapa de palavras ligou **organização** a margens e intervalos, **clareza** a recorte e espaço livre, e **Finly** à inicial F e à cauda do y. O recorte evitou moedas, cifrões, gráficos, escudos, setas e roxo.

A análise do catálogo usou somente metadados. Os arquivos de marcas de terceiros e a galeria visual estão ausentes desta instalação. A folha fez a comparação entre as três propostas do Finly. A comparação visual lado a lado com marcas externas e a busca formal de anterioridade ficam em aberto. [Catálogo](../../.agents/skills/logo-design/assets/library/catalog.json)

## 3. Exploração e seleção

Notas de 1 a 5 para originalidade, legibilidade, simplicidade, distinção e adequação, nessa ordem. A seleção privilegiou três leituras diferentes, da inicial ao símbolo abstrato e à assinatura tipográfica.

| Ideia | Construção resumida | Notas |
| --- | --- | --- |
| **A · F em Corte** | Um F maciço, com ombro contínuo e dois cortes que abrem as hastes. | 4 / 5 / 5 / 4 / 5 |
| **B · Intervalo** | Dois cantos opostos delimitam um espaço sem fechá-lo. | 5 / 4 / 5 / 5 / 4 |
| **C · Traço final** | A cauda recortada do y de Finly vira um símbolo próprio. | 4 / 4 / 5 / 4 / 5 |
| Folha partida | Um vinco divide uma folha em duas margens de espessuras diferentes. | 3 / 4 / 4 / 3 / 4 |
| Entrelinhas | Dois filetes moldam um corredor vazio numa página imaginária. | 4 / 3 / 4 / 4 / 4 |
| Ponto deslocado | O pingo do i se afasta até a margem da assinatura. | 3 / 2 / 5 / 2 / 3 |
| Dobra dupla | Uma fita curta gira e termina em dois patamares horizontais. | 3 / 3 / 3 / 3 / 4 |
| Junta seca | Uma fenda reta separa duas peças como uma junção sem sobreposição. | 4 / 3 / 4 / 3 / 3 |
| Livro de lado | A lombada e uma página formam uma silhueta de perfil. | 2 / 4 / 4 / 2 / 3 |
| Ligadura inicial | F e i compartilham o topo, com uma abertura no encontro das letras. | 4 / 2 / 3 / 4 / 4 |

## 4. Construção e refinamento

Os símbolos foram construídos em preto com geometria vetorial original numa grade de 256 × 256. A e C usam um contorno contínuo. B usa dois subcontornos de um mesmo caminho. As assinaturas usam contornos da Plus Jakarta Sans, com o y redesenhado em C. [Iterações](conceitos/iteracoes/)

| Proposta | Versão 1 → 2 | Versão 2 → apresentação |
| --- | --- | --- |
| A | Aumentei as aberturas e diferenciei o comprimento das hastes. | Ajustei a posição horizontal para compensar o peso da haste esquerda. |
| B | Engrossei os dois cantos e equilibrei os recortes. | Aumentei o respiro entre os terminais internos e mantive as margens externas simétricas. |
| C | Abri a forquilha e alarguei a cauda. | Acertei as diagonais e alinhei o y da assinatura à altura das minúsculas, com descida abaixo da linha de base. |

## 5. Validação

- Executei `svg_audit.py` nas três rodadas e inspecionei as geometrias renderizadas com Inkscape. Na rodada final, os símbolos A, B e C receberam 99, 100 e 99 de 100 na heurística. Os avisos informativos de margem e precisão foram avaliados como ajustes ópticos ou consequência dos contornos tipográficos. A pontuação mede características do arquivo.
- Renderizei 12 amostras com dimensões exatas de 16, 32, 64 e 256 px. Nas menores, A manteve a leitura de F. B preservou o vão, mas depende mais da associação com o nome. C manteve a bifurcação, com leitura de y mais imediata junto à assinatura.
- Usei `concept_sheet.py` para comparar símbolos e assinaturas. A opção `--greyscale` ocultou as marcas em uma renderização da folha via Inkscape. As artes já eram pretas e a folha voltou a exibi-las com a renderização normal.
- Abri no Chromium a folha de `preview_sheet.py`. As 102 imagens incorporadas carregaram. A folha inclui fundos claros e escuros, inversão, espelho e rotação, além de contextos simulados. O comparativo PNG mostra preto, branco reverso e uma aproximação RGB do Graphite Green. [Folha de testes](conceitos/teste-visual.html) · [Comparativo PNG](conceitos/comparativo.png)
- `python3 tests/check_agent_setup.py` e `python3 tests/check_public_release.py` passaram.

## 6. Propostas para escolha

| Proposta | Leitura | Arquivos |
| --- | --- | --- |
| **A · F em Corte** | Inicial com presença, fácil de associar ao nome mesmo isolada. | [Símbolo](conceitos/a-simbolo.svg) · [Assinatura](conceitos/a-assinatura.svg) |
| **B · Intervalo** | Organização expressa pelo espaço entre duas peças. | [Símbolo](conceitos/b-simbolo.svg) · [Assinatura](conceitos/b-assinatura.svg) |
| **C · Traço final** | O detalhe do y une ícone e tipografia. | [Símbolo](conceitos/c-simbolo.svg) · [Assinatura](conceitos/c-assinatura.svg) |

**Recomendação técnica: A · F em Corte.** A associação com Finly é imediata, e o contorno único exige pouca resolução para manter as duas hastes. B é a opção mais abstrata. C oferece a assinatura mais personalizada. A escolha da direção antecede qualquer integração ou kit definitivo.
