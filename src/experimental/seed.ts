import { empty, validate, V2_KEY, type State } from "../finance/model.ts";
import { emptyLedgerDraft } from "../finance/entry-system/contracts.ts";
import { dateInMonth, monthOffset } from "../finance/entry-system/credit/dates.ts";
import { registerPurchase } from "../finance/entry-system/credit/purchases.ts";
import { generateOccurrences, registerRecurrence } from "../finance/entry-system/credit/recurrences.ts";
import { postOperation, recordInvoicePayment, recordSettlement, recordTransfer } from "../finance/entry-system/commands.ts";
import { registerAgreement } from "../finance/entry-system/reimbursements/commands.ts";
import { invoiceBalance } from "../finance/entry-system/finance.ts";
import { today } from "../finance/entry-system/ui/money.ts";
import { dateOK } from "../finance/entry-system/schema.ts";
import { porquinhoBalance } from "../finance/porquinho/model.ts";
import { applyPorquinho } from "../finance/porquinho/commands.ts";
import { save } from "../finance/storage.ts";
import { ensureExperimentOrigin, experimental, profileStorage, scopedName } from "./profile.ts";

export const seedMarker = "seed-initialized-v1";
const categories = ["Alimentação", "Transporte", "Lazer", "Educação", "Saúde", "Vestuário", "Moradia", "Assinaturas"];
const movementDate = (date: string, today: string) => date < today ? date : today;

