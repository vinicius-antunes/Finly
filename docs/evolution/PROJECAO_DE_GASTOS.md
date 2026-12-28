# Projeção de gastos em Planejamentos (28/12/2026)

Pedido: ver quanto um gasto mensal soma com o tempo (R$ 250,00 de assinatura por mês são R$ 3.000,00 em 1 ano), com todas as categorias. O lugar escolhido foi Planejamentos.

## O que mudou
- Planejamentos tem duas abas: **Metas** (o que já existia) e **Projeção de gastos**. Cada aba tem uma frase dizendo para que serve. Dentro de um objetivo ou do formulário as abas não aparecem.
- Períodos: 6 meses, 1 ano e 5 anos, a partir do mês seguinte ao atual. O mês de referência da tela não muda a projeção.
- No PC, a lista e a categoria ficam lado a lado. Até 900 px, a categoria ocupa o lugar da lista, com botão de voltar.
- Só leitura: `src/finance/planning/spending-projection.ts` não grava nem gera ocorrências.

## Regras
| Parte | Como entra |
| --- | --- |
| Fixos | Recorrências de despesa e cartão, mesmo sem ocorrências geradas. Respeita pausa, cancelamento, término e mudança de valor. No cartão, conta no mês da cobrança. |
| Anuais | Uma vez por ano, no mês da cobrança. |
| Parcelas | Só as dos meses projetados ainda não pagas. Não entram na média. |
| Variáveis | Média dos 3 últimos meses fechados. Com menos histórico, usa os meses que existem e avisa. Sem mês fechado, usa o mês atual e avisa. Mês futuro com mais do que a média já lançado usa o valor lançado. |

Receitas, transferências, reembolsos e pagamentos de fatura ficam fora. Crédito na fatura reduz a média. Compra no cartão não confirmada não entra na média.

## Limites
- Valores de hoje, sem inflação nem reajuste.
- Assinatura lançada ou importada como gasto comum entra na média, não nos fixos.

## Testes
| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_spending_projection.mjs` | Recorrências, parcelas, média, histórico curto, crédito e registros antigos | Totais calculados à parte, em centavos | Iguais | Aprovado |
| `check_spending_projection_browser.py` | Assinatura, mercado e notebook parcelado | Valores, detalhe, teclado, três temas (axe), privacidade, 360 px, base vazia e nada gravado | Conforme | Aprovado |
| Suíte completa | Fixtures existentes | Sem regressão | 133/134; `check_financial_authority_browser.py` já falhava antes desta etapa | Aprovado com ressalva |
