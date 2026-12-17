import type { Invoice, LedgerDraft, Operation, Purchase } from "../../entry-system/contracts.ts";
import type { Agreement } from "../../entry-system/reimbursements/contracts.ts";
import { key } from "../interpretation/normalize.ts";
import { dateInMonth, firstInvoice, invoiceBeforePurchase, monthOffset } from "../../entry-system/credit/dates.ts";
import { checkedSum } from "../../entry-system/finance.ts";
import { periodOK } from "../../entry-system/schema.ts";
import type { PreparedCandidate } from "./contracts.ts";
import type { ImportTarget } from "./history.ts";
import { activeCash, investmentFor, investmentKindOf, type ValidationCatalog } from "./validate.ts";
import type { InvestmentPosting } from "../../investments/model.ts";

const method = "Importador Finly";
export type Additions = Pick<LedgerDraft, "operations" | "settlements" | "invoicePayments" | "transfers" | "purchases" | "invoices" | "claims"> &
  { agreements: Agreement[]; investments?: { investmentId: string; movement: InvestmentPosting }[] };
type IndexedRow = PreparedCandidate & { id: string };

const block = (input: PreparedCandidate, message: string) => {
  input.row.status = "blocked";
  input.row.issues.push(message);
};
const attach = (input: PreparedCandidate, targets: ImportTarget[]) => {
  input.row.targets = targets;
};
const invoiceKey = (cardId: string, period: string) => JSON.stringify([cardId, period]);

