// Dados fictícios carregados por escolha, só no site de testes. A base continua abrindo vazia.
import { postOperation } from "../finance/entry-system/commands.ts";
import { dateInMonth, monthOffset } from "../finance/entry-system/credit/dates.ts";
import { applyInvestment, type InvestmentCommand } from "../finance/investments/commands.ts";
import { validate, type State } from "../finance/model.ts";
import { buildSeed } from "./seed.ts";

/** Base dos prints do README, mais uma conta perto do vencimento e investimentos. */
export function buildDemo(date: string): State {
  let state = buildSeed(date);
  const period = date.slice(0, 7), day = Number(date.slice(8));
  const due = dateInMonth(period, Math.min(31, day + 3));
  state = { ...state, entryLedger: postOperation(state.entryLedger!, { id: "seed-internet", type: "expense",
    description: "Internet de casa", amountCents: 11990, period, operationDate: due, dueDate: due,
    categoryId: "seed-category-6", accountId: "seed-bank", cancelled: false, confirmed: true }) };

  const start = monthOffset(period, -4) + "-10";
  const last = monthOffset(period, -1) + "-10";
  const post = (command: InvestmentCommand) => { state = applyInvestment(state, command); };
  for (const [id, name, product, index, tax, firstCents, nextCents, balanceCents] of [
    ["seed-cdb", "CDB liquidez diária", "cdb", { kind: "cdi", percent: 102 }, "ir-regressivo", 40000, 15000, 56320],
    ["seed-lci", "LCI fictícia", "lci", { kind: "cdi", percent: 92 }, "isento", 30000, 0, 30890],
    ["seed-tesouro", "Tesouro Selic fictício", "tesouro-selic", { kind: "selic", spread: 0.05 }, "ir-regressivo", 25000, 10000, null],
  ] as const) {
    post({ type: "create", item: { id, name, product, index, tax, institution: "Instituição fictícia", startDate: start, liquidity: "diaria" } });
    post({ type: "post", id, movement: { id: `${id}-first`, kind: "deposit", date: start, amountCents: firstCents, accountId: "seed-bank" } });
    if (nextCents) post({ type: "post", id, movement: { id: `${id}-next`, kind: "deposit", date: last, amountCents: nextCents, accountId: "seed-bank" } });
    if (balanceCents) post({ type: "statement", id, statement: { id: `${id}-balance`, date: last, balanceCents } });
  }
  validate(state);
  return state;
}
