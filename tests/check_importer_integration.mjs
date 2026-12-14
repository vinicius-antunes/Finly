import assert from "node:assert/strict";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { confirmImport, confirmWithAtomicStore, prepareImport, suggestTransferPairs } from "../src/finance/importer/integration/index.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { simulateReversal } from "../src/finance/importer/integration/reversal.ts";
import { applyTemplate, createTemplate, learnedDefaults, rememberReview, updatePreferences, validSuggestions } from "../src/finance/importer/preferences/local.ts";
import { empty, metrics, validate } from "../src/finance/model.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";
import { accountVariation, invoiceBalance } from "../src/finance/entry-system/finance.ts";
import { financialEvents } from "../src/finance/calendar/events.ts";
import { defaults, generateNotices } from "../src/finance/notifications/rules.ts";
import { entryViews } from "../src/finance/entry-system/ui/views.ts";
import { prepareBackup } from "../src/finance/backup.ts";
import { exportZip, importZip } from "../src/finance/receipts/zip.ts";
import { encryptBackup, decryptBackup } from "../src/finance/backup-advanced/encryption.ts";
import { bankOfx, financialImportFiles } from "./fixtures/importer.mjs";
import { verifyStorageSpace } from "../src/finance/importer/integration/capacity.ts";
import { AUTHORITY_STATE_LIMIT, BACKUP_LIMIT, STATE_LIMIT } from "../src/finance/state-limits.ts";
import { LEDGER_COLLECTION_LIMIT } from "../src/finance/entry-system/schema.ts";
import { limits } from "../src/finance/importer/limits.ts";

const at = "2026-12-25T12:00:00.000Z";
const state = empty();
state.settings.salary = 0;
const ledger = state.entryLedger = emptyLedgerDraft();
ledger.accounts.push({ id: "a", name: "Conta Sintética A", type: "bank", archived: false },
  { id: "b", name: "Conta Sintética B", type: "savings", archived: false },
  { id: "account-card", name: "Cartão sintético", type: "credit_card", archived: false });
ledger.cards.push({ id: "card", accountId: "account-card", name: "Cartão sintético", closingDay: 25, dueDay: 5, onClosingDay: "next" });
ledger.categories.push({ id: "custom", name: "Categoria fictícia", archived: false, types: ["expense"] });
const catalog = { accounts: ledger.accounts.map(a => ({ ...a, aliases: a.id === "a" ? ["000123"] : a.id === "b" ? ["000124"] : [] })),
  cards: ledger.cards, categories: ledger.categories };
let fileIndex = 0, sessionIndex = 0;
const utf8 = new TextEncoder();
async function load(name, content) {
  const bytes = typeof content === "string" ? utf8.encode(content) : content;
  const { result } = await readContent({ name, index: ++fileIndex, size: bytes.length }, bytes);
  assert.equal(result.status, "read", JSON.stringify(result));
  assert.match(result.file.sha256, /^[a-f\d]{64}$/);
  return result;
}
async function csv(rows) {
  return interpret([await load("sintetico.csv", [
    "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Data de pagamento;Cartão;Mês da fatura;Parcela;Total de parcelas;Conta destino;Categoria;Vencimento",
    ...rows.map(row => row.join(";")),
  ].join("\n"))], { catalog });
}
const select = (interpretation, edits = () => ({})) => interpretation.candidates.map((candidate, i) =>
  ({ candidateId: candidate.id, reviewed: true, ...edits(candidate, i) }));
const request = (interpretation, selection = select(interpretation)) => ({ interpretation, selection, at });
const simulate = (base, interpretation, selection) => simulateImport(base, request(interpretation, selection),
  { at, id: "00000000-0000-4000-8000-" + String(++sessionIndex).padStart(12, "0") });
function next(result) {
  assert.ok(result.next, JSON.stringify({ issues: result.preview.issues, rows: result.preview.rows.slice(0, 6) }));
  return result.next;
}

