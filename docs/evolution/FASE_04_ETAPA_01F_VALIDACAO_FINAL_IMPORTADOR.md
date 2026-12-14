# Finly Evolution · 4.1F · Validação final do Importador Inteligente

## Escopo

Validação sobre `7d71b7d` em `codex/finly-evolution`, com as 18 funcionalidades da [4.1A](FASE_04_ETAPA_01A_FUNDACAO_IMPORTADOR.md). Foram reutilizadas as evidências, fixtures e fronteiras das etapas [4.1B](FASE_04_ETAPA_01B_INTERPRETACAO_IMPORTADOR.md), [4.1C](FASE_04_ETAPA_01C_INTEGRACAO_IMPORTADOR.md), [4.1C.2D](FASE_04_ETAPA_01C2D_VALIDACAO_INDEXEDDB.md), [4.1D](FASE_04_ETAPA_01D_INTERFACE_IMPORTADOR.md) e [4.1E](FASE_04_ETAPA_01E_HISTORICO_APRENDIZADO.md).

## Matriz das 18 funcionalidades

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| 1. Excel XLSX e XLS | Três abas em dois arquivos, ordem de colunas distinta | Três despesas de 1.234, 2.345 e 3.456 centavos | Valores, IDs e meses conferidos no IndexedDB | Aprovado |
| 2. CSV | Despesa de novembro, vírgula decimal e cabeçalho separado por ponto e vírgula | 4.567 centavos em 2026-11 | 4.567 centavos no mês esperado | Aprovado |
| 3. OFX | Banco SGML, cartão XML e referência de origem em duplicidade | Preservar data de compra, data de postagem, escopo bancário e moeda | 1.050 centavos gravados na conta conferida, em 2024-01. Conflito com FITID alterado foi recusado | Aprovado |
| 4. Reconhecimento automático de colunas | Planilha em ordem diferente, tabelas múltiplas e CSV editado | Identificar colunas por região e aceitar correção explícita | Estruturas variadas reconhecidas, com edição de data e separador observada no assistente | Aprovado |
| 5. Classificação inteligente | Receita, despesa, cartão, transferência, reembolso, pagamento e estorno | Separar as naturezas e sinalizar dados ambíguos | Motor e interface separaram os tipos e mantiveram casos incompletos em revisão | Aprovado |
| 6. Detecção de duplicidades | Mesmo arquivo, FITID conflitado, lançamento semelhante e reembolso sobrevivente | Bloquear identidade repetida, separar conflito e exigir revisão de semelhança | Identidade anterior permaneceu comprovada após reversão. Liquidação manual semelhante ficou bloqueada sem autorização | Aprovado |
| 7. Reconhecimento de transferências | Dois lados de 5.000 centavos | Uma transferência, −5.000 e +5.000 em contas distintas, receita e despesa zeradas | Centavos, contas, data efetiva e reversão conferidos | Aprovado |
| 8. Importação de faturas | Fatura de 10.001 centavos e antecipação de 4.000 | 6.001 restantes, sem nova despesa | Saldo, quitação, estorno e preservação de fatura preexistente conferidos | Aprovado |
| 9. Identificação de parcelamentos | Compra de 20.001 centavos em duas partes | 10.001 e 10.000 centavos em meses distintos, recusa de parte isolada | Soma, sequência e meses confirmados | Aprovado |
| 10. Aprendizado local | Correção explícita de conta em extrato recorrente | Sugerir no mesmo contexto, manter preferência manual e permitir desativação | Sugestão reapareceu após recarregar. A correção posterior prevaleceu, e a regra pôde ser desativada e excluída | Aprovado |
| 11. Prévia editável | Data corrigida e despesa de 2.056 centavos | Atualizar evidência, candidato e impacto sem gravar | 04/01/2024 e R$ 20,56 observados na revisão | Aprovado |
| 12. Importação seletiva | Duas linhas de 14.007 e 15.008 centavos, em duas sessões | Seleção mantida ao filtrar e reabertura sem duplicidade | Cada linha foi gravada uma vez, na sessão escolhida | Aprovado |
| 13. Múltiplas planilhas e abas | Duas planilhas com 12 abas e lote multianual | Identificar 24 abas e conservar a competência de cada linha | 24 abas reconhecidas e 24 meses recuperados em cenário multianual separado | Aprovado |
| 14. Histórico de importações | Sessão legada e sessão com reversão | Consulta por sessão, preservação de dados disponíveis e marca de reversão | Busca, filtros, períodos disponíveis e estado Desfeita verificados | Aprovado |
| 15. Desfazer importação | Lote com criação e vínculo, recebimento de 2.000 centavos e despesa de 1.111 | Voltar ao ledger anterior, preservar o reembolso e permitir reimportar os efeitos removidos | Ledger anterior conferido. Quota, concorrência, reabertura e dependências verificadas | Aprovado |
| 16. Modelos personalizados | Modelo com colunas relativas e duas estruturas incompatíveis | Editar, reutilizar apenas em estrutura compatível e recusar instituição divergente | Criação, edição, aplicação e exclusão verificadas. Cabeçalho ou instituição divergente causaram recusa | Aprovado |
| 17. Importação em lote | Quatro arquivos com cinco movimentos de 2024 a 2026 | Uma confirmação, cinco meses e 12.652 centavos de despesas | Cinco IDs distintos, uma sequência de gravação e soma conferida | Aprovado |
| 18. Relatório de inconsistências | Arquivo corrompido, duplicidade, parcela incompleta e estado acima da capacidade | Exibir causas acionáveis e bloquear a gravação | Diagnósticos, bloqueios e cancelamento conferidos no Chromium | Aprovado |

