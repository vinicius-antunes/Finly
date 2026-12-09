# Finly Evolution · 4.1B · Interpretação do Importador

Base `a9afa78` na branch `codex/finly-evolution`. Esta etapa transforma a representação de leitura da 4.1A em candidatos temporários para revisão. [Fundação e limites de leitura](FASE_04_ETAPA_01A_FUNDACAO_IMPORTADOR.md)

## Ponto de entrada e contratos

Use `readImportBatch(files, { signal, onProgress })` para ler, e depois `interpretImportBatch(resultados, { catalog, mappings, signal, onProgress })` em `src/finance/importer/index.ts`. O segundo passo roda em um Web Worker dedicado, da mesma origem, com progresso por arquivo e cancelamento pelo mesmo `AbortSignal`. Cancelar encerra o worker e rejeita a interpretação com `AbortError`. Os resultados intermediários da leitura podem ser reaproveitados para corrigir o mapeamento e repetir o passo.

O contrato fornece a situação de cada arquivo, regiões, cabeçalhos e colunas sugeridas, os candidatos com campos avaliados, as linhas ignoradas com motivo, diagnósticos de leitura e contagens. Para reprocessar, a interface poderá fornecer uma lista de colunas para cada combinação de arquivo, aba, linha de cabeçalho e primeira coluna. O contexto também aceita uma ordem de data ou um separador decimal indicado na revisão. Regiões sem cabeçalho usam linha zero para essa identificação.

Os campos guardam o valor original, arquivo, aba, linha, coluna, tipo de célula e fórmula quando presentes. Um CSV com campos em várias linhas guarda a linha física inicial e o número do registro. Um OFX conserva o caminho do campo, a posição, o texto bruto e o valor decodificado, além das referências externas. Os IDs dos candidatos localizam registros no lote. Eles são independentes dos identificadores financeiros definitivos.

## Reconhecimento

- As tabelas usam sinônimos em português e inglês, coordenadas e bandas de colunas. O reconhecimento combina cabeçalhos em duas linhas, rótulos mesclados e cabeçalhos repetidos no mesmo arquivo. Uma amostra de até 32 linhas ajuda a inferir campos quando a tabela vem sem cabeçalho, desde que haja uma única coluna consistente por tipo.
- Títulos de mês, ano, receita, despesa ou fatura fornecem contexto. Lacunas, observações, totais, saldos e fórmulas de resumo recebem motivo de exclusão. A regra de fórmulas é conservadora e pode encaminhar fórmulas de soma usadas em uma linha individual à lista de ignorados para revisão. Abas, linhas e colunas ocultas que contribuem para um candidato o marcam para revisão e o retiram dos totais preliminares.
- A detecção de delimitador da 4.1A passou a ponderar várias larguras coerentes no mesmo CSV. Isso evita que vírgulas decimais pareçam delimitadores quando o arquivo tem tabelas de larguras diferentes. Ambiguidades de codificação ou delimitador já sinalizadas pelo leitor continuam visíveis e sinalizam os candidatos.
- Tipo explícito, classificação OFX, descrições, colunas de débito/crédito, seções e sinal fornecem evidência de natureza. Pagamentos de fatura têm grupo próprio. Transferências e PIX ficam sujeitos a evidência de origem e destino. Uma parcela informa apenas a ocorrência e os números comprovados. O motor não deduz o contrato original a partir de um único valor.
- Nomes e apelidos de contas e cartões são comparados com um catálogo de leitura. Nomes iguais suscitam revisão. Categorias personalizadas, nomes anteriores e regras fornecidas em memória têm precedência sobre sugestões por descrição. Uma sugestão exige um ID existente e compatível com a natureza. O contrato também registra ausência de correspondência.
- OFX bancário e de cartão usa as estruturas validadas na 4.1A. Preserva conta, instituição, tipos, moeda, FITID, correções, estornos e saldos de referência. Datas de registro e disponibilidade bancária têm campos próprios. As estruturas de investimento são registradas nos diagnósticos e ficam fora dos candidatos.

## Datas, valores e confiança

- Datas completas usam evidência do padrão e do calendário civil. A interpretação aceita ISO, DMY, MDY com evidência, OFX e seriais Excel 1900/1904. O serial fictício 60 do sistema 1900 é sinalizado. Datas sem ano usam somente ano sustentado pela origem. Mês e ano isolados geram competência com o dia ausente. Conflitos entre tabela, aba e linha exigem revisão.
- A competência financeira organiza o histórico independentemente da página aberta no Finly. Operação, fatura, vencimento e pagamento ou recebimento ficam separados. Um status explícito pode descrever liquidação. Datas, por si sós, permanecem evidência cronológica. O motor preserva datas de anos fora do intervalo do ledger e indica a incompatibilidade.
- Normalização monetária usa o separador e agrupamento evidenciados, o sinal e centavos inteiros. O valor mantém seu sinal, e a natureza recebe avaliação própria. Separador ambíguo, moeda estrangeira, precisão superior a centavos e números fora do intervalo seguro recebem motivo de revisão. Os totais usam soma exata de inteiros e são serializados como strings decimais assinadas e absolutas, por natureza, competência e ano.
- **Seguro** indica evidência consistente. **Provável** indica uma interpretação plausível que exige confirmação. **Insuficiente** indica campo obrigatório ausente, inválido, não suportado ou em conflito. Cada campo tem motivo e referências. Os totais preliminares incluem propostas identificáveis, inclusive sugestões que ainda exigem revisão. A contagem de ignorados pode incluir mais de uma região da mesma linha. Os totais mantêm separados pagamentos de faturas, estornos, transferências e despesas.