const annualRows = [];
for (let i = 1; i <= 12; i++) {
  const date = "2025-" + String(i).padStart(2, "0") + "-03";
  annualRows.push([date, "Receita sintética", String(i + 100), "Receita", catalog.accounts[0].name, "BRL", "Recebido", date],
    [date, "Despesa sintética", String(-(i + 10)), "Despesa", catalog.accounts[0].name, "BRL", "Pendente", "", "", "", "", "", "", "Categoria fictícia", date]);
}
annualRows.push(["2024-07-03", "Histórico anterior", "-31", "Despesa", catalog.accounts[1].name, "BRL", "Pago", "2024-07-05"]);
const annual = await csv(annualRows);
const selection = select(annual);
assert.equal(selection.length, 25);
const original = JSON.stringify(state);
const some = await simulate(state, annual, selection.slice(0, 1));
const onlyOne = next(some);
assert.equal(JSON.stringify(state), original);
assert.equal(onlyOne.revision, 1);
assert.equal(onlyOne.importHistory.batches[0].rows.filter(row => !!row.targets).length, 1);
assert.equal(onlyOne.importHistory.batches[0].rows.filter(row => !row.targets).length, 24);
const blockedRepeat = await simulate(onlyOne, annual, selection);
assert.equal(blockedRepeat.preview.rows[0].duplicate.status, "proven");
assert.equal(blockedRepeat.preview.rows[1].duplicate.status, "new");
assert.equal(blockedRepeat.next, undefined);
const all = await simulate(onlyOne, annual, selection.slice(1));
const posted = next(all);
assert.equal(posted.entryLedger.operations.length, 25);
assert.equal(posted.entryLedger.settlements.length, 13);
assert.equal(posted.entryLedger.operations[1].categoryId, "custom");
for (let i = 1; i <= 12; i++) {
  const period = "2025-" + String(i).padStart(2, "0");
  assert.equal(metrics(posted, period).income, (i + 100) * 100);
  assert.equal(metrics(posted, period).cash, (i + 10) * 100);
  assert.equal(accountVariation(posted.entryLedger, "a", period), (i + 100) * 100);
}
assert.equal(accountVariation(posted.entryLedger, "b", "2024-07"), -3100);
assert.equal(all.preview.impact.years.find(item => item.year === "2025").income, "117700");
assert.equal(all.preview.impact.years.find(item => item.year === "2025").expenses, "19800");
assert.equal(entryViews(posted).length, 25);
const event = financialEvents(posted, "2025-01-01").find(item => item.title === "Despesa sintética" && item.date === "2025-01-03");
assert.equal(event.status, "expected");
assert.ok(generateNotices(posted, "2025-01-01", defaults, "2025-01-01").some(notice => notice.type === "expense"));
assert.equal(posted.planning, undefined);
assert.ok((await simulate(posted, annual)).preview.rows.every(row => row.duplicate.status === "proven"));
const changed = structuredClone(posted);
changed.entryLedger.operations[0].description = "Receita editada sintética";
assert.equal((await simulate(changed, annual, selection.slice(0, 1))).preview.rows[0].duplicate.status, "proven");

const fakes = [
  ["2024-11-10", "Compra sintética", "-50,00", "Despesa", catalog.accounts[0].name, "BRL", "Pendente"],
  ["2024-11-10", "Compra sintética", "-50,00", "Despesa", catalog.accounts[0].name, "BRL", "Pendente"],
];
const equal = await csv(fakes);
assert.equal((await simulate(state, equal)).preview.rows[1].duplicate.status, "possible");
const legitimate = next(await simulate(state, equal, select(equal, (_candidate, i) => ({ allowSimilar: i === 1 }))));
assert.equal(legitimate.entryLedger.operations.length, 2);
const expanded = await csv([...fakes, ["2025-12-01", "Linha adicionada", "-1", "Despesa", catalog.accounts[0].name, "BRL", "Pendente"]]);
assert.equal((await simulate(legitimate, expanded)).preview.rows[0].duplicate.status, "possible");
const sameContent = await csv(fakes);
const files = { ...equal, files: [...equal.files, ...sameContent.files], candidates: [...equal.candidates, ...sameContent.candidates] };
const checkFiles = (await simulate(state, files)).preview.rows;
assert.equal(checkFiles[2].duplicate.status, "proven");

