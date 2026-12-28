import assert from "node:assert/strict";
import { approvedHostedAuthorityOrigins, approvedStableAuthorityOrigins } from "../src/experimental/authority-origins.ts";
import { experimentBuildPolicy } from "../src/experimental/build-policy.ts";

const approved = "https://finly-lab-indexeddb.pages.dev";
// finly-lab-sync.pages.dev was the project that tested the sync, removed in Dec/2026.
const syncLab = "https://finly-lab-sync.pages.dev";
const otherLab = "https://finly-lab-sintetico.pages.dev";
const localhost = "http://127.0.0.1:4174";
// finly-evolution.pages.dev was the read-only Evolution project, removed in Dec/2026.
const removed = "https://finly-evolution.pages.dev";
function policy(origin, { authority, seed, mode = "experimental", command = "build", list, pagesUrl } = {}) {
  return experimentBuildPolicy(mode, command, {
    FINLY_EXPERIMENT_ORIGIN: origin, FINLY_EXPERIMENT_INDEXEDDB: authority, FINLY_EXPERIMENT_SEED: seed, CF_PAGES_URL: pagesUrl,
  }, list);
}
assert.deepEqual(approvedHostedAuthorityOrigins, [approved]);
assert.deepEqual(approvedStableAuthorityOrigins, ["https://finly-app.pages.dev"]);
// Default list: the real address with its own Cloudflare project, and refusals for the old production and previews.
const real = { FINLY_STABLE_INDEXEDDB: "1", FINLY_STABLE_AUTHORITY_ORIGIN: "https://finly-app.pages.dev" };
assert.equal(experimentBuildPolicy("production", "build", { ...real, CF_PAGES_URL: "https://0bb279a9.finly-app.pages.dev" }).stableOrigin,
  "https://finly-app.pages.dev");
assert.throws(() => experimentBuildPolicy("production", "build", { ...real, CF_PAGES_URL: "https://0bb279a9.finly-main.pages.dev" }),
  /não corresponde/);
assert.throws(() => experimentBuildPolicy("production", "build", { ...real, FINLY_STABLE_AUTHORITY_ORIGIN: "https://finly-main.pages.dev" }),
  /endereço estável aprovado/);
assert.deepEqual(policy(undefined, { mode: "production" }), { origin: "", authority: false, seed: false });
assert.deepEqual(policy(localhost, { authority: "1" }), { origin: localhost, authority: true, seed: true });
assert.deepEqual(policy(localhost, { authority: "1", seed: "0" }), { origin: localhost, authority: true, seed: false });
assert.throws(() => policy(removed), /origem de laboratório autorizada/);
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
assert.throws(() => policy(otherLab, { pagesUrl: deployment }), /exige a autoridade/);
for (const origin of [deployment, "https://branch.finly-lab-indexeddb.pages.dev", "https://*.pages.dev",
  "https://pages.dev", approved + "/", approved + ":443", approved + ":8443", approved + "\n",
  "http://finly-lab-indexeddb.pages.dev"]) {
  assert.throws(() => policy(origin, { authority: "1" }), /origem de laboratório autorizada/);
  assert.throws(() => policy(origin, { authority: "1", list: [origin] }), /origem de laboratório autorizada/);
}
// Each laboratory builds only for its own Cloudflare project.
const secondLab = "https://finly-lab-segundo.pages.dev", secondDeployment = "https://7c1e.finly-lab-segundo.pages.dev";
const list = [approved, secondLab];
assert.deepEqual(policy(secondLab, { authority: "1", seed: "0", pagesUrl: secondDeployment, list }),
  { origin: secondLab, authority: true, seed: false });
