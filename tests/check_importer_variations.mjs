// Variações de planilhas feitas à mão (dados sintéticos): cabeçalhos, datas, abas e descrições fora do padrão.
import assert from "node:assert/strict";
import { utils, write } from "@e965/xlsx";
import { rawText } from "../src/finance/importer/interpretation/normalize.ts";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { reviewedFields, rowProblems, validationCatalog } from "../src/finance/importer/integration/validate.ts";
import { simulateImport } from "../src/finance/importer/integration/prepare.ts";
import { invoiceBalance } from "../src/finance/entry-system/finance.ts";
import { undatedInvoiceFields } from "../src/finance/importer/integration/undated.ts";
import { empty } from "../src/finance/model.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";

const ledger = emptyLedgerDraft();
ledger.accounts.push({ id: "conta", name: "Conta Teste", type: "bank", archived: false },
  { id: "acc-azul", name: "Cartão Azul", type: "credit_card", archived: false });
ledger.cards.push({ id: "azul", accountId: "acc-azul", name: "Cartão Azul", closingDay: 6, dueDay: 15, onClosingDay: "next", limitCents: 900000 });
ledger.categories.push({ id: "tarifas", name: "Tarifas", archived: false, types: ["expense", "card"] });
const catalog = { accounts: ledger.accounts, cards: ledger.cards, categories: ledger.categories, today: "2026-12-20" };
const results = [];
const pass = (name, detail) => { results.push(name); console.log("PASS", name, detail ?? ""); };
let index = 0;
export async function csv(lines) {
  const bytes = new TextEncoder().encode(lines.join("\n"));
  const { result } = await readContent({ name: "variacao-" + (++index) + ".csv", index, size: bytes.length }, bytes);
  assert.equal(result.status, "read", JSON.stringify(result));
  return interpret([result], { catalog, today: "2026-12-20" });
}
export async function xlsx(sheets) {
  const book = utils.book_new();
  for (const [name, rows] of sheets) utils.book_append_sheet(book, utils.aoa_to_sheet(rows), name);
  const bytes = new Uint8Array(write(book, { type: "array", bookType: "xlsx" }));
  const { result } = await readContent({ name: "variacao-" + (++index) + ".xlsx", index, size: bytes.length }, bytes);
  assert.equal(result.status, "read", JSON.stringify(result));
  return interpret([result], { catalog, today: "2026-12-20" });
}
const mapped = file => Object.fromEntries(Object.entries(file.regions[0].mapping).map(([field, item]) => [field, item.value]));

// 1. Cabeçalhos abreviados, com unidade e truncados.
{
  const file = await csv(["Dt.;Hist.;Vlr (R$);Venc.;Categ;Qtd parc", "03/11/2026;Mercado;45,90;10/12/2026;Casa;1"]);
  assert.deepEqual(mapped(file), { operationDate: 1, description: 2, amount: 3, dueDate: 4, category: 5, parts: 6 });
  const other = await csv(["Data;Descrição;Valor R$;VENCIm", "03/11/2026;Padaria;12,00;10/12/2026"]);
  assert.deepEqual(mapped(other), { operationDate: 1, description: 2, amount: 3, dueDate: 4 });
  pass("cabeçalhos abreviados", "Dt., Hist., Vlr (R$), Venc., Categ, Qtd parc, Valor R$, VENCIm");
}

// 2. Datas com mês por extenso, ano com dois dígitos e coluna só com o dia.
{
  const file = await csv(["Data;Descrição;Valor", "13 de out;Livro;30,00", "14/out/26;Café;8,50", "15-outubro-2026;Pão;5,00", "16/10/26;Leite;6,00"]);
  const dates = file.candidates.map(c => c.fields.operationDate.value);
  assert.deepEqual(dates, [undefined, "2026-10-14", "2026-10-15", "2026-10-16"], "sem ano e sem pista de ano não inventa");
  const sheet = await xlsx([["Novembro 2026", [["Dia", "Descrição", "Valor"], [5, "Mercado", -120], ["17", "Farmácia", -30], ["2 de nov", "Feira", -15]]]]);
  assert.deepEqual(sheet.candidates.map(c => c.fields.operationDate.value), ["2026-11-05", "2026-11-17", "2026-11-02"]);
  assert.ok(sheet.candidates.every(c => c.fields.operationDate.confidence === "probable"), "dia completado pela aba pede conferência");
  pass("datas em outros formatos", "13 de out, 14/out/26, 15-outubro-2026, 16/10/26 e dia 5 na aba Novembro 2026");
}

