import { dateInMonth } from "./credit/dates.ts";
import { dateOK } from "./schema.ts";
import type {
  LedgerDraft,
  Operation,
  Settlement,
  InvoicePayment,
  Transfer,
  Correction,
} from "./contracts.ts";
import { syncInvoices } from "./credit/purchases.ts";
import { validateFinancialLedger, invoiceAllocations, invoiceBalance, checkedSum } from "./finance.ts";
function append<T extends { id: string }>(rows: T[], item: T) {
  const old = rows.find((x) => x.id === item.id);
  if (old) {
    if (JSON.stringify(old) !== JSON.stringify(item))
      throw Error("ID reutilizado com dados diferentes");
    return rows;
  }
  return [...rows, structuredClone(item)];
}
function commit(l: LedgerDraft) {
  validateFinancialLedger(l);
  return l;
}
export function postOperation(l: LedgerDraft, o: Operation) {
  if (!dateOK(o.operationDate)) throw Error("Data da operação obrigatória");
  return commit({ ...l, operations: append(l.operations, o) });
}
export function recordSettlement(l: LedgerDraft, p: Settlement) {
  if (l.accounts.find((x) => x.id === p.accountId)?.archived)
    throw Error("Conta arquivada");
  return commit({ ...l, settlements: append(l.settlements, p) });
}
export function recordInvoicePayment(l: LedgerDraft, p: InvoicePayment) {
  if (!p.reversesId && l.accounts.find((x) => x.id === p.accountId)?.archived)
    throw Error("Conta arquivada");
  // With credits on the invoice, what is left to pay can be less than the purchases.
  if (!p.reversesId && !l.invoicePayments.some((x) => x.id === p.id) && l.invoices.some((x) => x.id === p.invoiceId) &&
    p.amountCents > invoiceBalance(l, p.invoiceId).remaining)
    throw Error("Pagamento de fatura excede obrigação");
  return commit({ ...l, invoicePayments: append(l.invoicePayments, p) });
}
/** Post one payment per invoice, with all selected amounts committed together. */
export function recordInstallmentPayments(
  ledger: LedgerDraft, input: {
    id: string;
    accountId: string;
    date: string;
    today: string;
    advance: boolean;
    rows: NonNullable<InvoicePayment["allocations"]>;
  },
) {
  if (!input.rows.length || new Set(input.rows.map(row => row.operationId)).size !== input.rows.length)
    throw Error("Selecione parcelas distintas.");
  if (!dateOK(input.date) || input.date > input.today)
    throw Error("Informe uma data efetiva até hoje.");
  const byInvoice = new Map<string, NonNullable<InvoicePayment["allocations"]>>();
  for (const row of input.rows) {
    const operation = ledger.operations.find(item => item.id === row.operationId);
    const invoice = ledger.invoices.find(item => item.installmentIds.includes(row.operationId));
    if (!operation || operation.cancelled || operation.type !== "card" || !invoice)
      throw Error("Parcela indisponível para pagamento.");
    if (operation.operationDate && input.date < operation.operationDate)
      throw Error("A data efetiva não pode ser anterior à compra.");
    if (input.advance) {
      const card = ledger.cards.find(item => item.id === invoice.cardId);
      const dueDate = operation.dueDate ?? (card?.dueDay && dateInMonth(invoice.period, card.dueDay));
      if (!dueDate || input.date >= dueDate)
        throw Error("A antecipação exige uma data efetiva anterior ao vencimento conhecido.");
    }
    const rows = byInvoice.get(invoice.id) ?? [];
    rows.push(row);
    byInvoice.set(invoice.id, rows);
  }
  let next = ledger;
  for (const [invoiceId, allocations] of byInvoice) {
    const payment: InvoicePayment = {
      id: `${input.id}:${invoiceId}`, invoiceId, accountId: input.accountId,
      date: input.date, advance: input.advance, allocations,
      amountCents: checkedSum(allocations.map(row => row.amountCents)),
      method: input.advance ? "Antecipação" : "Pagamento de parcela", note: "",
    };
    if (!next.invoicePayments.some(row => row.id === payment.id)) {
      const { byOperation, unallocated } = invoiceAllocations(next, invoiceId);
      for (const row of allocations) {
        const operation = next.operations.find(item => item.id === row.operationId)!;
        if (row.amountCents > operation.amountCents - (byOperation.get(operation.id) ?? 0) - unallocated)
          throw Error("O valor excede o saldo comprovado da parcela. Confira os pagamentos da fatura.");
      }
    }
    next = recordInvoicePayment(next, payment);
  }
  return next;
}

