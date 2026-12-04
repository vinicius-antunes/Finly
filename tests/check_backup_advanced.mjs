import assert from "node:assert/strict";
import { decryptBackup, encryptBackup, ENCRYPTED_LIMIT } from "../src/finance/backup-advanced/encryption.ts";
import { formatMoneyDraft, parseMoney } from "../src/finance/entry-system/ui/money.ts";

const password = "senha-sintética-testes";
const source = new TextEncoder().encode("ZIP sintético para autenticação");
const a = await encryptBackup(source, password);
const b = await encryptBackup(source, password);
assert.notDeepEqual(new Uint8Array(await a.arrayBuffer()), new Uint8Array(await b.arrayBuffer()));
assert.deepEqual(new Uint8Array(await (await decryptBackup(a, password)).arrayBuffer()), source);
await assert.rejects(encryptBackup(source, "short"), /12/);
await assert.rejects(decryptBackup(a, "senha-errada-sintética"), /Senha incorreta/);
await assert.rejects(decryptBackup(new Blob([new Uint8Array(ENCRYPTED_LIMIT + 1)]), password), /Tamanho/);
for (const index of [8, 25, a.size - 1]) {
  const corrupt = new Uint8Array(await a.arrayBuffer());
  corrupt[index] ^= 1;
  await assert.rejects(decryptBackup(new Blob([corrupt]), password), /alterado/);
}
const incompatible = new Uint8Array(await a.arrayBuffer());
incompatible[7] = 2;
await assert.rejects(decryptBackup(new Blob([incompatible]), password), /incompatível/);
await assert.rejects(decryptBackup(a.slice(0, 10), password), /Tamanho/);
for (const [raw, formatted, cents] of [
  ["1200", "1.200", 120000], ["1250,50", "1.250,50", 125050],
  ["10000", "10.000", 1000000], ["1200.50", "1.200,50", 120050],
]) {
  assert.equal(formatMoneyDraft(raw), formatted);
  assert.equal(parseMoney(formatted), cents);
}
assert.equal(formatMoneyDraft("1.23", true), "123");
assert.equal(formatMoneyDraft("1.2.3"), "1.2.3");
console.log("PASS: backup autenticado e versionado, rejeição de senha/adulteração e semântica monetária");

const { protectReplacement, recoveryPoint, saveRecoveryPoint } = await import("../src/finance/backup-advanced/local.ts");
const { empty, V2_KEY } = await import("../src/finance/model.ts");
const stored = new Map();
let quotaFailed = false;
let confirmed = false;
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key) => stored.get(key) ?? null,
    setItem(key, value) {
      if (quotaFailed) throw new DOMException("Quota", "QuotaExceededError");
      stored.set(key, value);
    },
  },
});
globalThis.window = new EventTarget();
window.confirm = () => confirmed;

const current = empty();
current.settings.salary = 12345;
const raw = JSON.stringify(current);
stored.set(V2_KEY, raw);
quotaFailed = true;
assert.throws(() => protectReplacement(raw, "limpeza"), /cancelada/);
assert.equal(stored.get(V2_KEY), raw);
assert.equal(recoveryPoint(), null);
confirmed = true;
assert.doesNotThrow(() => protectReplacement(raw, "limpeza"));
assert.equal(stored.get(V2_KEY), raw);
quotaFailed = false;
saveRecoveryPoint(raw, "limpeza");
assert.equal(recoveryPoint()?.raw, raw);
const erased = JSON.stringify({ ...empty(), revision: 2 });
stored.set(V2_KEY, erased);
assert.throws(() => protectReplacement(raw, "restauração"), /mudaram/);
saveRecoveryPoint(erased, "restauração");
assert.equal(recoveryPoint()?.raw, raw);
const oversized = JSON.stringify({ ...current, extra: "x".repeat(400_000) });
stored.set(V2_KEY, oversized);
assert.throws(() => saveRecoveryPoint(oversized, "limpeza"), /768 KiB/);
assert.equal(recoveryPoint()?.raw, raw);
console.log("PASS: limite, quota, cancelamento e concorrência do ponto local");