const statement = new TextDecoder("windows-1252").decode(bankOfx);
const firstBank = await load("banco.ofx", bankOfx);
const differentAccount = await load("conta-b.ofx", Uint8Array.from(statement.replace("000123", "000124"), c => c.charCodeAt(0)));
const differentAmount = await load("conflito.ofx", Uint8Array.from(statement.replace("-10.50", "-11.50"), c => c.charCodeAt(0)));
const bank = interpret([firstBank, differentAccount], { catalog });
const bankSelection = select(bank, () => ({ fields: { status: "settled", settlementDate: "2024-01-04" } }));
const bankPosted = next(await simulate(state, bank, bankSelection));
assert.equal(bankPosted.entryLedger.operations.length, 2);
assert.deepEqual(bankPosted.entryLedger.operations.map(row => row.accountId), ["a", "b"]);
assert.deepEqual(bankPosted.entryLedger.operations.map(row => row.amountCents), [1050, 1050]);
const conflict = interpret([differentAmount], { catalog });
assert.equal((await simulate(bankPosted, conflict)).preview.rows[0].duplicate.status, "conflict");

const mixedFiles = [];
for (const [name, bytes] of financialImportFiles(catalog.accounts[0].name)) mixedFiles.push(await load(name, bytes));
const combined = interpret(mixedFiles, { catalog });
assert.equal(combined.candidates.length, 5);
const mixed = await simulate(state, combined, select(combined, row => row.source.file.name.endsWith(".ofx")
  ? { fields: { status: "settled", settlementDate: "2024-01-04" } } : {}));
const mixedState = next(mixed);
assert.deepEqual(mixedState.entryLedger.operations.map(row => [row.period, row.amountCents]).sort(),
  [["2024-01", 1050], ["2025-01", 1234], ["2025-02", 2345], ["2026-03", 3456], ["2026-11", 4567]]);
assert.deepEqual(mixed.preview.impact.years.map(row => [row.year, row.expenses, row.cash]),
  [["2024", "1050", "-1050"], ["2025", "3579", "0"], ["2026", "8023", "0"]]);
assert.equal(mixedState.importHistory.batches[0].proof.files, 4);

const cashTransfer = await csv([
  ["2025-03-01", "Transferência sintética", "-50,00", "Transferência", catalog.accounts[0].name, "BRL", "Pago", "2025-03-02"],
  ["2025-03-01", "Transferência sintética", "50,00", "Transferência", catalog.accounts[1].name, "BRL", "Pago", "2025-03-02"],
  ["2025-03-01", "Outra transferência", "50,00", "Transferência", catalog.accounts[1].name, "BRL", "Pago", "2025-03-02"],
]);
assert.equal(suggestTransferPairs(cashTransfer.candidates)[0].ambiguous, true);
assert.deepEqual(suggestTransferPairs(cashTransfer.candidates)[0].corroborated,
  [{ outgoingId: cashTransfer.candidates[0].id, incomingId: cashTransfer.candidates[1].id }]);
assert.equal((await simulate(state, cashTransfer)).next, undefined);
const [out, incoming] = cashTransfer.candidates;
const merged = next(await simulate(state, cashTransfer, [
  { candidateId: out.id, reviewed: true, pairedCandidateId: incoming.id }, { candidateId: incoming.id, reviewed: true },
]));
assert.equal(merged.entryLedger.operations.length, 0);
assert.equal(merged.entryLedger.transfers.length, 1);
assert.equal(accountVariation(merged.entryLedger, "a"), -5000);
assert.equal(accountVariation(merged.entryLedger, "b"), 5000);
assert.equal(metrics(merged, "2025-03").income, 0);
assert.equal(metrics(merged, "2025-03").cash, 0);
assert.equal(merged.entryLedger.transfers[0].date, "2025-03-02");
assert.deepEqual(merged.importHistory.batches[0].rows[0].dates, { operationDate: "2025-03-01", period: "2025-03" });

