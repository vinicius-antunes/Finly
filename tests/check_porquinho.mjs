import assert from "node:assert/strict";
import { syntheticCreditState } from "./fixtures/credit-ledger.mjs";
import { empty, metrics, validate, V2_KEY } from "../src/finance/model.ts";
import { overviewDetails } from "../src/finance/overview.ts";
import { accountVariation } from "../src/finance/entry-system/finance.ts";
import { isEmptyEntryInstallation } from "../src/finance/entry-system/state.ts";
import { prepareBackup, needsAcknowledgment } from "../src/finance/backup.ts";
import { coordinatedSave } from "../src/finance/receipts/storage.ts";
import { exportZip, importZip } from "../src/finance/receipts/zip.ts";
import { encryptBackup, decryptBackup } from "../src/finance/backup-advanced/encryption.ts";
import { recoveryPoint, saveRecoveryPoint } from "../src/finance/backup-advanced/local.ts";
import { compoundPeriods } from "../src/finance/indicators/yield.ts";
import { confirmedYield, porquinhoBalance, porquinhoRate, totalPorquinhos } from "../src/finance/porquinho/model.ts";
import { applyPorquinho, savePorquinho } from "../src/finance/porquinho/commands.ts";

const date = "2026-12-07", month = "2026-12";
const create = (id, openingCents, initialCdiPercent = null) => ({
  type: "create", item: { id, openingCents, name: "Reserva sintética", institution: "Banco sintético",
    referenceDate: date, initialCdiPercent },
});
const post = (kind, id, amountCents, extra = {}) => ({
  type: "post", id: "pig", movement: { kind, id, date, amountCents, ...extra },
});
const reverse = (movementId, reversesId, dateOfReversal = date) =>
  ({ type: "reverse", id: "pig", movementId, reversesId, date: dateOfReversal });
const balance = state => porquinhoBalance(state.porquinhos.items[0]);

const base = JSON.parse(JSON.stringify(syntheticCreditState()));
const opening = applyPorquinho(base, create("pig", 250000, 110));
const main = [
  post("deposit", "deposit", 30000, { accountId: "cash-a" }),
  post("withdrawal", "withdrawal", 15000),
  post("yield-gross", "gross", 2500),
  post("tax", "tax", 500, { appliesToId: "gross" }),
].reduce(applyPorquinho, opening);
assert.equal(balance(main), 267000);
assert.equal(confirmedYield(main.porquinhos.items, month), 2000);
assert.equal(confirmedYield(main.porquinhos.items, "2026-11"), 0);
assert.deepEqual(metrics(main, month), metrics(base, month));
assert.deepEqual(main.entryLedger, base.entryLedger);
assert.deepEqual(main.planning, base.planning);
assert.deepEqual(main.settings, base.settings);
assert.equal(accountVariation(main.entryLedger, "cash-a", month, main.porquinhos), -30000);
const returned = applyPorquinho(main, post("withdrawal", "returned", 6000, { accountId: "cash-a" }));
assert.equal(balance(returned), 261000);
assert.equal(accountVariation(returned.entryLedger, "cash-a", month, returned.porquinhos), -24000);
const transferReversal = applyPorquinho(main, reverse("undo-deposit", "deposit", "2027-01-01"));
assert.equal(accountVariation(main.entryLedger, "cash-a", "2027-01", transferReversal.porquinhos), 30000);
assert.equal(totalPorquinhos(applyPorquinho(applyPorquinho(empty(), create("pig", 100000)), create("second", 50000)).porquinhos), 150000);
const retained = applyPorquinho(main, post("withdrawal", "retained", 10000, {
  accountId: "cash-a", withholding: { taxCents: 800, feeCents: 200 },
}));
assert.equal(balance(retained), 257000);
assert.equal(confirmedYield(retained.porquinhos.items, month), 2000);
assert.equal(accountVariation(retained.entryLedger, "cash-a", month, retained.porquinhos), -21000);
assert.equal(overviewDetails(retained, month).recordedCash - overviewDetails(base, month).recordedCash, -21000);
assert.deepEqual(metrics(retained, month), metrics(base, month));
assert.throws(() => applyPorquinho(retained, post("tax", "repeat-tax", 800, { appliesToId: "retained" })), /dedução/);
assert.throws(() => applyPorquinho(main, post("withdrawal", "invalid-cut", 100,
  { withholding: { taxCents: 100, feeCents: 0 } })), /retenções/);
