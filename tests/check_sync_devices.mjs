import assert from "node:assert/strict";
import { VAULTS_LIMIT } from "../server/sync/handler.ts";
import { outdatedCopies } from "../src/finance/sync/connection.ts";
import { fingerprint } from "../src/finance/sync/compare.ts";
import { describe } from "../src/finance/sync/describe.ts";
import { syncServer } from "../src/finance/sync/server.ts";
import { syncSession } from "../src/finance/sync/session.ts";
import { activation, client, count, database, deviceStore, dump } from "./fixtures/sync-server.mjs";
import { act, run, syncBase as base } from "./fixtures/sync-merge.mjs";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const db = database();
let clock = 1_800_000_000_000;
/** A Finly open on a device: its base, its connection and how the network behaves. */
function device(name) {
  const store = deviceStore();
  const self = { store, online: true, busy: false, state: undefined, uploads: 0, downloads: 0, drop: undefined };
  const session = syncSession(syncServer(async (path, init) => {
    if (!self.online) throw Error("rede");
    if (/uploads/.test(path)) self.uploads++;
    if (/versions\/\d/.test(path)) self.downloads++;
    const answer = await client(db, { address: name, now: clock })(path, init);
    if (self.drop?.test(path)) { self.drop = undefined; throw Error("rede"); }
    return answer;
  }), store, () => name);
  self.session = session;
  self.do = (...actions) => { self.state = run(self.state, ...actions); };
  self.sync = choices => session.sync({ state: self.state, choices, busy: () => self.busy,
    apply: async next => { self.state = { ...next, revision: self.state.revision + 1 }; return true; } });
  self.join = async from => {
    const received = await session.join((await from.session.offer()).code);
    self.state = { ...received.state, revision: 7 };
    await session.accept(received);
    assert.equal((await self.sync()).status, "done");
  };
  return self;
}
const content = one => fingerprint({ ...one.state, revision: 0 });
const has = (one, id) => one.state.entryLedger.operations.some(row => row.id === id);
const settled = async (...devices) => {
  for (let round = 0; round < 2; round++) for (const one of devices) assert.equal((await one.sync()).status, "done");
  assert.equal(new Set(devices.map(content)).size, 1, "todos iguais");
};

const pc = device("PC"), phone = device("Celular");
pc.state = base();
await pc.session.turnOn(pc.state, activation);
await phone.join(pc);
await settled(pc, phone);
assert.deepEqual((await pc.session.read()).devices.map(row => row.name).sort(), ["Celular", "PC"]);
assert.ok(!dump(db).includes("Celular"), "nome do aparelho fica cifrado");

// Nothing new: nothing is sent, downloaded or saved.
const quiet = [pc.uploads, phone.uploads, pc.downloads, phone.downloads, (await phone.session.copies()).length];
await settled(pc, phone);
assert.deepEqual([pc.uploads, phone.uploads, pc.downloads, phone.downloads, (await phone.session.copies()).length], quiet);

// One way, the other way and both at once, with a safety copy before each change received.
pc.do(act.expense("no-pc"));
await pc.sync();
const before = JSON.stringify(phone.state);
assert.deepEqual(await phone.sync().then(({ status, received }) => [status, received]), ["done", true]);
assert.ok(has(phone, "no-pc"));
assert.equal((await phone.session.copies())[0].raw, before);
pc.online = false;
pc.do(act.expense("sem-internet"));
await assert.rejects(pc.sync(), /Sem conexão/);
phone.do(act.expense("no-celular"));
await phone.sync();
pc.online = true;
await settled(pc, phone);
assert.ok(has(pc, "no-celular") && has(phone, "sem-internet"));

// Someone typing: the change waits and nothing is lost.
phone.do(act.expense("espera"));
await phone.sync();
pc.busy = true;
const held = content(pc);
assert.equal((await pc.sync()).status, "waiting");
const downloads = pc.downloads;
assert.equal((await pc.sync()).status, "waiting");
assert.equal(pc.downloads, downloads, "esperar não baixa de novo");
assert.equal(content(pc), held);
pc.busy = false;
await settled(pc, phone);

