import assert from "node:assert/strict";
import { utils, write } from "@e965/xlsx";
import { syntheticCreditState } from "./fixtures/credit-ledger.mjs";
import { configureCard } from "../src/finance/entry-system/credit/dates.ts";
import { invoiceBalance } from "../src/finance/entry-system/finance.ts";
import { finishBulkDraft, prepareBulkDraft } from "../src/finance/importer/integration/bulk.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { reviewedFields, validationCatalog } from "../src/finance/importer/integration/validate.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { readContent } from "../src/finance/importer/read.ts";

const base = syntheticCreditState();
base.entryLedger = configureCard(base.entryLedger, {
  ...base.entryLedger.cards.find(card => card.id === "card-a"), closingDay: 25, dueDay: 5, onClosingDay: "next",
});
const ledger = base.entryLedger;
ledger.accounts.push({ id: "planalto", name: "Conta Planalto", type: "bank", archived: false });
ledger.categories.push({ id: "home", name: "Casa e consumo", types: ["expense", "card"], archived: false },
  { id: "income", name: "Receitas", types: ["income"], archived: false });
const snapshot = JSON.stringify(base);
const at = "2026-12-01T12:00:00.000Z";
const a = "Conta sintética A", b = "Conta sintética B", c = "Segundo cartão sintético";
const day = "2026-10-13", effective = "2026-10-20";

const rows = [
  ...Array.from({ length: 32 }, (_, i) => [day, `Despesa ${i}`, "-12,34", "Despesa", a, "BRL", "", effective, "", "", "", "Casa e consumo"]),
  ...Array.from({ length: 20 }, (_, i) => [day, `Receita ${i}`, "35,60", "Receita", b, "BRL", "", effective, "", "", "", "Receitas"]),
  ...Array.from({ length: 16 }, (_, i) => [day, `Compra ${i}`, "-25,00", "Compra no cartão", "", "BRL", "Confirmada", "", c, "2026-11", "2026-11-05", "Casa e consumo"]),
  ...["5,00", "7,00", "11,00", "17,00"].map((value, i) => [
    "2026-11-06", `Quitação da fatura ${i}`, value, "Quitação da fatura", a, "BRL", "Quitada", "2026-11-06", "Cartão sintético", "", "2026-11-05",
  ]),
  ...Array.from({ length: 7 }, (_, i) => [day, `Moeda estrangeira ${i}`, "-12,34", "Despesa", a, "EUR", "Pendente"]),
  ...Array.from({ length: 7 }, (_, i) => [day, `Conflito de situação ${i}`, "-12,34", "Despesa", a, "BRL", "Pendente", effective]),
  ...Array.from({ length: 7 }, (_, i) => ["03/04/2026", `Data ambígua ${i}`, "-12,34", "Despesa", a, "BRL", "Pendente"]),
  ...Array.from({ length: 7 }, (_, i) => [day, `Associação aproximada ${i}`, "-12,34", "Despesa", "Banco Planalto Digital", "BRL", "Pendente", "", "", "", "", "Consumo residencial"]),
  ...Array.from({ length: 6 }, (_, i) => [day, `Registro semelhante ${Math.floor(i / 2)}`, "-11,00", "Despesa", a, "BRL", "Pendente"]),
  ...Array.from({ length: 4 }, (_, i) => [day, `Compra sem situação ${i}`, "-25,00", "Compra no cartão", "", "BRL", "Pendente", "", c, "2026-11"]),
  ...Array.from({ length: 4 }, (_, i) => [day, `Compra com marcador ${i} parcela 1/3`, "-25,00", "Compra no cartão", "", "BRL", "Confirmada", "", c, "2026-11"]),
];

let session = 0;
async function load(records, header = "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Data de pagamento;Cartão;Mês da fatura;Vencimento;Categoria") {
  const bytes = new TextEncoder().encode([header, ...records.map(row => row.join(";"))].join("\n"));
  const { result } = await readContent({ name: "Automação sintética.csv", index: 1, size: bytes.length }, bytes);
  assert.equal(result.status, "read");
  return { file: result, interpretation: interpret([result], { catalog: ledger }) };
}
function simulate(interpretation, selection) {
  return simulateImport(base, { interpretation, selection, at },
    { at, id: "00000000-0000-4000-8000-" + String(++session).padStart(12, "0") });
}

