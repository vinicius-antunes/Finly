import assert from "node:assert/strict";
import { createCdiClient } from "../src/finance/indicators/cdi.ts";

let time = Date.parse("2026-12-07T12:00:00Z");
const now = () => time;
const data = new Map();
const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
const samples = { 12: [{ data: "04/12/2026", valor: "0.041234" }], 4389: [{ data: "03/12/2026", valor: "10.92" }] };
let failure;
const calls = [];
const request = async (url, options) => {
  const series = /^https:\/\/api\.bcb\.gov\.br\/dados\/serie\/bcdata\.sgs\.(12|4389)\/dados\/ultimos\/1\?formato=json$/.exec(url)?.[1];
  assert.ok(series, url);
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.equal(options.redirect, "error");
  calls.push(series);
  if (failure === "network") return new Response(null, { status: 503 });
  if (failure === "malformed") return new Response("{");
  if (failure && series === "4389") return Response.json(failure);
  return Response.json(samples[series]);
};
const client = createCdiClient({ request, storage, now });
const initial = client.get();
assert.equal(client.refresh(), initial);
const result = await initial;
assert.equal(result.status, "current");
assert.equal(result.origin, "network");
assert.match(result.source, /Banco Central do Brasil/);
assert.equal(result.snapshot.retrievedAt, time);
assert.deepEqual(result.snapshot.quotes, {
  daily: { code: 12, unit: "% a.d.", referenceDate: "2026-12-04", percent: "0.041234" },
  annualized: { code: 4389, unit: "% a.a. (base 252 dias úteis)", referenceDate: "2026-12-03", percent: "10.92" },
});
assert.deepEqual(calls, ["12", "4389"]);
const stored = [...data.values()][0];
assert.equal((await createCdiClient({ request, storage, now }).get()).origin, "cache");
assert.equal((await client.refresh()).origin, "cache");
assert.equal(calls.length, 2);
time += 60_000;
assert.equal((await client.refresh()).origin, "network");
assert.equal(calls.length, 4);
time += 3_600_000;
const lastValid = [...data.values()][0];
assert.notEqual(stored, lastValid);
for (const invalid of [[], "malformed", [{ data: "31/11/2026", valor: "10.92" }],
  [{ data: "08/12/2026", valor: "10.92" }], [{ data: "04/12/2026", valor: "10,92" }],
  [{ data: "04/12/2026", valor: "Infinity" }]]) {
  failure = invalid;
  const fallback = await client.refresh();
  assert.equal(fallback.status, "stale");
  assert.equal(fallback.origin, "cache");
  assert.equal(fallback.issue, "invalid-response");
  assert.equal([...data.values()][0], lastValid);
  time += 60_000;
}
failure = "network";
const restarted = await createCdiClient({ request, storage, now }).get();
assert.equal(restarted.issue, "unavailable");
assert.equal(restarted.snapshot.quotes.daily.percent, "0.041234");
const unavailable = await createCdiClient({ request, now, storage: {
  getItem() { return "{corrompido"; }, setItem() { throw new Error("quota"); },
} }).get();
assert.deepEqual(unavailable, { status: "unavailable", source: result.source, issue: "unavailable" });
const timeout = createCdiClient({ now, timeoutMs: 5, request: (_url, { signal }) =>
  new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })),
});
assert.equal((await timeout.get()).issue, "timeout");
failure = undefined;
const noStorage = createCdiClient({ request, now, storage: {
  getItem() { throw new Error("perfil sem armazenamento"); },
  setItem() { throw new Error("quota"); },
} });
assert.equal((await noStorage.get()).origin, "network");
assert.equal((await noStorage.get()).origin, "cache");
time = Date.parse("2026-12-10T12:00:00Z");
assert.equal((await client.refresh()).status, "stale");
console.log("PASS: metadados, duas séries, cache, frequência, indisponibilidade, timeout e validação");