assert.throws(() => policy(secondLab, { authority: "1", seed: "1", pagesUrl: secondDeployment, list }), /Seed Data deve permanecer desativado/);
assert.throws(() => policy(secondLab, { authority: "1", pagesUrl: deployment, list }), /exige a autoridade/);
assert.throws(() => policy(approved, { authority: "1", pagesUrl: secondDeployment, list }), /exige a autoridade/);
assert.throws(() => policy(undefined, { mode: "production", pagesUrl: secondDeployment, list }), /exige a autoridade/);
assert.throws(() => policy(syncLab, { authority: "1" }), /origem de laboratório autorizada/);
assert.throws(() => experimentBuildPolicy("production", "build", { ...real, CF_PAGES_URL: deployment }), /exige a autoridade|não corresponde/);
// Production sync: separate option of the stable IndexedDB build, off by default.
const stableSync = extra => experimentBuildPolicy("production", "build", { ...real, ...extra });
assert.equal("sync" in stableSync({}), false);
assert.equal("sync" in stableSync({ FINLY_STABLE_SYNC: "0" }), false);
assert.equal(stableSync({ FINLY_STABLE_SYNC: "1", CF_PAGES_URL: "https://0bb279a9.finly-app.pages.dev" }).sync, true);
assert.throws(() => stableSync({ FINLY_STABLE_SYNC: "sim" }), /como 0 ou 1/);
assert.throws(() => stableSync({ FINLY_STABLE_SYNC: "1", FINLY_EXPERIMENT_SYNC: "1" }), /não pode ser combinado/);
assert.throws(() => experimentBuildPolicy("production", "build", { FINLY_STABLE_SYNC: "1" }), /exige o IndexedDB/);
assert.throws(() => policy(approved, { mode: "production" }), /exige a autoridade/);
// Sync in the laboratory: only in the local build, and never by default.
const sync = (origin, extra = {}, mode = "experimental") => experimentBuildPolicy(mode, "build",
  { FINLY_EXPERIMENT_ORIGIN: origin, FINLY_EXPERIMENT_INDEXEDDB: "1", FINLY_EXPERIMENT_SYNC: "1", ...extra });
assert.equal(sync(localhost).sync, true);
assert.equal("sync" in sync(localhost, { FINLY_EXPERIMENT_SYNC: "0" }), false);
assert.throws(() => sync(approved), /só pode ser ligada no build local/);
assert.throws(() => sync(localhost, { FINLY_EXPERIMENT_INDEXEDDB: undefined }), /só pode ser ligada no build local/);
assert.throws(() => sync(undefined, { FINLY_EXPERIMENT_INDEXEDDB: undefined }, "production"), /só pode ser ligada no build local/);
assert.throws(() => sync(localhost, { FINLY_EXPERIMENT_SYNC: "sim" }), /como 0 ou 1/);
assert.throws(() => experimentBuildPolicy("production", "build", { ...real, FINLY_EXPERIMENT_SYNC: "0" }), /não pode ser combinado/);
assert.throws(() => policy(localhost, { command: "serve", authority: "1" }), /origem de laboratório autorizada/);
assert.throws(() => policy(localhost, { mode: "production", authority: "1" }), /origem de laboratório autorizada/);
assert.throws(() => policy(localhost, { mode: "production", seed: "1" }), /Seed Data exige/);
assert.throws(() => policy(localhost, { seed: "sim" }), /como 0 ou 1/);

// Production IndexedDB: separate opt-in, exact approved address, never mixed with the laboratory.
const stableAddress = "https://finly-estavel.pages.dev";
const stableLocal = "http://127.0.0.1:4175";
function stablePolicy(env, { mode = "production", command = "build", stable = [stableAddress] } = {}) {
  return experimentBuildPolicy(mode, command, env, undefined, stable);
}
assert.deepEqual(stablePolicy({}), { origin: "", authority: false, seed: false });
assert.deepEqual(stablePolicy({ FINLY_STABLE_INDEXEDDB: "1", FINLY_STABLE_AUTHORITY_ORIGIN: stableAddress }),
  { origin: "", authority: false, seed: false, stableOrigin: stableAddress });
assert.deepEqual(stablePolicy({ FINLY_STABLE_INDEXEDDB: "1", FINLY_STABLE_AUTHORITY_ORIGIN: stableLocal }, { stable: [] }),
  { origin: "", authority: false, seed: false, stableOrigin: stableLocal });
