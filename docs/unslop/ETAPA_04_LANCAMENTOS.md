# Finly · Etapa 4 — Refinamento de Lançamentos

**2 de dezembro de 2026 · Branch `codex/finly-unslop-experimento`**

A Etapa 4 aproxima Lançamentos da Visão Geral estabilizada. Busca, filtros e exportação aparecem antes da lista, os valores cabem em telas estreitas e cada registro apresenta situação e contexto com menos bordas. A base da comparação é `d52c1aa`. [Etapa 1](ETAPA_01_AUDITORIA.md) · [Etapa 2](ETAPA_02_IMPLEMENTACAO.md) · [Etapa 3](ETAPA_03_ESTABILIZACAO.md)

## Auditoria inicial

A auditoria usou o build de produção anterior a qualquer alteração e verificou a estrutura do componente e suas interações no Chromium. O fluxo expunha os estados financeiros por texto, mantinha tabela no desktop e cards no celular, agrupava registros por mês na visão completa e paginava 50 itens. A busca, a edição e a confirmação de operações estavam integradas. [Lançamentos antes, desktop](evidence/etapa-04/graphite-1440-antes.webp) · [Lançamentos antes, celular](evidence/etapa-04/graphite-390-antes.webp)

| Prioridade | Achado, impacto e risco |
| --- | --- |
| Alta | Um valor monetário extenso elevava a largura do documento de 390 para 418 px nos três temas. Tanto o resumo quanto os cards precisavam acomodar valores grandes sem corte. Risco baixo com mudança localizada de grade e quebras. |
| Alta | Os indicadores ocupavam quase toda a primeira tela no celular. Em 390 px, a primeira entrada começava a 1091 px do topo. Risco médio ao compactar a abertura, pois totais e composição precisavam continuar acessíveis. |
| Média | O CSV exigia abrir **Opções da lista**. Os filtros avançados podiam permanecer aplicados com o painel fechado sem indicação suficiente. Risco médio de navegação, foco e manutenção do mês e do conjunto exportado. |
| Média | Descrição, tipo, ícone, data e situação competiam na tabela. A coluna de valor tinha pouco destaque, o mês aparecia em cada registro e os estados pendente, previsto e cancelado compartilhavam aparência semelhante. Risco baixo para apresentação e médio para a leitura de datas distintas. |
| Média | A mesma mensagem vazia servia para instalação nova, mês vazio e busca sem resultados. O erro de intervalo podia aparecer junto do estado vazio. Risco baixo para mensagens, mantendo as condições de filtragem e a exportação. |
| Média | As cinco abas do formulário ficavam comprimidas no celular. Resumo, campos, mensagens de validação e ações precisavam ganhar separação sem mudar a ordem de leitura ou as confirmações financeiras. Risco médio pelo compartilhamento dos formulários com outros fluxos. |

## Direção visual

- **Product** · Uma lista para localizar, conferir e corrigir movimentações do mês, com filtros e exportação ao alcance.
- **Character** · Direto, calmo e preciso.
- **World** · O grafite, os separadores finos e a luz ambiente da Visão Geral, com uma superfície contínua para os totais.
- **Moments** · A primeira leitura encontra busca e valores. A segunda mostra situação, categoria, data disponível e vínculos do registro.
- **Signature** · O verde discreto marca a seleção de tipo e as situações confirmadas ou realizadas, reconhecíveis também pelo texto.

O refinamento pontual preserva a Plus Jakarta Sans, a paleta dos três temas e a estrutura funcional de tabela e cards, sem produzir novos elementos decorativos ou introduzir dependências. [Unslop, de Damir Sokolovsky, CC BY 4.0](../../.agents/skills/unslop/SKILL.md)

## Implementação

