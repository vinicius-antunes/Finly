# Revisão visual do painel de Notificações (30/12/2026)

Painel aberto pelo sino, no PC e no celular. As regras que geram os avisos não mudaram.

1. **Um aviso por linha:** o que é, quando e o valor. Tocar abre o registro e marca como lido; o "✓" só marca como lido.
2. **Grupos:** Em atraso, Próximos dias e Outros avisos. Grupos com mais de 5 mostram 4 e "Ver mais".
3. **Cor por situação:** vermelho no atraso, cor do tema nos próximos e neutro no resto. Aviso lido perde o ponto colorido.
4. **Topo:** Todas e Não lidas, com ícones para marcar todas como lidas e abrir as preferências. Os filtros Leitura e Categoria saíram.
5. **Textos:** "Venceu em 27/12", "Vence amanhã", "A receber em 3 dias". No modo privacidade aparece só o tipo do aviso, com o valor mascarado.
6. **Nenhum aviso escondido:** cada aviso ativo tem a própria linha (antes ficavam em "Avisos relacionados") e o número do sino conta todos. Os que já passaram ficam em "Avisos anteriores".

Testes: `check_notifications_browser.py`, `check_notifications.mjs` e `check_header.py`.
