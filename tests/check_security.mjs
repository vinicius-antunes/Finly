import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { prepareBackup } from "../src/finance/backup.ts";
import { csv, empty } from "../src/finance/model.ts";
import { utils, write } from "@e965/xlsx";
import { readContent } from "../src/finance/importer/read.ts";
import { interpret } from "../src/finance/importer/interpretation/engine.ts";

const entry = {
  id: "synthetic",
  description: "Descrição sintética",
  amountCents: 1200,
  period: "2026-11",
  legacyKind: "out",
  accountId: "legacy-cash",
  category: "",
  owner: "self",
  status: "planned",
  confirmed: true,
  note: "",
};
for (const description of ["=1+1", "  +1", "\u200b-1", "\u00a0@DEMO", "\tTexto", "\nTexto", "＝1", "＋1", "＠DEMO", "－1"]) {
  assert.ok(csv([{ ...entry, description }]).includes(`"'${description}"`), JSON.stringify(description));
}
assert.ok(csv([{ ...entry, description: 'Simulação; "revisar"' }]).includes('"Simulação; ""revisar"""'));
assert.ok(csv([entry]).includes('"12,00"'));

const pending = { id: "synthetic-pending", description: "Descrição sintética", amountCents: 1200 };
const withPending = (row) => JSON.stringify({ ...empty(), pending: [row] });
for (const key of ["note", "chargedAt"]) {
  await assert.rejects(
    prepareBackup(withPending({ ...pending, [key]: { invalid: true } })),
    (error) => error.details === "Pendência inválida",
  );
}
for (const row of [pending, { ...pending, chargedAt: "data desconhecida", note: "Nota sintética" }]) {
  assert.deepEqual((await prepareBackup(withPending(row))).pending, [row]);
}

const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
const legacy = readFileSync(new URL("../public/legacy/index.html", import.meta.url), "utf8");
const [, legacyScript] = legacy.match(/<script>([\s\S]*?)<\/script>/);
const digest = createHash("sha256").update(legacyScript).digest("base64");
assert.match(headers, /frame-ancestors 'none'/);
assert.match(headers, /connect-src https:\/\/api\.bcb\.gov\.br;/);
assert.match(headers, /manifest-src 'self';/);
assert.ok(headers.includes(`script-src 'self' 'sha256-${digest}';`), "O hash CSP deve corresponder ao script legado.");
// Backup adulterado: campos que o Finly não conhece são descartados ao restaurar.
{
  const base = empty();
  const raw = JSON.stringify({ ...base, extra: "x".repeat(1000), settings: { ...base.settings, theme: "javascript:alert(1)" } })
    .replace('"extra"', '"__proto__"');
  const restored = await prepareBackup(raw);
  assert.equal(Object.hasOwn(restored, "__proto__"), false);
  assert.equal(Object.hasOwn(restored.settings, "theme"), false);
  assert.deepEqual(restored.settings, base.settings);
  assert.deepEqual(Object.keys(restored).sort(), Object.keys(base).sort());
  assert.equal(({}).theme, undefined);
}
// Planilha adulterada: cabeçalhos e abas com nomes internos do JavaScript não confundem o leitor.
{
  const lines = ["constructor;toString;__proto__;data;valor;descricao", "a;b;c;01/12/2026;10,00;Compra sintética"].join("\n");
  const bytes = new TextEncoder().encode(lines);
  const { result } = await readContent({ name: "adulterada.csv", index: 1, size: bytes.length }, bytes);
  assert.equal(result.status, "read");
  const catalog = { accounts: [], cards: [], categories: [], today: "2026-12-20" };
  const read = interpret([result], { catalog, today: "2026-12-20" });
  assert.equal(read.candidates.length, 1);
  assert.equal(read.candidates[0].fields.description.value, "Compra sintética");
  for (const name of ["__proto__", "constructor"]) {
    const book = utils.book_new();
    utils.book_append_sheet(book, utils.aoa_to_sheet([["data", "valor", "descricao"], ["01/12/2026", 10, "x"]]), name);
    const file = new Uint8Array(write(book, { type: "array", bookType: "xlsx" }));
    const { result: sheet } = await readContent({ name: name + ".xlsx", index: 2, size: file.length }, file);
    // A biblioteca grava a aba "__proto__" como protótipo do objeto de abas; o arquivo é recusado em vez de lido pela metade.
    if (name === "__proto__") assert.equal(sheet.status, "failed");
    else assert.equal(sheet.content.sheets[0].rows.length, 2, name);
  }
  assert.equal(({}).polluted, undefined);
}
console.log("PASS: backup sem campos desconhecidos, planilha com nomes internos do JavaScript");
console.log("PASS: neutralização CSV, contrato de pendências e política CSP com hash do script legado");
