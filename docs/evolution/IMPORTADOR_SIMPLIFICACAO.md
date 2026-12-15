# Importador · Simplificação da revisão (15/12)

Pedido do Vinicius depois do roteiro da 9E: a planilha de 3 linhas gerou 8 tipos de aviso, a edição coletiva ignorou as linhas de investimento e foi preciso abrir e marcar "Conferi" linha por linha.

## O que mudou

| Antes | Agora |
|---|---|
| "A origem não informa moeda. Confirme BRL." em toda linha | Moeda ausente já é BRL. Moeda estrangeira continua bloqueando. |
| "Confirme se a movimentação está pendente ou liquidada" | Receita ou despesa sem situação na planilha e com data já passada entra como liquidada na data da operação. "Pendente" escrito na planilha continua valendo. |
| "Escolha o investimento" mesmo com um só investimento | Com um só investimento ativo, ele é usado sozinho. Com vários, a pergunta aparece em "Falta só escolher". Sem nenhum, pede o cadastro. |
| "Confirme as evidências ou corrija os campos da linha" em toda linha provável | A conferência é a tela de impacto, antes de confirmar. Só a linha oculta na planilha ou com valor de fórmula pede para abrir e confirmar. |
| Aviso "Conta de origem sem correspondência" e impedimento "Escolha uma conta" juntos | Fica só um pedido, em "Falta só escolher": "Qual conta é “Conta Teste”?", com a lista de contas ali mesmo. A resposta vale para todas as linhas com aquele nome. |
| Aviso "Cabeçalho da tabela" | Não aparece mais. |
| Edição coletiva ignorava aplicação e resgate | A associação de conta e a ação "Investimento" valem para essas linhas. Categoria é ignorada nelas, sem marcar como incompatível. |
| "Aplicação ou resgate" como provável | A natureza vem como segura quando o texto tem aplicação/resgate e o produto (CDB, Tesouro, etc.). |

Nada é gravado sem a confirmação final na tela de impacto. As regras de integridade (duplicidade, saldo do investimento, ordem de datas, cartão, fatura) não mudaram.

Arquivos principais: `interpretation/normalize.ts`, `interpretation/engine.ts`, `interpretation/classify.ts`, `integration/validate.ts`, `integration/prepare.ts`, `integration/ledger.ts`, `integration/bulk.ts`, `ui/QuickFixes.tsx` (novo), `ui/ImportWizard.tsx`, `ui/BulkEditor.tsx`, `ui/Panels.tsx`.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| Todos os testes `.mjs` | Fixtures permanentes | Aprovados | Todos aprovados (3 ajustados às novas regras: moeda segura, liquidada por data, investimento único) | Executado e aprovado |
| `check_importer_investments.mjs` | CDB único, dois CDBs e nenhum | Único preenchido; dois pergunta; nenhum pede cadastro | Aprovado | Executado e aprovado |
| `check_importer_ui_browser.py` (normal) | Estado sintético | Todos os fluxos, incluindo "Falta só escolher" | Aprovado | Executado e aprovado |
| `check_importer_ui_browser.py` (lab, IndexedDB) | Build do lab em 127.0.0.1:4174 | Confirmação, desfazer e lote misto | Aprovado | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 78 de 79; o único reprovado era o teste do Importador, corrigido e aprovado depois | Executado e aprovado |
| Roteiro no lab com a planilha da 9E | `tests/fixtures/importador-investimentos.csv` | Uma escolha de conta e confirmar | Aprovado pelo Vinicius em 15/12 | Executado e aprovado (manual) |

## Parte 2: qualquer planilha (15/12)

Pedido do Vinicius: a melhoria precisa valer para qualquer planilha já feita, não só para a dele. No lab ele escolheu a conta em "Falta só escolher" e as 3 linhas continuaram "Bloqueado".

### Correção do bloqueio

A seleção automática usava a proposta da revisão coletiva, que deixa de fora linhas editadas à mão e linhas de investimento. Depois de responder ao aviso, a linha virava "manual" e saía da seleção. Agora `integration/exceptions.ts` seleciona toda linha que não tem impedimento, editada ou não.

### Menos perguntas

| Situação na planilha | Agora |
|---|---|
| Data `03/04/2026` (dia e mês até 12) | Lida como dia/mês, padrão brasileiro. Com o ano escrito, é segura. |
| Coluna "Título", "Item" ou "Detalhe" | Reconhecida como descrição. |
| Tipo escrito "Entrada"/"Saída", "Receitas"/"Despesas", "Gastos" | Vira receita ou despesa. |
| Sem coluna de tipo, valor negativo | Despesa ("Valor negativo: saída."). |
| Sem coluna de tipo, valor positivo em extrato de banco ou PIX | Receita. Fora disso, pergunta (pode ser receita, estorno ou compra na fatura). |
| Compra no cartão com data passada e sem situação escrita | Entra confirmada. Se a planilha diz "Pendente" ou "Pago", a pergunta continua, porque essas palavras não dizem se a compra foi lançada. |
| Categoria da planilha que não existe no Finly | Não segura mais a linha: entra sem categoria. A associação fica opcional no fim do aviso. Categoria de outro tipo (ex.: "Salário" numa despesa) nunca é gravada. |

### Perguntas no próprio aviso

"Falta só escolher" agrupa tudo que sobrou:

- "O que são as N linha(s) de entrada (ex.: Freela, Reembolso)?" com Receita, Despesa ou "Compra no cartão X".
- "Qual conta é “X”?" com as contas do Finly e, no lab com IndexedDB, "Criar conta “X” no Finly". Não é preciso sair do Importador para cadastrar.
- "Em qual investimento entram as aplicações e resgates?" quando há mais de um.
- "Categorias da planilha que não existem no Finly (opcional)".

### Medição em 5 formatos sintéticos (`tests/measure_importer_asks.mjs`)

| Formato | Perguntas que restam |
|---|---|
| Finly antigo (data_compra, forma_pagamento, cartão, parcelas) | 1: conta |
| Extrato simples (Data;Histórico;Valor) | 1: conta |
| Conta e categoria de outro sistema | 2: conta e tipo de 1 linha positiva |
| Fatura de cartão (data, título, valor) | 2: tipo ("Compra no cartão X") e conta |
| Tipo escrito Entrada/Saída com conta conhecida | 0 |

### Testes da parte 2

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| Todos os 47 testes `.mjs` | Fixtures permanentes | Aprovados | 47/47. Ajustados às regras novas: automation (data dia/mês entra, 75 revisões coletivas), bulk (4 revisões), scenarios (compra passada confirmada, categoria incompatível sem categoria), interpretation (PIX negativo é despesa) | Executado e aprovado |
| `check_importer_ui_browser.py` normal | Estado sintético | Inclui `test_any_spreadsheet`: tipo e conta perguntados, 2 aptos | Aprovado | Executado e aprovado |
| `check_importer_ui_browser.py` lab | Build do lab em 127.0.0.1:4174 | Inclui criar conta no aviso e confirmação | Aprovado | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 78/79; o reprovado era o teste do Importador (contagem de ressalvas), ajustado e aprovado em seguida | Executado e aprovado |
| Teste no lab com planilha própria | Escolha dele | Escolher a conta e ver as linhas aptas | Aprovado em 15/12, depois de recarregar o app (a primeira tentativa usava a versão antiga em cache) e cadastrar o CDB | Executado e aprovado (manual) |

## Para depois

Ideia do Vinicius, adiada por ele em 15/12: quando faltar um requisito (nenhum investimento cadastrado ou início do investimento depois da linha), o aviso oferece resolver ali mesmo, como já faz com "Criar conta".
