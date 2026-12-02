import { phase7State } from "./phase7.mjs";
import { validate } from "../../src/finance/model.ts";
import { postOperation, recordSettlement } from "../../src/finance/entry-system/commands.ts";

export function wideOverviewState() {
  const state = phase7State();
  const amountCents = 99_999_999_999_999;
  const period = "2026-11";
  const date = "2026-11-09";
  state.settings.salary = 300_000_000_000_000;
  state.settings.cushion = amountCents;
  state.settings.reserve = amountCents;
  for (const type of ["expense", "income"]) {
    state.entryLedger = postOperation(state.entryLedger, {
      id: `wide-${type}`,
      type,
      description: "Valor extenso sintético",
      period,
      accountId: "a",
      amountCents,
      operationDate: date,
      cancelled: false,
    });
  }
  state.entryLedger = recordSettlement(state.entryLedger, {
    id: "wide-receipt",
    operationId: "wide-income",
    accountId: "a",
    amountCents,
    date,
    method: "Pix",
    note: "Sintético",
  });
  validate(state);
  return state;
}