const { interpretation, file } = await load(rows);
const candidates = interpretation.candidates;
assert.equal(candidates.length, 114);
const selected = candidates.map(row => ({ candidateId: row.id }));
const initial = await simulate(interpretation, selected);
const draft = prepareBulkDraft(candidates, { review: true }, new Map(), new Map(), validationCatalog(ledger), new Map(), at.slice(0, 10));
const provisional = draft.reviews.size ? (await simulate(interpretation, [...draft.reviews.values()])).preview : undefined;
const reviewed = finishBulkDraft(draft, provisional, new Map());
const changes = new Map(reviewed.changes.map(change => [change.id, change.after]));
const final = await simulate(interpretation, selected.map(item => changes.get(item.candidateId) ?? item));
const ready = (result) => result.preview.rows.filter(row => row.status === "ready").length;
console.log(JSON.stringify({ candidatos: candidates.length, aptasNaLeitura: ready(initial),
  impedidasNaLeitura: 114 - ready(initial), revisoesColetivasElegiveis: reviewed.reviewed,
  revisoesIndividuais: reviewed.individualReview, aptasAposRevisaoColetiva: ready(final),
  impedidasAposRevisaoColetiva: 114 - ready(final) }));
assert.equal(JSON.stringify(base), snapshot);

if (process.env.FINLY_IMPORTER_AUTOMATION_BASELINE === "1") process.exit(0);

// Simplificação: "03/04/2026" segue o padrão brasileiro (dia/mês), então as 7 "Data ambígua" também entram.
assert.equal(reviewed.reviewed, 75);
assert.equal(reviewed.individualReview, 39);
const batch = await simulate(interpretation, [...changes.values()]);
assert.equal(batch.preview.canConfirm, true);
assert.equal(batch.preview.operations.operations.length, 75);
assert.equal(batch.preview.operations.settlements.length, 52);
assert.equal(batch.preview.operations.invoicePayments.length, 0);
assert.equal(batch.preview.operations.operations.filter(row => row.type === "card").length, 16);
assert.equal(batch.preview.operations.settlements.reduce((sum, row) => sum + row.amountCents, 0), 32 * 1234 + 20 * 3560);
assert.ok(batch.preview.operations.settlements.every(row => row.date === effective));
assert.ok(batch.preview.operations.operations.filter(row => row.type === "card").every(row => row.confirmed && row.period === "2026-11"));
assert.ok(candidates.filter(row => /^Registro semelhante/.test(row.fields.description.value)).every(row => !changes.has(row.id)));

const near = candidates.find(row => row.fields.description.value === "Associação aproximada 0");
assert.equal(near.fields.accountId.value, "planalto");
assert.equal(near.fields.accountId.confidence, "probable");
assert.equal(near.fields.categoryId.value, "home");
assert.equal(near.fields.categoryId.confidence, "probable");
assert.equal(reviewedFields(near, { candidateId: near.id }).accountId, undefined);
assert.equal(reviewedFields(near, { candidateId: near.id }).categoryId, undefined);

const payments = candidates.filter(row => row.fields.nature.value === "invoice-payment");
assert.equal(payments.length, 4);
const payment = await simulate(interpretation, payments.map(row => ({ candidateId: row.id, reviewed: true })));
assert.equal(payment.preview.canConfirm, true);
assert.equal(payment.preview.operations.invoicePayments.length, 4);
assert.equal(payment.preview.operations.operations.length, 0);
assert.equal(payment.preview.operations.settlements.length, 0);
assert.ok(payment.preview.operations.invoicePayments.every(row => row.invoiceId === "invoice-a"));
assert.equal(payment.preview.operations.invoicePayments.reduce((total, row) => total + row.amountCents, 0), 4000);
assert.equal(invoiceBalance(payment.next.entryLedger, "invoice-a").remaining, 0);
const conflict = await simulate(interpretation, [{ candidateId: payments[0].id, reviewed: true, fields: { dueDate: "2026-11-15" } }]);
assert.equal(conflict.preview.canConfirm, false);

