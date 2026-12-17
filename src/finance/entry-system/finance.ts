import { porquinhoAccountDelta, type Porquinhos } from "../porquinho/model.ts";
import { investmentAccountDelta, type Investments } from "../investments/model.ts";
import { validateAgreements } from "./reimbursements/validation.ts";
import type { LedgerDraft, Settlement, InvoicePayment, Operation } from "./contracts.ts";
import { validateLedgerDraft } from "./schema.ts";
export function checkedSum(values: number[]) {
  const n = values.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(n))
    throw Error("Soma monetária excede limite seguro");
  return n;
}
function net(rows: (Settlement | InvoicePayment)[]) {
  return checkedSum(
    rows.map((x) => (x.reversesId ? -x.amountCents : x.amountCents)),
  );
}
/** Bulk projection index: preserves the same signed settlement rule without scanning all payments per row. */
export function settlementTotals(l: LedgerDraft) {
  const totals = new Map<string, number>();
  for (const p of l.settlements)
    totals.set(
      p.operationId,
      checkedSum([
        totals.get(p.operationId) ?? 0,
        p.amountCents * (p.reversesId ? -1 : 1),
      ]),
    );
  return totals;
}
export function settled(l: LedgerDraft, id: string) {
  return net(l.settlements.filter((x) => x.operationId === id));
}
/** What a card operation adds to its invoice: a purchase adds, a credit or refund subtracts. */
export function cardAmount(o: Pick<Operation, "amountCents" | "credit">) {
  return o.credit ? -o.amountCents : o.amountCents;
}
export function invoiceBalance(l: LedgerDraft, id: string) {
  const inv = l.invoices.find((x) => x.id === id);
  if (!inv) throw Error("Fatura inexistente");
  const live = inv.installmentIds
    .map((id) => l.operations.find((x) => x.id === id)!)
    .filter((x) => !x.cancelled);
  const total = checkedSum(live.map((x) => cardAmount(x))),
    charges = checkedSum(live.filter((x) => !x.credit).map((x) => x.amountCents)),
    paid = net(l.invoicePayments.filter((x) => x.invoiceId === id));
  // Credits larger than the purchases leave a balance in favour: nothing moves to the next invoice by itself.
  return {
    total,
    /** Purchases only, before credits: payments never go past this. */
    charges,
    paid,
    remaining: total - paid,
    status: total - paid <= 0 && (paid > 0 || total < 0) ? "paid" : paid === 0 ? "open" : "partial",
  };
}
/** Open amounts across registered invoices, for the card limit estimate. */
export function cardCommitted(l: LedgerDraft, cardId: string) {
  return checkedSum(l.invoices.filter(invoice => invoice.cardId === cardId)
    .map(invoice => Math.max(0, invoiceBalance(l, invoice.id).remaining)));
}
export function invoiceAllocations(l: LedgerDraft, id: string) {
  const payments = l.invoicePayments.filter((payment) => payment.invoiceId === id);
  const reversed = new Set(payments.map((payment) => payment.reversesId));
  const byOperation = new Map<string, number>();
  let unallocated = 0;
  for (const payment of payments) {
    if (payment.reversesId || reversed.has(payment.id)) continue;
    if (!payment.allocations) unallocated += payment.amountCents;
    for (const row of payment.allocations ?? []) {
      byOperation.set(row.operationId, (byOperation.get(row.operationId) ?? 0) + row.amountCents);
    }
  }
  return { byOperation, unallocated };
}
export function operationBalance(l: LedgerDraft, id: string) {
  const o = l.operations.find((x) => x.id === id);
  if (!o || o.type === "card")
    throw Error("Operação não liquidável diretamente");
  const paid = settled(l, id);
  return {
    total: o.amountCents,
    paid,
    remaining: o.cancelled ? 0 : o.amountCents - paid,
    status: o.cancelled
      ? "cancelled"
      : paid === 0
        ? "pending"
        : paid === o.amountCents
          ? "settled"
          : "partial",
  };
}
export function validateFinancialLedger(
  value: unknown,
): asserts value is LedgerDraft {
  validateLedgerDraft(value);
  const l = value;
  validateAgreements(l);
  const ids = new Set<string>();
  for (const inv of l.invoices) {
    const key = inv.cardId + ":" + inv.period;
    if (ids.has(key)) throw Error("Fatura duplicada por cartão/mês de referência");
    ids.add(key);
    const b = invoiceBalance(l, inv.id);
    // A credit that arrives after the payment leaves a balance in favour; a payment above the purchases does not.
    if (b.paid < 0 || b.paid > b.charges)
      throw Error("Pagamento de fatura excede obrigação");
  }
  for (const rows of [l.settlements, l.invoicePayments]) {
    const reversed = new Set<string>();
    for (const row of rows) {
      const a = l.accounts.find((a) => a.id === row.accountId);
      if (!a || a.type === "credit_card")
        throw Error("Liquidação exige conta de caixa");
      if (row.reversesId) {
        const original = rows.find((x) => x.id === row.reversesId);
        if (
          !original ||
          original.reversesId ||
          original.id === row.id ||
          original.amountCents !== row.amountCents ||
          original.accountId !== row.accountId ||
          original.date > row.date ||
          reversed.has(original.id) ||
          ("invoiceId" in row &&
            (!("invoiceId" in original) ||
              row.invoiceId !== original.invoiceId))
        )
          throw Error("Estorno inválido ou duplicado");
        reversed.add(original.id);
      }
    }
  }
  const reversedInvoicePayments = new Set(l.invoicePayments.flatMap((payment) =>
    payment.reversesId ? [payment.reversesId] : [],
  ));
  const allocated = new Map<string, number>();
  for (const payment of l.invoicePayments) {
    if (payment.reversesId || reversedInvoicePayments.has(payment.id)) continue;
    for (const allocation of payment.allocations ?? []) {
      allocated.set(allocation.operationId, checkedSum([
        allocated.get(allocation.operationId) ?? 0, allocation.amountCents,
      ]));
    }
  }
  for (const [id, amount] of allocated) {
    const operation = l.operations.find((item) => item.id === id);
    if (!operation || operation.cancelled || amount > operation.amountCents)
      throw Error("Pagamento associado excede o valor da parcela.");
  }
  const paidTotals = settlementTotals(l);
  for (const o of l.operations) {
    if (o.type === "card") {
      if (typeof o.confirmed !== "boolean" || !o.cardId)
        throw Error("Compra exige cartão e confirmação explícita");
    } else {
      const paid = paidTotals.get(o.id) ?? 0;
      if (paid < 0 || paid > o.amountCents || (o.cancelled && paid !== 0))
        throw Error(
          "Liquidação excedente ou cancelamento de registro liquidado",
        );
    }
  }
  for (const p of l.purchases) {
    const operations = [
      ...(p.downPaymentEntryId ? [p.downPaymentEntryId] : []),
      ...p.installmentIds,
    ].map((id) => l.operations.find((x) => x.id === id)!);
    if (checkedSum(operations.map((x) => x.amountCents)) !== p.contractedCents)
      throw Error("Parcelas e entrada não correspondem ao contrato");
    for (const o of l.operations.filter((x) => x.purchaseId === p.id))
      if (!operations.some((x) => x.id === o.id))
        throw Error("Vínculo unilateral de compra");
  }
  for (const purchase of l.purchases) {
    const reimbursements = new Set(
      l.claims
        .filter((x) => x.purchaseId === purchase.id)
        .map((x) => x.operationId),
    );
    if (
      checkedSum(
        [...reimbursements]
          .map((id) => l.operations.find((x) => x.id === id)!)
          .filter((x) => !x.cancelled)
          .map((x) => x.amountCents),
      ) > purchase.contractedCents
    )
      throw Error("Reembolsos excedem custo da compra");
  }
  for (const t of l.transfers) {
    for (const id of [t.fromAccountId, t.toAccountId])
      if (l.accounts.find((x) => x.id === id)!.type === "credit_card")
        throw Error("Transferência exige contas próprias de caixa");
  }
  checkedSum([
    ...l.operations.map((x) => x.amountCents),
    ...l.settlements.map((x) => x.amountCents),
    ...l.invoicePayments.map((x) => x.amountCents),
    ...l.transfers.map((x) => x.amountCents),
  ]);
}
export function ledgerProjection(l: LedgerDraft, period: string) {
  const totals = settlementTotals(l);
  const ops = l.operations.filter((x) => x.period === period && !x.cancelled);
  const sum = (type: string) =>
    checkedSum(ops.filter((x) => x.type === type).map((x) => cardAmount(x)));
  const income = checkedSum(
      ops
        .filter((x) => x.type === "income" && !x.salary)
        .map((x) => totals.get(x.id) ?? 0),
    ),
    salary = checkedSum(
      ops
        .filter((x) => x.type === "income" && x.salary)
        .map((x) => totals.get(x.id) ?? 0),
    ),
    received = checkedSum(
      ops
        .filter((x) => x.type === "reimbursement")
        .map((x) => totals.get(x.id) ?? 0),
    );
  return {
    invoice: sum("card"),
    cash: sum("expense"),
    income,
    salary,
    received,
    pending: sum("reimbursement") - received,
    unconfirmed: checkedSum(
      ops
        .filter((x) => x.type === "card" && !x.confirmed && !x.credit)
        .map((x) => x.amountCents),
    ),
  };
}
/** Net recorded variation only, never a bank balance. All actual dates are respected. */
export function accountVariation(
  l: LedgerDraft,
  accountId: string,
  period?: string,
  porquinhos?: Porquinhos,
  investments?: Investments,
) {
  const inPeriod = (date: string) => !period || date.slice(0, 7) === period;
  const operationTypes = new Map(l.operations.map((o) => [o.id, o.type]));
  const rows: number[] = [];
  for (const p of l.settlements.filter(
    (x) => x.accountId === accountId && inPeriod(x.date),
  )) {
    const type = operationTypes.get(p.operationId)!;
    rows.push(
      p.amountCents * (type === "expense" ? -1 : 1) * (p.reversesId ? -1 : 1),
    );
  }
  for (const p of l.invoicePayments.filter(
    (x) => x.accountId === accountId && inPeriod(x.date),
  ))
    rows.push(p.amountCents * (p.reversesId ? 1 : -1));
  for (const t of l.transfers.filter((x) => x.confirmed && inPeriod(x.date))) {
    if (t.fromAccountId === accountId) rows.push(-t.amountCents);
    if (t.toAccountId === accountId) rows.push(t.amountCents);
  }
  return checkedSum([...rows, porquinhoAccountDelta(porquinhos, accountId, period),
    investmentAccountDelta(investments, accountId, period)]);
}
export function combinedInvoiceStatus(
  l: LedgerDraft | undefined,
  period: string,
  legacyTotal: number,
  legacyStatus: string | undefined,
) {
  const legacyOpen = legacyTotal > 0 && legacyStatus !== "paid";
  if (!l)
    return legacyStatus === "paid"
      ? "Paga"
      : legacyStatus === "unpaid"
        ? "Em aberto"
        : "A confirmar";
  const ops = l.operations.filter(
    (x) => x.type === "card" && x.period === period && !x.cancelled,
  );
  const invoices = l.invoices.filter((x) => x.period === period);
  const balances = invoices.map((x) => invoiceBalance(l, x.id));
  if (!ops.length && !balances.some((x) => x.total > 0 || x.paid > 0))
    return legacyStatus === "paid"
      ? "Paga"
      : legacyStatus === "unpaid"
        ? "Em aberto"
        : "A confirmar";
  const unassigned = ops.some(
    (o) => !invoices.some((i) => i.installmentIds.includes(o.id)),
  );
  if (!legacyOpen && !unassigned && balances.every((x) => x.remaining <= 0))
    return "Paga";
  return balances.some((x) => x.paid > 0) ? "Parcialmente paga" : "Em aberto";
}