// Another device or tab is faster.
pc.do(act.expense("corrida"));
let raced = false;
const outcome = await pc.session.sync({ state: pc.state, apply: async () => assert.fail("nada a receber") });
assert.equal(outcome.status, "done");
phone.do(act.expense("outra-aba"));
assert.equal((await phone.session.sync({ state: phone.state, apply: async () => { raced = true; return false; } })).status, "retry");
assert.ok(raced);
await settled(phone, pc);

// The answer of a saved upload is lost: the same change does not enter twice.
pc.do(act.expense("resposta-perdida"));
pc.drop = /versions$/;
await pc.sync();
await settled(pc, phone);
assert.equal(phone.state.entryLedger.operations.filter(row => row.id === "resposta-perdida").length, 1);

// Same item on both: asks, says what each side has, and the answer is worth for both.
pc.do(act.edit("no-pc", { description: "Mercado no PC", amountCents: 1500 }));
phone.do(act.edit("no-pc", { description: "Mercado no celular" }));
await pc.sync();
const asked = await phone.sync();
assert.equal(asked.status, "choose");
assert.equal(asked.conflicts.length, 1);
const question = describe(asked.conflicts[0], phone.state);
assert.match(question.title, /^Lançamento: Mercado no celular$/);
assert.match(question.local.join(), /Mercado no celular: R\$ 10,00, 10\/12\/2026/);
assert.match(question.remote.join(), /Mercado no PC: R\$ 15,00/);
assert.equal((await phone.sync()).status, "choose", "sem resposta, nada muda");
assert.equal((await phone.sync({ [asked.conflicts[0].id]: "local" })).status, "done");
await settled(pc, phone);
assert.equal(pc.state.entryLedger.operations.find(row => row.id === "no-pc").description, "Mercado no celular");

// Deleted on one, changed on the other.
pc.do(act.remove("espera"));
phone.do(act.edit("espera", { description: "Ainda uso" }));
await pc.sync();
const deleted = await phone.sync();
assert.match(describe(deleted.conflicts[0], phone.state).remote.join(), /Apagado: Despesa espera/);
await phone.sync({ [deleted.conflicts[0].id]: "remote" });
await settled(pc, phone);
assert.ok(!has(phone, "espera"));

// Backup restored or data cleared: never reaches the other device without a clear choice.
const full = pc.state, cleared = { ...base(), revision: full.revision + 1 };
pc.state = cleared;
pc.store.replace();
const whole = await pc.sync();
assert.deepEqual(whole.conflicts.map(row => row.reason), ["restored"]);
assert.match(describe(whole.conflicts[0], pc.state).title, /Todos os dados/);
assert.equal((await phone.sync()).status, "done");
assert.ok(has(phone, "no-pc"));
await pc.sync({ [whole.conflicts[0].id]: "remote" });
assert.ok(has(pc, "no-pc"), "os dados voltam da cópia");
await settled(pc, phone);
pc.state = { ...cleared, revision: pc.state.revision + 1 };
pc.store.replace();
phone.do(act.expense("depois-da-limpeza"));
const again = await pc.sync();
pc.drop = /uploads/;
await assert.rejects(pc.sync({ [again.conflicts[0].id]: "local" }), /Sem conexão/);
assert.equal((await pc.sync()).status, "done", "a escolha não se perde quando o envio falha");
const other = await phone.sync();
assert.deepEqual(other.conflicts.map(row => row.reason), ["restored"], "o outro aparelho tinha mudanças e também pergunta");
await phone.sync({ [other.conflicts[0].id]: "remote" });
await settled(pc, phone);
assert.ok(!has(phone, "no-pc"));

