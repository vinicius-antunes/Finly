import { syntheticReimbursementState } from "./reimbursement-ledger.mjs";
import { postOperation } from "../../src/finance/entry-system/commands.ts";
import { validate } from "../../src/finance/model.ts";

export const longEntryId = "expense-long-visual";

export function entriesRefinementState({ extraRecords = 0, extraStatuses = false } = {}) {
  const state = syntheticReimbursementState();
  state.entryLedger.categories = [
    { id: "synth-casa", name: "Casa e manutenção", types: ["expense"], archived: false },
    { id: "synth-servicos", name: "Serviços", types: ["income", "card", "reimbursement"], archived: false },
  ];
  for (const operation of state.entryLedger.operations) {
    operation.categoryId = operation.type === "expense" ? "synth-casa" : "synth-servicos";
    if (operation.id === "e") operation.description = "Manutenção residencial sintética";
    if (operation.id === "w") operation.description = "Salário sintético";
    if (operation.id === "c") operation.description = "Compra sintética no cartão";
  }
  const expense = {
    type: "expense",
    operationDate: "2026-11-21",
    period: "2026-11",
    accountId: "cash-a",
    categoryId: "synth-casa",
    cancelled: false,
  };
  state.entryLedger = postOperation(state.entryLedger, {
    ...expense,
    id: longEntryId,
    amountCents: 99_999_999_999_999,
    description: "Ajuste sintético de obra e compra de materiais com descrição extensa para conferência de leitura",
    note: "Observação de teste para identificar o registro",
  });
  if (extraStatuses) {
    state.entryLedger = postOperation(state.entryLedger, {
      ...expense,
      id: "cancelled-synthetic",
      amountCents: 3000,
      description: "Despesa cancelada sintética",
      cancelled: true,
    });
    state.entryLedger = postOperation(state.entryLedger, {
      id: "forecast-synthetic",
      type: "card",
      cardId: "second-card",
      categoryId: "synth-servicos",
      amountCents: 7000,
      description: "Compra prevista sintética",
      operationDate: expense.operationDate,
      period: expense.period,
      confirmed: false,
      cancelled: false,
    });
  }
  for (let index = 0; index < extraRecords; index++) {
    state.entryLedger = postOperation(state.entryLedger, {
      ...expense,
      id: `refinement-page-${index}`,
      description: `Despesa para paginação ${String(index).padStart(2, "0")}`,
      amountCents: 10000 + index * 100,
    });
  }
  validate(state);
  return state;
}