export function reverseInvoicePayment(ledger: LedgerDraft, payment: InvoicePayment, id: string, date: string, note: string) {
  const { invoiceId, amountCents, accountId, method } = payment;
  return recordInvoicePayment(ledger, { id, invoiceId, amountCents, accountId, date, method, note, reversesId: payment.id });
}

export const recordTransfer = (l: LedgerDraft, t: Transfer) =>
  commit({ ...l, transfers: append(l.transfers, t) });
export function confirmTransfer(l: LedgerDraft, id: string) {
  if (!l.transfers.some((x) => x.id === id))
    throw Error("Transferência inexistente");
  return commit({
    ...l,
    transfers: l.transfers.map((x) =>
      x.id === id ? { ...x, confirmed: true } : x,
    ),
  });
}
export function cancelOperation(l: LedgerDraft, id: string) {
  if (l.agreements?.some((a) => a.operationIds.includes(id)))
    throw Error("Use o cancelamento auditado do acordo");
  if (!l.operations.some((x) => x.id === id))
    throw Error("Operação inexistente");
  if (
    l.invoices.some(
      (x) => x.installmentIds.includes(id) && invoiceBalance(l, x.id).paid > 0,
    )
  )
    throw Error("Fatura com pagamentos exige correção guiada");
  return commit({
    ...l,
    operations: l.operations.map((x) =>
      x.id === id ? { ...x, cancelled: true } : x,
    ),
  });
}
export function correctOperation(
  l: LedgerDraft,
  change: Correction,
  paidInvoiceAcknowledged = false,
) {
  const old = l.corrections.find((x) => x.id === change.id);
  if (old) {
    if (JSON.stringify(old) !== JSON.stringify(change))
      throw Error("ID de correção reutilizado");
    return l;
  }
  const op = l.operations.find((x) => x.id === change.operationId);
  if (!op || op.amountCents !== change.previousAmountCents)
    throw Error("Registro mudou; atualize a prévia");
  if (
    l.invoices.some(
      (x) =>
        x.installmentIds.includes(op.id) && invoiceBalance(l, x.id).paid > 0,
    ) &&
    !paidInvoiceAcknowledged
  )
    throw Error("Fatura tem pagamentos: confirmação explícita obrigatória");
  return commit({
    ...l,
    operations: l.operations.map((x) =>
      x.id === op.id ? { ...x, amountCents: change.nextAmountCents } : x,
    ),
    corrections: append(l.corrections, change),
  });
}
/** True when the record has no purchase, recurrence, payment, correction, invoice, claim or attachment links. */
export function deletableOperation(l: LedgerDraft, id: string) {
  const o = l.operations.find((x) => x.id === id);
  return !!o && !o.purchaseId && !o.recurrenceId &&
    !l.settlements.some((x) => x.operationId === id) &&
    !l.corrections.some((x) => x.operationId === id) &&
    // A credit on the invoice only lives in its invoice: removing it gives the amount back to what is owed.
    (!!o.credit || !l.invoices.some((x) => x.installmentIds.includes(id))) &&
    !l.claims.some((x) => x.operationId === id) &&
    !l.attachments.some((x) => x.operationId === id) &&
    !(l.agreements ?? []).some((x) => x.operationIds.includes(id));
}
export function deleteOperation(l: LedgerDraft, id: string) {
  if (!l.operations.some((x) => x.id === id))
    throw Error("Operação inexistente");
  if (!deletableOperation(l, id))
    throw Error("Registro possui vínculos ou histórico; exclusão recusada");
  return commit({ ...l, operations: l.operations.filter((x) => x.id !== id),
    invoices: l.invoices.map((x) => x.installmentIds.includes(id) ? { ...x, installmentIds: x.installmentIds.filter((item) => item !== id) } : x) });
}
/** Desfazer de uma exclusão simples: devolve a operação como uma nova gravação, na mesma posição. */
export function restoreOperation(l: LedgerDraft, o: Operation, index: number) {
  if (l.operations.some((x) => x.id === o.id))
    throw Error("O lançamento já voltou para a lista.");
  if (o.accountId && !l.accounts.some((x) => x.id === o.accountId))
    throw Error("A conta deste lançamento não existe mais; não dá para desfazer.");
  if (o.cardId && !l.cards.some((x) => x.id === o.cardId))
    throw Error("O cartão deste lançamento não existe mais; não dá para desfazer.");
  if (o.categoryId && !l.categories.some((x) => x.id === o.categoryId))
    throw Error("A categoria deste lançamento não existe mais; não dá para desfazer.");
  const operations = [...l.operations];
  operations.splice(Math.min(Math.max(index, 0), operations.length), 0, structuredClone(o));
  return commit(o.credit ? syncInvoices({ ...l, operations }) : { ...l, operations });
}
export function possibleDuplicates(l: LedgerDraft, o: Operation) {
  const norm = (s: string) =>
    s.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase();
  return l.operations
    .filter(
      (x) =>
        x.id !== o.id &&
        x.type === o.type &&
        x.amountCents === o.amountCents &&
        x.operationDate === o.operationDate &&
        x.accountId === o.accountId &&
        x.cardId === o.cardId &&
        x.period === o.period &&
        (x.operationDate ?? x.expectedDate) ===
          (o.operationDate ?? o.expectedDate) &&
        norm(x.description) === norm(o.description),
    )
    .map((x) => x.id);
}

