# Finly Evolution · 4.1G.4B · Etapa 5 · Planilhas fora do padrão

Uma planilha de 185 linhas gerada por outra ferramenta ficou com todas as linhas bloqueadas no laboratório, mesmo com os cadastros prontos. A investigação separou o que era limitação do Importador do que era bloqueio legítimo e corrigiu as quatro causas de origem.

## Causas encontradas

- Cabeçalhos sem conectivos (`total_parcelas`, `parcela_atual`, `forma_pagamento`, `data_compra`) não eram reconhecidos. A coluna de total de parcelas ficava sem leitura e toda linha com `parcela_atual` parecia parcela de compra.
- "1 de 1" era tratado como parcelamento. Em linhas fora do cartão isso gerava bloqueio, e a edição coletiva excluía as linhas.
- Nas compras no cartão a coluna de competência trazia o mês da compra, e o Finly usa o mês do vencimento da fatura. A correção só existia linha a linha.
- Parcelas da mesma compra (10x e 3x) exigiam informar a compra e o valor original em cada linha.

## Correções

- `regions.ts`: os rótulos são comparados também sem "de", "da", "do", "das" e "dos". Um rótulo encurtado só vale quando não é ambíguo. Novos sinônimos de total de parcelas: "quantidade de parcelas", "qtd parcelas", "qtde parcelas".
- `classify.ts`: "1 de 1" (ou total 1 sem número) é pagamento à vista, com a explicação na evidência.
- `bulk.ts` e `BulkEditor.tsx`: duas ações coletivas novas, cada uma com prévia, contagem e autorização própria.
  - **Usar a fatura calculada pelo cartão**: substitui competência, mês da fatura e vencimento divergentes pelo cálculo do fechamento e vencimento do cartão, somando o número da parcela. Sem cartão configurado, a linha fica como incompatível.
  - **Agrupar parcelas completas e somar o valor**: junta parcelas do mesmo cartão, data, descrição e total. Só grupos completos, com cada número uma vez, viram uma compra; o valor original é a soma das parcelas. Grupos incompletos ficam para revisão individual. Juros devem ser ajustados linha a linha.
- Parcelas no cartão passaram a aceitar a edição coletiva (antes eram excluídas). O livro continua exigindo o parcelamento completo antes de gravar.
- A revisão automática aceita o aviso "competência difere do mês da operação" numa compra no cartão quando a competência é igual à fatura calculada pelo cartão. Competência diferente da compra e da fatura continua exigindo revisão.
- `ImportWizard.tsx`: os impedimentos de competência/vencimento e de parcelamento incompleto abrem a edição coletiva já filtrada na ação correspondente.

Nenhum layout novo: as opções usam os seletores e caixas de confirmação existentes da edição coletiva.

## Resultados

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Cabeçalhos alternativos | `data_compra;competencia;descricao;categoria;tipo;valor;forma_pagamento;cartao;parcela_atual;total_parcelas` | Todas as colunas reconhecidas | 10 colunas mapeadas | Executado e aprovado |
| Parcela única | Lâmpadas R$ 45,90 no débito e Tomadas R$ 32,10 no cartão, ambas 1 de 1 | Gravar como à vista | 4.590 e 3.210 centavos gravados, sem parcelamento | Executado e aprovado |
| Fatura calculada pelo cartão | Compras em 10/04 e 26/04 com competência 2026-04; outra em 12/04 já com 2026-05 | Bloquear sem a ação; nada muda sem autorização; aplicar fatura com autorização | Bloqueadas antes; zero alterações sem autorização; 2026-05, 2026-06 e 2026-05 gravados | Executado e aprovado |
| Revisão automática | As mesmas compras; Varal com competência 2026-07 | Aceitar competência igual à fatura; recusar a que não bate com nada | Três revisões propostas; Varal sem revisão | Executado e aprovado |
| Agrupar parcelas | Sofá 3 × R$ 333,34; Estante 2 de 4 | Sofá vira compra de R$ 1.000,02 nas faturas 2026-06 a 2026-08; Estante segue bloqueada; nada sem autorização | Compra 100.002 centavos, fatura de junho com 33.334; Estante bloqueada | Executado e aprovado |
| Valor zero | Brinde R$ 0,00 | Continuar bloqueado com as ações | Bloqueado | Executado e aprovado |
| Edição coletiva existente | `check_importer_bulk.mjs`, inclusive volumes | Comportamento anterior preservado; parcela no cartão agora recebe vínculo de cartão, sem agrupar | Aprovado; asserção da parcela atualizada para o novo comportamento | Executado e aprovado |
| Planilha de 185 linhas do usuário (fora do repositório) | Arquivo local, cadastros de teste, relógio em 25/12/2026, navegador | Restarem só bloqueios legítimos | Antes: 0 aptos, 185 bloqueados. Depois de uma edição coletiva com as ações novas: 182 aptos, 3 bloqueados (valor zero e duas liquidações com data futura) | Executado e aprovado |
| Suíte crítica | Todas as suítes rápidas e de navegador | Todas aprovadas | 66 de 66 | Executado e aprovado |
| Perfil de laboratório do Importador | `FINLY_IMPORTER_LAB_DIST` com build experimental | Aprovado | Aprovado | Executado e aprovado |

Teste permanente: `tests/check_importer_nonstandard.mjs`. A planilha do usuário não entra no repositório.

## Bloqueios que continuam (de propósito)

- Valor zero.
- Liquidação com data posterior ao dia da revisão: marque como pendente ou corrija a data.
- Colunas de juros e reembolso da planilha não são lidas. Reembolso precisa ser lançado pelo fluxo próprio.

## Revisão visual (Unslop)

Sem componentes novos. Os dois seletores entram na mesma grade dos demais e as confirmações seguem o texto e o estilo das existentes. Rótulos em português simples, sem jargão.

## Não executado

- Homologação no deployment HTTPS: depende do roteiro manual da etapa 4.