const extra = await load([[day, "Débito comprovado", "-25,00", "Despesa", a, "BRL", "", effective]],
  "Data da transação;Histórico do lançamento;Valor;Tipo;Conta;Moeda;Situação financeira;Data efetiva da liquidação");
assert.equal(extra.interpretation.candidates[0].fields.status.value, "settled");
assert.equal(extra.interpretation.candidates[0].fields.settlementDate.value, effective);
const unspecifiedDate = await load([[day, "Pagamento sem indicação de data efetiva", "-25,00", "Despesa", a, "BRL", "", effective]],
  "Data;Descrição;Valor;Tipo;Conta;Moeda;Situação;Pagamento");
assert.equal(unspecifiedDate.interpretation.candidates[0].fields.settlementDate.value, effective);
assert.equal(unspecifiedDate.interpretation.candidates[0].fields.status.value, undefined);

const workbook = utils.book_new();
const sheetWithFormula = utils.aoa_to_sheet([
  ["Data", "Descrição", "Valor", "Tipo", "Conta", "Moeda", "Status", "Data de pagamento"],
  [day, "Data em fórmula", "-25,00", "Despesa", a, "BRL", null, effective],
  [day, "Data em fórmula com status", "-25,00", "Despesa", a, "BRL", "Pago", effective],
]);
sheetWithFormula.H2.f = '"2026-10-20"';
sheetWithFormula.H3.f = '"2026-10-20"';
utils.book_append_sheet(workbook, sheetWithFormula, "Amostra");
const formulaBytes = new Uint8Array(write(workbook, { bookType: "xlsx", type: "array" }));
const formulaFile = (await readContent({ name: "Fórmula sintética.xlsx", index: 2, size: formulaBytes.length }, formulaBytes)).result;
const formulaInterpretation = interpret([formulaFile], { catalog: ledger });
const formulaCases = formulaInterpretation.candidates;
assert.equal(formulaCases.length, 2);
assert.equal(formulaCases[0].fields.status.value, undefined);
assert.equal(formulaCases[1].fields.status.value, "settled");
assert.equal(prepareBulkDraft(formulaCases, { review: true }, new Map(), new Map(),
  validationCatalog(ledger), new Map(), at.slice(0, 10)).reviews.size, 0);
assert.equal(ready(await simulate(formulaInterpretation, formulaCases.map(row => ({ candidateId: row.id })))), 0);

const { createTemplate, compatibleTemplates } = await import("../src/finance/importer/preferences/local.ts");
const region = interpretation.regions[0], sheet = file.content.sheets[0];
const template = await createTemplate("Modelo sintético", region, { fileIndex: 1, sheetIndex: 1, headerRow: 1 }, sheet);
const contextual = { ...template, id: "contextual", institution: "Banco Norte" };
assert.deepEqual((await compatibleTemplates([template, contextual], region, sheet)).map(row => row.id), [template.id]);
assert.deepEqual((await compatibleTemplates([template, contextual], region, sheet, ["Banco Norte"])).map(row => row.id), [template.id, "contextual"]);
assert.equal((await compatibleTemplates([template], extra.interpretation.regions[0], extra.file.content.sheets[0])).length, 0);
console.log("PASS: modelos, sugestões, liquidação, compras, duplicidade e quitação sem despesa adicional.");

const { assessExceptions } = await import("../src/finance/importer/integration/exceptions.ts");
const { bulkContexts, rulesFromBulk, reuseBulkRules } = await import("../src/finance/importer/preferences/bulk.ts");
const catalog = validationCatalog(ledger);
const validate = async request => (await simulateImport(base, request, { at, id: "00000000-0000-4000-8000-000000000776" })).preview;
const assess = (edits = new Map(), manual = new Map()) =>
  assessExceptions(interpretation, edits, manual, catalog, validate, at);
