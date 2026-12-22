import assert from "node:assert/strict";
import { FAILURES_LIMIT, PAIRING_TIME } from "../server/sync/handler.ts";
import { deriveKeys, fromBase64Url, newPairingCode, newSecret, openCopy, pairingQr, readPairingCode, readRecoveryCode,
  recoveryCode, sealCopy, SyncCodeError, toBase64Url } from "../src/finance/sync/codes.ts";
import { syncServer } from "../src/finance/sync/server.ts";
import { syncSession } from "../src/finance/sync/session.ts";
import { empty } from "../src/finance/model.ts";
import { activation, client, count, database, dump } from "./fixtures/sync-server.mjs";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const refused = (work, text) => assert.rejects(work, error => { assert.match(error.message, text); return true; });
const memory = () => {
  let kept;
  return { read: async () => kept && structuredClone(kept), write: async value => { kept = structuredClone(value); }, clear: async () => { kept = undefined; } };
};
const base = (...descriptions) => ({ ...empty(), transactions: descriptions.map((description, index) => ({
  id: "sintetico-" + index, description, amountCents: 1000 + index, period: "2026-12", legacyKind: "out",
  accountId: "legacy-cash", category: "", owner: "self", status: "planned", confirmed: true, note: "",
})) });

// Codes: written, read back, tolerant to how people type and strict about mistakes.
for (let round = 0; round < 200; round++) {
  const secret = newSecret(), code = await recoveryCode(secret);
  assert.match(code, /^([0-9A-HJKMNP-TV-Z]{4}-){8}[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.deepEqual(await readRecoveryCode(code), secret);
  assert.deepEqual(await readRecoveryCode(" " + code.toLowerCase().replaceAll("-", " ").replaceAll("0", "o").replaceAll("1", "l")), secret);
  const at = round % 32 + Math.floor(round % 32 / 4), swapped = code[at] === "7" ? "8" : "7";
  await assert.rejects(readRecoveryCode(code.slice(0, at) + swapped + code.slice(at + 1)), SyncCodeError);
}
for (const wrong of ["", "7", "x".repeat(500), "ÇÇÇÇ-".repeat(9)]) await assert.rejects(readRecoveryCode(wrong), SyncCodeError);
const pairing = newPairingCode();
assert.equal(readPairingCode(pairingQr(pairing)), pairing);
assert.equal(readPairingCode(pairing.toLowerCase().replaceAll("-", "")), pairing);
for (const wrong of ["https://exemplo.test", pairing.slice(1), "", "WIFI:S:rede;;"]) assert.equal(readPairingCode(wrong), undefined);

// Copy: nothing readable, tied to its vault and version, and refused when altered.
const keys = await deriveKeys(newSecret()), others = await deriveKeys(newSecret()), raw = JSON.stringify(base("Mercado fictício"));
const sealed = await sealCopy(keys, 3, raw);
assert.equal(await openCopy(keys, 3, sealed), raw);
assert.notEqual(await sealCopy(keys, 3, raw), sealed, "cada cópia usa outro número aleatório");
await refused(openCopy(keys, 4, sealed), /danificada/);
await refused(openCopy(others, 3, sealed), /danificada/);
const altered = fromBase64Url(sealed);
altered[40] ^= 1;
await refused(openCopy(keys, 3, toBase64Url(altered)), /danificada/);
altered[0] = 9;
await refused(openCopy(keys, 3, toBase64Url(altered)), /outra versão/);

// Two devices against the real server.
const db = database();
let now = 1_800_000_000_000;
const calls = [];
const device = (address, change = answer => answer) => {
  const store = memory();
  return { store, ...syncSession(syncServer(async (path, init) => {
    calls.push({ path, body: init.body, headers: init.headers });
    return change(await client(db, { address, now })(path, init), path, init);
  }), store) };
};
const pc = device("203.0.113.7"), phone = device("198.51.100.9"), state = base("Mercado fictício", "Aluguel fictício");
await refused(pc.turnOn(state, "errado"), /ativação incorreto/);
const first = await pc.turnOn(state, ` ${activation} `);
assert.equal(first.version, 1);
assert.equal(count(db, "vaults"), 1, "a tentativa recusada não deixa outro cofre");
await refused(pc.turnOn(state, activation), /já está ligada/);

const offer = await pc.offer(state);
assert.equal(offer.connection.version, 1, "sem mudança, nenhuma cópia nova");
assert.equal(await pc.waiting(), true);
const kept = dump(db), secretText = first.secret, saved = await pc.recoveryCode();
for (const readable of ["Mercado", "Aluguel", "fictício", "amountCents", "transactions", secretText, saved, offer.code, offer.code.replaceAll("-", "")])
  assert.ok(!kept.includes(readable), "texto legível no servidor: " + readable.slice(0, 4));
const sent = JSON.stringify(calls);
for (const readable of ["Mercado", secretText, saved, offer.code, offer.code.replaceAll("-", "")]) assert.ok(!sent.includes(readable));

await refused(phone.join("7777-7777-7777-7777"), /já usado ou vencido/);
await refused(phone.join("abc"), /incompleto/);
assert.equal(await pc.waiting(), true, "código errado não gasta o certo");
const received = await phone.join(pairingQr(offer.code));
assert.deepEqual(received.state.transactions, state.transactions);
assert.equal(await phone.store.read(), undefined, "nada guardado antes de aceitar");
await phone.accept(received);
assert.equal(await pc.waiting(), false);
await refused(phone.join(offer.code), /já usado ou vencido/);

// Expired, replaced and cancelled codes.
const late = await pc.offer(state);
now += PAIRING_TIME;
assert.equal(await pc.waiting(), false);
await refused(phone.join(late.code), /já usado ou vencido/);
const replaced = await pc.offer(state), current = await pc.offer(state);
await refused(phone.join(replaced.code), /já usado ou vencido/);
await pc.cancelOffer();
await refused(phone.join(current.code), /já usado ou vencido/);
assert.equal(count(db, "pairings"), 0);

// The phone saved the received base with its own revision: same content, no new copy.
assert.equal((await phone.offer({ ...received.state, revision: 40 })).connection.version, 1);
assert.equal((await phone.offer(base("Alterado no celular"))).connection.version, 2);
const behind = await pc.offer(base("Alterado no PC"));
assert.equal(behind.newer, true, "a versão mais nova não é sobrescrita");
assert.equal(behind.connection.version, 1);
now += 16 * 60_000;
const third = device("192.0.2.4");
assert.equal((await third.join((await pc.offer(state)).code)).state.transactions[0].description, "Alterado no celular");

// Recovery with every device lost, and receipts refused before anything is sent.
const rescue = device("192.0.2.5");
await rescue.accept(await rescue.recover(saved.toLowerCase()));
assert.equal((await rescue.read()).version, 2);
await refused(rescue.recover(await recoveryCode(newSecret())), /Nenhuma cópia/);
const before = calls.length;
const withReceipt = { ...state, receipts: [{ id: "r" }] };
await refused(device("192.0.2.6").turnOn(withReceipt, activation), /comprovantes/);
assert.equal(calls.length, before);

// An altered copy never becomes data.
const tampered = device("192.0.2.7", async (answer, path) => {
  if (!/versions\/\d+\/0$/.test(path)) return answer;
  const text = await answer.text();
  return new Response(text.slice(0, 30) + (text[30] === "A" ? "B" : "A") + text.slice(31), answer);
});
await refused(tampered.recover(saved), /danificada/);
assert.equal(await tampered.read(), undefined);

// Lost answers: the activation continues with the same vault and the confirmed copy is not repeated.
for (const [step, pattern] of [["cofre", /^vaults$/], ["envio", /uploads/], ["confirmação", /versions$/]]) {
  let lost = 0;
  const vaults = count(db, "vaults");
  const unstable = device("192.0.2.8", (answer, path) => {
    if (pattern.test(path) && !lost++) throw Error("rede");
    return answer;
  });
  let result = await unstable.turnOn(state, activation).catch(error => { assert.match(error.message, /Sem conexão/, step); });
  result ??= await unstable.turnOn(state, activation);
  assert.equal(result.version, 1, step);
  assert.equal(count(db, "vaults"), vaults + 1, step);
  await unstable.erase();
}
// A page in place of the answer, as right after a publication.
const html = device("192.0.2.9", () => new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } }));
await refused(html.turnOn(state, activation), /Sem conexão/);

