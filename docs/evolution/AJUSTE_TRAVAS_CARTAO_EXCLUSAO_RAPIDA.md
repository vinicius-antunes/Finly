# Ajuste · Travas do cartão e exclusão rápida (14/12/2026)

Pedido do Vinicius depois de usar o `finly-app`: uma compra de 09/12 apareceu na fatura de novembro, e as parcelas 1/2 e 2/2 do "Desbloqueio do switch" ficaram no mesmo mês depois de uma edição. Excluir um lançamento simples também era difícil de achar.

## O que mudou

- **Fatura antes da compra:** a primeira fatura escolhida à mão não pode ser anterior ao mês da compra (`firstInvoice`). Vale também para a edição de parcelas e para o Importador.
- **Parcelas no mesmo mês:** a edição de parcelas recusa deixar duas parcelas da mesma compra no mesmo mês ou fora de ordem. Aparece o aviso "Use Esta e as próximas ou Toda a compra." Só é recusado o que a própria edição estraga, então compras salvas antes da trava continuam editáveis e podem ser corrigidas com "Toda a compra".
- **Data travada:** ao editar uma compra no cartão, um aviso explica que a data da compra não muda. Para trocar a data, é preciso cancelar e lançar de novo.
- **Excluir rápido:** no menu "⋯" da linha, o lançamento sem vínculos (sem pagamento, parcela, recorrência, correção, reembolso ou comprovante) mostra "Excluir lançamento". Ele pede confirmação e apaga na hora. O que tem vínculo continua com "Cancelar / regularizar obrigação".

- **Excluir no formulário de edição (pedido de 14/12, 17h):** o bloco "Ações e vínculos do registro" virou uma seção "Excluir" com um botão só. Para uma compra no cartão, o botão é "Excluir compra", que cancela a compra inteira (todas as parcelas). Ela sai das faturas e fica no histórico como cancelada. Para um lançamento sem vínculos, o botão é "Excluir lançamento". Quando nenhum dos dois serve, uma frase curta diz onde cancelar.

Os dados salvos não mudam, e o layout também não.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_card_guards.mjs` | Cartão fecha 6 e vence 12; `credit-ledger` | Fatura de novembro para a compra de 09/12 recusada; 06/11 e 09/11 vão para dezembro; parcela movida para o mês da seguinte recusada; "Toda a compra" e "Esta e as próximas" aceitas; compra antiga com 1/2 e 2/2 no mesmo mês corrigida com "Toda a compra"; exclusão só sem vínculos | Conferido | Executado e aprovado |
| `check_quick_delete_browser.py` | `entry-ledger` + despesa avulsa | Menu ⋯ mostra "Excluir lançamento"; cancelar a confirmação mantém o registro; aceitar apaga sem abrir o formulário; registro com pagamento continua protegido; aviso de data na edição do cartão | Conferido | Executado e aprovado |
| `check_credit.mjs` | Compras sintéticas | A edição que punha a 1/N no mês da 2/N agora é recusada já na prévia. A fatura paga continua protegendo a mudança de valor | Ajustado e aprovado | Executado e aprovado |
| `check_quick_delete_browser.py` (formulário) | `credit-ledger` | "Excluir compra" mostra "3 parcelas" e cancela a compra inteira | Conferido | Executado e aprovado |
| `check_integration_browser.py` | Fluxo integrado | Exclusão pelo formulário; salário com vínculo mostra "não pode ser apagado" sem botão | Conferido | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 74 de 74 | Executado e aprovado |