## Testes sintéticos

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Histórico anual | Abas de janeiro a dezembro de 2026, uma despesa e uma receita por mês, 12 subtotais | 24 candidatos, 12 competências, total de despesa de −18.900 centavos e receita de 127.200 centavos | Distribuição e dois valores verificados independentemente para cada mês, com o mesmo total anual | Aprovado |
| Estruturas | CSV de 2023 a 2028, cabeçalhos deslocados e repetidos, abas com tabelas lado a lado e cabeçalho mesclado | Preservar anos, regiões, campos e proveniência | Seis anos no CSV, duas regiões na planilha lateral e cabeçalho em duas linhas | Aprovado |
| Datas e moeda | ISO, DMY, MDY, datas incompletas, serial 45.292 e serial 1, moeda estrangeira, formatos pt-BR e internacionais | Preservar datas válidas, distinguir mês de dia, sinalizar ambiguidade, conflito e precisão excessiva | Datas de 2024-01-01 e 1904-01-02, mês sem dia preservado e valores indevidos em revisão | Aprovado |
| Classificação | PIX, TED, pagamento de fatura, reembolso, estorno, compra 2/6 e parcela com total indisponível | Tipos separados, contas e cartões ambíguos em revisão, números de parcelas preservados | Naturezas esperadas, pagamento separado da despesa e parcela incompleta marcada para revisão | Aprovado |
| Catálogo e OFX | Nomes iguais, categoria personalizada, regra local, SGML bancário e XML de cartão | Sugerir apenas IDs conhecidos e preservar saldos e identificadores fora das movimentações | Categorias compatíveis e FITID preservados. Saldos entregues separadamente. | Aprovado |
| Volume e cancelamento | CSV com 40.000 registros e lote misto em worker | Preservar registros e total conhecido, interromper a interpretação e liberar recursos | 40.000 candidatos. −49.360.000 centavos no cenário do Node. Cancelamento dentro da leitura e da interpretação no Chromium. | Aprovado |
| Armazenamento | Chaves financeiras, legado, laboratório e inventário IndexedDB sintéticos | Preservar os dados sem chamadas externas | Chaves e IndexedDB intactos, zero workers ativos e zero requisições externas ao final do ensaio | Aprovado |

A revisão Unslop concentrou-se na linguagem dos motivos, nas mensagens de conflito alinhadas à ação de revisão e na identificação da origem. O ensaio de browser usou os cabeçalhos de produção e uma página de teste descartável.

## Desempenho e build

| Medida | 4.1A em `a9afa78` | 4.1B |
| --- | ---: | ---: |
| JavaScript total do build normal | 1.452.407 bytes em 16 arquivos | 1.452.407 bytes em 16 arquivos, com hashes idênticos |
| Chunk de entrada do importador, no ensaio | 1.606 bytes | 2.548 bytes |
| Worker de leitura, no ensaio | 8.698 bytes | 8.738 bytes |
| Chunk Excel, no ensaio | 386.800 bytes | 386.800 bytes |
| Worker de interpretação, no ensaio | — | 33.896 bytes sob demanda |
| Leitura do mesmo CSV com 40.000 linhas no Chromium | 155 ms nesta linha de base | 214 e 247 ms |
| Interpretação de 40.000 candidatos no Chromium | — | 2.980 e 3.697 ms |

Medições locais incluem a transferência dos resultados do worker. A leitura apresentou variação entre execuções também na 4.1A. As amostras registram os tempos observados. Os limites da 4.1A continuam aplicáveis à entrada, e a interpretação em worker tem orçamento de 20 s para o lote. O pico de heap e os tempos em navegadores móveis ficaram fora da medição.

A suíte rápida aprovou 34 de 34 scripts e TypeScript. Passaram também o build de produção, a análise estática e os dois ensaios de leitura e interpretação em Chromium, o build experimental e a regressão de isolamento do Seed Data. O build normal preservou os chunks de partida. O aviso anterior do Vite para o chunk principal continua acima do limiar de 500 kB.

## Fronteira com a 4.1C

Os candidatos carregam as evidências necessárias para comparação e revisão. A etapa seguinte deverá revalidar moeda, centavos, competência, autorização, vínculos e compatibilidade com a base atual antes de persistir um registro. Os totais preliminares descrevem o lote. Inferências com múltiplas tabelas sem cabeçalho inequívoco, formatos cronológicos misturados ou nomes de entidades semelhantes dependem de confirmação ou remapeamento.
