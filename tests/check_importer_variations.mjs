// Variações de planilhas feitas à mão (dados sintéticos): cabeçalhos, datas, abas e descrições fora do padrão.
import assert from "node:assert/strict";
import { utils, write } from "@e965/xlsx";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";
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

console.log(`PASS ${results.length} variações de planilhas.`);