assert.deepEqual(stablePolicy({ FINLY_STABLE_INDEXEDDB: "1", FINLY_STABLE_AUTHORITY_ORIGIN: stableAddress,
  CF_PAGES_URL: "https://abc123.finly-estavel.pages.dev" }).stableOrigin, stableAddress);
assert.throws(() => stablePolicy({ FINLY_STABLE_INDEXEDDB: "1" }), /juntas/);
assert.throws(() => stablePolicy({ FINLY_STABLE_AUTHORITY_ORIGIN: stableAddress }), /juntas/);
assert.throws(() => stablePolicy({ FINLY_STABLE_INDEXEDDB: "sim", FINLY_STABLE_AUTHORITY_ORIGIN: stableAddress }), /juntas/);
assert.throws(() => stablePolicy({ FINLY_STABLE_INDEXEDDB: "1", FINLY_STABLE_AUTHORITY_ORIGIN: stableAddress }, { stable: [] }),
  /endereço estável aprovado/);
for (const origin of [approved, stableAddress + "/", "http://finly-estavel.pages.dev", "https://x.finly-estavel.pages.dev"])
  assert.throws(() => stablePolicy({ FINLY_STABLE_INDEXEDDB: "1", FINLY_STABLE_AUTHORITY_ORIGIN: origin },
    { stable: [origin] }), /endereço estável aprovado/);
for (const extra of [{ FINLY_EXPERIMENT_ORIGIN: localhost }, { FINLY_EXPERIMENT_INDEXEDDB: "1" }, { FINLY_EXPERIMENT_SEED: "0" }])
  assert.throws(() => stablePolicy({ FINLY_STABLE_INDEXEDDB: "1", FINLY_STABLE_AUTHORITY_ORIGIN: stableAddress, ...extra }),
    /variáveis do laboratório/);
assert.throws(() => stablePolicy({ FINLY_STABLE_INDEXEDDB: "1", FINLY_STABLE_AUTHORITY_ORIGIN: stableAddress }, { mode: "experimental" }),
  /variáveis do laboratório/);
assert.throws(() => stablePolicy({ FINLY_STABLE_INDEXEDDB: "1", FINLY_STABLE_AUTHORITY_ORIGIN: stableAddress }, { command: "serve" }),
  /build de produção/);
assert.throws(() => stablePolicy({ FINLY_STABLE_INDEXEDDB: "1", FINLY_STABLE_AUTHORITY_ORIGIN: stableAddress,
  CF_PAGES_URL: "https://abc.finly-lab-indexeddb.pages.dev" }), /não corresponde/);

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
globalThis.__FINLY_EXPERIMENT_ORIGIN__ = "";
globalThis.__FINLY_INDEXEDDB__ = false;
globalThis.__FINLY_SEED__ = false;
globalThis.__FINLY_STABLE_AUTHORITY_ORIGIN__ = stableAddress;
globalThis.location.origin = stableAddress;
const production = await import("../src/experimental/profile.ts?production");
assert.equal(production.authorityEnabled, true);
assert.equal(production.experimental, false);
assert.equal(production.scopedName("finly-v2"), "finly-v2");
assert.throws(() => production.profileStorage.setItem("finly-v2", "x"), /autoridade IndexedDB/);
production.ensureBackupProfile(undefined);
assert.throws(() => production.ensureBackupProfile("finly-lab-v1"), /outro perfil/);
globalThis.location.origin = "https://abc.finly-estavel.pages.dev";
assert.throws(() => production.ensureExperimentOrigin(), /endereço aprovado/);
globalThis.__FINLY_EXPERIMENT_ORIGIN__ = approved;
globalThis.__FINLY_INDEXEDDB__ = true;
globalThis.location.origin = approved;
const mixed = await import("../src/experimental/profile.ts?mixed");
assert.equal(mixed.stableAuthorityOrigin, "");
console.log("PASS: IndexedDB estável separado do laboratório, controles independentes, lista HTTPS exata, previews recusados, chaves e backups isolados.");
