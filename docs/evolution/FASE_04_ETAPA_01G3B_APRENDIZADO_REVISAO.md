# Finly Evolution · 4.1G.3B · Aprendizado e revisão por exceção

## Revisão por exceção

Ao abrir a revisão, o assistente consulta a base e usa as mesmas validações da edição coletiva e da prévia financeira. A lista distingue **Apto**, **Com ressalva** e **Bloqueado** e permite filtrar por situação. Linhas aptas são selecionadas automaticamente. Uma linha desmarcada manualmente permanece fora da seleção após nova avaliação.

A única ressalva dispensável nesta etapa é a categoria opcional. Ela aparece quando todos os demais campos e a prévia financeira passam e a escolha explícita de importar sem categoria resolveria a pendência. Datas, liquidações, moedas incompatíveis, vínculos, duplicidades e divergências financeiras continuam impedimentos. Os pares semelhantes ficam fora da seleção automática e podem ser conferidos individualmente.

É possível preparar só os aptos e manter o restante fora do lote, com ou sem edição coletiva. O resumo de confirmação reflete o lote preparado. A autorização final, a revalidação do token e a gravação transacional continuam no fluxo IndexedDB existente.

## Aprendizado local

Em **Configurações → Financeiro → Importador Inteligente → Modelos e aprendizado**, é possível ativar o aprendizado e gerenciar as regras e os modelos. Com o aprendizado ativo, o assistente pode memorizar uma configuração coletiva ao aplicar o rascunho, mediante autorização específica. Cancelar a prévia deixa as preferências intactas.

As regras coletivas comparam a estrutura dos cabeçalhos, o formato e as identificações reconhecidas da origem. Preenchem somente associações de contas, cartões e categorias ainda pendentes e aplicam BRL apenas na ausência de moeda identificada. Preservam evidências explícitas, revisões e escolhas manuais, inclusive uma categoria deixada vazia. Destinos arquivados ou incompatíveis continuam indisponíveis. Regras que indicam destinos distintos para o mesmo campo exigem escolha individual.

Um modelo aplicado pode ser marcado para lembrar. Após o mapeamento bem-sucedido, seu uso pode ser sugerido nos próximos arquivos do mesmo contexto e estrutura. Aplicar o modelo continua sendo uma ação explícita. Tabelas sem cabeçalhos ou contexto reconhecido, regiões ocultas e arquivos OFX ficam fora da nova memória coletiva. A revisão individual existente continua disponível.

A memória usa identificadores e impressões digitais locais de contexto. Datas, valores, descrições, extratos e regras de liquidação ficam fora das novas preferências. Essas preferências são específicas do perfil e permanecem fora dos backups financeiros. As impressões digitais servem à correspondência local.

## Comparação com a 4.1G.3A

Foi reutilizada a fixture determinística de 114 movimentações, incluindo receitas, despesas, compras, quitações e casos ambíguos. A coluna 4.1G.3A considera o lote elegível para revisão coletiva, que exigia autorização da revisão em massa e seleção antes da prévia final.

| Cenário | Aptos | Ressalvas | Bloqueados ou fora da automação | Intervenções para o subconjunto apto |
| --- | ---: | ---: | ---: | --- |
| 4.1G.3A, fixture original | 68 | Sem classificação | 46 | Revisão coletiva e seleção do lote. |
| 4.1G.3B, fixture original | 68 | 0 | 46 | Seleção automática. |
| 4.1G.3B, conta explicitamente associada para sete linhas | 68 | 7 | 39 | Uma autorização coletiva opcional deixa as sete sem categoria. |
| 4.1G.3B, reutilizando conta e categoria antes autorizadas | 75 | 0 | 39 | Reutilização das preferências e seleção automática. |

A primeira prévia geral da 4.1G.3A apontava 71 aptos, incluindo a primeira linha de cada um dos três pares semelhantes. A comparação acima usa as 68 linhas elegíveis para automação na etapa anterior. A prévia e a autorização final permanecem necessárias em todos os cenários.

