# Fase 3 · Validação final

Revisão iniciada em `8e52e0c` na branch `codex/finly-evolution`. Os testes usaram perfis novos do Chromium e dados sintéticos. A comparação usa a main estável `06d9101` e a [medição da Fase 2](FASE_02_ETAPA_02_DESEMPENHO.md).

## Entregas da fase

- [Calendário](FASE_03_ETAPA_01_CALENDARIO.md), [notificações locais](FASE_03_ETAPA_02_NOTIFICACOES.md) e [dashboard personalizável](FASE_03_ETAPA_03_DASHBOARD.md) compartilham leituras do motor financeiro.
- O Porquinho reúne [saldo e movimentações](FASE_03_ETAPA_04A_PORQUINHO.md), [indicadores CDI](FASE_03_ETAPA_04_PREPARACAO.md), [cálculo de rendimentos](FASE_03_ETAPA_04B_RENDIMENTOS.md), [simulador, comparador, histórico, impostos, taxas e conciliação](FASE_03_ETAPA_04C_INTERFACE.md) e [metas, contribuições planejadas, widget e base experimental](FASE_03_ETAPA_04D_INTEGRACOES.md).
- Os ajustes complementares cobrem [máscara monetária](FASE_03_AJUSTES_01.md), [rascunho minimizável e salvamento direto](FASE_03_AJUSTES_02.md), [recorrências, categorias e pagamentos de parcelas](FASE_03_AJUSTES_03.md), [datas dos cartões](FASE_03_AJUSTES_04A.md), [seletor de data](FASE_03_AJUSTES_04B.md) e [organização](FASE_03_AJUSTES_05A.md) e [busca e preferências](FASE_03_AJUSTES_05B.md) de Configurações.

## Cenários financeiros

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Receitas, transferências e saldo de caixa | Receita de 100.000 centavos e transferência interna de 60.000 | Receita de 100.000, contas com 40.000 e 60.000 | Mesmos valores, sem nova receita | Aprovado |
| Fatura paga e correção excepcional | Pagamento de 33.333 centavos, correção da compra para 35.000 | Caixa de 66.667 após pagamento e saldo de fatura de 1.667 após correção | Caixa e diferença calculados, pagamento original preservado | Aprovado |
| Pagamento parcial, antecipação e estorno | Alocação de 1.000 centavos e antecipação da parcela seguinte | Cada saída ocorre uma vez. O estorno remove apenas 1.000 centavos das saídas efetivas | Caixa e calendário acompanham os pagamentos. O parcial histórico sem vínculo fica indeterminado | Aprovado |
| Reembolso | 3.000 centavos recebidos e 4.000 pendentes | Totais separados, cancelamento preserva liquidações anteriores | 3.000 recebidos, 4.000 pendentes e liquidações preservadas | Aprovado |
| Reserva e cofrinho de meta | 20.000 centavos de reserva, 8.000 na meta e retirada de 4.000 | Reserva de 20.000 e cofrinho de 4.000 | 20.000 e 4.000 | Aprovado |
| Saldo do Porquinho | 250.000 iniciais + 30.000 guardados − 15.000 retirados + 2.500 brutos − 500 de imposto | 267.000 centavos, rendimento confirmado de 2.000 | 267.000 e 2.000 | Aprovado |
| Rendimento líquido e estimativa | Saldo de 50.000, crédito líquido de 2.000 ou projeção de 10% | 52.000 no primeiro caso. Projeção de 5.000 com saldo real de 50.000 no segundo | 52.000 e 50.000, desconto vinculado ao líquido rejeitado | Aprovado |
| Salário, contribuições e metas | 20% de 350.000 centavos, aportes de 20.000 e 10.000, destinações de 150.000 | 70.000 previstos, 40.000 restantes, 100.000 livres antes dos aportes | Mesmos valores. Estornar o aporte final reabre a previsão. Métricas de receitas e despesas preservadas | Aprovado |
| Juros, prazos e centavos | 100.000 centavos, CDI diário de 0,04%, 110% do CDI por três dias. Cenário separado de 1% por dois períodos | Rendimento de 132 centavos no primeiro e saldo de 102.010 no segundo | 132 e 102.010 | Aprovado |
| Recorrências, categorias, limites e datas | Mensal sem data final, padrões mensal/anual, cartão sem movimentações, fevereiro bissexto | Previsões idempotentes sem pagamento, limite separado de caixa, datas válidas e sem duplicar fatura | Asserções de calendário, recorrências, categorias e cadastros passaram | Aprovado |

