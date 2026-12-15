import assert from "node:assert/strict";
import { empty } from "../src/finance/model.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";
import { finishBulkDraft, prepareBulkDraft } from "../src/finance/importer/integration/bulk.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { reviewedFields, validationCatalog } from "../src/finance/importer/integration/validate.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { readContent } from "../src/finance/importer/read.ts";

const state = empty();
const ledger = state.entryLedger = emptyLedgerDraft();
ledger.accounts.push({ id: "a", name: "Origem Azul", type: "bank", archived: false },
  { id: "b", name: "Origem Branca", type: "bank", archived: false },
  { id: "credit", name: "Conta de crédito", type: "credit_card", archived: false });
ledger.cards.push({ id: "card", accountId: "credit", name: "Cartão A", closingDay: 25, dueDay: 5, onClosingDay: "next" });
ledger.categories.push({ id: "custom", name: "Categoria de despesas", types: ["expense"], archived: false });
const catalog = validationCatalog(ledger);
const day = "2026-11-21";
const at = day + "T12:00:00.000Z";
const sourceDate = "2026-11-20";
const start = JSON.stringify(state);

async function csv(rows, index = 1) {
  const header = "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Categoria;Data de pagamento;Cartão";
  const bytes = new TextEncoder().encode([header, ...rows.map(row => row.join(";"))].join("\n"));
  const { result } = await readContent({ index, name: "Sintético.csv", size: bytes.length }, bytes);
  assert.equal(result.status, "read");
  return interpret([result], { catalog: { accounts: ledger.accounts, categories: ledger.categories, cards: ledger.cards } });
}
function calc(candidates, rules, edits = new Map(), manual = new Map()) {
  return prepareBulkDraft(candidates, rules, edits, manual, catalog, new Map(), day);
}
function simulate(interpretation, selection) {
  return simulateImport(state, { interpretation, selection, at }, { at, id: "00000000-0000-4000-8000-000000000001" });
}

for (const size of [114, 1000, 10000]) {
  const interpretation = await csv(Array.from({ length: size }, (_, i) => {
    const kind = i % 6;
    return [sourceDate, "Item " + i, kind === 2 ? "12,34" : "-12,34",
      kind === 2 ? "Receita" : "Despesa", [1, 2, 3].includes(kind) ? "Origem Branca" : "",
      kind === 5 ? "EUR" : kind === 0 ? "" : "BRL", "Pendente", kind < 3 ? "Grupo externo" : ""];
  }));
  assert.equal(interpretation.candidates.length, size);
  const edits = new Map(), manual = new Map();
  interpretation.candidates.forEach((row, i) => {
    if (i % 6 !== 4) return;
    edits.set(row.id, { candidateId: row.id, fields: { accountId: undefined, description: "Correção manual" } });
    manual.set(row.id, new Set(["accountId", "description"]));
  });
  const draft = calc(interpretation.candidates, { accountId: { source: "", value: "a" },
    categoryId: { source: "Grupo externo", value: "custom" }, currency: "BRL" }, edits, manual);
  const result = finishBulkDraft(draft, undefined, edits);
  const counts = Array.from({ length: 6 }, (_, index) => Math.ceil((size - index) / 6));
  assert.equal(result.changes.length, counts[0] + counts[1]);
  assert.equal(result.preserved, counts[3] + counts[4]);
  assert.equal(result.incompatible, counts[2] + counts[5]);
  for (const [i, row] of interpretation.candidates.entries()) {
    const update = draft.changes.get(row.id)?.after;
    const fields = reviewedFields(row, update ?? edits.get(row.id) ?? { candidateId: row.id });
    if (i % 6 === 0) assert.equal(fields.accountId, "a");
    if (i % 6 === 1) assert.equal(fields.accountId, "b", JSON.stringify({ i, candidate: row.fields.description.value, account: row.fields.accountId, update }));
    if (i % 6 === 2) assert.equal(fields.categoryId, undefined);
    if (i % 6 === 4) assert.equal(fields.description, "Correção manual");
    if (i % 6 === 5) assert.equal(fields.currency, "EUR");
  }
  assert.equal(JSON.stringify(state), start);
  console.log(`${size} candidatos, ${result.changes.length} alterações, ${result.preserved} preservados, ${result.incompatible} incompatíveis`);
}

