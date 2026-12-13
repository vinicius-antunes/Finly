// 4.1G.4B · Etapa 5: planilhas fora do padrão do Finly, com dados sintéticos.
import assert from "node:assert/strict";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { finishBulkDraft, prepareBulkDraft } from "../src/finance/importer/integration/bulk.ts";
import { validationCatalog } from "../src/finance/importer/integration/validate.ts";
import { empty } from "../src/finance/model.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";
import { accountVariation, invoiceBalance, settled } from "../src/finance/entry-system/finance.ts";
import { simulateReversal } from "../src/finance/importer/integration/reversal.ts";

const at = "2026-12-25T12:00:00.000Z", today = "2026-12-25";
const base = empty();
base.settings.salary = 0;
const ledger = base.entryLedger = emptyLedgerDraft();
ledger.accounts.push({ id: "a", name: "Conta Teste", type: "bank", archived: false },
  { id: "account-card", name: "Cartão Azul", type: "credit_card", archived: false });
ledger.cards.push({ id: "card", accountId: "account-card", name: "Cartão Azul", closingDay: 25, dueDay: 5, onClosingDay: "next", limitCents: 900000 });
ledger.categories.push({ id: "casa", name: "Casa", archived: false, types: ["expense", "card"] });
const catalog = { accounts: ledger.accounts, cards: ledger.cards, categories: ledger.categories };
const HEADER = "data_compra;competencia;descricao;categoria;tipo;valor;forma_pagamento;cartao;parcela_atual;total_parcelas";
let fileIndex = 0, sessionIndex = 0;

async function csv(rows) {
  const bytes = new TextEncoder().encode([HEADER, ...rows.map(row => row.join(";"))].join("\n"));
  const { result } = await readContent({ name: `fora-do-padrao-${fileIndex + 1}.csv`, index: ++fileIndex, size: bytes.length }, bytes);
  assert.equal(result.status, "read", JSON.stringify(result));
  return interpret([result], { catalog });
}
const baseFields = candidate => candidate.fields.nature.value === "card" ? { cardConfirmed: true } :
  { accountId: "a", status: "settled", settlementDate: candidate.fields.operationDate.value };
const edits = interpretation => new Map(interpretation.candidates.map(candidate =>
  [candidate.id, { candidateId: candidate.id, fields: baseFields(candidate) }]));
function bulk(interpretation, rules, current = edits(interpretation)) {
  const draft = prepareBulkDraft(interpretation.candidates, rules, current, new Map(), validationCatalog(ledger), new Map(), today);
  const result = finishBulkDraft(draft, undefined, current);
  const next = new Map(current);
  for (const change of result.changes) next.set(change.id, change.after);
  return { result, next };
}
const simulate = (interpretation, selected) => simulateImport(base, {
  interpretation, at, selection: [...selected.values()].map(row => ({ ...row, reviewed: true })),
}, { at, id: "00000000-0000-4000-8000-" + String(++sessionIndex).padStart(12, "0") });
const blocked = result => result.preview.rows.filter(row => row.status !== "ready").map(row => row.issues.join(" "));
const results = [];
const pass = (name, detail) => { results.push(name); console.log("PASS", name, detail ?? ""); };

// 1. Cabeçalhos com sublinhado e sem "de": total_parcelas, parcela_atual, forma_pagamento, data_compra.
{
  const file = await csv([["2026-02-03", "2026-02", "Lâmpadas", "Casa", "despesa", "45,90", "Débito", "", "1", "1"]]);
  const mapping = Object.keys(file.regions[0].mapping);
  for (const field of ["operationDate", "period", "description", "category", "kind", "amount", "paymentMethod", "card", "part", "parts"])
    assert.ok(mapping.includes(field), "coluna não reconhecida: " + field + " em " + JSON.stringify(mapping));
  pass("cabeçalhos alternativos", mapping.join(", "));
}

// 2. "1 de 1" é compra à vista: sem parcelamento, tanto fora quanto dentro do cartão.
{
  const file = await csv([
    ["2026-02-03", "2026-02", "Lâmpadas", "Casa", "despesa", "45,90", "Débito", "", "1", "1"],
    ["2026-02-04", "2026-03", "Tomadas", "Casa", "despesa", "32,10", "Cartão de crédito", "Cartão Azul", "1", "1"],
  ]);
  const [cash, card] = file.candidates;
  assert.equal(cash.fields.nature.value, "expense");
  assert.equal(card.fields.nature.value, "card");
  for (const candidate of file.candidates) assert.equal(candidate.fields.installment.value, undefined, "1 de 1 virou parcela");
  const state = (await simulate(file, edits(file))).next;
  assert.ok(state, "linhas 1 de 1 deveriam gravar");
  assert.ok(state.entryLedger.purchases.every(row => row.installmentIds.length === 1), "1 de 1 gerou parcelamento");
  assert.deepEqual(state.entryLedger.operations.map(row => row.amountCents), [4590, 3210]);
  pass("parcela única", "duas linhas 1 de 1 gravadas como compra à vista");
}

