# Finly Evolution · 4.1G.4B · Etapa 6D · Revisão de textos (Unslop)

Pedido do usuário: os textos das melhorias novas do Importador estavam longos e confusos. Só textos mudaram. Layout e lógica continuam iguais.

| Antes | Depois |
| --- | --- |
| Fatura das compras no cartão · Usar a fatura calculada pelo cartão | Fatura do cartão · Calcular pelo fechamento do cartão |
| Parcelas da mesma compra · Agrupar parcelas completas e somar o valor | Parcelas · Juntar em uma compra |
| Valor à vista das compras com juros · Calcular pela taxa de juros da origem | Valor à vista · Calcular pela taxa de juros |
| Reembolsos informados na origem | Reembolsos |
| Quatro confirmações de duas a três linhas | Uma frase curta cada |
| Os reembolsos informados excedem o valor da compra. | Os reembolsos passam do valor da compra. |
| A origem indica parcela única (1 de 1). A linha é tratada como pagamento à vista. | Parcela única (1 de 1), tratada como à vista. |
| Taxa de juros ao mês (%) | Juros ao mês (%) |

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Cenários de planilhas fora do padrão | `check_importer_nonstandard.mjs` | 7 aprovados | 7 aprovados | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 66 de 66 | Executado e aprovado |