const exceptions = await assess();
const counts = result => [result.allowed.size, result.secondary.size, result.rows.size - result.allowed.size - result.secondary.size];
assert.deepEqual(counts(exceptions), [75, 0, 39]);
assert.ok(candidates.filter(row => /^Registro semelhante/.test(row.fields.description.value)).every(row =>
  exceptions.rows.get(row.id).status === "blocked"));
const approximate = candidates.filter(row => /^Associação aproximada/.test(row.fields.description.value));
const supportedAccount = new Map(approximate.map(row => [row.id, { candidateId: row.id, fields: { accountId: "planalto" } }]));
const cautions = await assess(supportedAccount);
// Simplificação: categoria da planilha sem correspondência exata não impede mais; com a conta escolhida, as 7 entram sem categoria.
assert.deepEqual(counts(cautions), [82, 0, 32]);
const authorized = new Map([...supportedAccount].map(([id, edit]) => [id,
  { ...edit, fields: { ...edit.fields, categoryId: null } }]));
const resolved = await assess(authorized);
assert.deepEqual(counts(resolved), [82, 0, 32]);
assert.equal((await simulate(interpretation, [...exceptions.allowed.values()])).preview.canConfirm, true);
assert.equal(JSON.stringify(base), snapshot);

const contexts = await bulkContexts(interpretation, [file]);
const scope = new Map(candidates.map(row => [row.id, row]));
const bulk = prepareBulkDraft(approximate, {
  accountId: { source: "Banco Planalto Digital", value: "planalto" },
  categoryId: { source: "Consumo residencial", value: "home" },
}, new Map(), new Map(), catalog, new Map(), at.slice(0, 10));
const saved = await rulesFromBulk([...bulk.changes.values()], scope, contexts);
assert.equal(saved.length, 1);
assert.deepEqual(saved[0].defaults, { accountId: "planalto", categoryId: "home" });
assert.ok(!JSON.stringify(saved).includes("Banco Planalto Digital"));
assert.ok(!JSON.stringify(saved).includes(effective));
const reuse = (rules, data = { interpretation, file }, manualEdits = new Map()) => bulkContexts(data.interpretation, [data.file])
  .then(contexts => reuseBulkRules(rules, data.interpretation, contexts, manualEdits, new Map(), catalog, at.slice(0, 10)));
const reused = await reuse(saved);
assert.equal(reused.edits.size, 7);
assert.equal(reused.conflicts.size, 0);
assert.deepEqual(counts(await assess(reused.edits)), [82, 0, 32]);
const switched = { ...saved[0], id: "outra-regra", defaults: { ...saved[0].defaults, accountId: "account-b" } };
const conflicts = await reuse([...saved, switched]);
assert.equal(conflicts.conflicts.size, 7);
assert.ok(!Object.hasOwn(conflicts.edits.get(near.id).fields, "accountId"));
const unchanged = { candidateId: near.id, fields: { accountId: "account-b", categoryId: null } };
assert.deepEqual((await reuse(saved, undefined, new Map([[near.id, unchanged]]))).edits.get(near.id), unchanged);
assert.equal((await reuse([{ ...saved[0], enabled: false }])).edits.size, 0);
const otherHeader = await load(rows, "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Data de pagamento;Cartão;Mês da fatura;Vencimento;Categoria;Observação adicional");
assert.equal((await reuse(saved, otherHeader)).edits.size, 0);
const otherOrigin = await load(rows.map(row => row.map(value => value === b ? "Conta de outro banco" : value)));
assert.equal((await reuse(saved, otherOrigin)).edits.size, 0);
assert.equal((await compatibleTemplates([{ ...template, disabled: true }], region, sheet)).length, 0);
console.log(JSON.stringify({ fixture: 114, aptosRessalvasBloqueios: counts(exceptions),
  contaAutorizada: counts(cautions), categoriaDispensada: counts(resolved), memoriaCompativel: counts(await assess(reused.edits)) }));

