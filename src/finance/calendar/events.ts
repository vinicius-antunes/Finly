import type { State } from "../model.ts";
import { invoiceBalance, settlementTotals } from "../entry-system/finance.ts";
import { dateInMonth } from "../entry-system/credit/dates.ts";
import { dateOK } from "../entry-system/schema.ts";
export const eventTypes = {
  income: "Receita", expense: "Despesa", invoice: "Fatura",
  installment: "Parcela", subscription: "Assinatura", reimbursement: "Reembolso",
  planning: "Planejamento",
} as const;
export type EventType = keyof typeof eventTypes;
export type FinancialEvent = {
  details?: { title: string; amountCents: number; type: EventType }[];
  id: string; date: string; title: string; type: EventType;
  status: "expected" | "paid" | "received" | "overdue";
  amountCents: number; period?: string;
  dateKind: "Vencimento" | "Data prevista" | "Pagamento" | "Recebimento" | "Data da operação" | "Prazo";
  source: { kind: "operation" | "invoice" | "planning"; id: string };
};
/** Read-only agenda. Events describe obligations or settlement history, never totals to sum. */
export function financialEvents(state: State, today: string): FinancialEvent[] {
  const events: FinancialEvent[] = [];
  const add = (event: FinancialEvent) => { if (dateOK(event.date)) events.push(event); };
  const ledger = state.entryLedger;
  if (ledger) {
    const paid = settlementTotals(ledger);
    const reversed = new Set(ledger.settlements.flatMap(p => p.reversesId ? [p.reversesId] : []));
    const payments = new Map<string, typeof ledger.settlements>();
    for (const payment of ledger.settlements) {
      if (!payment.reversesId && !reversed.has(payment.id)) {
        const rows = payments.get(payment.operationId) ?? [];
        rows.push(payment);
        payments.set(payment.operationId, rows);
      }
    }
    const subscriptions = new Map(ledger.recurrences.flatMap(r =>
      r.occurrences.map(o => [o.operationId, o.scheduledOn] as const)));
    for (const operation of ledger.operations) {
      if (operation.cancelled) continue;
      const type = operation.recurrenceId ? "subscription"
        : operation.installmentNumber ? "installment"
        : operation.type === "income" ? "income"
        : operation.type === "reimbursement" ? "reimbursement" : "expense";
      const source = { kind: "operation" as const, id: operation.id };
      // Card operations are details of their invoice, not additional cash obligations.
      if (operation.type === "card") continue;
      const amountCents = operation.amountCents - (paid.get(operation.id) ?? 0);
      const date = operation.dueDate ?? operation.expectedDate ?? subscriptions.get(operation.id) ?? operation.operationDate;
      if (date && amountCents > 0) add({
        id: "operation:" + operation.id, date, title: operation.description, type, source,
        status: date < today && !!(operation.dueDate || operation.expectedDate || subscriptions.has(operation.id)) ? "overdue" : "expected", amountCents, period: operation.period,
        dateKind: operation.dueDate ? "Vencimento" : operation.expectedDate || subscriptions.has(operation.id) ? "Data prevista" : "Data da operação",
      });
      for (const payment of payments.get(operation.id) ?? []) {
        const received = operation.type === "income" || operation.type === "reimbursement";
        add({ id: "settlement:" + payment.id, date: payment.date, title: operation.description, type,
          source, status: received ? "received" : "paid", amountCents: payment.amountCents,
          period: operation.period, dateKind: received ? "Recebimento" : "Pagamento" });
      }
    }
    const operations = new Map(ledger.operations.map(o => [o.id,o]));
    for (const invoice of ledger.invoices) {
      const details = invoice.installmentIds.flatMap(id => {
        const operation = operations.get(id);
        return operation && !operation.cancelled ? [{
          title: operation.description, amountCents: operation.amountCents,
          type: operation.recurrenceId ? "subscription" as const : "installment" as const,
        }] : [];
      });
      const card = ledger.cards.find(c => c.id === invoice.cardId);
      const balance = invoiceBalance(ledger, invoice.id);
      const date = card?.dueDay ? dateInMonth(invoice.period, card.dueDay) : undefined;
      const source = { kind: "invoice" as const, id: invoice.id };
      if (date && balance.remaining > 0) add({
        id: "invoice:" + invoice.id, date, title: "Fatura · " + card!.name,
        type: "invoice", details, source, status: date < today ? "overdue" : "expected",
        amountCents: balance.remaining, period: invoice.period, dateKind: "Vencimento",
      });
      for (const payment of ledger.invoicePayments.filter(p => p.invoiceId === invoice.id)) {
        if (payment.reversesId || ledger.invoicePayments.some(p => p.reversesId === payment.id)) continue;
        const paymentDetails = payment.allocations?.map(({ operationId, amountCents }) => ({
          title: operations.get(operationId)!.description,
          amountCents,
          type: operations.get(operationId)!.recurrenceId ? "subscription" as const : "installment" as const,
        }));
        const label = payment.advance ? "Antecipação" : paymentDetails ? "Pagamento de parcelas" : "Fatura";
        add({ id: "invoice-payment:" + payment.id, date: payment.date, title: label + " · " + card?.name,
          type: "invoice", details: paymentDetails, source, status: "paid", amountCents: payment.amountCents,
          period: invoice.period, dateKind: "Pagamento" });
      }
      // Keep installment/subscription identity available on the source invoice.
    }
  }
  for (const goal of state.planning?.goals ?? []) {
    if (goal.status !== "active" || !goal.deadline) continue;
    add({ id: "goal:" + goal.id, date: goal.deadline, title: goal.name, type: "planning",
      status: goal.deadline < today ? "overdue" : "expected", amountCents: goal.target,
      dateKind: "Prazo", source: { kind: "planning", id: goal.id } });
  }
  return events.sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
export function filterEvents(events: FinancialEvent[], start: string, end: string, type: string, status: string) {
  return events.filter(e => e.date >= start && e.date <= end &&
    (type === "all" || e.type === type || e.details?.some(d => d.type === type)) && (status === "all" || e.status === status));
}
export function shiftDate(date: string, days: number) {
  const value = new Date(date + "T12:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0,10);
}
