# Finly Evolution · 4.1A · Fundação do Importador Inteligente

Base `a637cdf` na branch `codex/finly-evolution`. Esta etapa entrega os leitores e o contrato de leitura. O ponto de entrada é `readImportBatch(files, { signal, onProgress })`, em `src/finance/importer/`.

## Auditoria e fronteiras

- O ledger v2 distingue operações, compras, parcelas, faturas, pagamentos, liquidações e transferências. Usa centavos inteiros em gravações e separa competência de data de operação, vencimento e liquidação. O importador retém os valores de origem e posições para interpretação posterior. [Contratos](../../src/finance/entry-system/contracts.ts)
- O contrato admite até 20.000 itens por coleção do ledger e menos de 20.000 lançamentos legados. O backup JSON tem limite de 4 MiB. O ZIP de até 106 MiB também limita seu JSON a 4 MiB, com até 100 MiB de comprovantes. Uma leitura extensa pode exceder o espaço disponível para gravação e exportação, mesmo com menos de 20.000 lançamentos. O lote de 40.000 linhas do ensaio mede leitura. A 4.1C deverá validar o estado final e a capacidade de recuperar um backup antes de gravar. [Ledger](../../src/finance/entry-system/schema.ts) · [Backup](../../src/finance/backup.ts) · [ZIP](../../src/finance/receipts/zip.ts)
- O Finly conserva `finly-v2` em LocalStorage e binários em IndexedDB. As gravações coordenadas comparam o snapshot sob Web Locks. O pagamento de parcelas também reserva o hash em IndexedDB diante de leituras atrasadas do LocalStorage. A fundação do importador fica fora desses mecanismos de gravação. [Validação da Fase 3](FASE_03_VALIDACAO_FINAL.md)
- O perfil experimental mantém origem autorizada, chaves com prefixo `finly-lab-v1:` e Seed Data próprios. Os leitores recebem arquivos explícitos em ambos os perfis e retornam objetos temporários em memória. [Isolamento do Seed Data](SEED_DATA_TEMPORARIO.md)

## Escopo aprovado para 4.1

1. Excel XLSX e XLS.
2. CSV.
3. OFX.
4. Reconhecimento automático de colunas.
5. Classificação inteligente.
6. Detecção de duplicidades.
7. Reconhecimento de transferências.
8. Importação de faturas.
9. Identificação de parcelamentos.
10. Aprendizado local.
11. Prévia editável.
12. Importação seletiva.
13. Múltiplas planilhas e abas.
14. Histórico de importações.
15. Desfazer importação.
16. Modelos personalizados.
17. Importação em lote.
18. Relatório de inconsistências.

| Etapa | Entrega |
| --- | --- |
| 4.1A | Fundação, leitores, proveniência, leitura de abas e lotes, diagnósticos de leitura. |
| 4.1B | Reconhecimento de estruturas, normalização e classificação inteligente. |
| 4.1C | Duplicidades, integração financeira e gravação segura. |
| 4.1D | Interface, orientações, prévia e revisão seletiva. |
| 4.1E | Histórico, aprendizado local, modelos e reversão. |
| 4.1F | Validação final. |

### Interface planejada para 4.1D

Configurações concentra o assistente, histórico, modelos, regras aprendidas, preferências e reversão. O botão **Importar** em Lançamentos abre o mesmo assistente. A navegação principal permanece com os destinos atuais. Antes da seleção, o assistente recomenda cabeçalhos, datas completas com dia, mês e ano, descrições, valores identificados, contas ou cartões e indicação de receitas, despesas e parcelas. As orientações admitem formatos variados e podem ser dispensadas com **Não mostrar novamente**, com acesso posterior previsto.

## Leitores e dependências

