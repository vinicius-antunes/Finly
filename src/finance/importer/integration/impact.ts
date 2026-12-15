import type { State } from "../../model.ts";
import { metrics } from "../../model.ts";
import { overviewDetails } from "../../overview.ts";
import { accountVariation, invoiceBalance } from "../../entry-system/finance.ts";
import type { Additions } from "./ledger.ts";
import { totalInvestments } from "../../investments/model.ts";
import type { Impact } from "./contracts.ts";

export function compareImpact(before: State, after: State, additions: Additions, direction = 1): Impact {
  const old = before.entryLedger!, next = after.entryLedger!;
  const changedInvoices = new Set([...additions.invoices.map(row => row.id), ...additions.invoicePayments.map(row => row.invoiceId)]);
  const nextInvoices = new Map(next.invoices.map(row => [row.id, row]));
  const oldInvoices = new Map(old.invoices.map(row => [row.id, row]));
  const periods = new Set([
    ...additions.operations.map(row => row.period),
    ...[...additions.settlements, ...additions.invoicePayments, ...additions.transfers].map(row => row.date.slice(0, 7)),
    ...[...changedInvoices].map(id => (nextInvoices.get(id) ?? oldInvoices.get(id))!.period),
  ]);
  for (const item of additions.investments ?? []) periods.add(item.movement.date.slice(0, 7));
  const oldOperations = new Map(old.operations.map(op => [op.id, op]));
  for (const row of additions.settlements) {
    const operation = oldOperations.get(row.operationId);
    if (operation) periods.add(operation.period);
  }

  const results = [...periods].sort().map(period => {
    const prior = metrics(before, period), proposed = metrics(after, period);
    const priorOverview = overviewDetails(before, period), proposedOverview = overviewDetails(after, period);
    return { period, income: proposed.income - prior.income, expectedIncome: proposedOverview.incomeExpected - priorOverview.incomeExpected,
      expenses: proposed.cash - prior.cash,
      cash: proposedOverview.recordedCash - priorOverview.recordedCash, projections: proposed.available - prior.available,
      invoices: proposed.invoice - prior.invoice, reimbursements: proposed.received - prior.received,
      pendingReimbursements: proposed.pending - prior.pending };
  });
  const yearly = new Map<string, { income: bigint; expenses: bigint; cash: bigint; invoices: bigint; reimbursements: bigint }>();
  for (const item of results) {
    const year = item.period.slice(0, 4);
    const total = yearly.get(year) ?? { income: 0n, expenses: 0n, cash: 0n, invoices: 0n, reimbursements: 0n };
    for (const key of ["income", "expenses", "cash", "invoices", "reimbursements"] as const) total[key] += BigInt(item[key]);
    yearly.set(year, total);
  }
  const affectedAccounts = new Set([
    ...[...additions.settlements, ...additions.invoicePayments].map(item => item.accountId),
    ...additions.transfers.flatMap(item => [item.fromAccountId, item.toAccountId]),
    ...(additions.investments ?? []).map(item => item.movement.accountId),
  ]);

  return {
    periods: results,
    years: [...yearly].map(([year, total]) => ({ year, income: String(total.income), expenses: String(total.expenses),
      cash: String(total.cash), invoices: String(total.invoices), reimbursements: String(total.reimbursements) })),
    accounts: [...affectedAccounts].sort().map(accountId => ({ accountId,
      cents: accountVariation(next, accountId, undefined, after.porquinhos, after.investments) - accountVariation(old, accountId, undefined, before.porquinhos, before.investments) })),
    invoices: [...changedInvoices].sort().map(invoiceId => {
      const original = oldInvoices.has(invoiceId) ? invoiceBalance(old, invoiceId) : { total: 0, paid: 0, remaining: 0 };
      const updated = nextInvoices.has(invoiceId) ? invoiceBalance(next, invoiceId) : { total: 0, paid: 0, remaining: 0 };
      return { invoiceId, billed: updated.total - original.total, paid: updated.paid - original.paid, remaining: updated.remaining - original.remaining };
    }),
    transfers: direction * additions.transfers.length,
    settlements: direction * additions.settlements.length,
    invoicePayments: direction * additions.invoicePayments.length,
    ...(additions.investments?.length ? { investments: totalInvestments(after.investments) - totalInvestments(before.investments) } : {}),
  };
}