- **Lista e valores.** Alinhei cabeçalho e valores monetários na tabela, com algarismos tabulares e espaço para quebra. Nos cards, a descrição ocupa a largura útil. Os valores, as situações e os comandos se adaptam abaixo dela. Datas do motor aparecem quando o registro informa data de operação ou previsão, mantendo o rótulo **Previsão** quando aplicável. A interface usa o mês escolhido ou o agrupamento de meses como contexto para os registros legados.
- **Categorias e situações.** Categoria, parcela e observações continuam disponíveis. A identificação de tipo e responsável permanece textual. Situações realizadas ou confirmadas usam o destaque do tema, pendências usam um ponto âmbar, previsões usam um círculo vazado e cancelamentos usam a cor de atenção. Os nomes e critérios que distinguem confirmação de compra, pagamento, recebimento e cancelamento continuam vindo do modelo existente.
- **Filtros e exportação.** Busca, filtros avançados e CSV ganharam uma barra comum. As opções avançadas ativas aparecem com contagem e remoção individual, inclusive com o painel fechado. O tipo ativo é indicado na barra de tipos, e a busca corrente permanece no campo. Remover um filtro devolve o foco a **Filtros avançados**. **Limpar filtros** devolve o foco à busca e mantém o mês. O CSV usa todos os resultados filtrados, inclusive as outras páginas.
- **Totais e estados especiais.** Os totais filtrados compartilham uma superfície. Em telas estreitas, **Detalhar totais** revela sua composição. Instalação vazia, mês vazio, busca sem resultados e faixa inválida recebem mensagens distintas. A paginação mantém o limite de 50 registros e a contagem completa.
- **Cadastro e edição.** Quando abertos a partir de Lançamentos, os formulários ganham espaçamentos mais compactos, abas em duas linhas no celular e mensagens de erro destacadas junto aos campos. O formulário legado recebe o mesmo raio e tratamento de erro. O foco em campos inválidos e o rodapé com Cancelar e Salvar continuam disponíveis. As regras de descarte, revisão, edição, exclusão e cancelamento continuam nos fluxos existentes.

## Comparação visual

As capturas antes e depois usam a mesma base sintética, com novembro de 2026 selecionado. Todos os estados foram renderizados localmente em perfis descartáveis. [Fixture](../../tests/fixtures/entries-refinement.mjs) · [Medições](evidence/etapa-04/medicoes.json)

| Tela | Antes | Depois |
| --- | --- | --- |
| Graphite Green, 1440 × 900 | [Captura](evidence/etapa-04/graphite-1440-antes.webp) | [Captura](evidence/etapa-04/graphite-1440-depois.webp) |
| Graphite Green, 1366 × 768 | [Captura](evidence/etapa-04/graphite-1366-antes.webp) | [Captura](evidence/etapa-04/graphite-1366-depois.webp) |
| Graphite Green, 768 × 1024 | [Captura](evidence/etapa-04/graphite-768-antes.webp) | [Captura](evidence/etapa-04/graphite-768-depois.webp) |
| Graphite Green, 390 × 844 | [Captura](evidence/etapa-04/graphite-390-antes.webp) | [Captura](evidence/etapa-04/graphite-390-depois.webp) |
| Registros em 390 px, após rolar para a lista | [Captura](evidence/etapa-04/registros-390-antes.webp) | [Captura](evidence/etapa-04/registros-390-depois.webp) |
| Filtros avançados, 1440 × 900 | [Captura](evidence/etapa-04/filtros-1440-antes.webp) | [Captura](evidence/etapa-04/filtros-1440-depois.webp) |
| Filtros avançados, 390 × 844 | [Captura](evidence/etapa-04/filtros-390-antes.webp) | [Captura](evidence/etapa-04/filtros-390-depois.webp) |
| Novo lançamento, 390 × 844 | [Captura](evidence/etapa-04/formulario-390-antes.webp) | [Captura](evidence/etapa-04/formulario-390-depois.webp) |
| Validação de descrição, 390 × 844 | [Captura](evidence/etapa-04/validacao-390-antes.webp) | [Captura](evidence/etapa-04/validacao-390-depois.webp) |
| Edição em 1440 × 900 | [Captura](evidence/etapa-04/edicao-1440-antes.webp) | [Captura](evidence/etapa-04/edicao-1440-depois.webp) |

