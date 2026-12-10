# Finly Evolution · 4.1D · Interface do Importador Inteligente

## Acesso e arquitetura

**Lançamentos → Importar** e **Configurações → Financeiro → Importador Inteligente** abrem o mesmo assistente. Configurações também oferece acesso às orientações e restaura sua exibição automática. A preferência usa a chave de interface `finly-importer-skip-guide` no perfil vigente. A abertura carrega o assistente por demanda. A leitura de planilhas e extratos e a interpretação continuam nos workers existentes.

A janela **Antes de importar** recomenda datas completas, cabeçalhos, descrições, valores, contas, cartões e separação entre movimentações e totais. O seletor lê os limites dos contratos do Importador. Usuários podem arrastar arquivos, selecionar vários e retirar arquivos individualmente. Os estados de processamento refletem a leitura por arquivo e o número de linhas processadas pelo interpretador. O cancelamento encerra o worker por `AbortSignal`. Arquivos e prévias ficam em memória durante o assistente.

## Revisão, mapeamento e impacto

- O reconhecimento apresenta arquivos, abas, períodos, candidatos e linhas ignoradas. Os períodos de todo o lote aparecem independentemente do mês aberto em Lançamentos.
- O mapeamento é editado por região com `MappingOverride`. O mesmo interpretador aplica a ordem de data, o separador e as colunas escolhidas. Correções ligadas a linhas ainda reconhecidas são mantidas. A interface pede nova conferência quando a mudança afeta a região e confirmação caso alguma linha revisada desapareça.
- A tabela mostra 25 candidatos por página. Busca e filtros podem coexistir com a seleção de outras páginas. O botão **Selecionar aptos do filtro** usa o motor financeiro e uma revisão explícita em vez de classificar elegibilidade a partir dos campos exibidos.
- O editor trabalha com `ConfirmedFields` e `ImportSelection`. Ele reutiliza os seletores de data e mês e a entrada monetária do Finly. Evidências mostram arquivo, aba, posição, motivo do motor e conteúdo original. A revisão financeira inclui pareamento de transferências, contas, cartões, faturas, parcelas documentadas, reembolsos, estornos e liquidações. O motor bloqueia parcelas incompletas e correções OFX que exigem revisão da origem.
- Uma duplicidade comprovada ou um conflito fica fora de novas seleções. Se já estava selecionado quando foi detectado, o usuário pode retirá-lo. Uma semelhança exige confirmação expressa. O relatório agrupa ocorrências e abre candidatos relacionados para revisão. Rascunhos, filtros e aprovações ficam separados da operação transacional.
- **Preparar impacto financeiro** chama `prepareImport` para produzir o impacto validado, a capacidade do estado e a disponibilidade da confirmação. Alterar a seleção, as revisões ou o mapeamento invalida a autorização anterior. Os valores exibidos vêm do motor, em centavos inteiros, com totais anuais apresentados sem conversão para ponto flutuante.

## Confirmação e ambientes

O assistente usa `confirmImport` com a prévia aprovada e a autorização explícita. Durante a confirmação, o botão fica indisponível e o diálogo aguarda o recibo. Um conflito preserva as correções e pede nova preparação. Se a gravação ficar incerta, o assistente oferece a reabertura para consultar o recibo, sem nova tentativa automática. Depois de confirmada, a interface identifica a sessão, apresenta as linhas importadas e os períodos e atualiza o workspace pela leitura da autoridade.

A confirmação funciona no laboratório local autorizado em origem isolada e com IndexedDB. Com a configuração usada na edição estável e em `finly-evolution.pages.dev`, esta versão oferece leitura e revisão e mantém a gravação bloqueada. A validação desta entrega foi local. A futura ativação hospedada segue os requisitos de isolamento da etapa 4.1C.2D. [Validação da persistência e requisitos de ativação](FASE_04_ETAPA_01C2D_VALIDACAO_INDEXEDDB.md)

## Acessibilidade, privacidade e revisão Unslop

