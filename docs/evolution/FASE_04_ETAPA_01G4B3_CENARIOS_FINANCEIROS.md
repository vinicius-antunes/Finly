# Finly Evolution · 4.1G.4B · Etapa 3 · Cenários financeiros

Cenários sintéticos adicionais para as regras financeiras do Importador, em `tests/check_importer_scenarios.mjs`. Cada cenário passa pelo fluxo real (leitura CSV, interpretação, prévia e estado proposto) e confere o resultado com cálculos independentes em centavos. Nenhum código de aplicação foi alterado: nenhum cenário revelou defeito.

Cadastro sintético: conta corrente, poupança, cartão principal com limite de R$ 5.000, fechamento dia 25, vencimento dia 5 e regra "next" no dia do fechamento; categorias Transporte (despesa e cartão) e Salário (receita).

## Resultados

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Compra no cartão | Combustível, R$ 87,17, 09/07/2026 | Aumentar a fatura sem saída de caixa | 8.717 centavos na fatura com vencimento em 2026-08; zero liquidações e pagamentos | Aprovado |
| Situação da compra sem evidência | Mesma compra sem situação, com "Pendente" e com "Pago" | Exigir escolha explícita | As três variações ficam bloqueadas até a escolha | Aprovado |
| "Pago" em compra no cartão | Compra confirmada com rótulo "Pago" | Continuar compra, sem quitar a fatura | Sem liquidação, sem pagamento de fatura, saldo intacto | Aprovado |
| Fechamento e vencimento | Compras em 24/07, 25/07, 26/07, 24/12 e 26/12 | Mês do vencimento pelo cadastro, com virada de ano | 2026-08, 2026-09, 2026-09, 2027-01 e 2027-02 | Aprovado |
| Pagamento de fatura | Compras de R$ 60 e R$ 40; pagamento de R$ 100 | Quitar a fatura, reduzir a conta, sem segunda despesa | Restante zero; conta −10.000; despesa contada uma vez | Aprovado |
| Conciliação comprovável | Pagamento com cartão e mês da fatura na origem | Vincular à fatura existente | Pagamento vinculado, nenhuma operação criada | Aprovado |
| Pagamento sem fatura identificável | "Pagamento da fatura" sem cartão nem mês | Não conciliar nem gravar | Bloqueado: "Identifique a fatura correta" | Aprovado |
| Pagamento parcial e excedente | Fatura de R$ 100; pagamentos de R$ 30 e R$ 80 | Restar R$ 70; bloquear excedente | Restam 7.000; pagamento de 8.000 bloqueado | Aprovado |
| Parcelamento | 3 parcelas de R$ 100,00 (33,34 + 33,33 + 33,33) | Soma igual ao contratado e vínculo com a compra; não gravar incompleto | Soma 10.000; parcelas 1 a 3 em 2026-08 a 2026-10; duas parcelas sozinhas bloqueadas | Aprovado |
| Transferência | R$ 200 da conta para a poupança | Não ser receita nem despesa | Conta −20.000, poupança +20.000, receitas e despesas zero | Aprovado |
| Reembolso prometido | R$ 45 pendente | Não contar como recebido | 4.500 pendentes, zero recebido, saldo intacto | Aprovado |
| Receitas e pendentes | Salário R$ 3.200 recebido, freelance pendente, energia pendente, R$ 0,10 + R$ 0,20 pagos | Só liquidações alteram o saldo; centavos exatos | Saldo +319.970; 30 centavos exatos | Aprovado |
| Duplicidades | Três despesas de R$ 12,34 com descrição ou conta diferentes; reimportação; mesma linha em outro arquivo | Novas; reimportação comprovada; semelhante só com autorização | Três novas; reimportação bloqueada; semelhante gravada só com autorização | Aprovado |
| Dados inválidos | Sem data, sem valor, 30/02, conta inexistente, categoria de receita em despesa, USD | Bloquear sem criar cadastros | Seis bloqueadas, base intacta, nenhum cadastro criado | Aprovado |
| Reversão | Receita, compra no cartão e transferência | Voltar coleções e saldos ao estado anterior | Coleções iguais às originais, saldos zero, histórico com `reversedAt` | Aprovado |
| Suíte rápida | Fixtures permanentes + cenários novos | Todos aprovados | 42 de 42 | Aprovado |

## Observações

- A competência da fatura no Finly é o mês do vencimento. Uma compra de 09/07 com fechamento dia 25 e vencimento dia 5 entra na fatura de agosto. Na homologação manual, um "Mês da fatura" informado com o mês da compra diverge do cálculo e fica em revisão.
- Categorias têm tipos por natureza. Uma categoria cadastrada só como despesa não serve para compras no cartão, e a linha fica com a pendência "Confira a categoria". Isso explica parte das 114 pendências de categoria da primeira homologação. Categorias novas criadas pelo aplicativo já nascem com despesa, receita, cartão e reembolso.
- O cenário de referência de 114 linhas continua coberto por `tests/check_importer_automation.mjs` e pelo perfil de laboratório do navegador.

## Não executado

- Navegador: os cenários rodam no motor real em Node. A interface do Importador foi validada na etapa 2 e não mudou.
- Homologação manual no deployment HTTPS com os arquivos do usuário: etapa 4.
