# Fase 3 · Ajustes adicionais · Etapa 3

## Subetapa 3A · AJ-004 concluída

O formulário usa frequência mensal por padrão e calcula seis meses de previsões a partir da data de início válida, respeitando o limite de dezembro de 2099. O término é opcional, e o horizonte e a data de término ficam disponíveis em Configurações complementares. Uma escolha manual do horizonte permanece ao alterar a data inicial.

O motor existente continua responsável pela geração idempotente, extensão de previsões e eventos de pausa, retomada e cancelamento. As previsões não criam pagamentos automáticos.

### Verificações da 3A

- Build de produção e TypeScript passaram.
- `check_recurrence_horizon.mjs` passou para datas válidas, inválidas, ano bissexto e o limite de 2099.
- `check_recurrence_horizon_browser.py` passou no Chromium com início em 29 de fevereiro, alteração manual do horizonte, término vazio, oito ocorrências únicas e nenhuma liquidação criada.
- `check_credit.mjs` passou com recorrências mensais e anuais, extensão idempotente, pausa, retomada, cancelamento, término e compatibilidade de backup.
- `check_entry_ui.mjs`, `check_entry_finance.mjs`, `check_entry_ui_browser.py` e `check_integration_browser.py` passaram com dados sintéticos.
- A revisão Unslop ficou limitada aos campos afetados. A captura do formulário em 390 px foi inspecionada para rótulos, foco, alinhamento, espaçamento e legibilidade. Não houve alteração nos estilos existentes.

## Subetapa 3B · AJ-005 concluída

O seletor oferece as categorias solicitadas por modalidade. Uma sugestão é criada ao ser escolhida. Se uma categoria ativa de mesmo nome existir para outra modalidade, seu ID é mantido e o tipo é acrescentado. Categorias arquivadas não são recriadas. A seleção de uma categoria não cria pagamentos.

As preferências opcionais de cada categoria são armazenadas por modalidade no próprio catálogo e validadas pelo esquema. Backups anteriores, sem essas preferências, continuam aceitos. Assinaturas e despesas de moradia recebem sugestão mensal. Salário e estágio sugerem receita mensal, com identificação salarial para Salário. As demais sugerem lançamento único. No gerenciador, é possível escolher único, recorrência mensal ou anual por modalidade e definir a identificação salarial de receitas.

A sugestão respeita alterações manuais anteriores na modalidade, frequência e identificação salarial. O usuário continua podendo alterar esses campos depois da seleção. A entrada pelo atalho contextual de parcelas ou recorrências mantém a modalidade escolhida no atalho. Registros anteriores não são reclassificados.

### Verificações da 3B

- TypeScript e build de produção passaram.
- `check_category_defaults.mjs` verificou persistência por JSON, preservação dos registros históricos e rejeição de configurações inválidas.
- `check_categories_browser.py` verificou sugestões, salário, recorrência mensal, configuração anual personalizada, preservação de escolha manual, rascunho minimizável, ausência de pagamentos, reaproveitamento do identificador entre modalidades e tratamento de categoria arquivada. Também verificou largura do formulário nos três temas.
- `check_recurrence_horizon_browser.py` e `check_credit.mjs` passaram, preservando a AJ-004 e os invariantes de recorrência.
- A revisão Unslop verificou rótulos, foco, espaçamento e responsividade dos componentes afetados. A captura sintética do formulário foi inspecionada em celular. Foram usados os componentes e estilos existentes.

## Subetapa 3C · AJ-011

Em **Parcelas e recorrências → Parcelamentos → Ver parcelas e detalhes**, é possível pagar uma parcela, selecionar várias, indicar o valor de cada uma, escolher a conta de caixa e registrar a data efetiva. O histórico oferece estorno para os pagamentos vinculados. Foram mantidas a tabela, a barra de progresso e as ações existentes.