O assistente usa o diálogo nativo e os controles do Finly. A navegação usa Escape, Tab, foco no título de cada etapa e retorno ao acionador. As tabelas têm títulos, cabeçalhos e rolagem interna em dispositivos estreitos. O modo privacidade mascara valores e conteúdo de origem, inclusive arquivos, descrições e vínculos apresentados na revisão. As evidências são exibidas sob demanda.

A revisão visual concentrou a ação principal acima da tabela, agrupou avisos e mapeamento em elementos expansíveis, reduziu margens internas e alinhou os valores na tabela. A interface usa tipografia, cores e bordas existentes. Capturas feitas com dados sintéticos:

- [Orientações](importador-evidencias/01-orientacoes.png)
- [Revisão](importador-evidencias/02-revisao.png)
- [Impacto](importador-evidencias/03-impacto.png)
- [Mobile](importador-evidencias/04-mobile.png)
- [Recibo confirmado](importador-evidencias/05-recibo.png)

## Desempenho observado

Uma execução por tamanho no build final em Chromium com dados sintéticos. Os tempos incluem a interação do Playwright nos eventos da interface. A leitura e a interpretação também foram medidas separadamente pelos eventos dos workers. A ordem dos casos, a carga da máquina e a liberação de foco influenciam as medições.

| Candidatos | Abrir | Leitura | Interpretação | Leitura até tabela | Buscar | Filtrar | Seleção em massa | Editar e voltar | Preparar impacto |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 423 ms | 63 ms | 64 ms | 312 ms | 58 ms | 124 ms | 69 ms | 155 ms | 74 ms |
| 1.000 | 490 ms | 61 ms | 171 ms | 352 ms | 37 ms | 96 ms | 61 ms | 183 ms | 203 ms |
| 10.000 | 417 ms | 85 ms | 1.164 ms | 1.455 ms | 36 ms | 88 ms | 52 ms | 260 ms | 681 ms |
| 40.000 | 476 ms | 197 ms | 3.677 ms | 4.720 ms | 61 ms | 110 ms | 49 ms | 365 ms | 2.952 ms |

A tabela manteve até 25 linhas visíveis nos quatro ensaios. A preparação e a confirmação aplicam os limites do ledger e do backup, que são independentes do volume reconhecido. Os ensaios de uma linha sintética válida levaram de 262 a 605 ms até a exibição do recibo no laboratório. No build de produção, o assistente ficou em um chunk separado de cerca de 71 kB (23 kB com gzip). O leitor de Excel permanece sob demanda no worker. O Vite emitiu o aviso de tamanho para o chunk principal, de cerca de 550 kB (178 kB com gzip).

## Validação

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Acesso e preferência | Dois pontos de entrada, guia e perfil descartável | Mesmo assistente, preferência persistida e reativável | Confirmados com teclado e três temas | Aprovado |
| Arquivos e cancelamento | CSV, XLSX e XLS de doze abas, OFX, XLSX inválido e worker interrompido | Ler formatos válidos, informar falha, cancelar sem gravar | 24 abas, falha identificada e encerramento do worker | Aprovado |
| Mapeamento, edição e privacidade | Linhas de dois anos, ajuste de data e valor e seleção de uma linha | Reprocessar, manter seleção no filtro e ocultar conteúdo privado | 4 de janeiro de 2024 e R$ 20,56 exibidos na revisão; seleção preservada; valores ocultados | Aprovado |
| Modo de revisão estável | Lote financeiro válido em uma base v2 sintética | Calcular impacto com confirmação bloqueada | Uma linha apta na prévia e v2 idêntico após fechar | Aprovado |
| Revisão de vínculos | Transferência pareada, pagamento parcial de fatura e parcela histórica sem evidência suficiente | Aceitar vínculos completos e bloquear uma compra incompleta | Transferência e pagamento aptos, parcela pendente | Aprovado |
| Duplicidade e limite de gravação | Compra semelhante, linha já importada e estado v2 sintético acima de 4 MiB | Exigir confirmação da semelhança, bloquear duplicidade comprovada e excesso de capacidade | As três proteções atuaram antes da confirmação | Aprovado |
| Recibo e seleção parcial | Despesa de R$ 12,34 em novembro de 2026 e duas linhas de um segundo arquivo | Confirmar um lançamento com ID de importação e permitir importar depois a outra linha | Centavos, competência, ID e quantidade conferidos no IndexedDB. Lançamentos atualizados após o recibo | Aprovado |
| Concorrência, quota e recuperação | Duas abas, quota simulada e interrupção da resposta após confirmação | Recusar a prévia obsoleta, preservar a seleção após falha e recuperar o recibo sem repetir a gravação | Uma gravação na corrida, nenhuma na falha de quota e exatamente uma no resultado recuperado. A regressão corrigida do IndexedDB passou em três execuções dirigidas | Aprovado |
| Capacidade da revisão | 100, 1.000, 10.000 e 40.000 candidatos | Paginar, buscar, filtrar e preparar sem renderizar tudo | Quatro volumes exercitados com 25 linhas por página | Aprovado |