Os controles exercitados também incluem edição legada, confirmação de alterações em faturas pagas, comprovantes, pagamento duplicado, arquivamento, navegação entre módulos, reabertura e preservação dos vínculos. No laboratório, a edição de uma destinação alterou a meta e a contribuição de 20% apareceu no Calendário e na Central. A exclusão de um lançamento avulso persistiu após recarga, mantendo as 117 operações do ledger sintético.

## Backup, armazenamento e segurança

- JSON, ZIP e `.finly` passaram no ciclo de exportação/importação com dados do Porquinho e destinações. O backup anterior sem Porquinho permaneceu compatível. Os testes de navegador cobrem comprovantes, senha incorreta, corrupção, recuperação local, falhas de armazenamento e conflitos entre abas.
- A suíte exercitou CSP, entradas e importações hostis, XSS, bloqueios de duplicidade, leitura e gravação concorrente e privacidade. Os testes usam armazenamento local isolado. As requisições permitidas ao BCB consultam séries públicas fixas, sem conteúdo financeiro do usuário.
- A base experimental preservou as chaves pessoais e legadas e usou IndexedDB de comprovantes próprio. A primeira inicialização simultânea produziu o mesmo estado nas duas abas. Edições e exclusões persistiram sem reinicialização. O build estável abriu vazio e rejeitou o JSON experimental. O laboratório também rejeitou o JSON pessoal.

## Seed Data e Banco Central

