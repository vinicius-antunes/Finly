// Planilha de gastos com uma tabela por cartão lado a lado, sem datas (dados sintéticos).
import assert from "node:assert/strict";
import { utils, write } from "@e965/xlsx";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { reviewedFields } from "../src/finance/importer/integration/validate.ts";
import { undatedCardRow, undatedInvoiceFields } from "../src/finance/importer/integration/undated.ts";
import { empty } from "../src/finance/model.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";
import { configureAccount } from "../src/finance/entry-system/catalog.ts";
import { configureCard } from "../src/finance/entry-system/credit/dates.ts";
import { invoiceBalance } from "../src/finance/entry-system/finance.ts";
import { simulateReversal } from "../src/finance/importer/integration/reversal.ts";

const at = "2026-12-20T12:00:00.000Z";
const base = empty();
base.settings.salary = 0;
const ledger = base.entryLedger = emptyLedgerDraft();
ledger.accounts.push({ id: "conta", name: "Conta Teste", type: "bank", archived: false },
  { id: "acc-azul", name: "Cartão Azul", type: "credit_card", archived: false },
  { id: "acc-verde", name: "Cartão Verde", type: "credit_card", archived: false });
ledger.cards.push({ id: "azul", accountId: "acc-azul", name: "Cartão Azul", closingDay: 6, dueDay: 15, onClosingDay: "next", limitCents: 900000 },
  { id: "verde", accountId: "acc-verde", name: "Cartão Verde", closingDay: 20, dueDay: 28, onClosingDay: "next", limitCents: 900000 });
const catalog = { accounts: ledger.accounts, cards: ledger.cards, categories: ledger.categories, today: "2026-12-20" };
const results = [];
const pass = (name, detail) => { results.push(name); console.log("PASS", name, detail ?? ""); };

// Resumo à esquerda (não é lançamento), duas tabelas de cartão lado a lado, títulos com fechamento, TOTAL e notas abaixo.
const rows = [
  [2026, null, null, null, "AZUL - FECHA DIA 06", null, null, "VERDE PLATINUM", null],
  [null, null, null, null, "HISTORICO", "VALORES", null, "HISTORICO", "VALORES"],
  ["RECEITA", "VENCIMENTO", "VALORES", null, "MERCADO CENTRAL", 120.5, null, "FARMACIA BOA", 45],
  ["SALARIO", 5, 3000, null, "LOJA DE MOVEIS 03/04", 250, null, "ACADEMIA 2-6", 99.9],
  [null, null, null, null, "PADARIA SOL", 18.75, null, "LIVRARIA 01 02", 60],
  ["PASSIVO", null, 1500, null, "AJUSTE CRED PARC", -0.01, null, null, 12.34],
  [null, null, null, null, "POSTO 7 ESTRELAS", 200, null, "TOTAL", 217.24],
  [null, null, null, null, "TOTAL", 589.24, null, null, 999],
];
const sheet = utils.aoa_to_sheet(rows);
const book = utils.book_new();
utils.book_append_sheet(book, sheet, "Plan1");
const bytes = new Uint8Array(write(book, { type: "array", bookType: "xlsx" }));
const { result } = await readContent({ name: "gastos-sinteticos.xlsx", index: 1, size: bytes.length }, bytes);
assert.equal(result.status, "read");
const file = interpret([result], { catalog, today: "2026-12-20" });

// 1. Cabeçalho no plural, duas tabelas lado a lado; o resumo da esquerda não vira tabela.
{
  assert.equal(file.regions.length, 2, JSON.stringify(file.regions.map(r => r.mapping)));
  assert.deepEqual(file.regions.map(r => [r.mapping.description.value, r.mapping.amount.value]), [[5, 6], [8, 9]]);
  assert.deepEqual(file.regions.map(r => r.title?.text), ["AZUL - FECHA DIA 06", "VERDE PLATINUM"]);
  pass("tabelas lado a lado", "HISTORICO/VALORES reconhecidos em 2 tabelas, resumo ATIVO/PASSIVO ignorado");
}