O lote misto foi validado com somas independentes na integração. O impacto anual foi de 1.050 centavos em 2024, 3.579 em 2025 e 8.023 em 2026. Só o débito OFX foi liquidado, com saída efetiva de 1.050 centavos. No teste do lote misto com vínculo de reembolso, desfazer preservou o saldo previamente recebido de 3.000 centavos. Após reimportar, o recebido voltou a 5.000, o pendente ficou em 3.000 e a despesa avulsa apareceu uma vez.

## Reversão, armazenamento e recuperação

A auditoria conferiu o hash após pagamento, edição, registro vinculado, comprovante e vínculo de planejamento. O SHA-256 local permite comparar as evidências na própria base e **não autentica o histórico contra adulteração deliberada**. Lotes versão 1 sem evidência suficiente permitem consulta. A reversão revalida a lista de IDs criados e o token, recusa dependências e conserva o histórico. Faturas e operações anteriores permanecem no ledger, assim como seus vínculos autorizados.

O teste do lote com reembolso vinculado confirmou que o histórico da importação anterior continua impedindo a duplicação após desfazer. Se houver uma liquidação manual equivalente depois da reversão, o índice financeiro detecta sua semelhança e a gravação exige decisão explícita. Uma liquidação efetivamente removida volta a ser elegível. Falha de quota, conflito entre abas e resposta interrompida passaram pelas verificações de transação e recibo.

JSON, ZIP e `.finly` preservaram o histórico e aceitaram dados anteriores. Migração de esquema e restauração preservaram comprovantes, IDs, valores e isolamento. **Modelos e regras aprendidas ficam nas preferências locais do navegador e não fazem parte dos backups financeiros atuais.**

## Segurança e privacidade

A revisão cobriu assinatura/formato, limites de bytes, células e texto, integridade e tamanho expandido de ZIP, cadeias CFB/BIFF e recusa de declarações externas em XML/OFX. Fórmulas são preservadas como evidência textual. O teste de formato recusa `.xlsm`, e a revisão do leitor `.xls` verificou que o Finly extrai células sem solicitar o projeto de macro. Esse cenário de formato usou uma planilha inerte. As regressões de navegador exercitaram workers sob a CSP, arquivos inválidos, leitura cancelável e isolamento do perfil. O build com IndexedDB apontado para a origem hospedada atual foi recusado.

