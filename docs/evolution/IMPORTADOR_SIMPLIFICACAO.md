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
| Roteiro no lab com a planilha da 9E | `tests/fixtures/importador-investimentos.csv` | Uma escolha de conta e confirmar | — | Dependente de homologação manual |