// 2. Cada tabela vira o cartão do título; o horário de fechamento sai do nome.
const [azul, verde] = file.regions.map(region => file.candidates.filter(candidate => candidate.regionId === region.id));
{
  assert.equal(azul.length, 5);
  assert.equal(verde.length, 4, "linha só com valor entra para revisão; nota abaixo do TOTAL não");
  assert.ok(file.candidates.every(candidate => candidate.fields.nature.value === "card"));
  assert.deepEqual([...new Set(azul.map(c => c.original.card.text))], ["AZUL"]);
  assert.deepEqual([...new Set(verde.map(c => c.original.card.text))], ["VERDE PLATINUM"]);
  assert.equal(verde[3].fields.description.value, undefined);
  assert.ok(file.ignored.some(item => item.reason === "Anotação abaixo do total da tabela."));
  pass("cartão pelo título", "AZUL e VERDE PLATINUM; 999 abaixo do TOTAL ignorado");
}

// 3. Parcela escrita na descrição em formatos variados; números soltos não viram parcela.
{
  const parts = Object.fromEntries(file.candidates.map(c => [c.fields.description.value ?? "-", c.fields.installment.value]));
  assert.deepEqual(parts["LOJA DE MOVEIS 03/04"], { number: 3, count: 4 });
  assert.deepEqual(parts["ACADEMIA 2-6"], { number: 2, count: 6 });
  assert.deepEqual(parts["LIVRARIA 01 02"], { number: 1, count: 2 });
  assert.equal(parts["POSTO 7 ESTRELAS"], undefined);
  pass("parcela no texto", "03/04, 2-6 e 01 02; 'POSTO 7 ESTRELAS' segue à vista");
}

// 4. TOTAL de cada tabela conferido com a soma das linhas.
{
  assert.deepEqual(file.tableTotals.map(t => [t.title, t.declaredCents, t.sumCents]),
    [["VERDE PLATINUM", 21724, 21724], ["AZUL - FECHA DIA 06", 58924, 58924]]);
  pass("conferência do TOTAL", "as duas tabelas batem");
}

