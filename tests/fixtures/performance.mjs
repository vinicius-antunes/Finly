import { empty } from "../../src/finance/model.ts";
import { emptyLedgerDraft } from "../../src/finance/entry-system/contracts.ts";

export const period = "2026-11";
export function syntheticPerformanceState(count) {
  const state = empty();
  const ledger = emptyLedgerDraft();
  state.entryLedger = ledger;
  ledger.accounts.push({ id: "synthetic-cash", name: "Conta sintética", type: "cash", archived: false });
  for (let i = 0; i < count; i++) {
    const month = `2026-${String(6 + i % 6).padStart(2, "0")}`;
    const id = `synthetic-${String(i).padStart(5, "0")}`;
    const amountCents = 1000 + i % 25000;
    const description = `Registro sintético ${i % 10 === 0 ? "Mercado" : "Casa"} ${id}`;
    if (i % 4 === 0) {
      state.transactions.push({
        id, period: month, amountCents, description, legacyKind: "out", accountId: "legacy-cash",
        category: "Mercado", owner: "self", confirmed: true, status: "received", note: "",
      });
    } else {
      const type = i % 5 === 0 ? "reimbursement" : i % 5 === 1 ? "income" : "expense";
      ledger.operations.push({
        id, type, amountCents, description, period: month, operationDate: month + "-10",
        accountId: "synthetic-cash", cancelled: false,
      });
      if (i % 3 !== 0) ledger.settlements.push({
        id: id + "-paid", operationId: id, date: month + "-11", amountCents: amountCents - 100,
        accountId: "synthetic-cash", method: "Pix", note: "",
      });
    }
  }
  return state;
}
