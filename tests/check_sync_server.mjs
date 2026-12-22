import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { FAILURES_LIMIT, handleSync, PARTS_LIMIT, VAULTS_LIMIT } from "../server/sync/handler.ts";
import { syncServerScenario } from "./sync_server_scenario.mjs";

const activation = "codigo-sintetico";
function database() {
  const db = new DatabaseSync(":memory:");
  const schema = readFileSync(new URL("../server/sync/schema.sql", import.meta.url), "utf8");
  db.exec(schema);
  db.exec(schema);
  const statement = (sql, values = []) => {
    // D1 binds ?1, ?2… by position.
    const named = Object.fromEntries(values.map((value, index) => ["?" + (index + 1), value]));
    const query = () => values.length ? [named] : [];
    return {
      bind: (...next) => statement(sql, next),
      first: async () => db.prepare(sql).get(...query()) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...query()) }),
      run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...query()).changes) } }),
      now: () => ({ meta: { changes: Number(db.prepare(sql).run(...query()).changes) } }),
    };
  };
  return {
    raw: db, prepare: statement,
    batch: async statements => {
      db.exec("BEGIN");
      try { const results = statements.map(item => item.now()); db.exec("COMMIT"); return results; }
      catch (error) { db.exec("ROLLBACK"); throw error; }
    },
  };
}
const count = (db, table) => db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
function client(db, { address = "203.0.113.7", now, env = { FINLY_SYNC_DB: db, FINLY_SYNC_ACTIVATION: activation } } = {}) {
  return (path, init) => {
    const headers = new Headers(init.headers);
    headers.set("CF-Connecting-IP", address);
    if (init.body !== undefined) headers.set("Content-Length", String(Buffer.byteLength(init.body)));
    return handleSync(new Request("https://finly.test/api/sync/" + path, { ...init, headers }), env, now);
  };
}

const db = database();
await syncServerScenario(client(db), activation);
for (const table of ["vaults", "versions", "parts"]) assert.equal(count(db, table), 0, table + " vazia depois de apagar");
assert.doesNotMatch(JSON.stringify(db.raw.prepare("SELECT * FROM failures").all()), /203\.0\.113/, "endereço IP não fica legível");

// A project without the database or the code does not offer sync.
for (const env of [{}, { FINLY_SYNC_DB: db }, { FINLY_SYNC_ACTIVATION: activation }])
  assert.equal((await client(db, { env })("vaults", { method: "POST", body: "{}" })).status, 404);

// Wrong attempts: blocked by origin, without growing the database, and released after the window.
const guess = (options, code = "x") => client(limited, options)("vaults", {
  method: "POST", headers: { "X-Finly-Activation": code, Authorization: "Bearer " + "t".repeat(43) },
  body: JSON.stringify({ vault: "v".repeat(22) }),
}).then(({ status }) => status);
const limited = database(), start = 1_800_000_000_000;
for (let attempt = 0; attempt < FAILURES_LIMIT; attempt++) assert.equal(await guess({ now: start }), 401);
const written = JSON.stringify(limited.raw.prepare("SELECT * FROM failures").all());
assert.equal(await guess({ now: start + 1 }), 429);
assert.equal(await guess({ now: start + 1 }, activation), 429, "nem o código certo passa durante o bloqueio");
assert.equal(JSON.stringify(limited.raw.prepare("SELECT * FROM failures").all()), written);
assert.equal(await guess({ now: start + 1, address: "198.51.100.9" }), 401, "outra origem não é afetada");
for (let attempt = 0; attempt < FAILURES_LIMIT; attempt++)
  assert.equal(await guess({ now: start, address: `2001:db8:0:1::${attempt + 1}` }), 401);
assert.equal(await guess({ now: start, address: "2001:db8::1:aaaa:bbbb:cccc:dddd" }), 429, "mesma rede IPv6");
assert.equal(await guess({ now: start + 15 * 60_000 }, activation), 201);

// Limits of vaults and of abandoned uploads.
const full = database();
const make = index => client(full)("vaults", {
  method: "POST", headers: { "X-Finly-Activation": activation, Authorization: "Bearer " + "t".repeat(43) },
  body: JSON.stringify({ vault: String(index).padStart(22, "0") }),
}).then(({ status }) => status);
for (let index = 0; index < VAULTS_LIMIT; index++) assert.equal(await make(index), 201);
assert.equal(await make(VAULTS_LIMIT), 507);
const put = (name, part, now) => client(full, { now })(`vaults/${"0".repeat(22)}/uploads/${name.repeat(22)}/${part}`,
  { method: "PUT", headers: { Authorization: "Bearer " + "t".repeat(43) }, body: "abc" }).then(({ status }) => status);
for (const name of "ab") for (let part = 0; part < PARTS_LIMIT; part++) assert.equal(await put(name, part, start), 200);
assert.equal(await put("c", 0, start), 409, "envios abandonados têm limite");
assert.equal(await put("a", 3, start), 200, "reenviar uma parte pendente continua permitido");
assert.equal(await put("c", 0, start + 2 * 60 * 60_000), 200, "envio abandonado sai depois de uma hora");
assert.equal(count(full, "parts"), 1);

const broken = { prepare() { throw Error("detalhe interno"); } };
const down = await client(broken)("vaults/" + "v".repeat(22), { method: "GET" });
assert.deepEqual([down.status, await down.text()], [503, '{"error":"unavailable"}']);
console.log("PASS: servidor de sincronização com versões em ordem, envios simultâneos, acesso, limites e apagamento.");
