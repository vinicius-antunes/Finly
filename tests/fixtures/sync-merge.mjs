// Base e ações sintéticas para testar a junção entre dois aparelhos. Cada ação usa os comandos reais do Finly.
import { validate } from "../../src/finance/model.ts";
import { configureCard } from "../../src/finance/entry-system/credit/dates.ts";
import { registerPurchase, previewInstallments, applyInstallments, cancelPurchase } from "../../src/finance/entry-system/credit/purchases.ts";
import { registerRecurrence, generateOccurrences, changeRecurrence } from "../../src/finance/entry-system/credit/recurrences.ts";
import { registerAgreement } from "../../src/finance/entry-system/reimbursements/commands.ts";
import { configureCategory, deleteCategory } from "../../src/finance/entry-system/catalog.ts";
import * as commands from "../../src/finance/entry-system/commands.ts";
import { applyPorquinho } from "../../src/finance/porquinho/commands.ts";
import { applyInvestment } from "../../src/finance/investments/commands.ts";
import { confirmPlannedPurchase, previewPlannedPurchase } from "../../src/finance/planning/entry-purchase.ts";
import { registerCashPurchase } from "../../src/finance/entry-system/cash-purchase.ts";
import { invoiceBalance } from "../../src/finance/entry-system/finance.ts";
import { syntheticLedgerState } from "./entry-ledger.mjs";

const day = "2026-12-10";
export const ledger = change => state => ({ ...state, revision: state.revision + 1, entryLedger: change(state.entryLedger) });
export const run = (state, ...actions) => {
  const next = actions.reduce((current, action) => action(current), structuredClone(state));
  validate(next);
  return next;
};
export const goal = (id, change) => state => ({ ...state, revision: state.revision + 1,
  planning: { version: 1, goals: state.planning.goals.map(row => row.id === id ? change(row) : row) } });

export const act = {
  expense: (id, amountCents = 1000, extra = {}) => ledger(l => commands.postOperation(l, { id, type: "expense", description: "Despesa " + id,
    amountCents, operationDate: day, period: "2026-12", accountId: "cash-a", cancelled: false, ...extra })),
  settle: (id, operationId, amountCents, extra = {}) => ledger(l => commands.recordSettlement(l, { id, operationId, amountCents,
    date: day, accountId: "cash-a", method: "Pix", note: "", ...extra })),
  payInvoice: (id, invoiceId, amountCents, extra = {}) => ledger(l => commands.recordInvoicePayment(l, { id, invoiceId, amountCents,
    date: day, accountId: "cash-a", method: "Pix", note: "", ...extra })),
  purchase: (id, valueCents = 3000, count = 3, firstPeriod = "2026-12", extra = {}) => ledger(l => registerPurchase(l, { id, description: "Compra " + id,
    cardId: "card-b", operationDate: day, confirmed: true, firstPeriod, acknowledgePaidInvoices: true, acknowledgementDate: day,
    quote: { mode: "total", valueCents, count }, ...extra })),
  cash: (id, amountCents = 700) => ledger(l => registerCashPurchase(l, { id, description: "À vista " + id, operationDate: day, confirmed: true,
    cash: { amountCents, accountId: "cash-a", method: "Pix", period: "2026-12" } })),
  reprice: (id, operationId, amountCents) => ledger(l => applyInstallments(l, previewInstallments(l, operationId, "one", { amountCents }),
    { confirmed: true, acknowledgePaidInvoices: true, acknowledgeReimbursements: true, date: day, reason: "Correção sintética", id })),
  cancelPurchase: (id, purchaseId) => ledger(l => cancelPurchase(l, purchaseId, { confirmed: true, date: day, reason: "Cancelada", id })),
  transfer: (id, amountCents = 100) => ledger(l => commands.recordTransfer(l, { id, fromAccountId: "cash-a", toAccountId: "cash-b",
    amountCents, date: day, note: "", confirmed: true })),
  edit: (id, patch) => ledger(l => ({ ...l, operations: l.operations.map(row => row.id === id ? { ...row, ...patch } : row) })),
  remove: id => ledger(l => commands.deleteOperation(l, id)),
  category: (id, name, types = ["expense"]) => ledger(l => configureCategory(l, { id, name, types, archived: false })),
  removeCategory: id => ledger(l => deleteCategory(l, id)),
  occurrences: to => ledger(l => generateOccurrences(l, "rec", "2026-12-01", to)),
  recurrence: event => ledger(l => changeRecurrence(l, "rec", event, true)),
  agreement: (id, purchaseId, totalCents = 500) => ledger(l => registerAgreement(l, { id, purchaseId, terms: { totalCents, personId: "p-" + id,
    personLabel: "Pessoa sintética", description: "Reembolso " + id, note: "", mode: "single",
    schedule: [{ id: "row-" + id, amountCents: totalCents, period: "2026-12", accountId: "cash-a" }] } })),
  save: (id, delta, date = day, extra = {}) => goal("goal", row => ({ ...row, movements: [...row.movements,
    { id, delta, date, period: date.slice(0, 7), note: "", ...extra }] })),
  month: (id, period, delta = 100) => goal("goal", row => ({ ...row, movements: [...row.movements,
    { id, delta, date: day, period, note: "" }], months: { ...row.months, [period]: { status: "confirmed", movementId: id } } })),
  buyGoal: id => state => {
    const input = { goalId: "goal", useCents: 2000, date: day, period: "2026-12", purchase: { id, description: "Compra da meta",
      operationDate: day, confirmed: true, cash: { amountCents: 5000, accountId: "cash-a", method: "Pix", period: "2026-12" } } };
    return confirmPlannedPurchase(state, previewPlannedPurchase(state, input), true);
  },
  porquinho: (id, kind, amountCents, date = day) => state => applyPorquinho(state, { type: "post", id: "pig",
    movement: { id, kind, amountCents, date, accountId: "cash-a" } }),
  invest: (id, kind, amountCents, date = day) => state => applyInvestment(state, { type: "post", id: "cdb",
    movement: { id, kind, amountCents, date, accountId: "cash-a" } }),
  statement: (id, balanceCents) => state => applyInvestment(state, { type: "statement", id: "cdb", statement: { id, date: day, balanceCents } }),
  setting: (key, value) => state => ({ ...state, revision: state.revision + 1, settings: { ...state.settings, [key]: value } }),
  read: (key, value = true) => state => ({ ...state, revision: state.revision + 1, notificationReads: { ...state.notificationReads, [key]: value } }),
  receipt: (id, kind, target) => state => ({ ...state, revision: state.revision + 1, receipts: [...state.receipts ?? [],
    { id, target: { kind, id: target }, name: id + ".pdf", mime: "application/pdf", size: 100, sha256: "a".repeat(64) }] }),
};