const cardOrigin = "Identificação sintética do cartão";
const cardData = await load([
  [day, "Compra com dados memorizáveis", "-25,00", "Compra no cartão", "", "", "Confirmada", "", cardOrigin, "2026-11"],
  [day, "Compra estrangeira", "-26,00", "Compra no cartão", "", "EUR", "Confirmada", "", cardOrigin, "2026-11"],
  [day, "Compra com conta explícita", "-27,00", "Compra no cartão", "", "BRL", "Confirmada", "", cardOrigin, "2026-11"],
]);
const cardCandidates = cardData.interpretation.candidates;
const cardBulk = prepareBulkDraft(cardCandidates, { cardId: { source: cardOrigin, value: "second-card" }, currency: "BRL" },
  new Map(), new Map(), catalog, new Map(), at.slice(0, 10));
const cardMemory = await rulesFromBulk([...cardBulk.changes.values()], new Map(cardCandidates.map(row => [row.id, row])),
  await bulkContexts(cardData.interpretation, [cardData.file]));
// Moeda ausente já é BRL na leitura; a memória guarda só o cartão.
assert.ok(cardMemory.some(rule => rule.defaults.cardId === "second-card"));
const cardReused = await reuse(cardMemory, cardData, new Map([[cardCandidates[2].id,
  { candidateId: cardCandidates[2].id, fields: { accountId: "cash-a" } }]]));
assert.deepEqual(cardReused.edits.get(cardCandidates[0].id).fields,
  { cardId: "second-card", accountId: "card-account" });
assert.equal(cardReused.edits.has(cardCandidates[1].id), false);
assert.deepEqual(cardReused.edits.get(cardCandidates[2].id).fields, { accountId: "cash-a" });
const remembered = { ...template, lastUsed: 1, lastOrigin: contexts.get(region.id).origin };
assert.equal((await compatibleTemplates([remembered], region, sheet, [], remembered.lastOrigin)).length, 1);
assert.equal((await compatibleTemplates([remembered], region, sheet, [], "a".repeat(64))).length, 0);
const { applyTemplate } = await import("../src/finance/importer/preferences/local.ts");
await assert.rejects(applyTemplate(remembered, region, sheet, [], "a".repeat(64)), /origem difere/);
assert.equal((await applyTemplate(remembered, region, sheet, [], remembered.lastOrigin)).headerRow, 1);

// Keep the 114 amounts, dates and natures from 3A; vary only identifiers requiring association.
const bulkInputs = await load(rows.map((row, i) => {
  const copy = [...row];
  if (i < 32) {
    copy[4] = i % 2 ? "Extrato caixa B" : "Extrato caixa A";
    copy[11] = i % 2 ? "Consumo origem B" : "Consumo origem A";
  } else if (i < 52) copy[11] = "Recebimento origem";
  else if (i < 68) copy[8] = i % 2 ? "Crédito origem B" : "Crédito origem A";
  return copy;
}));
const batchRules = {
  accountId: [{ source: "Extrato caixa A", value: "cash-a" }, { source: "Extrato caixa B", value: "cash-b" }],
  cardId: [{ source: "Crédito origem A", value: "card-a" }, { source: "Crédito origem B", value: "second-card" }],
  categoryId: [{ source: "Consumo origem A", value: "home" }, { source: "Consumo origem B", value: "home" },
    { source: "Recebimento origem", value: "income" }, { source: "Identificação ausente do lote", value: "home" }],
};
const firstId = bulkInputs.interpretation.candidates[0].id;
const editedBefore = new Map([[firstId, { candidateId: firstId, reviewed: true, fields: { accountId: "cash-b", categoryId: "home" } }]]);
const bulkCheck = (rules, corrections = editedBefore) => prepareBulkDraft(bulkInputs.interpretation.candidates, rules, corrections,
  new Map(), catalog, new Map(), at.slice(0, 10));
const batched = bulkCheck(batchRules);
assert.equal(bulkInputs.interpretation.candidates.length, 114);
assert.equal(batched.changes.size, 67);
assert.equal(batched.changes.has(firstId), false);
assert.deepEqual(batched.associationCounts.map(rule => rule.affected), [15, 16, 8, 8, 15, 16, 20, 0]);
const conflictsInBatch = bulkCheck({ ...batchRules, accountId: [...batchRules.accountId, { source: "Extrato caixa A", value: "cash-b" }] });
assert.deepEqual(conflictsInBatch.conflicts, [{ field: "accountId", source: "Extrato caixa A" }]);
assert.equal(conflictsInBatch.changes.size, 0);
assert.ok(conflictsInBatch.associationCounts.every(rule => rule.affected === 0));

