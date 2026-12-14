import assert from "node:assert/strict";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { readContent } from "../src/finance/importer/read.ts";
import { limits } from "../src/finance/importer/limits.ts";
import { bankOfx, cardOfx, changeWorkbook, workbook } from "./fixtures/importer.mjs";

import { empty } from "../src/finance/model.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";

const state = empty();
state.entryLedger = emptyLedgerDraft();
const raw = JSON.stringify(state);
const writes = [];
globalThis.localStorage = {
  getItem: key => key === "finly-v2" ? raw : null,
  setItem: (...args) => writes.push(args),
  removeItem: (...args) => writes.push(args),
};
const modelSnapshot = () => [globalThis.localStorage.getItem("finly-v2"), [...writes]];

const baseline = modelSnapshot();
const run = (name, bytes, capacity) => readContent({ name, index: 1, size: bytes.length }, bytes, capacity);
async function parsed(name, bytes) {
  const { result } = await run(name, bytes);
  assert.equal(result.status, "read", JSON.stringify(result));
  return result;
}
async function fails(name, bytes, code) {
  const { result } = await run(name, bytes);
  assert.equal(result.status, "failed");
  assert.equal(result.code, code);
}

for (const format of ["xlsx", "xls"]) {
  const data = workbook(format);
  const received = await parsed("Ano fictício." + format, data);
  const { content } = received;
  assert.equal(content.format, format);
  assert.equal(content.dateSystem, 1900);
  assert.deepEqual(content.sheets.map(s => s.name), Array.from({ length: 12 }, (_, i) => String(i+1).padStart(2,"0")));
  const first = content.sheets[0];
  assert.deepEqual(first.merges, [{ start: { row: 1, column: 1 }, end: { row: 1, column: 4 } }]);
  assert.equal(content.sheets[11].visibility, "very-hidden");
  assert.deepEqual(first.hiddenRows, [5]);
  assert.deepEqual(first.hiddenColumns, [1]);
  assert.ok(!first.rows.some(row => row.row === 2) || first.rows.find(row => row.row === 2).cells.every(c => c.kind === "empty"));
  const cell = (r, c) => first.rows.find(row => row.row === r).cells.find(cell => cell.column === c);
  assert.equal(cell(3, 2).value, "Data");
  assert.deepEqual([cell(4, 2).kind, cell(4, 2).value], ["excel-date", 45292]);
  assert.equal(cell(4, 4).value, -1250.5);
  assert.equal(cell(6, 4).value, -1250.5);
  assert.equal(cell(8, 2).value, "Outra tabela");
  assert.equal(cell(8, 4).value, "01/02");
  assert.equal(cell(9, 3).value, "30/12/2023");
  assert.equal(cell(10, 3).value, "02/01/2025");
  assert.equal(cell(10, 4).value, "=texto inerte");
  if (format === "xlsx") {
    assert.equal(cell(6, 4).formula, "SUM(D4:D5)");
    assert.equal(cell(7, 4).formula, "SUM(D4:D6)");
    assert.equal(cell(7, 4).value, null);
    assert.ok(received.diagnostics.some(d => d.code === "formula-cache-missing" && d.sheet === 1 && d.at.row === 7));
  } else {
    assert.equal(cell(6, 4).formula, "1");
    assert.equal(cell(7, 4).formula, "1");
    assert.equal(cell(7, 4).value, "");
    assert.ok(received.diagnostics.some(d => d.code === "formula-cache-blank" && d.sheet === 1 && d.at.row === 7));
  }
}

for (const format of ["xlsx", "xls"]) {
  const dated = (await parsed("1904." + format, workbook(format, true))).content;
  assert.equal(dated.dateSystem, 1904);
  assert.equal(dated.sheets[0].rows.find(r => r.row === 4).cells[0].value, 1);
}
const csv = await parsed("Brasil.csv", strToU8('\uFEFFTítulo\r\nData;Descrição;Valor\r\n02/03;"Café; ""pão""\r\nextra";"1.250,50"\r\n\r\n04/01/2023;linha irregular'));
assert.equal(csv.content.encoding, "utf-8");
assert.equal(csv.content.delimiter, ";");
assert.deepEqual(csv.content.sheets[0].rows[2].cells.map(c => c.value), ["02/03", 'Café; "pão"\r\nextra', "1.250,50"]);
assert.equal(csv.content.sheets[0].rows[4].sourceLine, 6);
assert.ok(csv.diagnostics.some(d => d.code === "irregular-columns"));
assert.equal((await parsed("us.csv", strToU8('2025-01-01,"A,B",-10.50'))).content.delimiter, ",");
assert.equal((await parsed("tab.csv", strToU8('Dia\tDescrição\tValor\n1\ttexto\t42'))).content.delimiter, "\t");
const legacy = await parsed("1252.csv", Uint8Array.from([97, 59, 233, 10, 98, 59, 99]));
assert.equal(legacy.content.encoding, "windows-1252");
assert.ok(legacy.diagnostics.some(d => d.code === "encoding-ambiguous"));
assert.ok((await parsed("delimitador.csv", strToU8("a,b;c\nx,y;z"))).diagnostics.some(d => d.code === "delimiter-ambiguous"));
const utf16 = new Uint8Array(Buffer.from("\uFEFFdia\tvalor\n01/02\t12", "utf16le"));
assert.equal((await parsed("utf16.csv", utf16)).content.encoding, "utf-16le");