- O build com Node.js 24, `npm run build -- --mode experimental`, `FINLY_EXPERIMENT_ORIGIN=https://finly-evolution.pages.dev` e saída `dist` compilou. A cópia servida localmente retornou o conjunto sintético na origem canônica e o aviso de origem no hostname de prévia por commit, sem inicializar a base neste último.
- O GitHub registrou sucesso no check Cloudflare Pages do commit `8e52e0c`. A URL única exibida no check usa outro hostname e é incompatível com a validação exata por origem. O HTTP 403 da rede deste ambiente impediu inspecionar o `build-info.json` publicado ou confirmar as variáveis do job remoto. O endereço para testar a base é [finly-evolution.pages.dev](https://finly-evolution.pages.dev).
- A SGS 12 usa percentual ao dia e a SGS 4389, percentual anualizado. As respostas simuladas cobrem fonte, datas, cache, atualização manual, timeout, respostas inválidas, indisponibilidade e dados desatualizados. O proxy retornou HTTP 403 ao abrir os túneis para as duas séries. O Chromium sem interceptação apresentou o estado de indisponibilidade. A comunicação real permanece sem confirmação. O cálculo usou valores hipotéticos e o saldo confirmado ficou intacto.

## Revisão visual com Unslop

Foram inspecionadas as nove páginas da navegação no Chromium com Graphite Green em 1440 × 900, Escuro Padrão em 768 × 1024 e Claro em 390 × 844. O teste do Porquinho cruzou todos os temas com essas três resoluções e executou axe nas três combinações de referência. A revisão cobriu hierarquia dos valores e rótulos, contraste, tabelas e listas, espaços, gráficos, estados vazios e indisponibilidade, movimento reduzido e navegação por teclado. Na Central, `Enter` abriu o diálogo e `Escape` devolveu o foco ao botão.

- [Visão Geral desktop](fase-03-evidencias/visao-geral-1440.png), [tablet](fase-03-evidencias/visao-geral-768.png) e [celular](fase-03-evidencias/visao-geral-390.png).
- [Porquinho desktop](fase-03-evidencias/porquinho-1440.png), [tablet](fase-03-evidencias/porquinho-768.png) e [celular](fase-03-evidencias/porquinho-390.png).
- [Calendário](fase-03-evidencias/calendario-1440.png), [Central](fase-03-evidencias/notificacoes-1440.png), [editor de widgets](fase-03-evidencias/widgets-1440.png) e [Novo lançamento](fase-03-evidencias/novo-lancamento-1440.png).
- [Lançamentos](fase-03-evidencias/lancamentos-1440.png), [Fatura](fase-03-evidencias/fatura-1440.png), [Parcelas](fase-03-evidencias/parcelas-1440.png), [Reembolsos](fase-03-evidencias/reembolsos-1440.png), [Planejamentos](fase-03-evidencias/planejamentos-1440.png) e [Configurações](fase-03-evidencias/configuracoes-1440.png).

## Falhas encontradas

| Gravidade | Suítes | Diagnóstico e correção |
| --- | --- | --- |
| Baixa | `check_entries_browser.py`, `check_entries_refinement.py`, `check_finance_browser.py`, `check_reimbursements_browser.py` | Os testes ainda digitavam reais sem os dígitos dos centavos ou esperavam rótulos sem `R$`. As entradas agora expressam o mesmo valor e as verificações do valor gravado e dos vínculos foram preservadas. |
| Alta | `check_installment_payments_browser.py` | A primeira revisão fixou a data e sincronizou a fila. A falha persistiu no GitHub Actions e a investigação confirmou o risco real de duas gravações para o mesmo snapshot. Veja a correção após o CI abaixo. |
| Baixa | Origem da prévia Cloudflare e consulta ao CDI | O hostname da prévia difere do canônico. Foi documentado o endereço autorizado e o caminho para verificar o commit publicado. O bloqueio de rede impediu validar os serviços remotos a partir deste ambiente. |

As correções da primeira rodada ficaram nos testes e na documentação. Os arquivos da aplicação usados naquela rodada vieram de `8e52e0c`. A correção posterior de concorrência também alterou a rotina de gravação das parcelas.

## Testes executados

| Verificação | Resultado |
| --- | --- |
| Suíte ampla `npm run test:all` | 77 scripts em 582,4 s. Primeira execução com 72 aprovados e as cinco falhas acima. |
| Reexecução dirigida | 5/5 aprovados após as correções. Resultado consolidado de 77/77 scripts e zero falhas pendentes. |
| Preparação e análise estática | 2/2 verificações de preparação, TypeScript e build de produção. Passaram também o script de `test:static`, agentes e publicação. |
| Verificações rápidas e críticas | Os mesmos scripts do executor rodam em `test:all`, com cobertura de acessibilidade, segurança, backup, navegação, cálculos e persistência. |
| Build experimental e isolamento | Builds para a origem canônica e a origem local aprovados. A suíte dirigida de Seed Data e o ensaio local com a origem canônica passaram. |
| Revisão em navegador | Nove páginas em cada uma das três combinações gerais, mais a Central, o editor de widgets e o modal. Foram registradas 16 capturas. |

## Desempenho

A medição usou Node.js 24.22.1, Chromium 156, 1440 × 900, movimento reduzido, data de referência fixa e a fixture da Fase 2. Os tempos de navegador são medianas de três perfis novos em cada tamanho e incluem o acionamento via Playwright e a atualização do DOM. A medição de notificações em Node usa 25 amostras por volume após três aquecimentos. O acesso ao CDI foi bloqueado durante a medição de abertura do Porquinho para retirar a latência externa da comparação.

| Artefato | Main estável | Fase 3 |
| --- | ---: | ---: |
| Build completo | 1.362.316 B | 1.742.393 B |
| JavaScript distribuído | 1.099.703 B | 1.451.479 B |
| JavaScript distribuído, gzip | 344.451 B | 464.416 B |
| Chunk principal minificado | 460.486 B | 529.219 B |

O chunk principal cresceu cerca de 69 kB minificados e ultrapassou o limiar padrão de 500 kB do Vite. Ele carrega a estrutura compartilhada, as telas síncronas e os serviços de calendário e notificações. O gráfico e Light Rays continuam separados. O Porquinho e o editor de widgets têm chunks próprios, carregados ao abrir seus recursos. A suíte do editor verifica que o chunk da grade não chega na inicialização.

Os perfis de 1.000 e 10.000 lançamentos usaram JSON de 301.033 e 3.005.183 bytes. A base de 50.000 produziu 15.063.583 bytes e foi rejeitada pelo limite de operações nas duas versões, antes dos testes de navegador.

| Medida no Chromium | Main 1 mil | Fase 3 1 mil | Main 10 mil | Fase 3 10 mil |
| --- | ---: | ---: | ---: | ---: |
| Primeiro título (ms) | 310,0 | 282,0 | 514,0 | 636,0 |
| Primeiro gráfico (ms) | 617,0 | 594,0 | 831,0 | 935,0 |
| JS transferido até o gráfico, sem compressão (KiB) | 1037,6 | 1121,6 | 1037,6 | 1121,6 |
| Heap após o gráfico (MiB) | 9,7 | 11,2 | 19,3 | 23,2 |
| Navegar a Lançamentos (ms) | 158,1 | 160,0 | 175,9 | 188,3 |
| Buscar em todos os meses (ms) | 104,7 | 109,3 | 216,3 | 161,2 |
| Próxima página (ms) | 148,8 | 151,3 | 133,7 | 159,6 |
| Abrir Novo lançamento (ms) | 145,6 | 122,1 | 135,1 | 114,9 |
| Abrir Planejamentos (ms) | 54,1 | 56,3 | 71,3 | 47,9 |
| Abrir Porquinho (ms) | — | 828,8 | — | 360,9 |
| Abrir Central (ms) | — | 48,0 | — | 47,3 |
| Abrir editor de widgets (ms) | — | 885,0 | — | 889,6 |
| Redimensionar widget (ms) | — | 44,0 | — | 42,5 |
| Mover widget (ms) | — | 52,7 | — | 56,8 |
| LocalStorage, escrita bruta (ms) | 1,0 | 1,0 | 8,0 | 8,0 |
| LocalStorage, leitura bruta (ms) | 0,0 | 0,0 | 0,0 | 0,0 |
| Exportar .finly (ms) | 159,6 | 147,6 | 298,5 | 273,6 |
| Desbloquear e preparar prévia .finly (ms) | 247,7 | 226,0 | 225,1 | 237,8 |
| Confirmar restauração .finly (ms) | 160,6 | 136,0 | 1080,8 | 1159,1 |

| Medida em Node.js (ms) | Main 1 mil | Fase 3 1 mil | Main 10 mil | Fase 3 10 mil |
| --- | ---: | ---: | ---: | ---: |
| Cálculo mensal | 0,1 | 0,1 | 0,8 | 0,9 |
| Série do gráfico | 0,6 | 0,5 | 3,4 | 2,1 |
| Gerar notificações | — | 2,2 | — | 28,1 |
| Leitura e validação | 3,6 | 6,3 | 36,0 | 31,0 |
| Gravação com validação | 3,1 | 3,2 | 33,7 | 27,9 |
| Prévia JSON | 4,8 | 4,6 | 43,0 | 42,2 |

Na base de 10.000 registros, o primeiro gráfico levou 104 ms a mais que na main medida nesta etapa. O JS inicial subiu 86.070 bytes e o heap após o gráfico, cerca de 3,9 MiB. A busca ficou aproximadamente 55 ms mais rápida, e a primeira abertura do editor de widgets ficou perto de 0,9 s nos dois volumes. O tempo de abertura do Porquinho variou entre as rodadas. Os commits React ficaram em sete até o gráfico e dois durante o filtro. O custo mediano de gerar notificações foi de 28,1 ms com 10.000 registros, em Node.

A referência histórica da Fase 2 com 10.000 registros foi 219,1 ms até o título, 535,4 ms até o gráfico e 160,2 ms na busca. A main medida nesta etapa também ficou acima dos tempos históricos de início. Por isso, a diferença atribuível a esta revisão foi avaliada pela comparação contemporânea. O aumento do tempo de abertura em bases grandes é uma pendência de desempenho de gravidade média, sem perda de funcionalidade observada.

## Parecer

A Fase 3 atende aos critérios locais de integridade financeira, proteção do armazenamento, backups e funcionamento dos fluxos aprovados. As reexecuções resolveram as cinco falhas da primeira rodada. A branch está pronta para revisão de integração. A medição com perfis novos e a conferência direta do endereço canônico e da API do Banco Central são os limites desta validação. O Seed Data continua disponível exclusivamente no build experimental.

## Correção de concorrência após o GitHub Actions

A [suíte crítica do PR #8](https://github.com/vinicius-antunes/Finly/actions/runs/48304668064) reprovou `check_installment_payments_browser.py` em `53eda9a`, com 50 de 51 scripts aprovados. A versão anterior falhou em cinco de oito execuções paralelas no Chromium local. O rastreamento confirmou a ordem da fila e mostrou dois pagamentos com IDs diferentes. A primeira aba gravou a revisão 4. A segunda, mesmo já dentro da trava, ainda leu a revisão 3 no cache do LocalStorage e gravou outra revisão 4 antes de receber o evento de armazenamento. A segunda escrita substituiu a primeira. A quantidade final de pagamentos, sozinha, não revelava a sobrescrita.

O pagamento individual ou em lote, inclusive seu estorno, reserva o hash do snapshot no IndexedDB antes da gravação financeira, dentro da mesma Web Lock. A segunda tentativa sobre o mesmo snapshot recebe o alerta de concorrência e conserva o formulário. O diário usa apenas o hash e o estado da reserva, separado dos registros de comprovantes. Uma falha de gravação libera a reserva quando a base continua igual. Uma restauração explícita reaproveita o snapshot restaurado ao liberar sua reserva anterior. O formato do backup e os lançamentos persistidos continuam usando o contrato existente.

A regressão verifica a ordem de entrada na fila, força a leitura atrasada na aba perdedora e observa cada gravação. A revisão Unslop conferiu o alerta no formulário existente, a preservação dos campos e a navegação por teclado, com as verificações de largura nos três temas.

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Dois pagamentos concorrentes | Duas abas sobre a mesma parcela de 3.333 centavos | Uma gravação, revisão incrementada uma vez, ID vencedor preservado e alerta na outra aba | Uma gravação do primeiro pedido, 3.333 centavos na conta selecionada e alerta na segunda aba | Aprovado |
| Falha de quota | Pagamento parcial de 1.000 centavos com falha em LocalStorage | Base intacta e nova tentativa possível | Base mantida, tentativa seguinte registrou exatamente 1.000 centavos | Aprovado |
| Restauração da base original | Backup sintético anterior ao pagamento vencedor | Restaurar a base e poder pagar a mesma parcela | Base anterior restaurada e novo pagamento de 3.333 centavos com ID próprio | Aprovado |

O IndexedDB precisa estar disponível para confirmar parcelas com essa proteção. Uma interrupção entre a reserva e a gravação pode deixar o snapshot protegido. A restauração explícita de uma cópia válida libera a reserva do snapshot restaurado. O proxy do ambiente permitiu consultar a anotação do check anterior, mas bloqueou o download do seu log completo.

O teste dirigido passou em 11 execuções locais, seis com leitura atrasada controlada e cinco com a propagação natural entre abas. `npm run test:quick` aprovou os 32 scripts e o TypeScript, incluindo alocações de parcelas, faturas, integrações, backups, comprovantes, análise estática, agentes e publicação. O build de produção também passou.

Passaram também as cinco regressões de navegador para backup criptografado, restauração JSON/ZIP, comprovantes, crédito e integrações. Elas verificaram falhas de gravação, integridade do ZIP, valores em centavos, preservação do legado e quitação sem duplicar despesas.