// A device that gave up on its own activation and joined another leaves no vault behind.
let fail = true;
const undecided = device("192.0.2.10", (answer, path) => { if (fail && /uploads/.test(path)) throw Error("rede"); return answer; });
await refused(undecided.turnOn(state, activation), /Sem conexão/);
const vaults = count(db, "vaults");
fail = false;
await undecided.accept(await undecided.recover(saved));
assert.equal(count(db, "vaults"), vaults - 1);

// Leaving and deleting.
await phone.disconnect();
assert.equal(await phone.read(), undefined);
await pc.erase();
assert.equal(await pc.read(), undefined);
await refused(rescue.offer(state), /não existe mais/);
await rescue.erase();
assert.equal(await rescue.read(), undefined, "apagar de novo só desliga o aparelho");
now += 16 * 60_000;
await refused(device("192.0.2.11").recover(saved), /Nenhuma cópia/);

// Guessing codes blocks the network.
const guesser = device("192.0.2.12");
for (let attempt = 0; attempt < FAILURES_LIMIT; attempt++) await refused(guesser.join(newPairingCode()), /já usado ou vencido/);
await refused(guesser.join(newPairingCode()), /Muitas tentativas/);
console.log("PASS: códigos, cópia cifrada, conexão de uso único, vencimento, recuperação, respostas perdidas e saída.");