| Formato | Escolha | Avaliação |
| --- | --- | --- |
| Excel | SheetJS CE 0.20.3, Apache-2.0, `@e965/xlsx@0.20.3` fixado com integridade no lockfile. | A origem oficial do tarball respondeu 403 neste ambiente. O publicador do espelho tem código auditável que baixa o tarball oficial e uma atestação de proveniência npm. Usa ESM e tipos TypeScript, funciona no worker do Vite e cobre BIFF em CFB e OOXML. A versão `xlsx` 0.18.5 disponível no npm oficial foi descartada diante dos avisos de prototype pollution e ReDoS. ExcelJS 4.4.0 (MIT) cobre XLSX, mas não BIFF XLS. [Publicador](https://github.com/e965/sheetjs-npm-publisher) · [Proveniência](https://registry.npmjs.org/-/npm/v1/attestations/@e965%2fxlsx@0.20.3) · [Licença](../licenses/sheetjs.txt) · [GHSA-4r6h-8v6p-xvw6](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6) · [GHSA-5pgg-2g8v-p4x9](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9) |
| Compactação | `fflate` 0.8.3, MIT, já usada pelo ZIP do Finly. | Inflação em blocos, validação do tamanho real e CRC e reconstrução de ZIP sem compressão antes de chamar SheetJS. [Licença](../licenses/fflate.txt) |
| CSV | Leitor TypeScript com `TextDecoder`. | Papa Parse 5.7.1 (MIT) oferece streaming e detecção. O leitor local mantém posição física da linha, orçamento de campos e amostragem de delimitadores com a mesma gramática da leitura. [Papa Parse](https://www.papaparse.com/docs) |
| OFX | Tokenizador TypeScript restrito às estruturas testadas. | `ofx-js` 1.1.2 (MIT) foi avaliado. O leitor local controla profundidade, entidades, atributos e pontos de origem sem depender de DOM ou interpretar conteúdo ativo. [Pacote avaliado](https://www.npmjs.com/package/ofx-js) |

`npm audit --omit=dev` reportou zero vulnerabilidades no conjunto resolvido. Os avisos do projeto upstream foram avaliados separadamente. O navegador carrega código empacotado pelo Vite, da mesma origem.

### Representação intermediária

- Excel mantém nome, índice e visibilidade da aba, linhas e colunas em base 1, intervalo, mesclas, ocultações e lacunas da planilha. Datas com formatos nativos conservam o serial e o sistema 1900/1904, inclusive serial sem data civil equivalente. Valores mantêm tipo e formato. Fórmulas ficam como texto separado do cache. O XLSX distingue ausência de cache. No BIFF, a biblioteca expõe o cache vazio como string vazia, que recebe aviso separado.
- CSV mantém cada registro, sua linha física inicial, campos vazios, quebras de linha dentro de aspas e diferenças de largura. Amostra vírgula, ponto e vírgula e tabulação. Aceita UTF-8, UTF-16 com BOM e Windows-1252 como fallback sinalizado. A escolha de separador ambíguo produz diagnóstico. Cabeçalhos e datas parciais permanecem como texto.
- OFX preserva caminhos, posição, texto codificado original e valor textual decodificado dos campos. Extratos bancários e de cartão preservam identificação, tipos, FITID e referências, datas e valores textuais. Saldos ficam em metadados separados. Foram ensaiados OFX SGML com cabeçalho e OFX XML com declarações. Estruturas adicionais, inclusive investimentos, aguardam fixtures para confirmação de cobertura.
- Células em posições diferentes, planilhas anuais, linhas de totais, múltiplas tabelas e cronologias de vários anos permanecem no lugar original. O contrato não atribui competência nem transforma a data da compra, da fatura, do vencimento ou do pagamento em um único campo.

### Limites e isolamento

| Recurso | Limite |
| --- | --- |
| Arquivos | 12 seleções, 8 MiB por arquivo e 24 MiB lidos no total por chamada. |
| Planilha | 64 abas, posições de até 100.000 linhas e 1.024 colunas. CSV com até 100.000 registros. XLS requer contêiner CFB com fluxo de workbook. |
| Dados intermediários | 150.000 células, campos ou metadados contabilizados por arquivo, 300.000 por lote. Texto retido até 8 Mi e 16 Mi de unidades UTF-16, respectivamente. Campo individual de até 65.536 unidades. |
| Contêineres | ZIP com até 512 partes e 32 MiB expandidos. XLS valida cadeias FAT/MiniFAT, entradas CFB, referências e ciclos. |
| OFX e diagnósticos | OFX com profundidade de 32 e até 200.000 tags. Até 200 diagnósticos detalhados por arquivo, com contador dos demais. |
| Execução | Um worker por vez, com orçamento de 20 s por arquivo. Cancelamento encerra o worker atual, preserva resultados concluídos e marca os itens restantes. Falhas são retornadas por arquivo. |

A leitura bloqueia formatos incompatíveis, ZIP criptografado ou com caminhos inseguros, entidades externas e ponteiros CFB inválidos. Fórmulas, campos CSV e metadados são dados inertes. A leitura não abre links, avalia fórmulas, expande entidades externas nem executa macros. A CSP permite o worker estático da mesma origem. O módulo e os resultados em memória não referenciam os mecanismos de persistência ou de rede. Os limites são orçamentos para os formatos validados, sem garantia de pico de heap idêntico em todos os navegadores. A biblioteca Excel ainda materializa o workbook em memória. Arquivos protegidos, BIFF sem contêiner CFB e variantes fora dos formatos testados ficam fora da cobertura.

## Resultados

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Excel XLSX e XLS | 12 abas, três anos, tabelas separadas, cabeçalho deslocado e linhas vazias | Preservar abas e coordenadas | 12 abas em ambos, lacunas e endereços preservados | Aprovado |
| Metadados Excel | Séries 1900/1904, datas seriais, mescla, ocultações, valor monetário e fórmulas | Preservar tipo, posição, serial, cache e aviso quando indisponível | Seriais 45.292 e 1, valor bruto de −1.250,50, mescla, ocultações e diagnósticos verificados | Aprovado |
| CSV | Planilhas brasileira e internacional, BOM, Windows-1252 e UTF-16 com aspas, campo multiline e linhas irregulares | Preservar texto, linhas e separadores; sinalizar ambiguidades | Três delimitadores, linha física após quebra, texto e avisos preservados | Aprovado |
| OFX | SGML bancário e XML de cartão | Preservar identificação de origem, IDs, datas, valores e saldo de referência | Banco com FITID `bank-001` e cartão `card-001`, saldos separados e sem gravações | Aprovado |
| Segurança | Arquivo vazio, assinatura trocada, truncamento, loop FAT, DTD, caminho ZIP hostil, colunas excessivas e tamanhos expandidos falsos | Rejeitar apenas o item inválido | Códigos de falha esperados; os demais itens do lote continuaram | Aprovado |
| Worker e privacidade | Lote misto, cancelamento durante a leitura, retomada e perfis sintéticos | Cancelar e liberar o worker, preservar originais e evitar rede externa | Lote processado na ordem, cancelamento do item em curso e do item pendente, nova chamada aprovada e zero workers ativos ao final | Aprovado |
| Arquivo extenso | CSV de 40.000 linhas e 120.000 células | Preservar todas as linhas e aplicar o orçamento do lote | 40.000 linhas e rejeição com capacidade reduzida | Aprovado |

A revisão Unslop foi proporcional ao escopo lógico. Conferiu o contrato de progresso, a associação de avisos com sua origem e a capacidade de cancelar dentro da interface futura. O ensaio no Chromium usou uma página descartável de teste sob os cabeçalhos de produção.

### Build e desempenho

- `npm run test:quick` aprovou 33 de 33 scripts e TypeScript. Passaram também a verificação estática, o build de produção, o teste de segurança no navegador, o build experimental e a regressão de isolamento do Seed Data.
- A comparação com `a637cdf` encontrou os mesmos 16 arquivos JavaScript no build normal, com 1.452.407 bytes e hashes idênticos. A fundação ainda não é chamada pela interface. O aviso anterior do chunk principal acima de 500 kB continua registrado pelo Vite.
- No ensaio separado, o acesso ao importador gerou um chunk de cerca de 1,6 kB e um worker de 8,7 kB minificados. O leitor Excel ficou em um chunk de 386,8 kB, solicitado pelo worker apenas para XLS/XLSX.
- No Chromium local, o CSV sintético de 40.000 linhas foi lido e entregue em 324 ms no ensaio do build validado. Rodadas anteriores variaram entre 165 e 352 ms. O tempo inclui iniciar e encerrar o worker e transferir a representação intermediária. O pico de heap não foi medido.

### Encaminhamento para 4.1B

A próxima etapa poderá reconhecer cabeçalhos e regiões em cada aba usando coordenadas, lacunas, células mescladas e dados brutos. Datas ambíguas continuarão exigindo evidência na origem ou revisão. A seleção de conta, a classificação e o registro final dependem das etapas descritas no roadmap.