export function buildSeed(date: string): State {
  if (!dateOK(date)) throw Error("Data da base experimental inválida.");
  const period = date.slice(0, 7);
  const monthsFromStart = (Number(period.slice(0, 4)) - 2000) * 12 + Number(period.slice(5)) - 1;
  const monthsToEnd = (2099 - Number(period.slice(0, 4))) * 12 + 12 - Number(period.slice(5));
  const first = monthOffset(period, -Math.min(5, monthsFromStart));
  const last = monthOffset(period, Math.min(3, monthsToEnd));
  let ledger = emptyLedgerDraft();
  ledger.accounts = [
    { id: "seed-bank", name: "Conta corrente fictícia", type: "bank", archived: false },
    { id: "seed-cash", name: "Carteira fictícia", type: "cash", archived: false },
    { id: "seed-savings", name: "Poupança fictícia", type: "savings", archived: false },
    { id: "seed-credit-a", name: "Conta do cartão Horizonte", type: "credit_card", archived: false },
    { id: "seed-credit-b", name: "Conta do cartão Estação", type: "credit_card", archived: false },
  ];
  ledger.cards = [
    { id: "seed-card-a", accountId: "seed-credit-a", name: "Horizonte", closingDay: 22, dueDay: 5, limitCents: 550000, onClosingDay: "next" },
    { id: "seed-card-b", accountId: "seed-credit-b", name: "Estação", closingDay: 14, dueDay: 27, limitCents: 320000, onClosingDay: "current" },
  ];
  ledger.categories = categories.map((name, i) => ({ id: `seed-category-${i}`, name, types: ["expense", "card"], archived: false }));
  for (const recurrence of [
    { id: "seed-salary", description: "Salário mensal fictício", operationType: "income" as const, amountCents: 350000, salary: true, startsOn: first + "-01" },
    { id: "seed-stream", description: "Assinatura de vídeo", operationType: "expense" as const, amountCents: 4590, categoryId: "seed-category-7", startsOn: first + "-08" },
    { id: "seed-rent", description: "Aluguel do apartamento", operationType: "expense" as const, amountCents: 98000, categoryId: "seed-category-6", startsOn: first + "-05" },
  ]) {
    ledger = registerRecurrence(ledger, { ...recurrence, status: "active", initialStatus: "active", frequency: "monthly",
      accountId: "seed-bank", occurrences: [], events: [] });
    ledger = generateOccurrences(ledger, recurrence.id, first + "-01", dateInMonth(last, 31));
  }
  for (const rule of ledger.recurrences) for (const row of rule.occurrences) {
    if (row.scheduledOn <= date) ledger = recordSettlement(ledger, { id: `paid-${row.operationId}`, operationId: row.operationId,
      amountCents: rule.amountCents, accountId: "seed-bank", date: row.scheduledOn, method: "Pix", note: "Registro fictício" });
  }

  const descriptions = ["Feira e mercado", "Transporte urbano", "Cinema e livros", "Curso de idiomas",
    "Farmácia", "Roupas de inverno", "Conta de energia"];
  for (let m = first, index = 0; ; m = monthOffset(m, 1), index++) {
    for (const [i, description] of descriptions.entries()) {
      const day = dateInMonth(m, 4 + i * 3);
      const id = `seed-out-${m}-${i}`;
      const amountCents = 3400 + 1230 * i + index * 187;
      ledger = postOperation(ledger, { id, type: "expense", description, amountCents, period: m,
        operationDate: day, dueDate: day, categoryId: `seed-category-${i}`, accountId: "seed-bank", cancelled: false, confirmed: day <= date });
      if (day <= date && (i + index) % 5 !== 0)
        ledger = recordSettlement(ledger, { id: `paid-${id}`, operationId: id, amountCents, date: day, accountId: "seed-bank", method: "Pix", note: "" });
    }
    if (m <= period) {
      const day = movementDate(m + "-07", date), id = `seed-extra-${m}`, amountCents = index % 2 ? 18000 : 32500;
      ledger = postOperation(ledger, { id, type: "income", description: index % 2 ? "Renda extra fictícia" : "Bonificação fictícia",
        amountCents, operationDate: day, accountId: "seed-bank", period: m, confirmed: true, cancelled: false });
      ledger = recordSettlement(ledger, { id: `paid-${id}`, operationId: id, amountCents, date: day, accountId: "seed-bank", method: "Pix", note: "" });
      for (const [cardId, description, valueCents, count] of [
        ["seed-card-a", "Mercado no cartão", 16400 + 715 * index, 1],
        ["seed-card-b", index % 2 ? "Acessórios de informática" : "Itens para a casa", 25652 + 1300 * index, index % 2 ? 3 : 1],
      ] as const) {
        // Guard the final supported year where a multi-month purchase cannot be represented.
        if (m > "2099-08") continue;
        ledger = registerPurchase(ledger, { id: `seed-buy-${cardId}-${m}`, cardId, description,
          operationDate: day, quote: { mode: "total", valueCents, count }, confirmed: true });
      }
      ledger = recordTransfer(ledger, { id: `seed-transfer-${m}`, fromAccountId: "seed-bank", toAccountId: "seed-cash",
        amountCents: 10000, date: day, note: "Dinheiro para a semana", confirmed: true });
    }
    if (m === last) break;
  }
  for (const invoice of ledger.invoices) {
    const card = ledger.cards.find(c => c.id === invoice.cardId)!;
    const due = dateInMonth(invoice.period, card.dueDay!);
    if (due <= date && invoice.period < period)
      ledger = recordInvoicePayment(ledger, { id: `paid-${invoice.id}`, invoiceId: invoice.id, amountCents: invoiceBalance(ledger, invoice.id).total,
        accountId: "seed-bank", date: due, method: "Pix", note: "" });
  }
  for (const [index, amountCents, paid, description] of [
    [1, 20000, 0, "Reembolso de ingresso"], [2, 30000, 12000, "Curso compartilhado"], [3, 16000, 16000, "Reembolso de transporte"],
  ] as const) {
    const id = `seed-refund-${index}`;
    const m = index === 1 ? period : first;
    const expectedDate = dateInMonth(m, 7 + index);
    ledger = registerAgreement(ledger, { id, terms: { totalCents: amountCents, personId: `seed-person-${index}`,
      personLabel: `Pessoa fictícia ${index}`, description, note: "", mode: "single",
      schedule: [{ id: `seed-refund-row-${index}`, amountCents, period: m, expectedDate, accountId: "seed-bank" }] } });
    if (paid) ledger = recordSettlement(ledger, { id: `paid-${id}`, operationId: ledger.agreements!.at(-1)!.operationIds[0],
      amountCents: paid, date: movementDate(expectedDate, date), accountId: "seed-bank", method: "Pix", note: "" });
  }

  let state: State = { ...empty(), entryLedger: ledger, planning: { version: 1, goals: [
    { id: "seed-travel", name: "Viagem de férias", category: "Viagem", target: 260000, monthly: 20000, deadline: last + "-24",
      note: "", status: "active", movements: [], months: {} },
    { id: "seed-computer", name: "Computador de estudos", category: "Educação", target: 210000, monthly: 12000, deadline: last + "-28",
      note: "", status: "active", movements: [{ id: "seed-goal-deposit", delta: 12000, date: first + "-01", period: first, note: "Aporte fictício" }], months: {} },
    { id: "seed-bike", name: "Bicicleta urbana", category: "Transporte", target: 90000, monthly: 9000, deadline: "",
      note: "", status: "paused", movements: [], months: {} },
  ] } };
  state.transactions = [{
    id: "seed-manual-note", description: "Estacionamento avulso", amountCents: 1800, period,
    legacyKind: "out", accountId: "legacy-cash", category: "Transporte", owner: "self",
    status: "planned", confirmed: true, note: "Registro avulso fictício para revisão da listagem",
  }];
  state.settings = { ...state.settings, reserve: 90000, salary: 350000, cushion: 50000 };
  for (const [id, name, openingCents, initialCdiPercent] of [
    ["seed-pig-a", "Viagem e lazer", 160000, 105],
    ["seed-pig-b", "Tecnologia", 80000, 100],
    ["seed-pig-c", "Emergências", 145000, null],
  ] as const) {
    const post = (movement: Parameters<typeof applyPorquinho>[1]) => { state = applyPorquinho(state, movement); };
    post({ type: "create", item: { id, name, institution: "Instituição fictícia", openingCents, initialCdiPercent, referenceDate: first + "-01" } });
    post({ type: "plan", id, plan: { from: first, day: 5, enabled: true,
      mode: id === "seed-pig-a" ? "declared" : "fixed", value: id === "seed-pig-a" ? 2000 : 22000 }, reconcileDays: 20 });
    for (let m = first; ; m = monthOffset(m, 1)) {
      const day = movementDate(m + "-03", date);
      post({ type: "post", id, movement: { id: `${id}-deposit-${m}`, kind: "deposit",
        date: day, amountCents: m === period ? 10000 : 18000, accountId: "seed-bank" } });
      if (initialCdiPercent !== null) {
        const gross = `${id}-yield-${m}`;
        post({ type: "post", id, movement: { id: gross, kind: "yield-gross", date: day, amountCents: 1450 } });
        post({ type: "post", id, movement: { id: `${id}-tax-${m}`, kind: "tax", date: day, amountCents: 240, appliesToId: gross } });
      }
      if (m === period) break;
    }
    post({ type: "post", id, movement: { id: `${id}-withdrawal`, kind: "withdrawal", date, amountCents: 32000, accountId: "seed-bank" } });
    if (id === "seed-pig-b") post({ type: "post", id, movement: { id: `${id}-fee`, kind: "fee", date, amountCents: 390 } });
    if (id !== "seed-pig-c") post({ type: "allocate", id, goalId: id === "seed-pig-a" ? "seed-travel" : "seed-computer", amountCents: Math.min(145000, porquinhoBalance(state.porquinhos!.items.at(-1)!)) });
  }
  validate(state);
  return state;
}

export async function initializeExperiment() {
  if (!experimental) return;
  ensureExperimentOrigin();
  if (!navigator.locks) throw Error("A inicialização experimental exige Web Locks.");
  await navigator.locks.request(scopedName("finly-receipts-write"), () => {
    if (profileStorage.getItem(seedMarker) !== null) return;
    if (profileStorage.getItem(V2_KEY) === null) save(buildSeed(today()), null);
    profileStorage.setItem(seedMarker, "1");
    initializeSeedNotifications();
  });
}

export function initializeSeedNotifications() {
  if (profileStorage.getItem("finly-notifications-v1") === null)
    profileStorage.setItem("finly-notifications-v1", JSON.stringify({ onboarded: true, started: today() }));
}
