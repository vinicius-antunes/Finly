# Revisão visual da Visão geral (30/12/2026)

Primeira tela da revisão aba por aba. O Vinicius viu a prévia e aprovou as seis mudanças. Cores, estilo e cálculos seguem os mesmos.

1. **Atenção do mês:** lista os vencimentos do mês de referência com data e valor, atrasados primeiro. Mostra até 3; com mais de 3, mostra 2 e "Ver mais N deste mês", que abre o Calendário. O aviso de reembolso saiu porque já existe o card Reembolsos a receber. A leitura é a mesma do widget Próximos vencimentos (atrasados e próximos 30 dias). Fatura sem data, ou além desse prazo, continua no aviso "Fatura em aberto ou a confirmar".
2. **Ordem no celular (até 600 px):** saldo, atenção, indicadores, orçamento, gastos mensais e reserva. Quem personalizou o painel mantém a própria ordem.
3. **Gastos mensais:** total do mês e variação contra o mês anterior.
4. **Comprometimento do orçamento:** "68% de R$ X", com a divisão entre fatura, fora do cartão e margem.
5. **Reserva protegida:** cofrinhos, porquinhos e investimentos em linhas. Não são somados à reserva, que é um valor de referência.
6. **Acabamento:** títulos e links alinhados, "1 pendente" no singular e textos mais curtos.

No modo privacidade, a Atenção do mês esconde nome, data e valor.

Teste: `check_home_attention_browser.py`. `check_home.py` e `check_dashboard_widgets.py` acompanham os textos novos.
