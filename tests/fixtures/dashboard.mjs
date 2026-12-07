import { syntheticCreditState } from "./credit-ledger.mjs";
import { recordSettlement } from "../../src/finance/entry-system/commands.ts";
import { validate } from "../../src/finance/model.ts";

export function dashboardFixture() {
  const state = syntheticCreditState();
  const ledger = state.entryLedger;
  ledger.cards.find(card => card.id === "second-card").limitCents = 50_000;
  ledger.categories.push({ id: "sub-test", name: "Assinaturas", types: ["expense"], archived: false });
  ledger.recurrences.find(row => row.id === "synthetic-rec").categoryId = "sub-test";
  ledger.operations.filter(row => row.recurrenceId === "synthetic-rec").forEach(row => { row.categoryId = "sub-test"; });
  ledger.operations.push({
    id: "dashboard-due", type: "expense", description: "Despesa sintética de dezembro",
    amountCents: 36_727, dueDate: "2026-12-04", period: "2026-12", cancelled: false, accountId: "cash-a",
  });
  state.entryLedger = recordSettlement(ledger, {
    id: "dashboard-partial", date: "2026-12-01", operationId: "dashboard-due",
    amountCents: 10_000, accountId: "cash-a", method: "Pix", note: "",
  });
  validate(state);
  return state;
}