As regressões de navegador usaram Chromium. O teste da autoridade IndexedDB cobriu migração, backup ZIP com comprovantes, falhas de quota e concorrência entre importação e outros escritores. O ensaio do importador na persistência legada reproduziu a disputa já documentada entre edição manual e pagamento. Essa disputa continua fora do fluxo de confirmação, que permanece bloqueado nessa origem. A revisão de acessibilidade incluiu foco, teclado, rótulos e navegação. O axe não encontrou violações na tela de revisão em 1440 × 900 e 390 × 844 nos três temas. Leitores de tela, Firefox e WebKit ficaram fora da validação desta etapa.

Na primeira suíte crítica, 59/60 scripts passaram. `check_persistence_browser.py` falhou ao buscar o recibo após fechar a aba escritora. Um ensaio isolado confirmou que `wait_for_function('async () => false')` terminava com `false` em vez de continuar esperando. O teste passou a aguardar o estado confirmado de fato antes de fechar a aba. A reabertura continua verificando o mesmo ID, a sequência, os centavos e a repetição sem duplicidade. A correção ficou no teste.

- `npm run check`, `npm run build` e `npm run test:static` passaram.
- `npm run test:quick` aprovou 38/38 scripts e a verificação TypeScript.
- A reexecução final de `npm run test:critical` aprovou 60/60 scripts e as duas verificações de preparação em 308,1 s.
- Builds estável, experimental legado e experimental com IndexedDB foram exercitados localmente. A regressão do Seed Data passou com três temas e nove combinações visuais. A regressão do cabeçalho passou nos três temas, em sete rotas e sete larguras.
- Os testes de leitura e interpretação, integração financeira, escritores IndexedDB, instalação dos agentes e publicação passaram.

Para repetir as medições após gerar o build estável, execute `FINLY_IMPORTER_PERFORMANCE=1 python3 tests/check_importer_ui_browser.py`. Para testar a gravação, use `FINLY_IMPORTER_LAB_DIST` com o diretório da build experimental gerada para `http://127.0.0.1:4174` e `FINLY_EXPERIMENT_INDEXEDDB=1`. Os testes usam perfis descartáveis.

## Arquivos e próxima etapa

`src/finance/importer/ui/` contém o assistente, a tabela, os editores, os painéis e os estilos. `FinanceApp.tsx`, `settings/search.ts` e os estilos do cabeçalho ligam os dois acessos ao assistente. O contrato de prévia expõe a sessão de importação. `tests/check_importer_ui_browser.py` cobre a interface e `tests/check_persistence_browser.py` cobre a recuperação do recibo.

A etapa 4.1E pode usar a sessão e a proveniência já gravadas para apresentar histórico, reversões e aprendizado. Esses recursos continuam planejados no roadmap.
