# UX · U1: avisos que faltavam, saldo negativo e "Tudo em dia" (15/12)

Primeira etapa das correções da auditoria de UX (relatório de 15/12, itens 1, 2 e 3). Sem mudança de layout nem de regra financeira.

## O que mudou

| Antes | Agora |
|---|---|
| Excluir pelo menu ⋯ da lista não mostrava nada | Aviso "Lançamento excluído: <descrição>." (formulário novo e antigo) |
| Excluir grupo de parcelas não mostrava nada | Aviso "Grupo de parcelas excluído." |
| Criar e editar no formulário novo diziam "Lançamento salvo com sucesso" | "Lançamento criado." ou "Lançamento atualizado." |
| Excluir pelo formulário dizia "Registro excluído com confirmação" | "Lançamento excluído. Os demais vínculos foram preservados." |
| Criar ou editar meta, confirmar aporte, retirada, contribuição mensal, correção e desfazer no cofrinho: sem aviso | "Meta criada.", "Meta atualizada.", "Aporte de R$ X registrado.", "Retirada de R$ X registrada.", "Contribuição mensal de R$ X confirmada.", "Movimentação corrigida.", "Movimentação desfeita com estorno.", "Planejamento atualizado." (o valor respeita o modo privacidade) |
| Saldo projetado negativo na cor normal do texto | Cor de alerta do tema (`--destructive`) |
| Barra de comprometimento sempre verde | Amarela a partir de 80% da receita, vermelha acima de 100% |
| "Tudo em dia" com a base vazia | "Nada para conferir ainda" quando não há nenhum lançamento |

Token novo `--warning` nos dois blocos de `theme/tweakcn-tokens.css` (claro e escuros). As variantes `warning` e `error` da `ProgressBar` passaram a usar `--warning` e `--destructive` em vez das cores fixas do Tailwind.

Arquivos: `FinanceApp.tsx`, `HomeOverview.tsx`, `planning/PlanningPage.tsx`, `planning/Movements.tsx`, `components/tremor/ProgressBar.tsx`, `theme/tweakcn-tokens.css`, `styles.css`.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_ux_feedback_browser.py` (novo, na crítica) | `syntheticLedgerState` + despesa avulsa | Aviso ao excluir pela lista, ao criar meta e ao registrar aporte de R$ 12,34 | Avisos exibidos com os textos esperados | Executado e aprovado |
| `check_ux_feedback_browser.py` | Margem de segurança ajustada a partir da receita exibida | Abaixo de 80%: barra padrão; 90%: amarela; acima de 100%: vermelha e saldo negativo na cor `--destructive` | Conforme esperado | Executado e aprovado |
| `check_home.py` | Instalação nova vazia | "Nada para conferir ainda" | Exibido (teste ajustado ao novo texto) | Executado e aprovado |
| `check_entries_browser.py`, `check_header.py`, `check_finance_browser.py`, `check_entry_ui_browser.py`, `check_installments_workspace.py` | Fixtures permanentes | Sem regressão | Aprovados | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 80 de 80 | Executado e aprovado |
| Conferência visual | Saldo negativo nos 3 temas | Cor de alerta legível, barra vermelha | Conferido em Dark Aurora, Escuro Padrão e Claro | Conferido |