// 3. Data escrita dentro da descrição, sem coluna de data.
{
  const file = await csv(["Descrição;Valor", "13/10/2026 MERCADO;45,90", "COMPRA 14/10/26 PADARIA;12,00", "20/10 CX ELETRONICO;100,00", "01/04 LOJA;50,00", "SEM DATA;9,00"]);
  const [mercado, padaria, caixa, loja, semData] = file.candidates;
  assert.equal(mercado.fields.operationDate.value, "2026-10-13");
  assert.equal(padaria.fields.operationDate.value, "2026-10-14");
  assert.ok(caixa.original.operationDate, "dd/mm no início vira data");
  assert.ok(!loja.original.operationDate, "01/04 LOJA continua parcela 1 de 4");
  assert.deepEqual(loja.fields.installment.value, { number: 1, count: 4 });
  assert.ok(!semData.original.operationDate);
  for (const row of [mercado, padaria, caixa]) assert.ok(row.issues.includes("Data lida dentro da descrição. Confira.") && row.needsReview);
  pass("data dentro da descrição", "13/10/2026 MERCADO, COMPRA 14/10/26, 20/10 CX; 01/04 LOJA segue parcela");
}

// 4. Aba só com o nome do mês: dia e mês ficam guardados, o ano é a única pergunta.
{
  const file = await xlsx([["Outubro", [["Dia", "Descrição", "Valor", "Conta"], [5, "Mercado", -120, "Conta Teste"], ["13/10", "Café", -8, "Conta Teste"]]]]);
  assert.deepEqual(file.candidates.map(c => c.yearless), [{ month: 10, day: 5 }, { month: 10, day: 13 }]);
  assert.ok(file.candidates.every(c => !c.fields.operationDate.value), "não inventa o ano");
  // A resposta "2026" no aviso vira data e competência de cada linha.
  const validation = validationCatalog(ledger);
  for (const candidate of file.candidates) {
    const { month, day } = candidate.yearless;
    const operationDate = `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const selected = { candidateId: candidate.id, fields: { operationDate, period: operationDate.slice(0, 7), nature: "expense", accountId: "conta" } };
    const problems = rowProblems({ candidate, fields: reviewedFields(candidate, selected), selected }, validation, "2026-12-20");
    assert.deepEqual(problems.map(p => p.message), [], candidate.id);
  }
  const dated = await xlsx([["Outubro 2026", [["Dia", "Descrição", "Valor"], [5, "Mercado", -120]]]]);
  assert.equal(dated.candidates[0].yearless, undefined, "com ano na aba não pergunta");
  pass("aba só com o nome do mês", "Outubro: dia 5 e 13/10 esperam só o ano");
}

// 5. Nome da aba como cartão ou conta, quando não há coluna própria.
{
  const file = await xlsx([
    ["Cartão Azul", [["Data", "Descrição", "Valor"], ["03/11/2026", "Livraria", -80]]],
    ["Nubank", [["Data", "Descrição", "Valor"], ["04/11/2026", "Salário", 3000]]],
    ["Plan3", [["Data", "Descrição", "Valor"], ["05/11/2026", "Feira", -20]]],
    ["Viagem", [["Data", "Descrição", "Valor", "Conta"], ["06/11/2026", "Hotel", -500, "Conta Teste"]]],
  ]);
  const [livro, salario, feira, hotel] = file.candidates;
  assert.equal(livro.fields.cardId.value, "azul");
  assert.equal(livro.fields.nature.value, "card");
  assert.equal(rawText(salario.original.account), "Nubank");
  assert.equal(feira.original.account, undefined, "Plan3 não é nome de conta");
  assert.equal(feira.original.card, undefined);
  assert.equal(hotel.fields.accountId.value, "conta", "coluna Conta vale mais que a aba");
  pass("nome da aba como cartão ou conta", "Cartão Azul, Nubank; Plan3 e Viagem ignorados");
}

// 6. Parcela no meio da descrição e "Parcela 2" sem total, numa fatura sem datas.
{
  const file = await xlsx([["Cartão Azul", [["Descrição", "Valor"], ["PARC 03/04 LOJA X", 100], ["ACADEMIA Parcela 2", 50],
    ["LOJA PARCELA 2 DE 5 Y", 30], ["MERCADO", 20], ["PARC. 1 PADARIA", 10]]]]);
  const parts = file.candidates.map(c => c.fields.installment.value);
  assert.deepEqual(parts, [{ number: 3, count: 4 }, { number: 2, count: undefined }, { number: 2, count: 5 }, undefined, undefined]);
  const base = empty();
  base.settings.salary = 0;
  base.entryLedger = structuredClone(ledger);
  const card = ledger.cards[0], at = "2026-12-20T12:00:00.000Z";
  const selection = file.candidates.map(c => ({ candidateId: c.id, reviewed: true,
    fields: { cardId: card.id, accountId: card.accountId, ...undatedInvoiceFields(c, card, "2026-11") } }));
  const out = await simulateImport(base, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000061" });
  assert.ok(out.next, JSON.stringify(out.preview.rows.filter(r => r.status !== "ready")));
  const notes = out.next.entryLedger.operations.map(op => [op.description, op.amountCents, op.note ?? ""]);
  assert.deepEqual(notes, [
    ["PARC 03/04 LOJA X", 10000, "Parcela 3 de 4 da compra original (só o valor desta fatura)"],
    ["ACADEMIA Parcela 2", 5000, "Parcela 2 (total de parcelas não informado na planilha) da compra original (só o valor desta fatura)"],
    ["LOJA PARCELA 2 DE 5 Y", 3000, "Parcela 2 de 5 da compra original (só o valor desta fatura)"],
    ["MERCADO", 2000, ""], ["PARC. 1 PADARIA", 1000, ""]]);
  pass("parcela no meio da descrição", "PARC 03/04 LOJA, PARCELA 2 DE 5, Parcela 2 sem total entra só com o valor da fatura");
}

// 7. Valor escrito na descrição diferente da coluna de valor.
{
  const issue = "O valor escrito na descrição difere da coluna de valor. Confira qual está certo.";
  const file = await csv(["Data;Descrição;Valor", "03/11/2026;LOJA 01/02 33,99;-33,99", "04/11/2026;UBER R$ 12,50;-15,00",
    "05/11/2026;MERCADO 1.234,56;-1234,56", "06/11/2026;PADARIA 10/11;-9,00"]);
  assert.deepEqual(file.candidates.map(c => c.issues.includes(issue)), [false, true, false, false]);
  assert.ok(file.candidates[1].needsReview);
  pass("valor na descrição diferente da coluna", "UBER R$ 12,50 com coluna 15,00 pede conferência");
}

// 8. Compras iguais de verdade: duas linhas idênticas ficam fora até a pessoa dizer que são compras diferentes.
{
  const file = await csv(["Data;Descrição;Valor;Conta", "03/11/2026;CAFÉ;-8,00;Conta Teste", "03/11/2026;CAFÉ;-8,00;Conta Teste", "04/11/2026;PÃO;-5,00;Conta Teste"]);
  const base = empty();
  base.settings.salary = 0;
  base.entryLedger = structuredClone(ledger);
  const at = "2026-12-20T12:00:00.000Z";
  const pick = extra => file.candidates.map(c => ({ candidateId: c.id, fields: { nature: "expense", accountId: "conta" }, ...extra }));
  const blocked = await simulateImport(base, { interpretation: file, at, selection: pick({}) }, { at, id: "00000000-0000-4000-8000-000000000081" });
  const second = blocked.preview.rows.find(r => r.candidateId === file.candidates[1].id);
  assert.equal(second.duplicate.status, "possible");
  assert.deepEqual(second.relatedCandidateIds, [file.candidates[0].id], "a repetição aponta para a outra linha da planilha");
  assert.equal(blocked.next, undefined);
  const both = await simulateImport(base, { interpretation: file, at, selection: pick({ reviewed: true, allowSimilar: true }) },
    { at, id: "00000000-0000-4000-8000-000000000082" });
  assert.ok(both.next, JSON.stringify(both.preview.rows.filter(r => r.status !== "ready")));
  assert.equal(both.next.entryLedger.operations.filter(op => op.description === "CAFÉ").length, 2);
  pass("compras iguais de verdade", "duas linhas CAFÉ 8,00 entram com \"São compras diferentes\"");
}

// 9. Tarifas do cartão vão para a categoria Tarifas quando ela existe.
{
  const file = await csv(["Data;Descrição;Valor;Cartão", "03/11/2026;IOF COMPRA INTERNACIONAL;-3,20;Cartão Azul", "03/11/2026;ANUIDADE DIFERENCIADA 03/12;-25,00;Cartão Azul",
    "04/11/2026;JUROS DE MORA;-4,10;Cartão Azul", "05/11/2026;LIVRARIA;-40,00;Cartão Azul"]);
  assert.deepEqual(file.candidates.map(c => c.fields.categoryId.value), ["tarifas", "tarifas", "tarifas", undefined]);
  assert.ok(file.candidates.slice(0, 3).every(c => c.fields.categoryId.confidence === "probable"));
  pass("tarifas do cartão", "IOF, anuidade e juros sugerem Tarifas");
}

// 10. Crédito e estorno numa fatura com datas: entra como crédito na fatura certa e abate o total.
{
  const file = await csv(["Data;Descrição;Valor;Cartão", "03/11/2026;LIVRARIA;80,00;Cartão Azul", "04/11/2026;MERCADO;120,00;Cartão Azul",
    "05/11/2026;ESTORNO LIVRARIA;-30,00;Cartão Azul"]);
  const credit = file.candidates.find(c => c.creditOnCard);
  assert.equal(credit.fields.description.value, "ESTORNO LIVRARIA");
  const base = empty();
  base.settings.salary = 0;
  base.entryLedger = structuredClone(ledger);
  const at = "2026-12-20T12:00:00.000Z";
  const selection = file.candidates.map(c => ({ candidateId: c.id, reviewed: true, fields: { nature: "card", cardId: "azul", accountId: "acc-azul", cardConfirmed: true } }));
  const out = await simulateImport(base, { interpretation: file, at, selection }, { at, id: "00000000-0000-4000-8000-000000000101" });
  assert.ok(out.next, JSON.stringify(out.preview.rows.filter(r => r.status !== "ready")));
  const ops = out.next.entryLedger.operations;
  const op = ops.find(o => o.credit);
  assert.deepEqual([op.amountCents, op.period, op.purchaseId], [3000, "2026-11", undefined], "05/11 com fechamento dia 6 vai para a fatura de 11/2026");
  const invoice = out.next.entryLedger.invoices.find(i => i.cardId === "azul" && i.period === "2026-11");
  assert.equal(invoiceBalance(out.next.entryLedger, invoice.id).total, 17000);
  assert.equal(out.preview.impact.periods.find(p => p.period === "2026-11").invoices, 17000, "o impacto mostra a fatura já abatida");
  pass("crédito na fatura com datas", "ESTORNO LIVRARIA -30,00 abate a fatura de 11/2026 (170,00)");
}

// 11. Arquivo ODS (LibreOffice / planilha do Google baixada como ODS), com proteção contra repetição gigante.
{
  const book = utils.book_new();
  const sheet = utils.aoa_to_sheet([["Data", "Descrição", "Valor", "Conta"], [new Date(Date.UTC(2026, 10, 3)), "Mercado", -45.9, "Conta Teste"],
    ["04/11/2026", "Salário", 3000, "Conta Teste"]], { cellDates: true });
  utils.book_append_sheet(book, sheet, "Novembro 2026");
  const bytes = new Uint8Array(write(book, { type: "array", bookType: "ods" }));
  const read = async (content, name = "planilha.ods") => (await readContent({ name, index: ++index, size: content.length }, content)).result;
  const result = await read(bytes);
  assert.equal(result.status, "read", JSON.stringify(result));
  const file = interpret([result], { catalog, today: "2026-12-20" });
  assert.deepEqual(file.candidates.map(c => [c.fields.operationDate.value, c.fields.amountCents.value, c.fields.accountId.value]),
    [["2026-11-03", -4590, "conta"], ["2026-11-04", 300000, "conta"]]);
  // Uma célula com valor repetida milhões de vezes é recusada antes de ser expandida.
  const parts = unzipSync(bytes);
  parts["content.xml"] = strToU8(strFromU8(parts["content.xml"]).replace("</table:table>",
    '<table:table-row table:number-rows-repeated="1000000"><table:table-cell office:value-type="float" office:value="1" table:number-columns-repeated="1000"><text:p>1</text:p></table:table-cell></table:table-row></table:table>'));
  const bomb = await read(zipSync(parts));
  assert.equal(bomb.status, "failed");
  assert.equal(bomb.code, "structure-limit");
  // Linhas vazias repetidas (comum no LibreOffice) continuam aceitas.
  parts["content.xml"] = strToU8(strFromU8(unzipSync(bytes)["content.xml"]).replace("</table:table>",
    '<table:table-row table:number-rows-repeated="1048000"><table:table-cell table:number-columns-repeated="1000"/></table:table-row></table:table>'));
  assert.equal((await read(zipSync(parts))).status, "read");
  const fake = await read(new TextEncoder().encode("Data;Valor"), "falso.ods");
  assert.equal(fake.code, "signature-mismatch");
  pass("arquivo ODS", "datas, valores e contas lidos; repetição gigante recusada");
}

console.log(`PASS ${results.length} variações de planilhas.`);
