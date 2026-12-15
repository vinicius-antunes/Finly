import assert from "node:assert/strict";
import { utils, write } from "@e965/xlsx";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { dateValue, monetary } from "../src/finance/importer/interpretation/normalize.ts";
import { bankOfx, cardOfx } from "./fixtures/importer.mjs";

const utf8 = new TextEncoder();
let fileIndex = 0;
async function file(name, source) {
  const bytes = typeof source === "string" ? utf8.encode(source) : source;
  const { result } = await readContent({ index: ++fileIndex, name, size: bytes.length }, bytes);
  assert.equal(result.status, "read", JSON.stringify(result));
  return result;
}
const encode = (wb, bookType = "xlsx") => new Uint8Array(write(wb, { type: "array", bookType, cellStyles: true }));
function workbook(sheets, date1904 = false) {
  const wb = utils.book_new();
  wb.Workbook = { WBProps: { date1904 } };
  for (const [name, data] of sheets) utils.book_append_sheet(wb, data, name);
  return wb;
}

const monthNames = ["Janeiro", "Fev", "Março", "Abril", "Mai", "Junho", "Jul", "Agosto", "Set", "Outubro", "Nov", "Dezembro"];
const months = monthNames.map((name, i) => {
  const month = String(i + 1).padStart(2, "0");
  const sheet = utils.aoa_to_sheet([
    ["Ano 2026"], [], [null, "Data", "Descrição", "Débito", "Crédito", "Moeda"],
    [null, "08/" + month, "Supermercado fictício", i + 10.25, null, "BRL"],
    [null, "15/" + month, "Salário sintético", null, i + 100.5, "BRL"],
    [null, null, "Subtotal", 1000, 2000, "BRL"],
  ]);
  return [name, sheet];
});
const annualFile = await file("Anual.xlsx", encode(workbook(months)));
const categories = [
  { id: "market", name: "Mercado", archived: false, types: ["expense"] },
  { id: "my-health", name: "Bem-estar pessoal", previousNames: ["Farmácia"], archived: false, types: ["expense"] },
  { id: "salary", name: "Receitas", archived: false, types: ["income"] },
];
const catalog = { categories,
  accounts: [
    { id: "origin", name: "Conta Azul", aliases: ["000123"], type: "bank", archived: false },
    { id: "second", name: "Conta Azul", type: "bank", archived: false },
    { id: "dest", name: "Poupança Verda", type: "savings", archived: false },
  ],
  cards: [{ id: "card-1", name: "Cartão Cinza", aliases: ["fake-card"], archived: false },
    { id: "card-2", name: "Cartão Cinza", archived: false }],
  categoryRules: [{ contains: "drogaria íris", categoryId: "my-health" }],
};
const annual = interpret([annualFile], { catalog });
assert.equal(annual.regions.length, 12);
assert.equal(annual.candidates.length, 24);
assert.equal(annual.ignored.filter(row => row.reason.includes("subtotal")).length, 12);
for (let i=0; i<12; i++) {
  const expectedPeriod = "2026-" + String(i + 1).padStart(2, "0");
  assert.equal(annual.periods[i].period, expectedPeriod);
  assert.equal(annual.periods[i].candidateIds.length, 2);
  assert.deepEqual(annual.periods[i].totals.expense, {
    count: 1, signedCents: String(-(1025 + 100*i)), absoluteCents: String(1025 + 100*i),
  });
  assert.deepEqual(annual.periods[i].totals.income, {
    count: 1, signedCents: String(10050 + 100*i), absoluteCents: String(10050 + 100*i),
  });
  assert.equal(annual.candidates[i*2].fields.operationDate.value, expectedPeriod + "-08");
  assert.equal(annual.candidates[i*2].fields.categoryId.value, "market");
  assert.equal(annual.candidates[i*2+1].fields.categoryId.value, "salary");
}
assert.equal(annual.totals.expense.signedCents, "-18900");
assert.equal(annual.totals.income.signedCents, "127200");
assert.deepEqual(annual.years, [{ year: "2026", periods: annual.periods.map(group => group.period),
  count: 24, totals: annual.totals }]);
