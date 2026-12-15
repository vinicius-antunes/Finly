import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { prepareBackup } from "../src/finance/backup.ts";
import { csv, empty } from "../src/finance/model.ts";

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
console.log("PASS: neutralização CSV, contrato de pendências e política CSP com hash do script legado");