const cardRows = await csv([
  ["2026-05-10", "Cartão sintético parcela 1/2", "100,01", "Compra no cartão", "", "BRL", "", "", "Cartão sintético", "2026-06"],
  ["2026-05-10", "Cartão sintético parcela 2/2", "100,00", "Compra no cartão", "", "BRL", "", "", "Cartão sintético", "2026-07"],
]);
const cardSelection = select(cardRows, () => ({ fields: { cardConfirmed: true, purchase: { key: "compra-documentada", originalCents: 20001 } } }));
assert.equal((await simulate(state, cardRows, cardSelection.slice(0, 1))).next, undefined);
const cardPosted = next(await simulate(state, cardRows, cardSelection));
assert.equal(cardPosted.entryLedger.purchases[0].contractedCents, 20001);
assert.deepEqual(cardPosted.entryLedger.operations.map(op => [op.installmentNumber, op.amountCents, op.period]),
  [[1, 10001, "2026-06"], [2, 10000, "2026-07"]]);
const invoice = cardPosted.entryLedger.invoices[0];
const paymentFile = await csv([["2026-05-30", "Pagamento da fatura", "-40,00", "", catalog.accounts[0].name, "BRL", "Pago", "2026-05-30", "Cartão sintético", "2026-06"]]);
const payment = next(await simulate(cardPosted, paymentFile, select(paymentFile, () => ({ fields: { invoiceId: invoice.id, advance: true } }))));
assert.equal(payment.entryLedger.operations.length, 2);
assert.equal(invoiceBalance(payment.entryLedger, invoice.id).remaining, 6001);
assert.equal(accountVariation(payment.entryLedger, "a"), -4000);
assert.equal(metrics(payment, "2026-05").cash, 0);
const paidInvoice = await csv([["2026-05-11", "Outra compra no cartão", "2,00", "Compra no cartão", "", "BRL", "", "", "Cartão sintético", "2026-06"]]);
assert.match((await simulate(payment, paidInvoice, select(paidInvoice, () => ({ fields: { cardConfirmed: true } })))).preview.rows[0].issues.join(" "), /pagamentos vinculados/);
const undoPayment = await csv([["2026-06-02", "Estorno de pagamento", "40,00", "Estorno", catalog.accounts[0].name, "BRL", "Recebido", "2026-06-02"]]);
const undone = next(await simulate(payment, undoPayment, select(undoPayment,
  () => ({ fields: { reversesId: payment.entryLedger.invoicePayments[0].id } }))));
assert.equal(invoiceBalance(undone.entryLedger, invoice.id).remaining, 10001);
assert.equal(accountVariation(undone.entryLedger, "a"), 0);

const refund = await csv([
  ["2026-09-04", "Reembolso sintético", "50,00", "Reembolso", catalog.accounts[0].name, "BRL", "Pendente"],
  ["2026-09-07", "Reembolso efetuado", "30,00", "Reembolso", catalog.accounts[0].name, "BRL", "Recebido", "2026-09-08"],
]);
const refunds = next(await simulate(state, refund));
assert.equal(metrics(refunds, "2026-09").pending, 5000);
assert.equal(metrics(refunds, "2026-09").received, 3000);
const recording = await csv([["2026-09-10", "Recebimento parcial", "20,00", "Reembolso", catalog.accounts[0].name,
  "BRL", "Recebido", "2026-09-10"]]);
const linked = next(await simulate(refunds, recording, select(recording, () => ({ fields: {
  reimbursementOperationId: refunds.entryLedger.operations[0].id,
} }))));
assert.equal(linked.entryLedger.operations.length, 2);
assert.equal(metrics(linked, "2026-09").pending, 3000);
assert.equal(metrics(linked, "2026-09").received, 5000);
assert.equal((await simulate(payment, paymentFile, select(paymentFile, () => ({ allowSimilar: true, fields: {
  invoiceId: invoice.id, amountCents: -6002,
} })))).next, undefined);
const invalid = await csv([
  ["2025-01-01", "Moeda incompatível", "11,50", "Despesa", catalog.accounts[0].name, "USD", "Pendente"],
  ["2025-02", "Dia ausente", "10,00", "Despesa", catalog.accounts[0].name, "BRL", "Pendente"],
  ["2025-03-01", "Montante fora do limite", "90071992547409,92", "Despesa", catalog.accounts[0].name, "BRL", "Pendente"],
]);
assert.ok((await simulate(state, invalid)).preview.rows.every(row => row.status === "blocked"));
assert.equal((await simulate(state, invalid, select(invalid, () => ({ fields: { currency: "BRL" } })).slice(0, 1))).next, undefined);
await assert.rejects(simulate({ ...state, experimentalProfile: "finly-lab-v1" }, annual), /outro perfil/);
const oversized = structuredClone(state);
oversized.transactions.push({ id: "old", description: "Legado sintético", amountCents: 0, period: "2025-01", legacyKind: "out",
  accountId: "a", category: "", owner: "", status: "", confirmed: false, note: "x".repeat(4 * 1024 * 1024) });
