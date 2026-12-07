import { dateInMonth } from "../entry-system/credit/dates.ts";
import { settlementTotals } from "../entry-system/finance.ts";
import type { State } from "../state-types.ts";
import { balance } from "../planning/data.ts";
import { porquinhoBalance, type Porquinho } from "./model.ts";

export function allocationTotals(item: Porquinho) {
  const committed = (item.allocations ?? []).reduce((sum, row) => sum + row.amountCents, 0);
  return { committed, free: porquinhoBalance(item) - committed };
}

export function goalAllocation(state: State, goalId: string) {
  return (state.porquinhos?.items ?? []).reduce((sum, item) => sum +
    (item.allocations?.find(row => row.goalId === goalId)?.amountCents ?? 0), 0);
}

export function goalProgress(state: State, goal: NonNullable<State["planning"]>["goals"][number]) {
  // Cofrinho funds remain the only funds spendable through the existing purchase flow.
  return BigInt(balance(goal)) + BigInt(goalAllocation(state, goal.id));
}

export function salaryReference(state: State, period: string) {
  const ledger = state.entryLedger;
  if (!ledger) return 0;
  const received = settlementTotals(ledger);
  return ledger.operations.reduce((sum, row) =>
    row.type === "income" && row.salary && !row.cancelled && row.period === period
      ? sum + (received.get(row.id) ?? 0) : sum, 0);
}

export function contribution(state: State, item: Porquinho, period: string, today: string) {
  const plan = item.plans?.filter(row => row.from <= period).at(-1);
  if (!plan?.enabled || item.archived || period < item.referenceDate.slice(0, 7)) return;
  const date = dateInMonth(period, plan.day);
  const salary = plan.mode === "declared" ? state.settings.salary
    : plan.mode === "received" ? salaryReference(state, period) : 0;
  const expected = plan.mode === "fixed" ? plan.value
    : salary ? Number((BigInt(salary) * BigInt(plan.value) + 5000n) / 10000n) : null;
  const reversed = new Set(item.movements.flatMap(row =>
    row.kind === "reversal" && row.date <= today ? [row.reversesId] : []));
  const realized = item.movements.reduce((sum, row) =>
    row.kind === "deposit" && row.date.startsWith(period + "-") && row.date <= today && !reversed.has(row.id)
      ? sum + BigInt(row.amountCents) : sum, 0n);
  const remaining = expected === null ? null : Math.max(0, expected - Number(realized));
  return { date: date < item.referenceDate ? item.referenceDate : date, expected, realized, remaining };
}