const batchEdits = new Map([...editedBefore, ...[...batched.changes].map(([id, change]) => [id, change.after])]);
const revisedBatch = await assessExceptions(bulkInputs.interpretation, batchEdits, new Map(), catalog, validate, at);
assert.deepEqual(counts(revisedBatch), [67, 0, 47]);
const paidInvoiceRows = bulkInputs.interpretation.candidates.slice(52, 68).filter((_, i) => i % 2 === 0);
assert.ok(paidInvoiceRows.every(row => revisedBatch.rows.get(row.id).issues.some(issue => issue.includes("fatura tem pagamentos"))));
const partial = await simulate(bulkInputs.interpretation, [...revisedBatch.allowed.values()]);
assert.equal(partial.preview.canConfirm, true);
assert.equal(partial.preview.operations.operations.length, 67);
assert.equal(partial.preview.operations.operations.find(row => row.description === "Despesa 0").accountId, "cash-b");
assert.equal(partial.preview.operations.settlements.reduce((sum, row) => sum + row.amountCents, 0), 32 * 1234 + 20 * 3560);
assert.equal(partial.preview.operations.invoicePayments.length, 0);

const rememberedBatch = await rulesFromBulk([...batched.changes.values()], new Map(bulkInputs.interpretation.candidates.map(row => [row.id, row])),
  await bulkContexts(bulkInputs.interpretation, [bulkInputs.file]));
const recoveredBatch = await reuse(rememberedBatch, bulkInputs, editedBefore);
assert.equal(recoveredBatch.edits.size, 68);
assert.equal(recoveredBatch.conflicts.size, 0);
assert.deepEqual(counts(await assessExceptions(bulkInputs.interpretation, recoveredBatch.edits, new Map(), catalog, validate, at)), [67, 0, 47]);
assert.deepEqual(recoveredBatch.edits.get(firstId), editedBefore.get(firstId));
const withoutEdits = [...revisedBatch.allowed.values()].filter(row => !recoveredBatch.edits.has(row.candidateId))
  .map(row => bulkInputs.interpretation.candidates.find(candidate => candidate.id === row.candidateId).fields.description.value);
// As 7 linhas de data dia/mês já entram sem regra coletiva; as demais conferem com a memória.
assert.deepEqual(withoutEdits, Array.from({ length: 7 }, (_, i) => `Data ambígua ${i}`));
for (const row of revisedBatch.allowed.values()) {
  if (!recoveredBatch.edits.has(row.candidateId)) continue;
  const fields = recoveredBatch.edits.get(row.candidateId).fields;
  assert.deepEqual(fields, row.fields);
}
assert.equal(JSON.stringify(base), snapshot);
console.log("114 linhas: 67 alterações com 1 revisão preservada, 8 contagens por regra, 67 operações aptas e 47 fora da seleção, incluindo 8 compras de fatura com pagamentos.");

// Synthetic equivalent of the manual partial import and reimport of 114 rows.
const manualReview = await load([
  ...Array.from({ length: 67 }, (_, i) => [day, "Caixa homologação " + i, "-12,34", "Despesa", a, "BRL", "Pendente"]),
  ...Array.from({ length: 46 }, (_, i) => [day, "Compra homologação " + i, "-25,00", "Despesa", c, "BRL", i % 2 ? "Pago" : "Pendente", "", "", "Crédito"]),
  [day, "Caixa sem data efetiva", "-8,00", "Despesa", a, "BRL", "Pago"],
], "Data;Descrição;Valor;Tipo;Conta;Moeda;Status;Data de pagamento;Cartão;Forma de pagamento");
assert.equal(manualReview.interpretation.candidates.length, 114);
const sample = manualReview.interpretation.candidates.slice(67, 113);
assert.ok(sample.every(row => row.fields.nature.value === "card" && row.fields.cardId.value === "second-card" &&
  row.fields.accountId.value === "card-account" && row.fields.status.value === undefined && row.fields.cardConfirmed?.value === undefined));