const capacity = await simulate(oversized, annual, selection.slice(0, 1));
assert.match(capacity.preview.issues[0], /4 MiB/);
assert.ok(capacity.preview.capacity.jsonBytes > capacity.preview.capacity.jsonLimit);
const atLimit = structuredClone(state);
atLimit.entryLedger.operations = Array.from({ length: LEDGER_COLLECTION_LIMIT }, (_, i) => ({
  id: "s" + i, type: "expense", description: "Limite", amountCents: 1, period: "2025-01", accountId: "a", cancelled: false,
}));
assert.match((await simulate(atLimit, annual, selection.slice(0, 1))).preview.issues[0], /Coleção inválida/);

assert.deepEqual(await prepareBackup(JSON.stringify(state)), state);
assert.deepEqual(await prepareBackup(JSON.stringify(undone)), undone);
const zip = await exportZip(undone);
assert.deepEqual((await importZip(new Blob([zip]))).state, undone);
// 4.1G.4B: the state JSON inside the ZIP is deflated; receipts stay stored.
assert.ok(zip.byteLength < new TextEncoder().encode(JSON.stringify(undone)).byteLength / 2);

// 4.1G.4B: limits by profile, browser space and spreadsheet cells.
assert.equal(BACKUP_LIMIT, 4 * 1024 * 1024);
assert.equal(AUTHORITY_STATE_LIMIT, 32 * 1024 * 1024);
assert.equal(STATE_LIMIT, BACKUP_LIMIT, "Sem IndexedDB autorizado, o estado continua limitado a 4 MiB.");
assert.equal(LEDGER_COLLECTION_LIMIT, 100_000);
assert.equal(limits.cells, 400_000);
assert.ok(limits.batchCells >= limits.cells);
assert.ok(40_000 * 8 <= limits.cells, "Uma planilha de 40 mil linhas e 8 colunas cabe no limite.");
await assert.rejects(() => prepareBackup(" ".repeat(BACKUP_LIMIT + 1)), /limite de 4 MB/);
await assert.rejects(() => verifyStorageSpace(10, async () => ({ quota: 100, usage: 90 })), /Espaço insuficiente/);
await verifyStorageSpace(10, async () => ({ quota: 100, usage: 80 }));
await verifyStorageSpace(10, async () => { throw Error("indisponível"); });
await verifyStorageSpace(10, async () => ({}));
await verifyStorageSpace(10_000_000);
const encrypted = await encryptBackup(zip, "senha-sintetica-4.1c");
assert.deepEqual((await importZip(await decryptBackup(new Blob([encrypted]), "senha-sintetica-4.1c"))).state, undone);
assert.ok(!JSON.stringify(undone.importHistory).includes("Pagamento da fatura"));