assert.equal(annual.candidates[0].fields.operationDate.sources[0].at.row, 4);

const mixed = await file("Misto.csv", [
  "Referência sintética",
  "Data;Descrição;Valor;Tipo;Categoria;Conta de origem;Conta de destino;Cartão;Pagamento;Situação;Moeda;Competência da fatura",
  "31/12/2023;Pagamento da fatura;250,00;Saída;;;;Cartão Cinza;31/12/2023;Pendente;BRL;2023-12",
  "2024-02-29;Transferência TED;1250,50;;;Conta Azul;Poupança Verda;;;;BRL",
  "2025-01-05;PIX para pessoa;−250,00;;;;;;;;BRL",
  "2026-01-20;Estorno de compra;(29,95);Estorno;;;;;;;BRL",
  "2027-01-02;Reembolso viagem;100,00;Reembolso;;;;;;;BRL",
  "2027-02-02;Drogaria Íris;−12,35;Despesa;;;;;;;BRL",
  "2027-04-02;Farmácia bairro;−50,00;Despesa;Farmácia;;;;;;BRL",
  "2027-05-02;Compra 2/6;50,00;;;;;Cartão Cinza;;;BRL;2027-06",
  "2027-06-02;Parcela 03 de 12;40,00;;;;;Cartão Cinza;;;BRL;2027-07",
  "2027-07-02;Coluna auxiliar;30,00;;;;;Cartão Cinza;;;;2027-08",
  "Data;Estabelecimento;Valor;Parcela atual;Moeda",
  "2028-05-25;Notebook fictício;-50,00;4;BRL",
  "2029-01-01;Subtotal;3.000,00",
  "2030-01-06;Saldo anterior;1.000,00",
].join("\n"));
const mixedOutput = interpret([mixed], { catalog });
assert.deepEqual(mixedOutput.candidates.slice(0, 9).map(c => c.fields.nature.value),
  ["invoice-payment", "transfer", "expense", "reversal", "reimbursement", "expense", "expense", "card", "card"]);
const [payment, transfer, pix, reversal, reimbursement, learned, custom, installment] = mixedOutput.candidates;
assert.equal(payment.fields.settlementDate.value, "2023-12-31");
assert.equal(payment.fields.status.value, "pending");
assert.equal(payment.fields.cardId.value, undefined);
assert.match(payment.fields.cardId.reason, /mais de um cadastro/);
assert.equal(transfer.fields.accountId.value, undefined);
assert.equal(transfer.fields.destinationId.value, "dest");
// PIX é só o meio de pagamento: o sinal negativo diz que o dinheiro saiu.
assert.ok(transfer.needsReview);
assert.equal(pix.fields.nature.reason, "Valor negativo: saída.");
assert.equal(reversal.fields.amountCents.value, -2995);
assert.equal(reimbursement.fields.status.value, undefined);
assert.equal(learned.fields.categoryId.value, "my-health");
assert.equal(custom.fields.categoryId.value, "my-health");
assert.deepEqual(installment.fields.installment.value, { number: 2, count: 6 });
assert.equal(installment.fields.invoicePeriod.value, "2027-06");
assert.equal(installment.fields.period.value, "2027-05");
assert.equal(mixedOutput.candidates.at(-1).fields.installment.value.number, 4);
assert.ok(mixedOutput.candidates.at(-1).needsReview);
assert.equal(mixedOutput.regions.length, 2);
assert.deepEqual(mixedOutput.years.map(group => group.year), ["2023", "2024", "2025", "2026", "2027", "2028"]);
assert.equal(mixedOutput.totals["invoice-payment"].absoluteCents, "25000");
assert.equal(mixedOutput.totals.expense.absoluteCents, "36235"); // inclui o PIX de saída

const sections = interpret([await file("Seções.csv", [
  "Receitas", "Data;Descrição;Valor;Moeda", "2026-09-01;Repasse;10,00;BRL",
  "Despesas", "2026-09-02;Compras;3,00;BRL", "2026-09-03;Saldo em 03/09;7,00;BRL",
].join("\n"))]);
assert.deepEqual(sections.candidates.map(c => c.fields.nature.value), ["income", "expense"]);
assert.equal(sections.totals.expense.absoluteCents, "300");

