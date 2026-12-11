import assert from "node:assert/strict";
import { approvedHostedAuthorityOrigins } from "../src/experimental/authority-origins.ts";
import { experimentBuildPolicy } from "../src/experimental/build-policy.ts";

const approved = "https://finly-lab-indexeddb.pages.dev";
const otherLab = "https://finly-lab-sintetico.pages.dev";
const localhost = "http://127.0.0.1:4174";
const existing = "https://finly-evolution.pages.dev";
function policy(origin, { authority, seed, mode = "experimental", command = "build", list, pagesUrl } = {}) {
  return experimentBuildPolicy(mode, command, {
    FINLY_EXPERIMENT_ORIGIN: origin, FINLY_EXPERIMENT_INDEXEDDB: authority, FINLY_EXPERIMENT_SEED: seed, CF_PAGES_URL: pagesUrl,
  }, list);
}
assert.deepEqual(approvedHostedAuthorityOrigins, [approved]);
assert.deepEqual(policy(undefined, { mode: "production" }), { origin: "", authority: false, seed: false });
assert.deepEqual(policy(localhost, { authority: "1" }), { origin: localhost, authority: true, seed: true });
assert.deepEqual(policy(localhost, { authority: "1", seed: "0" }), { origin: localhost, authority: true, seed: false });
assert.deepEqual(policy(existing), { origin: existing, authority: false, seed: true });
assert.deepEqual(policy(otherLab), { origin: otherLab, authority: false, seed: true });
assert.throws(() => policy(otherLab, { authority: "1" }), /origem de laboratório autorizada/);
assert.throws(() => policy(approved, { authority: "1", list: ["https://outro.example"] }), /origem de laboratório autorizada/);
assert.deepEqual(policy(approved, { authority: "1" }), { origin: approved, authority: true, seed: false });
assert.throws(() => policy(approved, { authority: "1", seed: "1" }), /Seed Data deve permanecer desativado/);
assert.throws(() => policy(approved), /exige a autoridade/);
assert.throws(() => policy(approved, { mode: "production" }), /exige a autoridade/);
assert.throws(() => policy(approved, { command: "serve", authority: "1" }), /exige a autoridade/);
const deployment = "https://4b29.finly-lab-indexeddb.pages.dev";
assert.deepEqual(policy(approved, { authority: "1", seed: "0", pagesUrl: deployment }),
  { origin: approved, authority: true, seed: false });
assert.throws(() => policy(undefined, { mode: "production", pagesUrl: deployment }), /exige a autoridade/);
assert.throws(() => policy(existing, { pagesUrl: deployment }), /exige a autoridade/);
assert.equal(policy(existing, { pagesUrl: "https://preview.finly-evolution.pages.dev" }).seed, true);
for (const origin of [existing, deployment, "https://branch.finly-lab-indexeddb.pages.dev", "https://*.pages.dev",
  "https://pages.dev", approved + "/", approved + ":443", approved + ":8443", approved + "\n",
  "http://finly-lab-indexeddb.pages.dev"]) {
  assert.throws(() => policy(origin, { authority: "1" }), /origem de laboratório autorizada/);
  assert.throws(() => policy(origin, { authority: "1", list: [origin] }), /origem de laboratório autorizada/);
}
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
globalThis.location.origin = deployment;
assert.throws(() => profile.profileStorage.getItem("finly-v2"), /origem de testes configurada/);
assert.equal(stores.get("finly-v2"), "base-estável");
assert.equal(stores.get("saldoclaro-v1"), "legado");
globalThis.location.origin = approved;
globalThis.__FINLY_EXPERIMENT_ORIGIN__ = "";
globalThis.__FINLY_INDEXEDDB__ = false;
const stable = await import("../src/experimental/profile.ts?stable");
assert.throws(() => stable.profileStorage.getItem("finly-v2"), /exige IndexedDB/);
globalThis.__FINLY_EXPERIMENT_ORIGIN__ = approved;
globalThis.__FINLY_INDEXEDDB__ = true;
globalThis.__FINLY_SEED__ = true;
const seeded = await import("../src/experimental/profile.ts?seeded");
assert.throws(() => seeded.ensureExperimentOrigin(), /sem dados fictícios/);
console.log("PASS: controles independentes, lista HTTPS exata, previews recusados, chaves e backups isolados.");
