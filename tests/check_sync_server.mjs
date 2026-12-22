import assert from "node:assert/strict";
import { FAILURES_LIMIT, FILES_TOTAL, PARTS_LIMIT, VAULTS_LIMIT } from "../server/sync/handler.ts";
import { activation, client, count, database } from "./fixtures/sync-server.mjs";
import { syncServerScenario } from "./sync_server_scenario.mjs";
const db = database();
await syncServerScenario(client(db), activation);
for (const table of ["vaults", "versions", "parts", "file_parts", "pairings"]) assert.equal(count(db, table), 0, table + " vazia depois de apagar");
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

// Receipts that no version uses leave after an hour, and only when a version is saved.
const store = database(), owner = { Authorization: "Bearer " + "t".repeat(43) }, place = `vaults/${"0".repeat(22)}`;
const ask = (now, method, path, body) => client(store, { now })(path, { method, headers: { ...owner, "X-Finly-Activation": activation },
  ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) });
const save = async (now, base, files) => {
  const upload = String(base).padStart(22, "u");
  assert.equal((await ask(now, "PUT", `${place}/uploads/${upload}/0`, "abc")).status, 200);
  return (await ask(now, "POST", `${place}/versions`, { upload, parts: 1, base, files })).status;
};
const [used, idle, hour] = ["a".repeat(22), "b".repeat(22), 60 * 60_000];
await ask(start, "POST", "vaults", { vault: "0".repeat(22) });
for (const name of [used, idle]) assert.equal((await ask(start, "PUT", `${place}/files/${name}/0`, "abc")).status, 200);
assert.equal(await save(start + 1, 0, [[used, 1]]), 201);
assert.equal(count(store, "file_parts"), 2, "outro aparelho ainda pode estar enviando");
assert.equal(await save(start + 2 * hour, 1), 201, "aparelho antigo, sem lista, não apaga nada");
assert.equal(await save(start + 2 * hour, 2, [[used, 1], [idle, 2]]), 422);
assert.equal(count(store, "file_parts"), 2, "envio recusado não apaga nada");
assert.equal(await save(start + 2 * hour, 2, [[used, 1]]), 201);
assert.deepEqual(store.raw.prepare("SELECT file FROM file_parts").all().map(row => row.file), [used]);

// Space for receipts.
store.raw.prepare("UPDATE file_parts SET size = ?").run(FILES_TOTAL - 2);
assert.equal((await ask(start, "PUT", `${place}/files/${idle}/0`, "abc")).status, 507);
assert.equal((await ask(start, "PUT", `${place}/files/${used}/0`, "abc")).status, 200, "reenviar o mesmo não soma duas vezes");

const broken = { prepare() { throw Error("detalhe interno"); } };
const down = await client(broken)("vaults/" + "v".repeat(22), { method: "GET" });
assert.deepEqual([down.status, await down.text()], [503, '{"error":"unavailable"}']);
console.log("PASS: servidor de sincronização com versões em ordem, envios simultâneos, acesso, limites e apagamento.");