const leftRight = utils.aoa_to_sheet([
  ["Janeiro 2026"], [],
  [null, "Data", "Financeiro", null, null, null, "Date", "Description", "Amount", "Type"],
  [null, "Compra", "Débito", "Crédito", "Descrição"],
  [null, "03/01", 20, null, "Conta sintética", null, "01/31/2026", "Second table", "2.25", "Expense"],
  [null, "04/01", null, 65, "Receita sintética", null, "01/27/2026", "Deposit", "100.05", "Income"],
  [null, "05/01", 1, null, "Registro oculto"],
]);
leftRight["!merges"] = [utils.decode_range("C3:D3")];
leftRight["!rows"] = [,,,,,,{ hidden: true }];
const regions = interpret([await file("Regiões.xlsx", encode(workbook([["2026-01", leftRight]])))]);
assert.equal(regions.regions.length, 2);
assert.deepEqual(regions.regions[1].headerRows, [3, 4]);
assert.equal(regions.candidates.length, 5);
assert.ok(regions.candidates.find(c => c.fields.description.value === "Registro oculto").hidden);
assert.equal(regions.totals.expense.absoluteCents, "2225");

const chronological = utils.aoa_to_sheet([
  ["Data", "Descrição", "Valor", "Tipo", "Moeda"],
  ["01/02", "Dia ambíguo", "1,250", "Despesa", "BRL"],
  ["2025-04-15", "Fora da aba", "1,250.50", "Receita", "BRL"],
  ["2026-01", "Somente mês", "1250.50", "Receita", "BRL"],
  ["2026-06-15", "Precisão excessiva", "1,2345", "Despesa", "BRL"],
  ["2026-09-15", "Outra moeda", "54.12", "Despesa", "USD"],
  ["2026-01-31", "Sem valor", null, "Despesa", "BRL"],
  ["1996-12-31", "Histórico", "1250,50", "Receita", "BRL"],
]);
const dates = interpret([await file("Datas.xlsx", encode(workbook([["2026", chronological]])))]);
assert.equal(dates.candidates.length, 7);
// Dia e mês ambíguos seguem o padrão brasileiro (dia/mês); sem ano na célula, o ano da aba fica como provável.
assert.equal(dates.candidates[0].fields.operationDate.value, "2026-02-01");
assert.equal(dates.candidates[0].fields.operationDate.confidence, "probable");
assert.equal(dates.candidates[0].fields.amountCents.value, undefined);
assert.ok(dates.candidates[1].issues.some(s => s.includes("diverge")));
assert.equal(dates.candidates[2].fields.period.value, "2026-01");
assert.equal(dates.candidates[2].fields.operationDate.value, undefined);
assert.equal(dates.candidates[3].fields.amountCents.value, undefined);
assert.equal(dates.candidates[4].fields.currency.confidence, "insufficient");
assert.equal(dates.candidates[5].confidence, "insufficient");
assert.equal(dates.candidates[6].fields.period.value, "1996-12");
assert.equal(dates.candidates[6].confidence, "insufficient");

for (const [format, date1904, serial, expected] of [["xlsx", false, 45292, "2024-01-01"], ["xls", true, 1, "1904-01-02"]]) {
  const sheet = utils.aoa_to_sheet([["Data", "Descrição", "Valor", "Tipo"], [serial, "Célula de data", 10, "Receita"]]);
  sheet.A2.z = "dd/mm/yyyy";
  const value = interpret([await file("Serial." + format, encode(workbook([["Dados", sheet]], date1904), format))]);
  assert.equal(value.candidates[0].fields.operationDate.value, expected);
}
const valueSource = raw => ({ file: annualFile.file, raw });
assert.equal(dateValue(valueSource(60), { excel: true, system: 1900 }).value, undefined);
assert.equal(dateValue(valueSource("29/02/2025")).value, undefined);
assert.equal(dateValue(valueSource("12/31/2025")).value.day, "2025-12-31");
assert.equal(dateValue(valueSource("3/4")).value, undefined);
assert.equal(monetary(valueSource("12BRL34")).value, undefined);
for (const [input, cents] of [["R$ 1.250,50", 125050], ["1250,50", 125050], ["1,250.50", 125050], ["1250.50", 125050],
  ["−250,00", -25000], ["(250,00)", -25000], ["90.071.992.547.409,91", 9007199254740991], ["R$ 90.071.992.547.409,92", undefined]])
  assert.equal(monetary(valueSource(input)).value, cents, input);