export function buildAdditions(ledger: LedgerDraft, rows: IndexedRow[], catalog: ValidationCatalog) {
  const additions: Additions = { operations: [], settlements: [], invoicePayments: [], transfers: [], purchases: [], invoices: [],
    claims: [], agreements: [], investments: [] };
  const existingInvoices = new Map(ledger.invoices.map(invoice => [invoice.id, invoice]));
  const byCard = new Map(ledger.invoices.map(invoice => [invoiceKey(invoice.cardId, invoice.period), invoice.id]));
  const patchedInvoices = new Map<string, Invoice>();
  const protectedInvoices = new Set(ledger.invoicePayments.map(payment => payment.invoiceId));
  const candidates = new Map(rows.map(input => [input.candidate.id, input]));
  const pairLinks = new Map<string, IndexedRow[]>();
  for (const input of rows) if (input.selected.pairedCandidateId) {
    const linked = pairLinks.get(input.selected.pairedCandidateId) ?? [];
    linked.push(input);
    pairLinks.set(input.selected.pairedCandidateId, linked);
  }
  const used = new Set<string>(), groups = new Map<string, IndexedRow[]>();
  const invoicePayments = new Map(ledger.invoicePayments.map(payment => [payment.id, payment]));
  const settlements = new Map(ledger.settlements.map(payment => [payment.id, payment]));
  const operationsById = new Map(ledger.operations.map(operation => [operation.id, operation]));
  const purchaseOf = new Map<string, { id: string; period: string }>();

  // Reimbursements written in the source are checked before any record is built, so a refusal never leaves half a purchase.
  const owners = new Map<string, IndexedRow[]>();
  for (const input of rows) {
    const { fields: f, candidate } = input;
    if (input.row.status !== "ready" || !f.reimbursement) continue;
    const owner = candidates.get(f.reimbursementOf ?? candidate.id);
    if (!input.selected.reviewed) block(input, "Confirme o reembolso.");
    else if (!owner || owner.row.status !== "ready" || (f.reimbursementOf && (owner === input || owner.fields.reimbursementOf)))
      block(input, "Selecione também a compra original deste reembolso.");
    else {
      const owned = owner.fields.purchase?.key ?? owner.candidate.id;
      owners.set(owned, [...owners.get(owned) ?? [], input]);
    }
  }
  for (const [owned, carriers] of owners) {
    const parts = rows.filter(input => input.row.status === "ready" && !input.fields.reimbursementOf &&
      (input.fields.purchase?.key ?? input.candidate.id) === owned);
    const cost = checkedSum(parts.map(input => Math.abs(input.fields.amountCents ?? 0)));
    if (checkedSum(carriers.map(input => input.fields.reimbursement!.amountCents)) > cost)
      for (const input of carriers) block(input, "Os reembolsos passam do valor da compra.");
  }

  // A lone part keeps its place in the original plan visible, since the purchase holds only this invoice's charge.
  const standaloneNote = (candidate: IndexedRow["candidate"]) => {
    const part = candidate.fields.installment.value;
    return "Parcela " + part?.number + (part?.count ? " de " + part.count : " (total de parcelas não informado na planilha)") +
      " da compra original (só o valor desta fatura)";
  };
  /** A credit or refund on the card: one operation that subtracts from its invoice, with no purchase behind it. */
  function addCredit(input: IndexedRow) {
    const f = input.fields;
    const card = catalog.cards.get(f.cardId!)!;
    const amount = Math.abs(f.amountCents!);
    if (!Number.isSafeInteger(amount) || amount <= 0) throw Error("Informe o valor do crédito.");
    let period = f.invoicePeriod;
    if (!period && card.closingDay && card.dueDay && card.onClosingDay) period = firstInvoice(card, f.operationDate!).period;
    if (!period || !periodOK(period)) throw Error("Informe a competência da fatura ou configure o cartão.");
    if (period < f.operationDate!.slice(0, 7)) throw Error(invoiceBeforePurchase);
    const key = invoiceKey(card.id, period);
    const invoiceId = byCard.get(key) ?? "invoice:" + card.id + ":" + period;
    if (protectedInvoices.has(invoiceId)) throw Error("A fatura tem pagamentos vinculados. Use a revisão de fatura existente.");
    const operation: Operation = {
      id: input.id, type: "card", credit: true, description: f.description!.trim(), operationDate: f.operationDate, period,
      dueDate: f.dueDate ?? (card.dueDay ? dateInMonth(period, card.dueDay) : undefined), amountCents: amount, cardId: card.id,
      accountId: card.accountId, confirmed: true, ...(f.categoryId ? { categoryId: f.categoryId } : {}), cancelled: false,
    };
    if (operation.dueDate === undefined) delete operation.dueDate;
    additions.operations.push(operation);
    const existing = existingInvoices.get(invoiceId);
    const invoice = patchedInvoices.get(invoiceId) ??
      (existing ? { ...existing, installmentIds: [...existing.installmentIds] } : { id: invoiceId, cardId: card.id, period, installmentIds: [] });
    const shared = patchedInvoices.has(invoiceId);
    invoice.installmentIds.push(operation.id);
    patchedInvoices.set(invoiceId, invoice);
    byCard.set(key, invoiceId);
    attach(input, [{ kind: "operation", id: operation.id }, { kind: "invoice", id: invoiceId, ...(existing || shared ? { existing: true } : {}) }]);
  }
  function addPurchase(group: IndexedRow[]) {
    const first = group[0], f = first.fields;
    const card = catalog.cards.get(f.cardId!)!;
    const count = group.length;
    const purchaseId = first.id + ":p";
    const amounts = group.map(input => Math.abs(input.fields.amountCents!));
    const original = f.purchase?.originalCents ?? amounts[0];
    const total = checkedSum(amounts);
    if (!Number.isSafeInteger(original) || original <= 0) throw Error("Informe o valor original comprovado da compra.");
    const periods: string[] = [], operations: Operation[] = [];
    // Every amount and ordinal in a multi-part group comes from an observed row.
    for (const [index, input] of group.entries()) {
      const value = input.fields;
      if (value.cardId !== f.cardId || value.operationDate !== f.operationDate || value.cardConfirmed !== f.cardConfirmed ||
        (count > 1 && value.purchase?.originalCents !== original))
        throw Error("As parcelas selecionadas apresentam dados incompatíveis para a mesma compra.");
      let calculated: string | undefined;
      if (card.closingDay && card.dueDay && card.onClosingDay) calculated = monthOffset(firstInvoice(card, f.operationDate!).period, index);
      if (!value.invoicePeriod && !calculated) throw Error("Informe a competência da fatura ou configure o cartão.");
      const period = value.invoicePeriod ?? calculated!;
      if ((input.candidate.original.period || input.selected.fields?.period) && value.period !== period)
        throw Error("A competência financeira informada difere da fatura. O contrato do cartão usa a competência da fatura.");
      if (period < value.operationDate!.slice(0, 7)) throw Error(invoiceBeforePurchase);
      if (!periodOK(period) || (index > 0 && period <= periods[index - 1]))
        throw Error("Confira as competências e a ordem das parcelas.");
      if (calculated && value.invoicePeriod && period !== calculated && !input.selected.acceptInvoicePeriod)
        throw Error("A competência informada diverge do fechamento. Confirme a competência da origem.");
      const expectedDue = card.dueDay ? dateInMonth(period, card.dueDay) : undefined;
      if (expectedDue && value.dueDate && expectedDue !== value.dueDate && !input.selected.acceptInvoicePeriod)
        throw Error("O vencimento diverge da regra do cartão. Confirme a data da origem.");
      const key = invoiceKey(card.id, period);
      const invoiceId = byCard.get(key) ?? "invoice:" + card.id + ":" + period;
      if (protectedInvoices.has(invoiceId)) throw Error("A fatura tem pagamentos vinculados. Use a revisão de fatura existente.");
      operations.push({
        id: input.id, type: "card", description: value.description!.trim(), operationDate: value.operationDate,
        period, dueDate: value.dueDate ?? expectedDue, amountCents: amounts[index], cardId: card.id, accountId: card.accountId,
        purchaseId, confirmed: value.cardConfirmed, ...(value.categoryId ? { categoryId: value.categoryId } : {}), cancelled: false,
        installmentNumber: index + 1, installmentCount: count,
        ...(value.standalonePart ? { note: standaloneNote(input.candidate) } : {}),
      });
      periods.push(period);
    }
    const purchase: Purchase = { id: purchaseId, originalCents: original, contractedCents: total, installmentIds: operations.map(item => item.id) };
    for (const input of group) purchaseOf.set(input.candidate.id, { id: purchaseId, period: operations[0].period });
    additions.purchases.push(purchase);
    additions.operations.push(...operations);
    for (const [index, operation] of operations.entries()) {
      const key = invoiceKey(card.id, operation.period);
      const invoiceId = byCard.get(key) ?? "invoice:" + card.id + ":" + operation.period;
      const existing = existingInvoices.get(invoiceId);
      const invoice = patchedInvoices.get(invoiceId) ??
        (existing ? { ...existing, installmentIds: [...existing.installmentIds] } :
          { id: invoiceId, cardId: card.id, period: operation.period, installmentIds: [] });
      const shared = patchedInvoices.has(invoiceId);
      invoice.installmentIds.push(operation.id);
      patchedInvoices.set(invoiceId, invoice);
      byCard.set(key, invoiceId);
      attach(group[index], [{ kind: "operation", id: operation.id }, { kind: "purchase", id: purchaseId, ...(index ? { existing: true } : {}) },
        { kind: "invoice", id: invoiceId, ...(existing || shared ? { existing: true } : {}) }]);
    }
  }

  for (const input of rows) {
    const { fields: f, candidate, selected, id, row } = input;
    if (row.status !== "ready" || used.has(candidate.id) || f.reimbursementOf) continue;
    try {
      if (f.nature === "investment") {
        const item = investmentFor(f, catalog);
        const kind = investmentKindOf(candidate, f);
        if (!item || item.archived || !kind || !activeCash(catalog, f.accountId)) throw Error("Revise o investimento e a conta.");
        additions.investments!.push({ investmentId: item.id, movement: { id, kind, accountId: f.accountId!,
          date: f.settlementDate ?? f.operationDate!, amountCents: Math.abs(f.amountCents!), note: f.description!.trim() } });
        attach(input, [{ kind: "investmentMovement", id, investment: item.id }]);
        continue;
      }
      if (f.nature === "card" && candidate.creditOnCard) {
        addCredit(input);
        continue;
      }
      if (f.nature === "card") {
        const part = candidate.fields.installment.value;
        if (f.purchase) {
          const group = groups.get(f.purchase.key) ?? [];
          group.push(input);
          groups.set(f.purchase.key, group);
        } else if (candidate.fields.installment.sources.length && !f.standalonePart && (!part || part.number !== 1 || part.count !== 1))
          throw Error("Parcelamento incompleto. Selecione todas as parcelas comprovadas e informe o valor original.");
        else addPurchase([input]);
        continue;
      }
      if (f.nature === "transfer") {
        const referring = pairLinks.get(candidate.id) ?? [];
        const peer = selected.pairedCandidateId ? candidates.get(selected.pairedCandidateId) : referring.length === 1 ? referring[0] : undefined;
        if (referring.length > 1 || (selected.pairedCandidateId && !peer))
          throw Error("Selecione apenas um par de lados para a transferência.");
        if (peer) {
          const other = peer.fields;
          if (!selected.reviewed || !peer.selected.reviewed || peer === input || peer.row.status !== "ready" ||
            used.has(peer.candidate.id) || other.nature !== "transfer" || f.operationDate !== other.operationDate ||
            f.amountCents !== -other.amountCents! || f.status !== other.status || f.accountId === other.accountId ||
            f.settlementDate !== other.settlementDate || (referring.length === 1 && referring[0] !== peer) ||
            (peer.selected.pairedCandidateId && peer.selected.pairedCandidateId !== candidate.id))
            throw Error("Os dois lados selecionados não comprovam uma única transferência.");
          const outgoing = f.amountCents! < 0 ? input : peer;
          const incoming = outgoing === input ? peer : input;
          if ((outgoing.fields.destinationId && outgoing.fields.destinationId !== incoming.fields.accountId) ||
            (incoming.fields.destinationId && incoming.fields.destinationId !== outgoing.fields.accountId))
            throw Error("As contas informadas divergem entre os dois lados.");
          additions.transfers.push({ id: outgoing.id, fromAccountId: outgoing.fields.accountId!, toAccountId: incoming.fields.accountId!,
            date: f.settlementDate ?? f.operationDate!, amountCents: Math.abs(f.amountCents!), note: f.description!.trim(),
            confirmed: f.status === "settled" });
          attach(outgoing, [{ kind: "transfer", id: outgoing.id }]);
          attach(incoming, [{ kind: "transfer", id: outgoing.id, existing: true }]);
          used.add(peer.candidate.id);
        } else {
          if (!selected.reviewed || !activeCash(catalog, f.destinationId) || f.accountId === f.destinationId ||
            (f.amountCents! > 0 && (!selected.fields?.accountId || !selected.fields.destinationId)))
            throw Error("Confirme as contas de origem e destino da transferência.");
          additions.transfers.push({ id, fromAccountId: f.accountId!, toAccountId: f.destinationId!,
            date: f.settlementDate ?? f.operationDate!, amountCents: Math.abs(f.amountCents!), note: f.description!.trim(),
            confirmed: f.status === "settled" });
          attach(input, [{ kind: "transfer", id }]);
        }
        used.add(candidate.id);
        continue;
      }
      if (f.nature === "invoice-payment" || f.nature === "reversal") continue;
      if (f.nature !== "income" && f.nature !== "expense" && f.nature !== "reimbursement")
        throw Error("Natureza incompatível com a importação.");
      const linked = f.reimbursementOperationId ? operationsById.get(f.reimbursementOperationId) : undefined;
      if (f.reimbursementOperationId && (!linked || linked.type !== "reimbursement" || linked.cancelled || !selected.reviewed))
        throw Error("Escolha um reembolso ativo e confirme o vínculo antes de registrar o recebimento.");
      if (!linked) additions.operations.push({ id, type: f.nature, description: f.description!.trim(), amountCents: Math.abs(f.amountCents!),
        operationDate: f.operationDate, ...(f.dueDate ? { dueDate: f.dueDate } : {}), period: f.period!, accountId: f.accountId,
        ...(f.categoryId ? { categoryId: f.categoryId } : {}), cancelled: false });
      const operationId = linked?.id ?? id;
      const targets: ImportTarget[] = [{ kind: "operation", id: operationId, ...(linked ? { existing: true } : {}) }];
      if (f.status === "settled") {
        const settlementId = id + ":s";
        additions.settlements.push({ id: settlementId, accountId: f.accountId!, operationId, amountCents: Math.abs(f.amountCents!),
          date: f.settlementDate!, method, note: "" });
        targets.push({ kind: "settlement", id: settlementId });
      }
      attach(input, targets);
    } catch (error) {
      block(input, error instanceof Error ? error.message : "Revise a movimentação.");
    }
  }
  for (const group of groups.values()) {
    try {
      const count = group.length;
      if (!group[0].fields.purchase?.key.trim() || count < 2 || count > 120 ||
        group.some(input => !input.selected.reviewed || input.candidate.fields.installment.value?.count !== count))
        throw Error("A seleção não contém o parcelamento completo comprovado.");
      group.sort((a, b) => a.candidate.fields.installment.value!.number! - b.candidate.fields.installment.value!.number!);
      if (group.some((input, index) => input.candidate.fields.installment.value?.number !== index + 1))
        throw Error("Confira a sequência completa de parcelas da compra.");
      addPurchase(group);
    } catch (error) {
      for (const input of group) block(input, error instanceof Error ? error.message : "Revise as parcelas.");
    }
  }
  additions.invoices = [...patchedInvoices.values()];

  for (const input of rows) {
    const { fields: f, candidate, id } = input;
    const owed = f.reimbursement;
    if (input.row.status !== "ready" || !owed) continue;
    const owner = candidates.get(f.reimbursementOf ?? candidate.id)!;
    if (owner.row.status !== "ready") {
      block(input, "Selecione também a compra original deste reembolso.");
      continue;
    }
    const bought = purchaseOf.get(owner.candidate.id);
    const operationId = id + ":r1", claimId = id + ":rc", agreementId = id + ":r";
    const period = bought?.period ?? owner.fields.period!;
    const personId = "person:importacao:" + key(owed.personLabel);
    const description = ("Reembolso · " + owner.fields.description!.trim()).slice(0, 500);
    additions.operations.push({ id: operationId, type: "reimbursement", description, amountCents: owed.amountCents,
      operationDate: owner.fields.operationDate, period, cancelled: false });
    additions.claims.push({ id: claimId, operationId, ...(bought ? { purchaseId: bought.id } : {}), personId, personLabel: owed.personLabel });
    additions.agreements.push({ id: agreementId, ...(bought ? { purchaseId: bought.id } : {}), origin: bought ? "purchase" : "standalone",
      creationKey: "importacao:" + id, operationIds: [operationId], events: [],
      terms: { totalCents: owed.amountCents, personId, personLabel: owed.personLabel, description, note: "", mode: "single",
        schedule: [{ id: operationId, amountCents: owed.amountCents, period }] } });
    input.row.targets = [...(f.reimbursementOf ? [] : input.row.targets ?? []), { kind: "operation", id: operationId },
      { kind: "claim", id: claimId }, { kind: "agreement", id: agreementId }];
  }

  for (const input of rows) {
    const { fields: f, id, selected } = input;
    if (input.row.status !== "ready" || (f.nature !== "reversal" && f.nature !== "invoice-payment")) continue;
    try {
      if (!selected.reviewed || f.status !== "settled") throw Error("Confirme a liquidação e seus vínculos.");
      if (f.nature === "invoice-payment") {
        const sourceCard = f.cardId ? catalog.cards.get(f.cardId) : undefined;
        const duePeriod = f.dueDate?.slice(0, 7);
        const fromDueDate = sourceCard?.dueDay && duePeriod && dateInMonth(duePeriod, sourceCard.dueDay) === f.dueDate ?
          duePeriod : undefined;
        const period = f.invoicePeriod ?? fromDueDate;
        const invoiceId = f.invoiceId ?? (f.cardId && period ? byCard.get(invoiceKey(f.cardId, period)) : undefined);
        const invoice = invoiceId && (patchedInvoices.get(invoiceId) ?? existingInvoices.get(invoiceId));
        if (!invoice || (f.cardId && invoice.cardId !== f.cardId) || (f.invoicePeriod && f.invoicePeriod !== invoice.period))
          throw Error("Identifique a fatura correta por cartão e competência ou confirme o vínculo.");
        const card = catalog.cards.get(invoice.cardId)!;
        const due = card.dueDay ? dateInMonth(invoice.period, card.dueDay) : undefined;
        if (f.dueDate && due && f.dueDate !== due)
          throw Error("O vencimento informado diverge da fatura vinculada.");
        if (f.advance && (!due || f.settlementDate! >= due)) throw Error("A antecipação exige data efetiva anterior ao vencimento.");
        additions.invoicePayments.push({ id, invoiceId: invoice.id, accountId: f.accountId!, amountCents: Math.abs(f.amountCents!),
          date: f.settlementDate!, method, note: "", ...(f.advance ? { advance: true } : {}) });
        attach(input, [{ kind: "invoicePayment", id }, { kind: "invoice", id: invoice.id, existing: true }]);
      } else {
        if (!f.reversesId) throw Error("Selecione a liquidação ou o pagamento original para estornar.");
        const invoice = invoicePayments.get(f.reversesId), settlement = settlements.get(f.reversesId);
        const original = invoice ?? settlement;
        if (!original || original.reversesId || original.amountCents !== Math.abs(f.amountCents!) || original.accountId !== f.accountId)
          throw Error("O valor ou a conta não corresponde à movimentação original.");
        if (invoice) {
          additions.invoicePayments.push({ id, invoiceId: invoice.invoiceId, accountId: invoice.accountId, amountCents: invoice.amountCents,
            date: f.settlementDate!, method: invoice.method, note: "", reversesId: invoice.id });
          attach(input, [{ kind: "invoicePayment", id }, { kind: "invoicePayment", id: invoice.id, existing: true }]);
        } else if (settlement) {
          additions.settlements.push({ id, operationId: settlement.operationId, accountId: settlement.accountId, amountCents: settlement.amountCents,
            date: f.settlementDate!, method: settlement.method, note: "", reversesId: settlement.id });
          attach(input, [{ kind: "settlement", id }, { kind: "settlement", id: settlement.id, existing: true }]);
        }
      }
    } catch (error) {
      block(input, error instanceof Error ? error.message : "Revise a liquidação.");
    }
  }
  return additions;
}
