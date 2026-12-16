# Organização · C: telas, cabeçalho e diálogos do Importador fora do FinanceApp.tsx (16/12)

Terceira de quatro etapas para dividir o `src/finance/FinanceApp.tsx`. Nada muda na tela: os blocos foram movidos inteiros para componentes próprios em `src/finance/workspace/`.

## O que mudou

| Bloco | Novo arquivo |
|---|---|
| Tabela de lançamentos antigos (`rows()`), usada em Fatura, Reembolsos e Parcelas | `LegacyEntryTable.tsx` |
| Barra do topo (trilha, privacidade, notificações) | `WorkspaceTop.tsx` |
| Título da tela, mês de referência e ações | `PageHeading.tsx` |
| Fatura do mês e pendências sem mês | `InvoiceScreen.tsx` (`InvoicePanel`, `InvoicePending`) |
| Resumo de reembolsos | `RefundsSummary.tsx` |
| Assistente e histórico do Importador Inteligente | `ImportDialogs.tsx` |

- `rows()` continua existindo no `FinanceApp.tsx`, agora só devolvendo `<LegacyEntryTable />`, para o `InstallmentsWorkspace` seguir igual.
- As pendências ficaram no mesmo lugar da página (cada bloco continua na posição original).
- Os componentes recebem funções (`onEdit`, `onPeriod`, `onImport`...) que chamam exatamente o que era chamado antes.
- Ajuste de escopo: os diálogos de lançamento (EntryComposer/EntryForm), comprovantes, backup e notificações ficam para a etapa D, porque dependem da lógica de gravação que vai para o hook.
- `FinanceApp.tsx` passou de 1.209 para 893 linhas.

## Testes

| Teste | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|
| `tsc -b` e `vite build` | Sem erros | Sem erros | Aprovado |
| Conferência linha a linha | Só trocas de nome de função/prop diferem do original | Conforme esperado | Aprovado |
| Suíte completa (`tests/run.py all`) | Sem regressão | 112/112 | Aprovado |