const freeform = await file("Sem cabeçalho.csv", "2025-02-01;despesa avulsa;-7,50\n2027-03-03;compra local;-2,50");
const free = interpret([freeform]);
assert.equal(free.candidates.length, 2);
assert.ok(free.candidates.every(c => c.needsReview));
const remap = interpret([freeform], { mappings: [{ fileIndex: freeform.file.index, sheetIndex: 1, headerRow: 0,
  columns: { operationDate: 1, description: 2, amount: 3 } }] });
assert.equal(remap.candidates[0].fields.amountCents.value, -750);

const banking = await file("Banco.ofx", bankOfx), cards = await file("Cartão.ofx", cardOfx);
const batch = interpret([annualFile, banking, cards, { file: { index: 20, name: "inválido.csv", size: 0 }, status: "failed", code: "empty-file" }], { catalog });
assert.equal(batch.candidates.length, 26);
assert.equal(batch.files.at(-1).code, "empty-file");
const [bank, card] = batch.candidates.slice(-2);
assert.equal(bank.fields.institution.value, "Banco Sintético");
assert.equal(bank.externalIds[0].text, "bank-001");
assert.equal(bank.fields.postingDate.value, "2024-01-04");
assert.equal(bank.fields.operationDate.value, "2024-01-03");
assert.equal(bank.fields.accountId.value, "origin");
assert.equal(card.fields.cardId.value, "card-1");
assert.equal(card.fields.nature.value, "card");
assert.equal(card.fields.postingDate.value, "2025-03-01");
assert.equal(card.fields.settlementDate.value, undefined);
assert.equal(batch.statements[1].balances[0].text, "-234.56");

const correction = new TextDecoder().decode(cardOfx).replace("</REFNUM>",
  "</REFNUM><REVERSALFITID>Compra-original</REVERSALFITID><CORRECTFITID>Corrigida</CORRECTFITID><DTAVAIL>20250302</DTAVAIL>");
const corrected = interpret([await file("Correção.ofx", correction)]).candidates[0];
assert.equal(corrected.fields.nature.value, "reversal");
assert.ok(corrected.externalIds.some(field => field.text === "Corrigida"));
assert.equal(corrected.fields.availabilityDate.value, "2025-03-02");
assert.equal(corrected.fields.settlementDate.value, undefined);
assert.ok(corrected.needsReview);

const hiddenWorkbook = workbook([["Visível", chronological], ["Oculta", chronological]]);
utils.book_set_sheet_visibility(hiddenWorkbook, 1, 1);
const hidden = interpret([await file("Oculta.xlsx", encode(hiddenWorkbook))]);
assert.equal(hidden.candidates.filter(c => c.hidden).length, 7);
assert.equal(hidden.totals.income.count, 3);
const large = await file("extenso.csv", "Data;Descrição;Valor\n" + "2024-01-01;Dado sintético;-12,34\n".repeat(40_000));
let writes = 0;
globalThis.localStorage = { getItem: () => '{"revision":42}', setItem: () => writes++, removeItem: () => writes++ };
const start = performance.now();
const extensive = interpret([large]);
const elapsed = Math.round(performance.now() - start);
assert.equal(extensive.candidates.length, 40_000);
assert.equal(extensive.totals.expense.signedCents, "-49360000");
assert.equal(extensive.counts.rowsRead, 40001);
assert.equal(globalThis.localStorage.getItem("finly-v2"), '{"revision":42}');
assert.equal(writes, 0);
const abort = new AbortController();
assert.throws(() => interpret([large], {}, () => abort.abort(), abort.signal), { name: "AbortError" });
console.log(`PASS interpretação: 24 registros e 12 competências anuais, planilhas mistas, limites, OFX e catálogo. 40.000 candidatos em ${elapsed} ms no Node.`);