const reverseAt = "2026-12-26T12:00:00.000Z";
const reverse = (base, index = 0) => simulateReversal(base, base.importHistory.batches[index].id, reverseAt);
const reversed = await reverse(posted);
assert.equal(reversed.count, 2);
assert.equal(reversed.next.entryLedger.operations.length, 24);
assert.equal(metrics(reversed.next, "2025-01").income, 0);
assert.equal(reversed.impact.years[0].income, "-10100");
assert.equal(reversed.next.importHistory.batches[0].reversedAt, reverseAt);
await assert.rejects(reverse(reversed.next), /já foi desfeita/);
assert.equal((await simulate(reversed.next, annual, selection.slice(0, 1))).preview.rows[0].duplicate.status, "new");
assert.equal((await simulate(reversed.next, annual, selection.slice(1, 2))).preview.rows[0].duplicate.status, "proven");
await assert.rejects(reverse(changed), /mudaram/);
const withReceipt = structuredClone(onlyOne);
withReceipt.receipts = [{ id: "comprovante-ficticio", target: { kind: "operation", id: onlyOne.entryLedger.operations[0].id },
  name: "comprovante-ficticio.pdf", mime: "application/pdf", sha256: "c".repeat(64), size: 32 }];
await assert.rejects(reverse(withReceipt), /dependem/);
const oldBatch = structuredClone(onlyOne);
delete oldBatch.importHistory.batches[0].proof;
oldBatch.importHistory.version = 1;
assert.deepEqual(await prepareBackup(JSON.stringify(oldBatch)), oldBatch);
await assert.rejects(reverse(oldBatch), /evidências suficientes/);
const invalidProof = structuredClone(onlyOne);
invalidProof.importHistory.batches[0].proof.hash = "outro conteúdo";
assert.throws(() => validate(invalidProof), /Metadados de importação inválidos/);
const cardBack = await reverse(cardPosted);
assert.equal(cardBack.next.entryLedger.invoices.length, 0);
assert.equal(cardBack.next.entryLedger.purchases.length, 0);
assert.equal(cardBack.impact.invoices.reduce((sum, row) => sum + row.billed, 0), -20001);
const planLinked = structuredClone(cardPosted);
Object.assign(planLinked.entryLedger.purchases[0], { goalId: "meta-sintetica", planningCompletionKey: "conclusao-sintetica" });
planLinked.planning = { version: 1, goals: [{ id: "meta-sintetica", name: "Meta sintética", category: "Casa", target: 20001,
  monthly: 0, deadline: "", note: "", status: "purchased", months: {}, movements: [], purchaseIds: [],
  completionKey: "conclusao-sintetica", ledgerPurchaseId: cardPosted.entryLedger.purchases[0].id }] };
await assert.rejects(reverse(planLinked), /mudaram|dependem/);
await assert.rejects(reverse(payment), /mudaram|dependem/);
await assert.rejects(reverse(undone, 1), /mudaram|dependem/);
const paymentBack = await reverse(payment, 1);
assert.equal(accountVariation(paymentBack.next.entryLedger, "a"), 0);
assert.equal(invoiceBalance(paymentBack.next.entryLedger, invoice.id).remaining, 10001);
const refundBack = await reverse(linked, 1);
assert.deepEqual(refundBack.next.entryLedger.operations, refunds.entryLedger.operations);
assert.equal(metrics(refundBack.next, "2026-09").received, 3000);
await assert.rejects(reverse(linked), /mudaram|dependem/);
const partlyLinkedFile = await csv([
  ["2026-09-10", "Recebimento parcial", "20,00", "Reembolso", catalog.accounts[0].name, "BRL", "Recebido", "2026-09-10"],
  ["2026-09-11", "Despesa autônoma do mesmo arquivo", "-11,11", "Despesa", catalog.accounts[0].name, "BRL", "Pendente"],
]);
const partlyLinkedSelection = select(partlyLinkedFile, (_, i) => i === 0
  ? { fields: { reimbursementOperationId: refunds.entryLedger.operations[0].id } } : {});