// 3. Competência da compra no lugar da fatura: bloqueia sem ação; ação coletiva aplica a fatura do cartão com autorização.
{
  const rows = [["2026-04-10", "2026-04", "Cortina", "Casa", "despesa", "120,00", "Cartão de crédito", "Cartão Azul", "1", "1"],
    ["2026-04-26", "2026-04", "Tapete", "Casa", "despesa", "80,00", "Cartão de crédito", "Cartão Azul", "1", "1"],
    ["2026-04-12", "2026-05", "Persiana", "Casa", "despesa", "64,00", "Cartão de crédito", "Cartão Azul", "1", "1"]];
  const file = await csv(rows);
  const before = await simulate(file, edits(file));
  assert.equal(before.next, undefined);
  assert.equal(blocked(before).length, 2, JSON.stringify(blocked(before)));
  const unauthorized = bulk(file, { invoiceFromCard: true });
  assert.equal(unauthorized.result.changes.length, 0, "sem autorização nada muda");
  const { result, next } = bulk(file, { invoiceFromCard: true, authorizeInvoiceFromCard: true });
  assert.equal(result.fieldCounts.invoicePeriod, 2);
  const state = (await simulate(file, next)).next;
  assert.ok(state, JSON.stringify(blocked(await simulate(file, next))));
  assert.deepEqual(state.entryLedger.operations.map(row => row.period), ["2026-05", "2026-06", "2026-05"]);
  const automatic = prepareBulkDraft(file.candidates, { review: true, currency: "BRL" }, next, new Map(), validationCatalog(ledger), new Map(), today);
  assert.equal(automatic.reviews.size, 3, "competência igual à fatura do cartão resolve o aviso de mês diferente da compra");
  const pending = prepareBulkDraft(file.candidates, { review: true, currency: "BRL" }, edits(file), new Map(), validationCatalog(ledger), new Map(), today);
  assert.ok(pending.reviews.has(file.candidates[2].id), "competência igual à fatura não precisa da ação");
  const odd = await csv([["2026-04-14", "2026-07", "Varal", "Casa", "despesa", "20,00", "Cartão de crédito", "Cartão Azul", "1", "1"]]);
  const oddReview = prepareBulkDraft(odd.candidates, { review: true, currency: "BRL" }, edits(odd), new Map(), validationCatalog(ledger), new Map(), today);
  assert.equal(oddReview.reviews.size, 0, "competência diferente da compra e da fatura continua exigindo revisão");
  pass("fatura calculada pelo cartão", "10/04 → 2026-05 e 26/04 → 2026-06 só após autorização; competência igual à fatura aceita na revisão automática");
}

// 4. Parcelas da mesma compra: grupo completo vira uma compra com valor somado; grupo incompleto fica para revisão individual.
{
  const parts = [1, 2, 3].map(n => ["2026-05-12", "2026-0" + (5 + n), "Sofá", "Casa", "despesa", "333,34", "Cartão de crédito", "Cartão Azul", String(n), "3"]);
  const incomplete = [1, 2].map(n => ["2026-05-14", "2026-0" + (5 + n), "Estante", "Casa", "despesa", "150,00", "Cartão de crédito", "Cartão Azul", String(n), "4"]);
  const file = await csv([...parts, ...incomplete]);
  const before = await simulate(file, edits(file));
  assert.equal(before.next, undefined);
  const unauthorized = bulk(file, { invoiceFromCard: true, authorizeInvoiceFromCard: true, groupInstallments: true });
  assert.equal(unauthorized.result.fieldCounts.purchase, undefined, "sem autorização nada é agrupado");
  const { result, next } = bulk(file, { invoiceFromCard: true, authorizeInvoiceFromCard: true, groupInstallments: true, authorizeInstallments: true });
  assert.equal(result.fieldCounts.purchase, 3);
  assert.ok(result.incompatible >= 2, "grupo incompleto deve ficar como incompatível");
  const sofa = file.candidates.slice(0, 3).map(candidate => next.get(candidate.id).fields.purchase);
  assert.ok(sofa.every(value => value?.originalCents === 100002 && value.key === sofa[0].key));
  assert.ok(file.candidates.slice(3).every(candidate => !next.get(candidate.id).fields?.purchase));
  const onlySofa = new Map([...next].slice(0, 3));
  const state = (await simulate(file, onlySofa)).next;
  assert.ok(state, JSON.stringify(blocked(await simulate(file, onlySofa))));
  assert.equal(state.entryLedger.purchases.length, 1);
  assert.deepEqual([state.entryLedger.purchases[0].originalCents, state.entryLedger.purchases[0].contractedCents], [100002, 100002]);
  assert.deepEqual(state.entryLedger.operations.map(row => row.period), ["2026-06", "2026-07", "2026-08"]);
  const june = state.entryLedger.invoices.find(row => row.period === "2026-06");
  assert.equal(invoiceBalance(state.entryLedger, june.id).remaining, 33334);
  const withIncomplete = await simulate(file, next);
  assert.equal(withIncomplete.next, undefined, "parcelamento incompleto continua bloqueado");
  pass("agrupar parcelas", "Sofá 3x 333,34 → compra de 1.000,02 em 2026-06..08; Estante 2 de 4 segue bloqueada");
}

