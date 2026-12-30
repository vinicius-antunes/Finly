import { contribution } from "../porquinho/integrations.ts";
import type { State } from "../model.ts";
import { invoiceBalance, settlementTotals } from "../entry-system/finance.ts";
import type { Card } from "../entry-system/contracts.ts";
import { bestPurchaseDay, dateInMonth, monthOffset, shiftDate } from "../entry-system/credit/dates.ts";
import { dateOK } from "../entry-system/schema.ts";
export { shiftDate };
export const eventTypes = {
  income: "Receita", expense: "Despesa", invoice: "Fatura",
  installment: "Parcela", subscription: "Recorrência", reimbursement: "Reembolso",
  planning: "Meta", porquinho: "Porquinho", card: "Cartão",
} as const;
export type EventType = keyof typeof eventTypes;
type EventInfo = { id: string; date: string; title: string; period?: string };
const cardDates = {
  due: "Vencimento sem saldo pendente",
  closing: "Fechamento da fatura",
  bestPurchase: "Melhor dia estimado de compra",
} as const;
type CardDate = keyof typeof cardDates;
type CardEvent = EventInfo & {
  type: "card";
  status: "informational";
  cardDate: CardDate;
  dateKind: (typeof cardDates)[CardDate];
  source: { kind: "card"; id: string };
};
type ContributionEvent = EventInfo & {
  type: "porquinho";
  status: "contribution-planned" | "contribution-partial" | "contribution-done" | "contribution-pending";
  dateKind: "Data planejada";
  source: { kind: "porquinho"; id: string };
  amountCents: number | null;
};
export type FinancialEvent = CardEvent | ContributionEvent | (EventInfo & {
  details?: { title: string; amountCents: number; type: EventType }[];
  type: Exclude<EventType, "card" | "porquinho">;
  status: "expected" | "paid" | "received" | "overdue";
  amountCents: number;
  dateKind: "Vencimento" | "Data prevista" | "Pagamento" | "Recebimento" | "Data da operação" | "Prazo";
  source: { kind: "operation" | "invoice" | "planning"; id: string };
});
type DateRange = { start: string; end: string };

function cardEvents(cards: Card[], balances: Set<string>, today: string, range: DateRange): CardEvent[] {
  const start = range.start > today ? range.start : today;
  const end = range.end > "2099-12-31" ? "2099-12-31" : range.end;
  if (!dateOK(start) || !dateOK(end) || start > end) return [];
  const lastMonth = end.slice(0, 7);
  const previous = shiftDate(start, -1);
  let period = (dateOK(previous) ? previous : start).slice(0, 7);
  const activeCards = cards.filter(card => !card.archived);
  const events: CardEvent[] = [];
  for (;;) {
    for (const card of activeCards) {
      const add = (cardDate: CardDate, date?: string) => {
        if (date && date >= start && date <= end) events.push({
          id: JSON.stringify(["card", card.id, cardDate, date]), date, cardDate, dateKind: cardDates[cardDate],
          title: card.name, type: "card", status: "informational", source: { kind: "card", id: card.id },
        });
      };
      if (card.dueDay && !balances.has(JSON.stringify([card.id, period]))) {
        add("due", dateInMonth(period, card.dueDay));
      }
      if (card.closingDay) {
        const closing = dateInMonth(period, card.closingDay);
        add("closing", closing);
        add("bestPurchase", bestPurchaseDay(card, closing));
      }
    }
    if (period === lastMonth) break;
    period = monthOffset(period, 1);
  }
  return events;
}

/** Read-only agenda. Events describe obligations or settlement history, never totals to sum. */
export function financialEvents(state: State, today: string, cardRange?: DateRange): FinancialEvent[] {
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
      // Receita que se repete (salário) continua sendo receita.
      const type = operation.recurrenceId && operation.type !== "income" ? "subscription"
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
    const openInvoices = new Set<string>();
    for (const invoice of ledger.invoices) {
      const details = invoice.installmentIds.flatMap(id => {
        const operation = operations.get(id);
        return operation && !operation.cancelled ? [{
          title: operation.description, amountCents: operation.credit ? -operation.amountCents : operation.amountCents,
          type: operation.recurrenceId ? "subscription" as const : "installment" as const,
        }] : [];
      });
      const card = ledger.cards.find(c => c.id === invoice.cardId);
      const balance = invoiceBalance(ledger, invoice.id);
      const recordedDueDates = invoice.installmentIds.flatMap(id => {
        const operation = operations.get(id);
        return operation && !operation.cancelled && operation.dueDate ? [operation.dueDate] : [];
      });
      const date = recordedDueDates.sort()[0] ??
        (card?.dueDay ? dateInMonth(invoice.period, card.dueDay) : undefined);
      const source = { kind: "invoice" as const, id: invoice.id };
      if (date && balance.remaining > 0) {
        openInvoices.add(JSON.stringify([invoice.cardId, invoice.period]));
        add({
          id: "invoice:" + invoice.id, date, title: "Fatura · " + card!.name,
          type: "invoice", details, source, status: date < today ? "overdue" : "expected",
          amountCents: balance.remaining, period: invoice.period, dateKind: "Vencimento",
        });
      }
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
    if (cardRange) {
      for (const event of cardEvents(ledger.cards, openInvoices, today, cardRange)) add(event);
    }
  }
  for (const goal of state.planning?.goals ?? []) {
    if (goal.status !== "active" || !goal.deadline) continue;
    add({ id: "goal:" + goal.id, date: goal.deadline, title: goal.name, type: "planning",
      status: goal.deadline < today ? "overdue" : "expected", amountCents: goal.target,
      dateKind: "Prazo", source: { kind: "planning", id: goal.id } });
  }
  if (cardRange && dateOK(cardRange.start) && dateOK(cardRange.end) && cardRange.start <= cardRange.end) {
    const last = cardRange.end.slice(0, 7);
    for (let period = cardRange.start.slice(0, 7); ; period = monthOffset(period, 1)) {
      for (const item of state.porquinhos?.items ?? []) {
        const plan = contribution(state, item, period, today);
        if (!plan || plan.date < cardRange.start || plan.date > cardRange.end) continue;
        const status = plan.remaining === 0 && plan.realized > 0n ? "contribution-done"
          : plan.realized > 0n && plan.remaining !== null ? "contribution-partial"
            : plan.date < today ? "contribution-pending" : "contribution-planned";
        add({ id: JSON.stringify(["porquinho", item.id, period]), date: plan.date, period,
          type: "porquinho", status, title: item.name, dateKind: "Data planejada",
          amountCents: plan.expected, source: { kind: "porquinho", id: item.id } });
      }
      if (period === last) break;
    }
  }
  return events.sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
export function filterEvents(events: FinancialEvent[], start: string, end: string, type: string, status: string) {
  return events.filter(e => e.date >= start && e.date <= end &&
    (type === "all" || e.type === type || ("details" in e && e.details?.some(d => d.type === type))) && (status === "all" || e.status === status));
}