Outros temas após os ajustes. [Escuro Padrão, desktop](evidence/etapa-04/dark-1440-depois.webp) · [Escuro Padrão, celular](evidence/etapa-04/dark-390-depois.webp) · [Claro, desktop](evidence/etapa-04/light-1440-depois.webp) · [Claro, celular](evidence/etapa-04/light-390-depois.webp)

## Arquivos modificados

- A organização da listagem, a barra de filtros e os estados estão no componente e em seus estilos locais. Os estilos anteriores de Lançamentos saíram da folha global. [EntriesWorkspace.tsx](../../src/finance/EntriesWorkspace.tsx) · [entries.css](../../src/finance/entries.css) · [styles.css](../../src/styles.css)
- A apresentação compacta do cabeçalho e dos formulários é ativada na tela de Lançamentos. [FinanceApp.tsx](../../src/finance/FinanceApp.tsx) · [EntryComposer.tsx](../../src/finance/entry-system/ui/EntryComposer.tsx) · [EntryDialog.tsx](../../src/finance/entry-system/ui/EntryDialog.tsx)
- Os testes de CRUD e os helpers usam o novo acesso à exportação e ao painel, mantendo as asserções anteriores. A nova regressão cobre apresentação, acessibilidade, paginação e dados sintéticos. [check_entries_browser.py](../../tests/check_entries_browser.py) · [entries_helpers.py](../../tests/entries_helpers.py) · [check_entries_refinement.py](../../tests/check_entries_refinement.py)
- O índice do experimento inclui a Etapa 4. [README](../../README.md)

## Resultados e integridade financeira

| Resolução | Posição do primeiro registro antes | Posição depois |
| --- | ---: | ---: |
| 1440 × 900 | 574 px | 525 px |
| 1366 × 768 | 573 px | 525 px |
| 768 × 1024 | 901 px | 636 px |
| 390 × 844 | 1091 px | 698 px |

As posições foram as mesmas nos três temas. Em 390 px, a largura total caiu de 418 para 390 px, e o valor sintético de R$ 999.999.999.999,99 ficou dentro do card. O valor e a descrição são idênticos entre os builds. [Medições](evidence/etapa-04/medicoes.json)

- **Build e verificações estáticas.** TypeScript, build de produção, `npm run test:static` e `python3 tests/check_public_release.py` passaram.
- **Integridade em leitura.** A matriz visual manteve `finly-v2` e `saldoclaro-v1` byte a byte após navegar, filtrar, abrir formulários e cancelar consultas. A regressão de CSV compara os IDs de todas as páginas com o arquivo exportado e verifica o mês preservado. Os cálculos, as chaves e o formato das exportações permanecem os mesmos.
- **Interação.** A regressão nova valida os 12 pares de resolução e tema, estados de registro, controles por teclado e toque, movimento reduzido, erros, foco e paginação. As suítes existentes cobrem cadastro, edição, exclusão com confirmação, cancelamento, parcelas, reembolsos, anexos, importação, persistência e Visão Geral.
- **Acessibilidade.** O axe-core registrou zero violações em 39 auditorias da suíte geral e em 24 auditorias da nova regressão, que inspeciona a lista e o formulário com erro. O teste confirma o vínculo entre campo e mensagem, além do foco após Escape. A Sidebar e o Light Rays também passaram nas regressões específicas.

- **Suíte completa.** Os **45 scripts estabilizados na Etapa 3** passaram novamente. A nova regressão elevou o resultado para **46/46**, incluindo 15 scripts Node e 31 scripts Python.

## Limitações e parecer técnico

A validação visual e de interação foi feita em Chromium, com tablet e celular emulados. Registros antigos que só informam o mês mantêm esse nível de precisão. A lista está estável dentro da cobertura executada e a revisão confirmou a continuidade dos fluxos financeiros e da Visão Geral.