// 5. Valor zero continua bloqueado mesmo com as ações coletivas.
{
  const file = await csv([["2026-06-01", "2026-06", "Brinde", "Casa", "despesa", "0", "Débito", "", "1", "1"]]);
  const { next } = bulk(file, { invoiceFromCard: true, authorizeInvoiceFromCard: true, groupInstallments: true, authorizeInstallments: true });
  assert.equal((await simulate(file, next)).next, undefined);
  pass("valor zero bloqueado");
}

// 6. Etapa 6A · Juros: colunas reconhecidas; valor à vista pela coluna ou pela taxa, só com autorização.
{
  const header = HEADER + ";juros_pct;valor_a_vista";
  async function csvJuros(rows) {
    const bytes = new TextEncoder().encode([header, ...rows.map(row => row.join(";"))].join("\n"));
    const { result } = await readContent({ name: `juros-${fileIndex + 1}.csv`, index: ++fileIndex, size: bytes.length }, bytes);
    return interpret([result], { catalog });
  }
  const parts = (description, value, count, rate, original = "") => Array.from({ length: count }, (_, i) =>
    ["2026-05-20", "2026-0" + (6 + i), description, "Casa", "despesa", value, "Cartão de crédito", "Cartão Azul", String(i + 1), String(count), rate, original]);
  const byRate = await csvJuros(parts("Geladeira", "263,03", 4, "2"));
  const mapping = Object.keys(byRate.regions[0].mapping);
  assert.ok(mapping.includes("interestRate") && mapping.includes("originalAmount"), JSON.stringify(mapping));
  const group = { invoiceFromCard: true, authorizeInvoiceFromCard: true, groupInstallments: true, authorizeInstallments: true };
  const purchaseOf = (file, next) => next.get(file.candidates[0].id).fields.purchase.originalCents;
  assert.equal(purchaseOf(byRate, bulk(byRate, group).next), 105212, "sem a regra de juros, o valor à vista é a soma");
  assert.equal(purchaseOf(byRate, bulk(byRate, { ...group, interestFromRate: true }).next), 105212, "sem autorização, nada é calculado");
  const calculated = bulk(byRate, { ...group, interestFromRate: true, authorizeInterest: true });
  // Cálculo independente da tabela Price: P × (1 − 1,02^−4) / 0,02.
  const expected = Math.round(26303 * (1 - 1.02 ** -4) / 0.02);
  assert.equal(expected, 100155);
  assert.equal(purchaseOf(byRate, calculated.next), expected);
  assert.deepEqual([calculated.result.fieldCounts.interest, calculated.result.interestCents], [1, 105212 - expected]);
  const state = (await simulate(byRate, calculated.next)).next;
  assert.ok(state, JSON.stringify(blocked(await simulate(byRate, calculated.next))));
  const purchase = state.entryLedger.purchases.find(row => row.installmentIds.length === 4);
  assert.deepEqual([purchase.originalCents, purchase.contractedCents], [expected, 105212]);
  assert.equal(state.entryLedger.operations.reduce((total, row) => total + row.amountCents, 0), purchase.contractedCents);

  const written = await csvJuros(parts("Fogão", "100,00", 3, "1,5", "280,00"));
  const fromColumn = bulk(written, { ...group, interestFromRate: true, authorizeInterest: true });
  assert.equal(purchaseOf(written, fromColumn.next), 28000, "o valor à vista escrito na origem vence a taxa");
  assert.equal(purchaseOf(written, bulk(written, group).next), 28000, "o valor à vista escrito vale sem a regra de juros");

  const divergent = parts("Micro-ondas", "100,00", 3, "", "280,00");
  divergent[2][11] = "270,00";
  const conflict = await csvJuros(divergent);
  const refused = bulk(conflict, group);
  assert.ok(conflict.candidates.every(candidate => !refused.next.get(candidate.id).fields?.purchase), "valores à vista divergentes não agrupam");
  const above = await csvJuros(parts("Ventilador", "100,00", 3, "", "350,00"));
  assert.ok(above.candidates.every(candidate => !bulk(above, group).next.get(candidate.id).fields?.purchase), "valor à vista acima do total não agrupa");
  pass("juros", "Geladeira 4 × 263,03 a 2% → à vista 1.001,55 e total 1.052,12; coluna de valor à vista respeitada; divergências recusadas");
}