const emptyEdits = new Map();
const reviewBefore = await assessExceptions(manualReview.interpretation, emptyEdits, emptyEdits, catalog, validate, at);
assert.deepEqual(counts(reviewBefore), [67, 0, 47]);
const book = await simulate(manualReview.interpretation, [...reviewBefore.allowed.values()]);
assert.ok(book.next);
const reimported = await assessExceptions(manualReview.interpretation, emptyEdits, emptyEdits, catalog,
  async request => (await simulateImport(book.next, request, { at, id: "00000000-0000-4000-8000-000000000777" })).preview, at);
assert.deepEqual(counts(reimported), [0, 0, 114]);
assert.equal([...reimported.reports.values()].filter(row => row.duplicate.status === "proven").length, 67);
// When no row is eligible, the read-only path still returns duplicate evidence without a prepared lot.
const blocked = await simulateImport(book.next, { interpretation: manualReview.interpretation, selection: [], inspectOnly: true, at },
  { at, id: "00000000-0000-4000-8000-000000000778" });
assert.equal(blocked.preview.canConfirm, false);
assert.equal(blocked.next, undefined);
assert.equal(blocked.preview.rows.filter(row => row.duplicate.status === "proven").length, 67);
await assert.rejects(simulate(manualReview.interpretation, []), /seleção está vazia/);

const noConsent = prepareBulkDraft(sample, { cardConfirmed: true }, emptyEdits, emptyEdits, catalog, new Map(), at.slice(0, 10));
assert.equal(noConsent.changes.size, 0);
const confirmCards = prepareBulkDraft(sample, { cardConfirmed: true, authorizeCardStatus: true },
  emptyEdits, emptyEdits, catalog, new Map(), at.slice(0, 10));
assert.equal(confirmCards.fieldCounts.cardConfirmed, 46);
const cardEdits = new Map([...confirmCards.changes].map(([id, change]) => [id, change.after]));
const checkedCards = await assessExceptions(manualReview.interpretation, cardEdits, emptyEdits, catalog, validate, at);
assert.deepEqual(counts(checkedCards), [113, 0, 1]);
const purchaseLot = await simulate(manualReview.interpretation, sample.map(row => checkedCards.allowed.get(row.id)));
assert.equal(purchaseLot.preview.canConfirm, true);
assert.equal(purchaseLot.preview.operations.operations.reduce((sum, row) => sum + row.amountCents, 0), 46 * 2500);
assert.ok(purchaseLot.preview.operations.operations.every(row => row.confirmed && row.period === "2026-11" && row.dueDate === "2026-11-05"));
assert.equal(purchaseLot.preview.operations.invoicePayments.length, 0);
assert.equal(purchaseLot.preview.operations.settlements.length, 0);

const explicitDivergence = await load([[day, "Compra com conta divergente", "-25,00", "Compra no cartão", a, "BRL", "Confirmada", "", c]]);
const divergentReview = await assessExceptions(explicitDivergence.interpretation, emptyEdits, emptyEdits, catalog, validate, at);
assert.deepEqual(counts(divergentReview), [0, 0, 1]);
assert.ok([...divergentReview.rows.values()][0].issues.some(issue => issue.includes("não corresponde ao cartão")));
const unresolvedAccount = await load([[day, "Compra com conta não identificada", "-25,00", "Compra no cartão",
  "Conta externa sem vínculo", "BRL", "Confirmada", "", c]]);
const unresolvedId = unresolvedAccount.interpretation.candidates[0].id;
const missingLink = await simulate(unresolvedAccount.interpretation, [{ candidateId: unresolvedId, reviewed: true,
  fields: { accountId: undefined } }]);
assert.equal(missingLink.preview.canConfirm, false);
const reviewedLink = await simulate(unresolvedAccount.interpretation, [{ candidateId: unresolvedId, reviewed: true,
  fields: { accountId: "card-account" } }]);
assert.equal(reviewedLink.preview.canConfirm, true);
console.log("Homologação: 67 graváveis, 67 duplicidades na reimportação, 46 situações autorizadas, zero quitações simuladas.");