// 5. Valor com sinal contrário vira crédito e fica fora do lote; o resto entra na fatura escolhida.
{
  const credit = azul.find(c => c.fields.amountCents.value === -1);
  assert.equal(credit.creditOnCard, true);
  const cards = { [file.regions[0].id]: ledger.cards[0], [file.regions[1].id]: ledger.cards[1] };
  const selection = file.candidates.filter(c => !c.creditOnCard).map(c => {
    const card = cards[c.regionId];
    const fields = reviewedFields(c, { candidateId: c.id, fields: { cardId: card.id, accountId: card.accountId } });
    assert.ok(undatedCardRow(c, fields));
    return { candidateId: c.id, reviewed: true, fields: { cardId: card.id, accountId: card.accountId,
      ...(fields.description ? {} : { description: "Sem descrição" }), ...undatedInvoiceFields(c, card, "2026-11") } };
  });
  const out = await simulateImport(base, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000001" });
  assert.ok(out.next, JSON.stringify(out.preview.rows.filter(r => r.status !== "ready")));
  const l = out.next.entryLedger;
  assert.equal(l.operations.length, 8);
  assert.ok(l.operations.every(op => op.type === "card" && op.period === "2026-11"));
  const sum = card => l.operations.filter(op => op.cardId === card).reduce((s, op) => s + op.amountCents, 0);
  assert.deepEqual([sum("azul"), sum("verde")], [58925, 21724], "fatura do Azul = TOTAL sem o crédito de R$ 0,01");
  const moveis = l.operations.find(op => op.description === "LOJA DE MOVEIS 03/04");
  assert.deepEqual([moveis.operationDate, moveis.amountCents, moveis.installmentCount], ["2026-11-05", 25000, 1],
    "parcela sozinha entra só com o valor desta fatura, sem recriar as outras");
  assert.equal(moveis.note, "Parcela 3 de 4 da compra original (só o valor desta fatura)");
  assert.equal(l.operations.find(op => op.cardId === "verde").operationDate, "2026-11-19");
  // Com o crédito no lote, a fatura do Azul fica igual ao TOTAL da planilha (58.924 = 58.925 - 1).
  const withCredit = await simulateImport(base, { interpretation: file, at, selection: [...selection, {
    candidateId: credit.id, reviewed: true, fields: { cardId: "azul", accountId: "acc-azul", ...undatedInvoiceFields(credit, ledger.cards[0], "2026-11") } }] },
    { at, id: "00000000-0000-4000-8000-000000000002" });
  assert.ok(withCredit.next, JSON.stringify(withCredit.preview.rows.filter(r => r.status !== "ready")));
  const creditOp = withCredit.next.entryLedger.operations.find(op => op.credit);
  assert.deepEqual([creditOp.amountCents, creditOp.period, creditOp.purchaseId], [1, "2026-11", undefined]);
  const azulInvoice = withCredit.next.entryLedger.invoices.find(i => i.cardId === "azul" && i.period === "2026-11");
  assert.equal(invoiceBalance(withCredit.next.entryLedger, azulInvoice.id).total, 58924);
  const undone = (await simulateReversal(withCredit.next, withCredit.next.importHistory.batches[0].id, "2026-12-21T12:00:00.000Z")).next.entryLedger;
  assert.deepEqual([undone.operations.length, undone.purchases.length], [0, 0], "desfazer remove também o crédito");
  const back = (await simulateReversal(out.next, out.next.importHistory.batches[0].id, "2026-12-21T12:00:00.000Z")).next.entryLedger;
  assert.deepEqual([back.operations.length, back.purchases.length], [0, 0]);
  const capped = undatedInvoiceFields(azul[0], ledger.cards[0], "2026-12", "2026-12-03");
  assert.equal(capped.operationDate, "2026-12-03", "compra listada não fica com data no futuro");
  assert.equal(undatedInvoiceFields(azul[0], ledger.cards[0], "2027-02", "2026-12-03").operationDate, "2027-02-05", "fatura toda no futuro usa o fim do ciclo");
  pass("fatura sem datas", "8 compras em 11/2026; com o crédito a fatura bate com o TOTAL; desfazer limpa tudo");
}

// 6. Cartão criado no Importador só com o fechamento lido do título (sem vencimento): a compra entra na fatura escolhida.
{
  const fresh = empty();
  fresh.settings.salary = 0;
  let draft = fresh.entryLedger = emptyLedgerDraft();
  draft = configureCard(configureAccount(draft, { id: "acc-novo", name: "AZUL", type: "credit_card", archived: false }),
    { id: "novo", accountId: "acc-novo", name: "AZUL", closingDay: 6 });
  fresh.entryLedger = draft;
  const card = draft.cards[0];
  const selection = azul.filter(c => !c.creditOnCard).map(c => ({ candidateId: c.id, reviewed: true,
    fields: { cardId: "novo", accountId: "acc-novo", ...undatedInvoiceFields(c, card, "2026-11") } }));
  assert.equal(selection[0].fields.operationDate, "2026-11-01");
  const out = await simulateImport(fresh, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000003" });
  assert.ok(out.next, JSON.stringify(out.preview.rows.filter(r => r.status !== "ready")));
  assert.ok(out.next.entryLedger.operations.every(op => op.period === "2026-11" && op.cardId === "novo"));
  assert.equal(out.next.entryLedger.operations.reduce((s, op) => s + op.amountCents, 0), 58925);
  pass("cartão criado sem vencimento", "4 compras em 11/2026 no cartão novo");
}

// 7. Saldo trazido de outra fatura não vira compra, mas continua na conferência do TOTAL.
{
  const book7 = utils.book_new();
  utils.book_append_sheet(book7, utils.aoa_to_sheet([
    ["AZUL - FECHA DIA 06", null, null, "VERDE", null],
    ["HISTORICO", "VALORES", null, "HISTORICO", "VALORES"],
    ["MERCADO", 100, null, "Saldo anterior", 50],
    ["fatura passada", 300, null, "LIVRARIA", 20],
    ["Saldo da fatura anterior", 40, null, "TOTAL", 70],
    ["TOTAL", 440, null, null, null],
  ]), "Plan1");
  const raw = new Uint8Array(write(book7, { type: "array", bookType: "xlsx" }));
  const read7 = (await readContent({ name: "saldo-anterior.xlsx", index: 7, size: raw.length }, raw)).result;
  const file7 = interpret([read7], { catalog });
  assert.deepEqual(file7.candidates.map(c => c.fields.description.value), ["MERCADO", "LIVRARIA"]);
  assert.equal(file7.ignored.filter(item => item.reason === "Saldo de fatura anterior: não é compra nova.").length, 3);
  assert.deepEqual(file7.tableTotals.map(t => [t.title, t.declaredCents, t.sumCents, t.carriedCents]),
    [["VERDE", 7000, 7000, 5000], ["AZUL - FECHA DIA 06", 44000, 44000, 34000]]);
  pass("fatura passada", "3 saldos fora da importação; os dois TOTAIS continuam batendo");
}

console.log(`PASS ${results.length} cenários de tabelas lado a lado sem data.`);