const retainedUndone = applyPorquinho(retained, reverse("undo-retained", "retained"));
assert.equal(balance(retainedUndone), 267000);
assert.equal(accountVariation(retainedUndone.entryLedger, "cash-a", month, retainedUndone.porquinhos), -30000);
const edited = applyPorquinho(main, { type: "edit", id: "pig", name: "Nome novo", institution: "Instituição nova" });
assert.equal(edited.porquinhos.items[0].name, "Nome novo");
assert.deepEqual(edited.porquinhos.items[0].movements, main.porquinhos.items[0].movements);
assert.equal(balance(edited), 267000);
const low = applyPorquinho(empty(), create("pig", 50000));
assert.throws(() => applyPorquinho(low, post("withdrawal", "too-much", 60000)), /insuficiente/);
const net = applyPorquinho(low, post("yield-net", "net", 2000));
assert.equal(balance(net), 52000);
assert.throws(() => applyPorquinho(net, post("tax", "tax-net", 1, { appliesToId: "net" })), /bruto/);
assert.throws(() => applyPorquinho(net, post("fee", "fee-net", 1, { appliesToId: "net" })), /bruto/);
const credited = applyPorquinho(low, post("deposit", "small", 10000));
const undone = applyPorquinho(credited, reverse("undo", "small"));
assert.equal(balance(undone), 50000);
assert.throws(() => applyPorquinho(undone, reverse("undo2", "small")), /repetido/);
assert.throws(() => applyPorquinho(main, reverse("undo-gross", "gross")), /deduções ativas/);
assert.equal(balance(applyPorquinho(applyPorquinho(main, reverse("undo-tax", "tax")), reverse("undo-gross", "gross"))), 265000);
assert.equal(compoundPeriods(balance(low), 10, 1).earningsCents, 5000);
assert.equal(balance(low), 50000);
assert.equal(balance(applyPorquinho(low, post("adjustment-credit", "cent", 1, { note: "Conciliação sintética" }))), 50001);
for (const bad of [post("deposit", "bad", -1), post("deposit", "bad", 0.1),
  post("deposit", "bad", 1, { date: "2026-11-31" }), post("deposit", "bad", 1, { accountId: "card-account" }),
  post("fee", "bad", 1, { accountId: "cash-a" }), post("tax", "bad", 1), post("adjustment-debit", "bad", 1)])
  assert.throws(() => applyPorquinho(main, bad));
assert.throws(() => applyPorquinho(main, post("deposit", "deposit", 1)), /duplicado/);
assert.throws(() => applyPorquinho(main, create("pig", 0)), /duplicado/);
const changed = applyPorquinho(main, { type: "change-rate", id: "pig", change: {
  id: "disable-rate", effectiveOn: "2027-01-01", cdiPercent: null,
} });
assert.equal(porquinhoRate(changed.porquinhos.items[0], date), 110);
assert.equal(porquinhoRate(changed.porquinhos.items[0], "2027-01-01"), null);
assert.throws(() => applyPorquinho(changed, { type: "change-rate", id: "pig", change: {
  id: "bad-rate", effectiveOn: date, cdiPercent: -1,
} }), /remuneração/);
const archived = applyPorquinho(changed, { type: "archive", id: "pig", archived: true });
assert.throws(() => applyPorquinho(archived, post("deposit", "archived", 1)), /arquivado/);
assert.equal(totalPorquinhos(archived.porquinhos), 267000);
assert.equal(balance(applyPorquinho(archived, { type: "archive", id: "pig", archived: false })), 267000);
assert.ok(isEmptyEntryInstallation(low, null)); // porquinho não é dado do formato antigo
assert.ok(needsAcknowledgment({ raw: JSON.stringify(low), state: low, invalid: false }));

const invalid = structuredClone(main);
invalid.porquinhos.items[0].movements[0].accountId = "missing";
assert.throws(() => validate(invalid), /vínculo/);
await assert.rejects(prepareBackup(JSON.stringify(invalid)), /conferidos/);
assert.deepEqual(await prepareBackup(JSON.stringify(base)), base);
const zip = await exportZip(main);
const encrypted = await encryptBackup(zip, "senha-sintética-porquinho");
const restored = [
  await prepareBackup(JSON.stringify(main)),
  (await importZip(new Blob([zip]))).state,
  (await importZip(await decryptBackup(encrypted, "senha-sintética-porquinho"))).state,
];
for (const state of restored) {
  assert.deepEqual(state, main);
  assert.equal(balance(state), 267000);
}

const store = new Map([[V2_KEY, JSON.stringify(low)]]);
let writes = 0, failQuota = false;
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: key => store.get(key) ?? null,
  setItem(key, value) {
    if (failQuota) throw new DOMException("Quota", "QuotaExceededError");
    if (key === V2_KEY) writes++;
    store.set(key, value);
  },
} });
globalThis.window = new EventTarget();
let tail = Promise.resolve();
Object.defineProperty(navigator, "locks", { value: {
  request(name, callback) {
    assert.equal(name, "finly-receipts-write");
    const next = tail.then(callback);
    tail = next.catch(() => {});
    return next;
  },
} });
saveRecoveryPoint(store.get(V2_KEY), "restauração");
assert.deepEqual(await prepareBackup(recoveryPoint().raw), low);
let expected = store.get(V2_KEY);
failQuota = true;
await assert.rejects(savePorquinho(expected, post("deposit", "quota", 1)), /Quota/);
assert.equal(store.get(V2_KEY), expected);
failQuota = false;
const attempts = await Promise.allSettled([
  savePorquinho(expected, post("deposit", "first", 10000)),
  savePorquinho(expected, post("deposit", "second-attempt", 10000)),
]);
assert.deepEqual(attempts.map(row => row.status), ["fulfilled", "rejected"]);
assert.match(attempts[1].reason.message, /outra aba/);
assert.equal(writes, 1);
assert.equal(balance(JSON.parse(store.get(V2_KEY))), 60000);
expected = store.get(V2_KEY);
for (const candidate of restored) {
  expected = await coordinatedSave(candidate, [], expected);
  assert.equal(balance(JSON.parse(store.get(V2_KEY))), 267000);
}
console.log("PASS: Porquinho em centavos, contas neutras, estornos, taxas, três formatos de backup, ponto local, quota e concorrência");
