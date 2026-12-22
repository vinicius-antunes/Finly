import assert from "node:assert/strict";
import { VAULTS_LIMIT } from "../server/sync/handler.ts";
import { outdatedCopies } from "../src/finance/sync/connection.ts";
import { fingerprint } from "../src/finance/sync/compare.ts";
import { describe } from "../src/finance/sync/describe.ts";
import { syncServer } from "../src/finance/sync/server.ts";
import { syncSession } from "../src/finance/sync/session.ts";
import { activation, client, count, database, deviceFiles, deviceStore, document, dump } from "./fixtures/sync-server.mjs";
import { act, run, syncBase as base } from "./fixtures/sync-merge.mjs";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const db = database();
let clock = 1_800_000_000_000;
/** A Finly open on a device: its base, its connection and how the network behaves. */
function device(name) {
  const store = deviceStore(), files = deviceFiles();
  const self = { store, files, sent: [], online: true, busy: false, state: undefined, uploads: 0, downloads: 0, drop: undefined };
  const session = syncSession(syncServer(async (path, init) => {
    if (!self.online) throw Error("rede");
    if (/files\/.*\/0$/.test(path)) self.sent.push(init.method);
    if (/uploads/.test(path)) self.uploads++;
    if (/versions\/\d/.test(path)) self.downloads++;
    if (self.before?.test(path)) { self.before = undefined; db.raw.exec("DELETE FROM file_parts"); }
    const answer = await client(db, { address: name, now: clock })(path, init);
    if (self.drop?.test(path)) { self.drop = undefined; throw Error("rede"); }
    return answer;
  }), store, files, () => name);
  self.session = session;
  self.do = (...actions) => { self.state = run(self.state, ...actions); };
  self.sync = choices => session.sync({ state: self.state, choices, busy: () => self.busy,
    apply: async (next, receipts) => { files.keep(receipts); self.state = { ...next, revision: self.state.revision + 1 }; return true; } });
  self.join = async from => {
    const received = await session.join((await from.session.offer()).code);
    files.keep(received.receipts);
    self.state = { ...received.state, revision: 7 };
    await session.accept(received);
    assert.equal((await self.sync()).status, "done");
  };
  return self;
}
const content = one => fingerprint({ ...one.state, revision: 0 });
/** Attaches a synthetic PDF to an entry. */
const attach = (one, id, target, file) => {
  const { blob, ...row } = file;
  one.files.rows.set(row.sha256, blob);
  one.state = run(one.state, state => ({ ...state, revision: state.revision + 1,
    receipts: [...state.receipts ?? [], { id, target: { kind: "operation", id: target }, ...row }] }));
};
const detach = (one, id) => { one.state = { ...one.state, revision: one.state.revision + 1, receipts: one.state.receipts.filter(row => row.id !== id) }; };
const opens = async (one, file) => assert.deepEqual(Buffer.from(await one.files.rows.get(file.sha256).arrayBuffer()), Buffer.from(await file.blob.arrayBuffer()));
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

// Receipts: the file opens the same on the other device, travels once and is unreadable on the server.
const big = document("recibo-grande", 700_000), small = document("recibo-do-celular"), late = document("recibo-sem-internet");
attach(pc, "r-pc", "rodada-1", big);
attach(phone, "r-celular", "rodada-2", small);
pc.drop = /files\/.*\/1$/;
await assert.rejects(pc.sync(), /Sem conexão/);
assert.ok(!(await phone.sync()).received, "envio interrompido não chega pela metade");
await settled(pc, phone, tablet);
for (const one of [pc, phone, tablet]) for (const file of [big, small]) await opens(one, file);
for (const text of ["recibo-grande", big.sha256, "xxxxxxxx"]) assert.ok(!dump(db).includes(text), "arquivo, nome e impressão digital ficam cifrados");
const travelled = [pc, phone, tablet].map(one => one.sent.length);
pc.do(act.expense("sem-anexo-novo"));
await settled(pc, phone, tablet);
assert.deepEqual([pc, phone, tablet].map(one => one.sent.length), travelled, "o mesmo arquivo não viaja de novo");