const partlyLinked = next(await simulate(refunds, partlyLinkedFile, partlyLinkedSelection));
assert.equal(metrics(partlyLinked, "2026-09").received, 5000);
assert.equal(metrics(partlyLinked, "2026-09").cash, 1111);
const afterPartlyLinked = (await reverse(partlyLinked, 1)).next;
assert.deepEqual(afterPartlyLinked.entryLedger, refunds.entryLedger);
const retainedRecord = await simulate(afterPartlyLinked, refund);
assert.ok(retainedRecord.preview.rows.every(row => row.duplicate.status === "proven"));
assert.equal(retainedRecord.next, undefined);
const reimported = next(await simulate(afterPartlyLinked, partlyLinkedFile, partlyLinkedSelection));
assert.equal(metrics(reimported, "2026-09").received, 5000);
assert.equal(metrics(reimported, "2026-09").pending, 3000);
assert.equal(reimported.entryLedger.operations.length, refunds.entryLedger.operations.length + 1);
// A surviving manual payment must still be found by the live financial index.
const laterManual = structuredClone(afterPartlyLinked);
laterManual.entryLedger.settlements.push({ ...partlyLinked.entryLedger.settlements.at(-1), id: "recebimento-manual-posterior" });
const manualRepeat = await simulate(laterManual, partlyLinkedFile, partlyLinkedSelection);
assert.deepEqual(manualRepeat.preview.rows[0].duplicate.ids, ["recebimento-manual-posterior"]);
assert.equal(manualRepeat.preview.rows[0].duplicate.status, "possible");
assert.equal(manualRepeat.next, undefined);
const transferBack = await reverse(merged);
assert.deepEqual(transferBack.next.entryLedger.transfers, []);
assert.equal(accountVariation(transferBack.next.entryLedger, "a"), 0);
assert.equal(accountVariation(transferBack.next.entryLedger, "b"), 0);
const appended = next(await simulate(cardPosted, paidInvoice, select(paidInvoice, () => ({ fields: { cardConfirmed: true } }))));
const detached = await reverse(appended, 1);
assert.deepEqual(detached.next.entryLedger, cardPosted.entryLedger);
const reversedZip = await exportZip(reversed.next);
assert.deepEqual(await prepareBackup(JSON.stringify(reversed.next)), reversed.next);
assert.deepEqual((await importZip(new Blob([reversedZip]))).state, reversed.next);
assert.deepEqual((await importZip(await decryptBackup(new Blob([await encryptBackup(reversedZip, "senha-sintetica-4.1e")]),
  "senha-sintetica-4.1e"))).state, reversed.next);

let actualRaw = original, cache = original;
const writes = [];
globalThis.localStorage = {
  getItem: key => key === "finly-v2" ? cache : null,
  setItem() { throw Error("O importador não deveria gravar neste armazenamento."); },
};
Object.defineProperty(globalThis, "navigator", { value: { locks: { request: (_name, fn) => fn() } } });
const req = request(annual, selection.slice(0, 1));
const previewA = await prepareImport(req), previewB = await prepareImport(req);
const previewC = await prepareImport(request(annual, selection.slice(1, 2)));
assert.equal(previewA.canConfirm, true);
assert.equal(previewA.persistence.available, false);
const writer = {
  async transact(fn) {
    const expected = actualRaw;
    const updated = await fn(expected);
    if (actualRaw !== expected) throw Error("Conflito no escritor transacional.");
    actualRaw = updated;
    writes.push(updated);
    return updated;
  },
};
const attempts = await Promise.allSettled([
  confirmWithAtomicStore(previewA, true, writer), confirmWithAtomicStore(previewB, true, writer),
  confirmWithAtomicStore(previewC, true, writer),
]);
// A and B are the same request: whichever finishes hashing first wins, the other and C are refused.
const statuses = attempts.map(result => result.status);
assert.equal(statuses.filter(status => status === "fulfilled").length, 1, String(statuses));
assert.equal(statuses[2], "rejected");
const winner = statuses[0] === "fulfilled" ? previewA : previewB;
assert.equal(writes.length, 1);
assert.equal(JSON.parse(actualRaw).revision, 1);
assert.equal(JSON.parse(actualRaw).entryLedger.operations[0].id, winner.rows[0].targets[0].id);
assert.equal(JSON.parse(actualRaw).entryLedger.operations.length, 1);
await assert.rejects(confirmImport(previewB, true), /indisponível/);
assert.equal(writes.length, 1); // LocalStorage still reports the old snapshot.
cache = actualRaw;
await assert.rejects(confirmImport(previewB, true), /base mudou/);
const future = await prepareImport(request(annual, selection.slice(1, 2)));
const beforeFailure = actualRaw;
const quotaFailure = { async transact(prepare) { await prepare(actualRaw); throw new DOMException("quota", "QuotaExceededError"); } };
await assert.rejects(confirmWithAtomicStore(future, true, quotaFailure), { name: "QuotaExceededError" });
assert.equal(actualRaw, beforeFailure);
const manual = JSON.parse(actualRaw);
manual.revision += 1;
manual.entryLedger.operations[0].description = "Edição manual preservada";
const manualRaw = JSON.stringify(manual);
const concurrentManual = {
  async transact(prepare) {
    const expected = actualRaw;
    const updated = await prepare(expected);
    actualRaw = manualRaw; // A manual writer commits before the importer's compare-and-write.
    if (actualRaw !== expected) throw Error("Conflito no escritor transacional.");
    writes.push(updated);
    return updated;
  },
};
await assert.rejects(confirmWithAtomicStore(future, true, concurrentManual), /Conflito/);
assert.equal(actualRaw, manualRaw);
assert.equal(JSON.parse(actualRaw).entryLedger.operations[0].id, winner.rows[0].targets[0].id);
const controller = new AbortController();
controller.abort();
await assert.rejects(confirmWithAtomicStore(future, true, writer, controller.signal), { name: "AbortError" });
assert.equal(writes.length, 1);

