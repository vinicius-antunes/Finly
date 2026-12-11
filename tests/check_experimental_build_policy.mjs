import assert from "node:assert/strict";
import { experimentBuildPolicy } from "../src/experimental/build-policy.ts";

const approved = "https://finly-synthetic.example";
const localhost = "http://127.0.0.1:4174";
const existing = "https://finly-evolution.pages.dev";
function policy(origin, { authority, seed, mode = "experimental", command = "build", list } = {}) {
  return experimentBuildPolicy(mode, command, {
    FINLY_EXPERIMENT_ORIGIN: origin, FINLY_EXPERIMENT_INDEXEDDB: authority, FINLY_EXPERIMENT_SEED: seed,
  }, list);
}
assert.deepEqual(policy(undefined, { mode: "production" }), { origin: "", authority: false, seed: false });
assert.deepEqual(policy(localhost, { authority: "1" }), { origin: localhost, authority: true, seed: true });
assert.deepEqual(policy(localhost, { authority: "1", seed: "0" }), { origin: localhost, authority: true, seed: false });
assert.deepEqual(policy(existing), { origin: existing, authority: false, seed: true });
assert.equal(policy("https://finly-lab-sintetico.pages.dev").authority, false);
assert.throws(() => policy(approved, { authority: "1" }), /origem de laboratório autorizada/);
assert.throws(() => policy(approved, { authority: "1", list: ["https://outro.example"] }), /origem de laboratório autorizada/);
assert.deepEqual(policy(approved, { authority: "1", list: [approved] }), { origin: approved, authority: true, seed: false });
assert.equal(policy(approved, { authority: "1", seed: "1", list: [approved] }).seed, true);
assert.throws(() => policy(approved, { list: [approved] }), /exige a autoridade/);
for (const origin of [existing, "https://branch.finly-lab-sintetico.pages.dev", "https://*.pages.dev",
  "https://pages.dev", approved + "/", approved + ":443", approved + "\n", "http://finly-synthetic.example"])
  assert.throws(() => policy(origin, { authority: "1", list: [origin] }), /origem de laboratório autorizada/);
assert.throws(() => policy("https://finly-lab-sintetico.pages.dev", { authority: "1" }), /origem de laboratório autorizada/);
assert.throws(() => policy(localhost, { command: "serve", authority: "1" }), /origem de laboratório autorizada/);
assert.throws(() => policy(localhost, { mode: "production", authority: "1" }), /origem de laboratório autorizada/);
assert.throws(() => policy(localhost, { mode: "production", seed: "1" }), /Seed Data exige/);
assert.throws(() => policy(localhost, { seed: "sim" }), /como 0 ou 1/);

globalThis.__FINLY_EXPERIMENT_ORIGIN__ = approved;
globalThis.__FINLY_INDEXEDDB__ = true;
globalThis.__FINLY_SEED__ = false;
globalThis.location = { origin: approved };
const stores = new Map([["finly-v2", "base-estável"], ["saldoclaro-v1", "legado"], ["finly-lab-v1:finly-v2", "base-laboratório"]]);
globalThis.localStorage = {
  getItem: key => stores.get(key) ?? null,
  setItem: (key, value) => stores.set(key, value),
  removeItem: key => stores.delete(key),
};
const profile = await import("../src/experimental/profile.ts");
assert.equal(profile.seedEnabled, false);
assert.equal(profile.authorityEnabled, true);
assert.equal(profile.profileStorage.getItem("finly-v2"), "base-laboratório");
assert.equal(profile.profileStorage.getItem("saldoclaro-v1"), null);
assert.throws(() => profile.profileStorage.setItem("finly-v2", "divergente"), /autoridade IndexedDB/);
assert.throws(() => profile.ensureBackupProfile(undefined), /outro perfil/);
profile.ensureBackupProfile("finly-lab-v1");
globalThis.location.origin = "https://preview.finly-synthetic.example";
assert.throws(() => profile.profileStorage.getItem("finly-v2"), /origem de testes configurada/);
assert.equal(stores.get("finly-v2"), "base-estável");
assert.equal(stores.get("saldoclaro-v1"), "legado");
console.log("PASS: controles independentes, lista HTTPS exata, previews recusados, chaves e backups isolados.");
