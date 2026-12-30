# Revisão visual de Parcelas, Recorrências e Reembolsos (30/12/2026)

Terceira etapa da revisão aba por aba. Dados gravados e regras de pagamento não mudaram.

1. **Reembolsos numa lista só:** "Acordos" e "Resumo" repetiam os mesmos registros. Cada acordo aparece uma vez, em A receber, Recebidos ou Cancelados, com o que falta em destaque. Reembolso sem acordo e registro antigo entram na mesma lista. No registro antigo, o botão troca a situação na hora ("Marcar recebido" / "Desfazer recebimento"); no atual, abre a edição, como antes.
2. **Compras à vista fora de Parcelas:** ficam em Geral, na fatura e no filtro "À vista" (ou "Situação: todas"). Compras parceladas, Parcelas restantes e Falta pagar contam só parceladas. Compra com entrada e uma parcela continua na lista.
3. **Card de parcela:** "x de y pagas · Falta R$ · Próxima em mês". Parcelas de mesmo valor mostram "3x de R$" ao lado do cartão. No celular, cada parcela aberta ocupa três linhas em duas colunas.
4. **Recorrências:** Receitas do mês entram no quadro do topo, no lugar da contagem de ocorrências. A próxima data fica em destaque e as entradas aparecem com "+" na cor do tema.
5. **Topo:** busca e situação na mesma linha.
6. **Acabamento:** barras na cor do tema, ações alinhadas, datas por extenso e histórico sem IDs nem palavras em inglês.

`AgreementActivity` virou `AgreementHistory` (só o histórico). `LedgerActivity`, que nenhuma tela usava, foi removido.

Testes: `check_contracts_visual_browser.py` (novo), `check_reimbursements_browser.py`, `check_navigation_ux.py`, `check_entry_ui_management.py` e `check_integration_browser.py`.

Barra do topo: no PC saiu a palavra "Finly" (e a trilha "FINLY / Tela", que repetia o título). O símbolo continua no menu lateral. No celular nada mudou.

Campos de seleção: todos usam a seta fina do "Mês de referência", a 12 px da borda, em vez da seta do navegador (`--select-arrow` em `styles.css`). Em alto contraste do sistema continua a seta nativa. O Importador mantém a que já desenhava.
