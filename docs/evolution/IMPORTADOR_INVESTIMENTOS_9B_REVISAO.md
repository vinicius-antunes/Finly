# Importador nos Investimentos · Etapa 9B · Revisão

A linha de aplicação ou resgate agora é reconhecida, pede o investimento e mostra os bloqueios. A gravação chega na 9C: até lá, uma linha válida fica bloqueada com "A gravação em Investimentos ainda não está disponível".

## O que mudou

- **Tipo novo "Aplicação ou resgate"** (`investment`), sugerido como provável quando o texto tem aplicação/resgate e CDB, LCI, LCA, Tesouro, poupança ou investimento. Antes a linha ficava "A definir".
- **Direção:** o texto decide (resgate ou aplicação). Sem pista no texto, valor negativo é aplicação e positivo é resgate. Pode ser trocada na edição da linha.
- **Edição da linha:** campos "Investimento" (só os ativos) e "Aplicação ou resgate". "Situação" e "Data efetiva" somem nesse tipo.
- **Edição coletiva:** ação "Investimento", que preenche as linhas sem investimento. Investimento arquivado é recusado.
- **Bloqueios:**
  - sem investimento ou investimento arquivado;
  - data anterior à última movimentação ou ao último saldo do extrato;
  - resgate maior que o saldo informado;
  - resgates do mesmo lote que, somados em ordem de data, passam do saldo;
  - situação pendente;
  - continua recusado lançar como receita, despesa ou cartão.

Arquivos: `interpretation/classify.ts`, `interpretation/contracts.ts`, `integration/contracts.ts`, `integration/validate.ts`, `integration/prepare.ts`, `integration/bulk.ts`, `ui/CandidateEditor.tsx`, `ui/BulkEditor.tsx`, `ui/ImportWizard.tsx`, `ui/presentation.ts`.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_importer_investments.mjs` | CSV com 5 linhas, CDB com saldo R$ 1.005,00 e CDB arquivado | Direção, bloqueios, soma dos resgates, edição coletiva | Todos os casos passaram | Executado e aprovado |
| `check_investments_integration.mjs` (ajustado) | Mesmo CSV da 4.2E | Linhas viram "Aplicação ou resgate"; receita e despesa recusadas | Aprovado | Executado e aprovado |
| `check_importer_ui_browser.py` · `test_investment_review` | Estado sintético com 1 CDB | Campo Investimento, aplicação pelo texto, sem Situação | Aprovado | Executado e aprovado |
| Testes do Importador e dos Investimentos (`.mjs`) | Fixtures permanentes | Todos aprovados | 12 de 12 | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 79 de 79 | Executado e aprovado |
| Conferência no lab | — | — | — | Dependente de homologação manual (fica para a 9E) |