const bank = (await parsed("Banco.ofx", bankOfx)).content;
assert.equal(bank.syntax, "sgml");
assert.equal(bank.encoding, "windows-1252");
assert.equal(bank.fields.find(f => f.path.at(-1) === "ORG").value, "Banco Sintético");
assert.equal(bank.statements[0].kind, "bank");
assert.equal(bank.statements[0].fields.find(f => f.path.at(-1) === "ACCTID").value, "000123");
assert.equal(bank.statements[0].balances[0].value, "1234.56");
assert.equal(bank.statements[0].transactions.length, 1);
assert.equal(bank.statements[0].transactions[0].externalIds[0].value, "bank-001");
assert.deepEqual(bank.statements[0].transactions[0].fields.filter(f => f.path.at(-1).startsWith("DT")).map(f => f.value),
  ["20240104010203[-3:BRT]", "20240103"]);
const card = (await parsed("Cartão.ofx", cardOfx)).content;
assert.equal(card.syntax, "xml");
assert.equal(card.statements[0].kind, "credit-card");
assert.equal(card.statements[0].fields.find(f => f.path.at(-1) === "ACCTID").value, "fake-card");
assert.deepEqual(card.statements[0].transactions[0].externalIds.map(f => f.value), ["card-001", "ref-x"]);
assert.equal(card.statements[0].transactions[0].fields.find(f => f.path.at(-1) === "MEMO").value, "Peça & revisão ç");
assert.equal(card.statements[0].balances[0].value, "-234.56");

await fails("vazio.csv", new Uint8Array(), "empty-file");
await fails("formato.json", strToU8("{}"), "unsupported-format");
await fails("planilha.xlsm", workbook(), "unsupported-format");
await fails("errado.xlsx", cardOfx, "signature-mismatch");
await fails("errado.xls", workbook("xlsx"), "signature-mismatch");
await fails("errado.csv", bankOfx, "signature-mismatch");
await fails("truncado.xlsx", workbook().subarray(0, 500), "invalid-file");
await fails("truncado.xls", workbook("xls").subarray(0, 500), "invalid-file");
const cyclic = workbook("xls");
const ole = new DataView(cyclic.buffer, cyclic.byteOffset, cyclic.length);
const directorySector = ole.getUint32(48, true), fatSector = ole.getUint32(76, true);
ole.setUint32((fatSector + 1) * 512 + directorySector * 4, directorySector, true);
await fails("fat-circular.xls", cyclic, "invalid-file");
await fails("quebrado.ofx", cardOfx.subarray(0, 400), "invalid-file");
await fails("aspas.csv", strToU8('"a,b;c'), "invalid-file");
await fails("entidade.ofx", strToU8(strFromU8(cardOfx).replace("<OFX>", '<!DOCTYPE OFX SYSTEM "https://example.invalid/external"><OFX>')), "unsafe-content");
await fails("colunas.xlsx", changeWorkbook(workbook(), xml => xml.replace(/ max="\d+"/, ' max="4294967295"')), "structure-limit");
const parts = unzipSync(workbook());
parts["../aviso.xml"] = strToU8("<aviso/>");
await fails("caminho.xlsx", zipSync(parts), "unsafe-content");
delete parts["../aviso.xml"];
parts["xl/inflado.xml"] = new Uint8Array(limits.expandedBytes + 1).fill(65);
await fails("compactado.xlsx", zipSync(parts, { level: 9 }), "expanded-limit");
const forged = zipSync({ "[Content_Types].xml": new Uint8Array(8192).fill(65) });
const zip = new DataView(forged.buffer);
zip.setUint32(22, 16, true);
const central = zip.getUint32(forged.length - 6, true);
zip.setUint32(central + 24, 16, true);
await fails("tamanho-forjado.xlsx", forged, "expanded-limit");
const complex = strToU8("x;".repeat(limits.columns + 1) + "y\n");
await fails("colunas.csv", complex, "structure-limit");
const large = strToU8("2024-01-01;dado sintético;12,34\n".repeat(40_000));
const start = performance.now();
const largeResult = await parsed("extenso.csv", large);
assert.equal(largeResult.content.sheets[0].rows.length, 40_000);
const largeMs = Math.round(performance.now() - start);
assert.equal((await run("extenso.csv", large, { cells: 100, text: limits.text })).result.code, "batch-limit");
assert.deepEqual(modelSnapshot(), baseline);
console.log(`PASS: XLS/XLSX, CSV, SGML/XML OFX, 12 abas, datas e fórmulas, limites e estado financeiro intacto; CSV de 40.000 linhas em ${largeMs} ms no Node.`);
