# Revisão visual de Cartões (30/12/2026)

Quarta etapa da revisão aba por aba. O desenho dos cartões, os dados gravados e os cálculos não mudaram.

1. **Limite:** saiu o quadro que repetia fechamento, vencimento, limite e disponível (já estão no cartão). Fica o limite usado, com valor e porcentagem, ao lado dos cartões a partir de 1000 px. Sem limite cadastrado, mostra o que está em aberto nas faturas.
2. **Fatura:** "Venceu em", "Vence em" ou "Paga" no título e "Falta pagar" em destaque; total, créditos e pago em uma linha. Crédito maior que a fatura aparece como "Saldo a favor". "Gerenciar pagamentos da fatura" virou "Pagar fatura" (ou "Ver pagamentos"), com o mesmo diálogo.
3. **Próximas faturas:** cada mês é um botão que abre a fatura dele. A lista só anda quando o mês escolhido sai das quatro mostradas.
4. **Lançamentos:** nome, data completa e valor alinhado. "Prevista" só quando não confirmada. Até 600 px, tocar na linha abre a edição.
5. **Filtros:** só os que têm algo na fatura; com um tipo só, somem.
6. **Topo:** sem "SEU ESPAÇO FINANCEIRO · LOCAL" em todas as telas e sem a frase genérica em Cartões, Calendário e Configurações.

Testes: `check_cards_screen_browser.py`, `check_entry_ui_management.py`, `check_integration_browser.py` e `check_entry_finance_browser.py`.