O pacote instalado `@e965/xlsx@0.20.3` (SheetJS CE, Apache-2.0) está fixado. O SHA-512 do tarball do espelho coincidiu com o lockfile. A licença instalada coincidiu com a cópia do Finly. O digest do mesmo tarball consta nas declarações npm de publicação e proveniência SLSA. A declaração SLSA identifica `e965/sheetjs-npm-publisher` no commit `1c8cc59fc6d62f5893f9d20564996ecc50d8eaa8`. A cadeia de assinaturas ficou inconclusiva porque `npm audit signatures` retornou `Failed to download` com HTTP 403. A comparação independente com o artefato upstream permanece pendente. `fflate@0.8.3` (MIT) também teve versão e arquivo de licença conferidos. `npm audit` reportou zero vulnerabilidades conhecidas. [Proveniência npm](https://registry.npmjs.org/-/npm/v1/attestations/@e965%2fxlsx@0.20.3) · [Licença SheetJS](../licenses/sheetjs.txt) · [Licença fflate](../licenses/fflate.txt)

Modelos com cabeçalhos ou instituição incompatíveis foram recusados. Regras ligam texto normalizado e contexto por hash, preservam a indicação de confiança e guardam IDs internos, sem persistir extratos brutos. A correção manual foi verificada após reaplicar sugestões. O modo privacidade oculta valores e dados de origem no assistente.

## Interface e Unslop

A revisão manteve a estrutura aprovada, os componentes existentes e os ajustes AJ-002 e AJ-003. Foram exercitados tema, navegação por teclado, retorno do foco, edição, seleção, bloqueios e recuperação. O axe encontrou zero violações nos diálogos de histórico e preferências nos três temas, em 1440 × 900 e 390 × 844. A captura da prévia do lote misto usa somente dados sintéticos. [Prévia do lote de quatro formatos](importador-validacao/impacto-lote-misto.png)

## Desempenho

As medições usaram Node 24.22.1 e Chromium 156.0.8078.79 com perfis descartáveis. Os tempos de leitura e interpretação da interface vêm dos eventos dos workers. Abertura, revisão, busca, filtros e prévia incluem interações do Playwright. O heap é uma amostra no renderer após exibir a tabela, sem os heaps de workers e sem representar um pico.

O primeiro ensaio da interface rodou junto com a suíte completa. Para 40.000 linhas, a leitura levou 1.013 ms, a interpretação 6.340 ms, a abertura da tabela após iniciar a leitura 9.164 ms e a preparação 7.598 ms. O renderer registrou 170,7 MiB ao abrir a tabela. Em 4.1D, a leitura até a tabela levou 4.720 ms e a preparação 2.952 ms. Os tempos sob concorrência descrevem o comportamento observado e não isolam uma variação do produto.

Reexecução isolada da interface, com uma amostra por volume:

| Linhas | Abrir | Leitura | Interpretar | Leitura até tabela | Busca | Filtro | Seleção em massa | Editar e voltar | Prévia | Heap da revisão |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 399 ms | 20 ms | 31 ms | 198 ms | 42 ms | 76 ms | 37 ms | 167 ms | 111 ms | 7,4 MiB |
| 1.000 | 391 ms | 42 ms | 380 ms | 575 ms | 46 ms | 125 ms | 69 ms | 172 ms | 162 ms | 13,0 MiB |
| 10.000 | 478 ms | 58 ms | 852 ms | 1.615 ms | 45 ms | 89 ms | 61 ms | 162 ms | 758 ms | 48,9 MiB |
| 40.000 | 414 ms | 232 ms | 3.145 ms | 4.181 ms | 45 ms | 81 ms | 90 ms | 300 ms | 2.604 ms | 181,6 MiB |

A reexecução isolada colocou o cenário de 40.000 na mesma ordem de grandeza da 4.1D. As amostras mostram variação entre execuções e não estimam um percentil de produção. O ensaio da interface usa o CSV compacto da 4.1D para medir a revisão e a preparação. O ensaio transacional abaixo usa um CSV separado de linhas aptas.

O segundo cenário usou CSVs aptos para gravação e mediu chamadas à autoridade real. Cada execução começou com a mesma base sintética em perfil novo. Após confirmar e desfazer, o ensaio comparou todos os lançamentos do ledger inicial, os centavos exatos, os IDs e a sequência de recibos. Uma amostra por volume, com a suíte completa ainda em execução:

| Movimentações | Ler e interpretar | Prévia | Confirmar | Prévia da reversão | Reverter | Estado proposto | Heap antes → depois |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 77 ms | 73 ms | 185 ms | 38 ms | 33 ms | 47.595 bytes | 2,3 → 5,6 MiB |
| 1.000 | 162 ms | 321 ms | 251 ms | 37 ms | 109 ms | 413.897 bytes | 2,3 → 20,2 MiB |
| 10.000 | 1.303 ms | 2.906 ms | 1.779 ms | 378 ms | 871 ms | 4.103.899 bytes | 2,3 → 176,7 MiB |

O lote apto de 10.000 linhas gerou 12.340.000 centavos de despesas e voltou ao ledger original após desfazer. O JSON proposto ficou 90.405 bytes abaixo de 4 MiB. Descrições mais longas, histórico anterior ou outros registros podem atingir esse teto antes. A coleção do ledger aceita até 20.000 itens, portanto o ensaio de 40.000 cobre leitura e revisão, sem tentar gravar o lote integral. A paginação manteve 25 candidatos por página. A interpretação e a prévia concentraram o maior custo no volume mais alto. O heap após a rodada de gravação inclui objetos ainda sujeitos à coleta de lixo.

Para reproduzir a revisão, execute `FINLY_IMPORTER_PERFORMANCE=1 python3 tests/check_importer_ui_browser.py` após um build normal. Para o ensaio transacional use `FINLY_AUTHORITY_SUITE=import-volume python3 tests/check_financial_authority_browser.py` em uma origem de laboratório livre.

## Resultados e parecer

- `npm run check`, `npm run build`, `npm run test:static`, `python3 tests/check_public_release.py` e `python3 tests/check_agent_setup.py` passaram. O Vite manteve o aviso sobre o tamanho do chunk principal.
- `npm run test:all` aprovou **88/88 scripts** e **2/2 verificações de preparação** em 629,3 s. A checagem adicional da extensão `.xlsm` passou em teste dirigido. As regressões de recuperação e backup preservaram os estados sintéticos.
- Passaram o assistente transacional em Chromium, o lote misto de quatro formatos, a reversão com concorrência e quota, a recuperação de recibo, as medições dos dois cenários e a regressão do Seed Data. O build estável iniciou sem dados, e o laboratório fictício ficou isolado. O teste de ativação para a origem hospedada teve a recusa esperada.

A validação funcional das 18 funcionalidades está concluída na Evolution com Chromium. A entrega contém testes, fixtures e documentação. Firefox, WebKit, dispositivos físicos e validação de memória dos workers ficaram fora desta rodada. A verificação completa da proveniência upstream segue pendente. A confirmação e a reversão permanecem no laboratório local com IndexedDB. Uma futura ativação depende de origem exclusiva autorizada e verificada, com migração ou restauração de backup conferida nessa origem.