## Verificações e arquivos

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Revisão automática | Fixture de 114 linhas da 4.1G.3A | Selecionar as 68 operações comprovadas, conservar duplicidades e impedimentos | 68 aptas, 46 fora da seleção, snapshot intacto. O lote preservou 52 liquidações, 16 compras e zero pagamentos de fatura adicionais. | Aprovado |
| Ressalva opcional | Sete linhas com conta autorizada e categoria indefinida | Classificar como ressalva e exigir nova autorização | 68 aptas, 7 ressalvas e 39 bloqueadas. Com autorização explícita, 75 aptas e 39 bloqueadas. | Aprovado |
| Memória por contexto | Duas origens para o mesmo cabeçalho, cabeçalho divergente e duas regras conflitantes | Reutilizar somente no contexto válido e pedir escolha em conflito | Sete associações reaproveitadas no contexto certo. Zero associações com contexto ou cabeçalho diferente. Sete conflitos mantidos sem associação de conta. | Aprovado |
| Cartão e BRL | Três compras, incluindo moeda estrangeira e conta manual incompatível | Preencher vínculo e BRL apenas onde permitido | Uma compra recebeu cartão, conta vinculada e BRL. Moeda estrangeira e conta manual foram preservadas. | Aprovado |
| Escolha parcial no Chromium | Três despesas, uma apta, uma com categoria pendente e uma em EUR | Selecionar só a apta, respeitar desmarcação manual, autorizar a dispensa da categoria e preparar uma única linha | A base permaneceu intacta até a autorização final. O laboratório registrou uma única despesa de 2.345 centavos. O build estável manteve a gravação indisponível. | Aprovado |
| Preferências no Chromium | Associação coletiva e modelo CSV lembrado | Cancelar sem memorizar, persistir com autorização, sugerir o modelo na mesma origem, desativar a regra | O cancelamento manteve a memória vazia. A regra persistiu e deixou de ser aplicada após desativação. O modelo anteriormente utilizado apareceu sugerido. | Aprovado |

A implementação está em `src/finance/importer/integration/exceptions.ts`, `src/finance/importer/preferences/` e nos painéis existentes de `src/finance/importer/ui/`. As regressões foram adicionadas a `tests/check_importer_automation.mjs` e `tests/check_importer_ui_browser.py`.

A regressão do laboratório local cobriu também os tokens concorrentes, a falha de quota, a recuperação de recibo, a deduplicação, a reversão e a reimportação. O cenário misto XLSX, XLS, CSV e OFX confirmou cinco operações em cinco meses, no total de 12.652 centavos.

## Revisão Unslop

A interface reutiliza o diálogo, as tabelas, os filtros e os controles existentes. A ação principal continua sendo preparar o impacto. Os estados usam texto e a resolução de ressalvas aparece apenas quando aplicável. O Chromium validou Graphite Green, Escuro Padrão e Claro em 1440 × 900 e 390 × 844, sem rolagem horizontal da página ou violações WCAG AA detectadas pelo axe no diálogo. A regressão de celular também cobre toque e desmarcação por teclado.

## Resultado das suítes

- `npm run check`, `npm run build`, `npm run test:static` e as verificações de infraestrutura e publicação passaram.
- `npm run test:quick` aprovou 41/41 scripts em 31,4 s.
- `npm run test:critical` aprovou 63/63 scripts em 309,4 s. A primeira execução atingiu o timeout de acessibilidade enquanto outro build usava o mesmo diretório. Na reexecução sem build concorrente, a acessibilidade e as demais verificações passaram.
- O build experimental e a regressão do Importador com IndexedDB local passaram em perfis descartáveis.

## Limitações

A validação desta etapa usa os builds local estável e experimental. A homologação no deployment HTTPS segue o roteiro próprio. Alterações de preferências feitas em outra aba são lidas na próxima leitura de arquivos; o assistente aberto mantém o rascunho da sessão. Comparações de desempenho para 1.000, 10.000 e 40.000 linhas continuam no escopo da 4.1G.4.