// Same file attached on two devices, and one attached without internet.
const shared = document("mesmo-arquivo");
attach(pc, "r-igual-pc", "rodada-3", shared);
attach(phone, "r-igual-celular", "rodada-4", shared);
phone.online = false;
attach(phone, "r-depois", "rodada-5", late);
await assert.rejects(phone.sync(), /Sem conexão/);
phone.online = true;
await settled(pc, phone, tablet);
assert.equal(tablet.state.receipts.length, 5);
await opens(pc, late);

// Someone typing: the file is downloaded at most once while waiting.
attach(phone, "r-espera", "rodada-6", document("espera"));
await phone.sync();
pc.busy = true;
assert.equal((await pc.sync()).status, "waiting");
assert.ok(!pc.state.receipts.some(row => row.id === "r-espera"));
pc.busy = false;
await settled(pc, phone, tablet);

// Deleted on one device: leaves the others and, after an hour, the server. Bringing it back sends it again.
const stored = () => db.raw.prepare("SELECT COUNT(DISTINCT file) AS n FROM file_parts").get().n;
assert.equal(stored(), 5);
detach(pc, "r-pc");
clock += 2 * 60 * 60_000;
await settled(pc, phone, tablet);
assert.ok(!phone.state.receipts.some(row => row.id === "r-pc"));
assert.equal(stored(), 4);
attach(phone, "r-volta", "rodada-1", big);
await settled(phone, pc, tablet);
assert.equal(stored(), 5);

// Sent and never used, then deleted by the version of another device: noticed and sent again.
const slow = document("envio-lento");
attach(phone, "r-lento", "rodada-7", slow);
phone.drop = /uploads/;
await assert.rejects(phone.sync(), /Sem conexão/);
clock += 2 * 60 * 60_000;
pc.do(act.expense("enquanto-isso"));
await pc.sync();
await settled(phone, pc, tablet);
await opens(tablet, slow);

// Gone right before the version is saved: the server refuses and everything is sent again.
const rushed = document("na-hora");
attach(phone, "r-na-hora", "rodada-9", rushed);
phone.before = /versions$/;
await settled(phone, pc, tablet);
assert.equal(phone.before, undefined);
assert.equal(stored(), 7);
await opens(tablet, rushed);

// Changed or swapped on the server: refused, and the base stays as it was.
attach(phone, "r-alterado", "rodada-8", document("alterado"));
await phone.sync();
const known = content(pc);
const row = db.raw.prepare("SELECT rowid, data FROM file_parts ORDER BY created DESC, rowid DESC LIMIT 1").get();
db.raw.prepare("UPDATE file_parts SET data = ? WHERE rowid = ?").run(row.data.slice(0, 40) + (row.data[40] === "A" ? "B" : "A") + row.data.slice(41), row.rowid);
await assert.rejects(pc.sync(), /danificada/);
assert.equal(content(pc), known);
db.raw.prepare("UPDATE file_parts SET data = ? WHERE rowid = ?").run(row.data, row.rowid);
await settled(pc, phone, tablet);

// Lost phone: loses access at once; what was sent before is kept and a stopped change of key continues.
await tablet.session.disconnect();
await settled(pc, phone);
assert.deepEqual((await pc.session.read()).devices.map(row => row.name).sort(), ["Celular", "PC"]);
const oldCode = await pc.session.recoveryCode();
for (const step of [/successor/, /files\/.*\/0$/, /uploads/, /versions$/]) {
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
for (const file of [big, small, shared, late, slow]) await opens(phone, file);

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
console.log("PASS: envio e recebimento, comprovantes, sem internet, escolhas, limpeza, aparelhos, troca de chave e cópias de segurança.");