/** Apply a reviewed set of additions once, with the same validation as individual commands. */
export function postFinancialBatch(l: LedgerDraft, additions: Partial<Pick<LedgerDraft,
  "operations" | "settlements" | "transfers" | "purchases" | "invoicePayments" | "claims" | "invoices" | "agreements">>) {
  const next = { ...l };
  function extend<K extends Exclude<keyof typeof additions, "agreements">>(key: K) {
    const rows = additions[key];
    if (rows?.length) next[key] = [...l[key], ...structuredClone(rows)] as LedgerDraft[K];
  }
  if (additions.operations?.some(o => !dateOK(o.operationDate))) throw Error("Data da operação obrigatória");
  const archived = new Set(l.accounts.filter(account => account.archived).map(account => account.id));
  if (additions.settlements?.some(p => archived.has(p.accountId)) ||
    additions.invoicePayments?.some(p => !p.reversesId && archived.has(p.accountId)))
    throw Error("Conta arquivada");
  for (const key of ["operations", "settlements", "transfers", "purchases", "invoicePayments", "claims"] as const) extend(key);
  if (additions.agreements?.length) next.agreements = [...l.agreements ?? [], ...structuredClone(additions.agreements)];
  if (additions.invoices?.length) {
    const replacements = new Map(additions.invoices.map(invoice => [invoice.id, invoice]));
    next.invoices = l.invoices.map(invoice => {
      const replacement = replacements.get(invoice.id);
      replacements.delete(invoice.id);
      if (replacement && (replacement.cardId !== invoice.cardId || replacement.period !== invoice.period ||
        invoice.installmentIds.some((id, i) => replacement.installmentIds[i] !== id)))
        throw Error("A fatura existente mudou.");
      return replacement ? structuredClone(replacement) : invoice;
    });
    next.invoices.push(...structuredClone([...replacements.values()]));
  }
  return commit(next);
}