const templateFile = await load("modelo-sintetico.csv", "Data;Descrição;Valor;Conta\n03/11/2025;Mercado fictício;-8,52;Conta Sintética A");
const templateResult = interpret([templateFile], { catalog });
const [templateRegion] = templateResult.regions;
const [templateSheet] = templateFile.content.sheets;
const template = await createTemplate("Modelo sintético", templateRegion, { columns: { description: 2 }, dateOrder: "dmy" }, templateSheet);
assert.equal((await applyTemplate(template, templateRegion, templateSheet)).columns.description, 2);
const incompatible = structuredClone(templateSheet);
incompatible.rows[0].cells[1].value = "Campo incompatível";
await assert.rejects(applyTemplate(template, templateRegion, incompatible), /estrutura/);
await assert.rejects(applyTemplate({ ...template, institution: "Banco A" }, templateRegion, templateSheet, ["Banco B"]), /instituição/);
const prefs = new Map();
globalThis.localStorage = { getItem: name => prefs.get(name) ?? null, setItem: (name, value) => prefs.set(name, value) };
const [merchant] = templateResult.candidates;
assert.deepEqual(await learnedDefaults(merchant), {});
await assert.rejects(rememberReview(merchant, { accountId: "b" }), /Ative o aprendizado/);
updatePreferences(value => { value.enabled = true; value.templates.push(template); });
await rememberReview(merchant, { accountId: "b", categoryId: "custom" });
assert.deepEqual(await learnedDefaults(merchant), { accountId: "b", categoryId: "custom" });
assert.deepEqual(validSuggestions(await learnedDefaults(merchant), ledger, "income"), { accountId: "b" });
const otherMerchantContext = structuredClone(merchant);
otherMerchantContext.original.account.raw = "Outra conta sintética";
assert.deepEqual(await learnedDefaults(otherMerchantContext), {});
assert.doesNotMatch([...prefs.values()][0], /Mercado fictício|Conta Sintética A|Campo incompatível/);
updatePreferences(value => { value.enabled = false; });
assert.deepEqual(await learnedDefaults(merchant), {});

const largeRows = Array.from({ length: 2000 }, (_, i) => ["2025-11-03", "Sintético " + i, "-1,25", "Despesa", catalog.accounts[0].name, "BRL", "Pendente"]);
const large = await csv(largeRows);
const start = performance.now();
const volume = await simulate(state, large);
assert.equal(next(volume).entryLedger.operations.length, 2000);
assert.equal(volume.preview.impact.periods[0].expenses, 250000);
console.log("PASS ledger do importador, identificação, concorrência bloqueada no navegador, transação sintética e backups.");
console.log("2.000 linhas preparadas em", Math.round(performance.now() - start), "ms;", volume.preview.capacity.jsonBytes, "bytes de JSON.");