- A confirmação valida o lote completo antes de salvar pela rotina existente, com a trava Web Locks compartilhada com os pagamentos da fatura e comparação do estado persistido. O lote gera um pagamento por fatura, com identificador estável durante a tentativa e alocações em centavos inteiros. A alocação é um vínculo dentro do pagamento e não cria uma segunda saída de caixa.
- Os limites são verificados por parcela e por fatura. A quitação integral da fatura encerra o saldo das parcelas. Pagamentos parciais antigos sem vínculos permanecem indeterminados na tabela. O valor explicitamente associado é mostrado como mínimo confirmado e só é possível registrar novo pagamento individual até o saldo comprovado da parcela.
- A antecipação exige confirmação de que foi efetivada junto à instituição e data anterior ao vencimento conhecido. O Finly registra a data informada e mantém vencimentos e valores contratados.
- O estorno reverte um pagamento de fatura por inteiro, preserva o registro original e devolve o valor à mesma conta. Em um lote que abranja mais de uma fatura, cada pagamento é estornado pelo respectivo registro.
- O Calendário mostra pagamentos ativos na data efetiva e permite encontrá-los pelo filtro de parcelas, com o vínculo à fatura de origem. O estorno retira o pagamento revertido da agenda e o mantém no histórico. A Visão Geral continua utilizando o caixa realizado na data efetiva e incorpora o sinal do estorno pelo cálculo existente.
- Não há migração de dados. As alocações e a indicação de antecipação são campos opcionais. A leitura de JSON e ZIP preserva pagamentos antigos sem rateio, associações novas e estornos. Comprovantes, reembolsos e metas continuam nos contratos existentes.

### Revisão Unslop

O formulário reutiliza o diálogo, a máscara monetária, os botões e as superfícies existentes. A inspeção em 390 e 1440 px verificou rótulos, espaçamento, alinhamento e legibilidade. O Chromium verificou os três temas, modo privacidade, navegação por teclado, Escape, retorno de foco e largura do diálogo. A tabela preservou as ações anteriores nos cenários vazio, legado, novo e misto.

### Arquivos alterados

| Área | Arquivos |
| --- | --- |
| Recorrências e categorias | `draft.ts`, `EntryComposer.tsx`, `EntrySections.tsx`, `CatalogSettings.tsx` |
| Contrato, validação e saldo | `contracts.ts`, `schema.ts`, `finance.ts`, `commands.ts`, `installment-summary.ts` |
| Parcelamentos, faturas e agenda | `InstallmentsWorkspace.tsx`, `InstallmentPayments.tsx`, `Payments.tsx`, `calendar/events.ts` |
| Regressões | `tests/run.py`, `check_recurrence_horizon*`, `check_categor*`, `check_installment_allocation.mjs`, `check_installment_payments_browser.py`, `check_entry_ui_browser.py`, `check_integration_browser.py` |

Os novos pagamentos de parcelas dependem de Web Locks. A interface mantém o formulário e exibe um erro em navegadores sem suporte.

### Validação final

- `check_installment_allocation.mjs` confirmou vínculo explícito, idempotência, rejeição do lote inteiro quando uma parcela excede o limite, quitação após pagamento parcial, antecipação, estorno, contabilização única na Visão Geral, filtro no Calendário e restauração JSON e ZIP.
- `check_installment_payments_browser.py` confirmou pagamento parcial, lote com antecipação, estorno, privacidade, teclado e três temas no build de produção. Duas abas prepararam o mesmo pagamento e apenas a primeira conseguiu gravar.
- `npm run test:quick` aprovou 24/24 scripts e TypeScript. `npm run test:static` confirmou o scaffold React e a separação do armazenamento legado.
- `npm run test:critical` aprovou 37/37 scripts e as duas verificações de preparação, TypeScript e build de produção, em 242,9 segundos.
- As regressões dirigidas de categorias, horizonte de recorrência, Novo lançamento e tela de parcelamentos também passaram no build final.