export function syncBase() {
  let state = syntheticLedgerState();
  state = ledger(l => configureCard({ ...l, cards: [], operations: l.operations.filter(row => row.type !== "card"), invoices: [], invoicePayments: [] },
    { id: "card-b", accountId: "card-account", name: "Cartão sintético", closingDay: 25, dueDay: 5, onClosingDay: "next", archived: false }))(state);
  state.planning = { version: 1, goals: [{ id: "goal", name: "Meta sintética", category: "Casa", target: 100000, monthly: 100, deadline: "",
    note: "", status: "active", months: {}, movements: [{ id: "goal-start", delta: 5000, date: "2026-12-01", period: "2026-12", note: "" }] }] };
  state = applyPorquinho(state, { type: "create", item: { id: "pig", name: "Reserva", institution: "Banco sintético", openingCents: 10000,
    referenceDate: "2026-12-01", initialCdiPercent: 100 } });
  state = applyInvestment(state, { type: "create", item: { id: "cdb", name: "CDB sintético", institution: "Banco sintético", product: "cdb",
    index: { kind: "cdi", percent: 100 }, startDate: "2026-12-01", liquidity: "diaria", tax: "ir-regressivo" } });
  return run(state,
    act.category("cat", "Mercado"), act.category("cat-free", "Sem uso"),
    act.expense("exp", 10000, { categoryId: "cat" }), act.expense("exp-paid", 5000), act.settle("exp-paid-1", "exp-paid", 2000),
    act.purchase("buy", 9000, 3), act.purchase("buy-2", 6000, 2, "2027-01"), act.agreement("owed", "buy-2"),
    act.invest("inv-start", "deposit", 20000, "2026-12-02"),
    ledger(l => registerRecurrence(l, { id: "rec", description: "Assinatura sintética", operationType: "expense", accountId: "cash-a",
      frequency: "monthly", startsOn: "2026-12-05", amountCents: 2500, initialStatus: "active", status: "active", occurrences: [], events: [] })),
    act.occurrences("2027-01-31"));
}
export const december = "invoice:card-b:2026-12";
export const remaining = (state, id = december) => invoiceBalance(state.entryLedger, id).remaining;
