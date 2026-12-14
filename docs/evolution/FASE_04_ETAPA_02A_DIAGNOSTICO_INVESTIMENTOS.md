# Fase 4 · Etapa 4.2A · Diagnóstico e modelo de Investimentos

Etapa só de leitura. Nenhum código foi alterado. Decisão do Vinicius (14/12): Investimentos ganha um item próprio na barra lateral, logo abaixo de Porquinho.

## O que já existe

| Peça | Arquivo | O que faz | Reaproveitamento |
| --- | --- | --- | --- |
| Cliente CDI | `indicators/cdi.ts` | Busca no Banco Central (SGS 12, diário, e 4389, anual). Guarda cache por 24 h e marca a cotação como "desatualizada" depois de 5 dias. Funciona sem rede usando o cache | Generalizar para várias séries, sem mudar o CDI |
| Projeção | `indicators/yield.ts` | Juros compostos em centavos, base de 252 dias úteis, aportes no início ou no fim do período | Usar como está para CDI e Selic |
| Porquinho | `porquinho/model.ts` | Reserva atrelada ao CDI com aportes e resgates ligados a uma conta, rendimento bruto ou líquido, imposto, tarifa, estorno e conciliação | Mesmo formato de movimentos para os investimentos |
| Saldo das contas | `overview.ts` → `porquinhoAccountDelta` | Aporte tira dinheiro da conta e resgate devolve, sem virar despesa ou receita | Mesmo princípio para investimentos |
| Validação | `model.ts` → `validatePorquinhos` | Confere contas, metas e centavos ao abrir e restaurar backup | Criar uma `validateInvestments` equivalente |

O Porquinho já é um investimento atrelado ao CDI voltado para metas. A 4.2 não mexe no Porquinho. Ela cria uma tela própria para aplicações com outros indexadores, imposto e vencimento.

## Modelo proposto

```
state.investments = { version: 1, items: Investment[] }

Investment = {
  id, name, institution,
  product: "poupanca" | "cdb" | "lci" | "lca" | "tesouro-selic" | "tesouro-ipca" | "tesouro-prefixado" | "outro",
  index: { kind: "cdi", percent } | { kind: "selic", spread } | { kind: "ipca", spread }
       | { kind: "prefixado", annualPercent } | { kind: "poupanca" },
  startDate, maturityDate?, liquidity: "diaria" | "vencimento",
  tax: "ir-regressivo" | "isento",
  movements: Posting[]                          // mesmo formato do Porquinho
  statements: { date, balanceCents }[]          // saldo informado pelo extrato
  archived
}
```

- Aplicar e resgatar são movimentos ligados a uma conta do Finly. A conta perde ou recebe o valor, e isso nunca conta como despesa ou receita.
- Rendimento estimado e valor informado ficam separados. A tela mostra o saldo do extrato com a data dele e, à parte, "estimativa com CDI de dd/mm".
- Valores sempre em centavos inteiros. Taxas como texto decimal, igual ao cliente CDI.

## Cálculos e fontes (a conferir na 4.2C com pesquisa atual)

| Item | Regra prevista | Fonte |
| --- | --- | --- |
| CDI | Já implementado | SGS 12 e 4389 |
| Selic | Diária acumulada | SGS 11 (diária) e 432 (meta) |
| IPCA | Mensal | SGS 433 |
| Poupança | 0,5% a.m. + TR com Selic acima de 8,5%, senão 70% da Selic + TR, no aniversário mensal | SGS 195 e 226 |
| IR regressivo | 22,5% até 180 dias, 20% até 360, 17,5% até 720, 15% acima | Receita Federal |
| IOF | Tabela regressiva nos 30 primeiros dias | Receita Federal |
| LCI, LCA e poupança | Isentas de IR para pessoa física | A confirmar |
| Taxa de custódia do Tesouro | Varia por título e valor | A confirmar |

As regras de imposto e os códigos das séries vêm do conhecimento atual e precisam de conferência na 4.2C, porque podem ter mudado. O proxy deste ambiente bloqueia `api.bcb.gov.br`, então os testes usam respostas sintéticas fixas, como os do CDI.

## O que muda em cada etapa

| Etapa | Arquivos novos | Arquivos alterados |
| --- | --- | --- |
| 4.2B Cadastro | `investments/model.ts`, `InvestmentsPage.tsx`, `InvestmentForm.tsx` | `navigation.ts` (item novo), `state-types.ts`, `model.ts` (validação), `overview.ts` (saldo das contas) |
| 4.2C Rendimento | `indicators/sgs.ts` (séries), `investments/returns.ts` | `cdi.ts` só se for preciso compartilhar o cliente |
| 4.2D Simuladores | `investments/Simulator.tsx` | Nenhum |
| 4.2E Integração | Testes de navegador | Visão Geral (patrimônio), Importador (aplicação e resgate como transferência), backup |

## Riscos

| Risco | Mitigação |
| --- | --- |
| Duplicar o Porquinho | Mesmo formato de movimentos. Lógica comum só é extraída se não alterar o comportamento do Porquinho |
| Aplicação contada como despesa | Regra testada: aplicar e resgatar não mudam receitas nem despesas do mês |
| Estimativa confundida com saldo real | Rótulos e datas separados, e o valor do extrato sempre prevalece |
| Imposto desatualizado | Regras com data de vigência e pesquisa atual na 4.2C |
| Backup de versão antiga | `investments` é opcional, então backups antigos continuam válidos |
| Item novo na barra lateral | Testes de navegação, busca e cartões ajustados na 4.2B |

## Testes

| Teste | Status |
| --- | --- |
| Nenhum teste nesta etapa (só leitura) | Não executado |