// 7. Etapa 6B · Reembolsos: pendentes, ligados à compra, só com autorização; linha de valor zero vira 2º reembolso.
{
  const header = HEADER + ";reembolso_valor;reembolso_pessoa";
  async function csvReembolso(rows) {
    const bytes = new TextEncoder().encode([header, ...rows.map(row => row.join(";"))].join("\n"));
    const { result } = await readContent({ name: `reembolso-${fileIndex + 1}.csv`, index: ++fileIndex, size: bytes.length }, bytes);
    return interpret([result], { catalog });
  }
  const card = (date, description, value, owed = "", person = "") =>
    [date, "2026-0" + (Number(date.slice(5, 7)) + 1), description, "Casa", "despesa", value, "Cartão de crédito", "Cartão Azul", "1", "1", owed, person];
  const file = await csvReembolso([
    card("2026-07-03", "Pizza", "300,00", "100,00", "João"),
    card("2026-07-03", "Pizza", "0", "50,00", "Maria"),
    ["2026-07-04", "2026-07", "Mercado", "Casa", "despesa", "80,00", "Débito", "", "1", "1", "30,00", "Ana"],
  ]);
  const mapping = Object.keys(file.regions[0].mapping);
  assert.ok(mapping.includes("reimbursementAmount") && mapping.includes("reimbursementPerson"), JSON.stringify(mapping));
  const before = await simulate(file, edits(file));
  assert.equal(before.next, undefined, "linha de valor zero bloqueia sem a ação");
  assert.equal(bulk(file, { reimbursementsFromSource: true }).result.changes.length, 0, "sem autorização nada muda");
  const { result, next } = bulk(file, { reimbursementsFromSource: true, authorizeReimbursements: true });
  assert.equal(result.fieldCounts.reimbursement, 3);
  assert.equal(next.get(file.candidates[1].id).fields.reimbursementOf, file.candidates[0].id);
  const simulated = await simulate(file, next);
  const state = simulated.next;
  assert.ok(state, JSON.stringify(blocked(simulated)));
  const l = state.entryLedger;
  const purchase = l.purchases.find(row => row.contractedCents === 30000);
  const owed = l.agreements.map(row => [row.terms.personLabel, row.terms.totalCents, row.purchaseId ?? null, row.origin]);
  assert.deepEqual(owed, [["João", 10000, purchase.id, "purchase"], ["Maria", 5000, purchase.id, "purchase"], ["Ana", 3000, null, "standalone"]]);
  const reimbursements = l.operations.filter(row => row.type === "reimbursement");
  assert.equal(reimbursements.length, 3);
  assert.ok(reimbursements.every(row => settled(l, row.id) === 0), "reembolso prometido não é dinheiro recebido");
  assert.equal(l.operations.filter(row => row.type === "card").length, 1, "a linha de valor zero não cria compra");
  assert.equal(accountVariation(l, "a"), -8000, "só a despesa paga no débito mexe no saldo");
  const back = (await simulateReversal(state, state.importHistory.batches[0].id, "2026-12-26T12:00:00.000Z")).next.entryLedger;
  assert.deepEqual([back.operations.length, back.claims.length, back.agreements.length, back.purchases.length], [0, 0, 0, 0]);

  const excess = await csvReembolso([card("2026-07-05", "Café", "20,00", "30,00", "João")]);
  const refused = await simulate(excess, bulk(excess, { reimbursementsFromSource: true, authorizeReimbursements: true }).next);
  assert.equal(refused.next, undefined);
  assert.match(blocked(refused).join(" "), /passam do valor da compra/);
  const orphan = await csvReembolso([card("2026-07-06", "Bolo", "0", "15,00", "Maria")]);
  const lonely = bulk(orphan, { reimbursementsFromSource: true, authorizeReimbursements: true });
  assert.equal(lonely.next.get(orphan.candidates[0].id).fields?.reimbursementOf, undefined, "sem a compra original, nada é ligado");
  pass("reembolsos", "Pizza R$ 300 com João R$ 100 e Maria R$ 50 pendentes; Ana R$ 30 avulso; excesso e linha órfã recusados; desfazer limpa tudo");
}

console.log(`PASS ${results.length} cenários de planilhas fora do padrão.`);
