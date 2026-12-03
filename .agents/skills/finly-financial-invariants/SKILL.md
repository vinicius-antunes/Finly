---
name: finly-financial-invariants
description: Use ao alterar saldo, lançamentos, cartões, faturas, parcelas, transferências, reembolsos, assinaturas ou projeções; não para mudanças apenas cosméticas.
---

# finly-financial-invariants

- Leia AGENTS.md, os contratos vigentes e somente as funções afetadas.
- Use centavos inteiros; a soma das parcelas deve reproduzir o total contratado, incluindo o ajuste de centavos da última parcela quando aplicável. Preserve meses e IDs.
- Pagamento de fatura não cria nova despesa; transferência e aporte não criam receita nem despesa.
- Reembolso prometido não é dinheiro recebido. Separe confirmado, previsto e efetivamente liquidado.
- Distinga compra, competência, vencimento, pagamento e cancelamento. Não converta o legado incidentalmente.
- Teste casos sintéticos de totais, datas, arredondamento e contagem dupla. Registre evidências e riscos sem ampliar o escopo.
