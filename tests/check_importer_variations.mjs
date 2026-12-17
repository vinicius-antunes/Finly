// Variações de planilhas feitas à mão (dados sintéticos): cabeçalhos, datas, abas e descrições fora do padrão.
import assert from "node:assert/strict";
import { utils, write } from "@e965/xlsx";
import { rawText } from "../src/finance/importer/interpretation/normalize.ts";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
import { reviewedFields, rowProblems, validationCatalog } from "../src/finance/importer/integration/validate.ts";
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

console.log(`PASS ${results.length} variações de planilhas.`);