// Three devices taking turns with periods without internet.
const tablet = device("Tablet");
await tablet.join(pc);
for (let round = 0; round < 30; round++) {
  const one = [pc, phone, tablet][round % 3];
  one.do(act.expense("rodada-" + round));
  one.online = round % 4 !== 0;
  await one.sync().catch(error => assert.match(error.message, /Sem conexão/));
  one.online = true;
}
await settled(pc, phone, tablet);
for (let round = 0; round < 30; round++) assert.ok(has(tablet, "rodada-" + round));

// Lost phone: loses access at once; what was sent before is kept and a stopped change of key continues.
await tablet.session.disconnect();
await settled(pc, phone);
assert.deepEqual((await pc.session.read()).devices.map(row => row.name).sort(), ["Celular", "PC"]);
const oldCode = await pc.session.recoveryCode();
for (const step of [/successor/, /uploads/, /versions$/]) {
  pc.drop = step;
  await pc.session.changeKey(pc.state).catch(error => assert.match(error.message, /Sem conexão/));
}
await pc.session.changeKey(pc.state);
assert.equal((await phone.sync()).status, "gone");
assert.equal((await phone.sync()).status, "gone");
assert.ok(has(phone, "rodada-1"), "os dados continuam no aparelho removido");
await assert.rejects(phone.session.recover(oldCode), /Nenhuma cópia/);
assert.notEqual(await pc.session.recoveryCode(), oldCode);
assert.equal(count(db, "vaults"), 1, "a cópia antiga foi apagada");
pc.do(act.expense("depois-da-troca"));
assert.equal((await pc.sync()).status, "done");
clock += 16 * 60_000;
const alone = device("Sozinho");
await alone.join(pc);
await pc.sync();
await pc.session.changeKey(pc.state);
assert.equal((await alone.sync()).status, "gone");
await alone.session.turnOn(alone.state, activation);
assert.equal((await alone.sync()).status, "done", "removido pode começar uma sincronização própria");
await alone.session.erase();
await phone.join(pc);
await settled(pc, phone);
assert.ok(has(phone, "depois-da-troca"));

// Old copy that could not be deleted at the time: tried again until the server confirms.
const stuck = await pc.session.read();
await pc.session.changeKey(pc.state);
const kept = await pc.session.read();
await pc.store.write({ ...kept, retired: stuck.secret });
await pc.sync();
assert.equal((await pc.session.read()).retired, undefined);

// The next vault only opens for who has the current key, and the limit has a single extra place.
const send = client(db, { address: "limite", now: clock });
assert.equal((await send(`vaults/${"x".repeat(22)}/successor`, { method: "POST", headers: { Authorization: "Bearer " + "y".repeat(43) }, body: "{}" })).status, 401);
const owner = { Authorization: "Bearer " + "t".repeat(43) };
const make = (path, id, headers = {}) => send(path, { method: "POST", headers: { ...owner, ...headers }, body: JSON.stringify({ vault: String(id).padStart(22, "0"), token: "t".repeat(43) }) });
for (let id = count(db, "vaults"); id < VAULTS_LIMIT; id++) assert.equal((await make("vaults", id, { "X-Finly-Activation": activation })).status, 201);
const successor = `vaults/${String(VAULTS_LIMIT - 1).padStart(22, "0")}/successor`;
assert.equal((await make(successor, "a")).status, 201);
assert.equal((await make(successor, "a")).status, 200);
assert.equal((await make(successor, "b")).status, 507);

// Safety copies: the first one, the last days and the most recent.
const days = Array.from({ length: 9 }, (_, index) => `2026-12-0${index + 1}`);
assert.deepEqual(outdatedCopies([...days, "last"]), days.slice(1, 4));
assert.deepEqual(outdatedCopies(["last", "2026-12-01"]), []);
console.log("PASS: envio e recebimento, sem internet, escolhas, limpeza, aparelhos, troca de chave e cópias de segurança.");