const cases = await csv([
  [sourceDate, "Pendente explícito", "-12,34", "Despesa", "Origem Branca", "BRL", "Pendente"],
  [sourceDate, "Pago sem data", "-12,34", "Despesa", "", "BRL", "Pago"],
  [sourceDate, "Pago com data comprovada", "-12,34", "Despesa", "", "BRL", "Pago", "", day],
  [sourceDate, "Compra", "-12,34", "Cartão", "", "BRL", "", "", "", "Cartão externo"],
  [sourceDate, "Pix sintético", "-12,34", "Transferência", "", "BRL"],
  [sourceDate, "Reembolso sintético", "-12,34", "Reembolso", "", "BRL"],
  [sourceDate, "Estorno sintético", "-12,34", "Estorno", "", "BRL"],
  [sourceDate, "Pagamento de fatura", "-12,34", "Despesa", "", "BRL"],
  [sourceDate, "Compra parcela 1/3", "-12,34", "Cartão", "", "BRL", "", "", "", "Cartão externo"],
  [sourceDate, "Sem confirmação de pagamento", "-12,34", "Despesa", "Origem Branca", "BRL"],
]);
const actions = { settlement: { mode: "operation" }, status: "settled", cardId: { source: "Cartão externo", value: "card" } };
const unauth = calc(cases.candidates, actions);
const found = n => cases.candidates.find(row => row.fields.description.value === n);
const id = n => found(n).id;
assert.equal(unauth.changes.get(id("Pago sem data")), undefined);
const authorized = calc(cases.candidates, { ...actions, authorizeSettlement: true });
assert.equal(authorized.changes.get(id("Pago sem data")).after.fields.settlementDate, sourceDate);
// Sem situação na origem e data passada: o Importador já entende como liquidada na data da operação.
assert.equal(found("Sem confirmação de pagamento").fields.status.value, "settled");
assert.equal(found("Sem confirmação de pagamento").fields.settlementDate.value, found("Sem confirmação de pagamento").fields.operationDate.value);
assert.equal(authorized.changes.get(id("Sem confirmação de pagamento")), undefined);
assert.equal(authorized.changes.get(id("Pendente explícito")), undefined);
assert.equal(authorized.changes.get(id("Pago com data comprovada")), undefined);
assert.deepEqual(authorized.changes.get(id("Compra")).after.fields, { cardId: "card", accountId: "credit" });
for (const title of ["Pix sintético", "Reembolso sintético", "Estorno sintético", "Pagamento de fatura"])
  assert.equal(authorized.changes.get(id(title)), undefined);
// Etapa 5 (4.1G.4B): parcelas no cartão aceitam vínculos coletivos; o agrupamento da compra continua exigindo ação própria e autorização.
assert.deepEqual(authorized.changes.get(id("Compra parcela 1/3")).after.fields, { cardId: "card", accountId: "credit" });
assert.equal(authorized.changes.get(id("Compra parcela 1/3")).after.fields.purchase, undefined);
const future = calc([found("Pago sem data")], { settlement: { mode: "fixed", date: "2026-11-30" }, authorizeSettlement: true });
assert.equal(future.changes.size, 0);

const evidence = await csv([
  [sourceDate, "Despesa bem comprovada", "-12,34", "Despesa", "Conta externa", "", "Pendente", "Rótulo externo"],
  [sourceDate, "Possível operação repetida", "-12,34", "Despesa", "Conta externa", "", "Pendente", "Rótulo externo"],
  [sourceDate, "Possível operação repetida", "-12,34", "Despesa", "Conta externa", "", "Pendente", "Rótulo externo"],
  ["03/04/2026", "Data ambígua", "-12,34", "Despesa", "Conta externa", "BRL", "Pendente", "Rótulo externo"],
]);
const rules = { accountId: { source: "Conta externa", value: "a" }, categoryId: { source: "Rótulo externo", value: "custom" },
  currency: "BRL", review: true };
const review = calc(evidence.candidates, rules);
// Simplificação: "03/04/2026" é lida como dia/mês (padrão brasileiro) e entra na revisão coletiva.
assert.equal(review.reviews.size, 4);
const preflight = await simulate(evidence, [...review.reviews.values()]);
const result = finishBulkDraft(review, preflight.preview, new Map());
assert.equal(result.reviewed, 2);
assert.equal(result.individualReview, 2);
assert.equal(result.changes[0].after.reviewed, true);
assert.equal(result.changes.filter(item => item.after.reviewed).length, 2);
assert.equal(JSON.stringify(state), start);
const booked = await simulate(evidence, [result.changes[0].after]);
assert.equal(booked.next.entryLedger.operations.length, 1);
assert.equal(booked.next.entryLedger.operations[0].amountCents, 1234);
assert.equal(booked.next.entryLedger.settlements.length, 0);
console.log("PASS: proteção de evidências, liquidação autorizada, contas/cartões, duplicidades e revalidação financeira.");
