import assert from "node:assert/strict";
import { businessDays, estimate, iofPercent, irPercent, ratesFrom } from "../src/finance/investments/returns.ts";
import { createIndicatorClient } from "../src/finance/indicators/sgs.ts";

const base = { id: "i", name: "x", institution: "y", startDate: "2026-01-05", liquidity: "diaria", archived: false, statements: [] };
const deposit = (date, amountCents, id = "d" + date) => ({ id, date, kind: "deposit", amountCents, accountId: "a" });
const rates = { cdiDaily: 0.05, selicDaily: 0.05, ipcaMonthly: 0.4, poupancaPeriod: 0.6,
  referenceDates: { cdi: "2026-12-11", selic: "2026-12-11", ipca: "2026-11-01", poupanca: "2026-12-14" } };
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 1, `${actual} != ${expected}`);

// Calendar helpers and tax tables.
assert.equal(businessDays("2026-12-07", "2026-12-14"), 5);
assert.deepEqual([180, 181, 360, 361, 720, 721].map(irPercent), [22.5, 20, 20, 17.5, 17.5, 15]);
assert.deepEqual([0, 1, 2, 4, 9, 10, 29, 30, 40].map(iofPercent), [96, 96, 93, 86, 70, 66, 3, 0, 0]);

// CDB 100% CDI, one deposit, 50 business days, held > 30 days: IR 22.5%, no IOF.
const cdb = { ...base, product: "cdb", index: { kind: "cdi", percent: 100 }, tax: "ir-regressivo",
  movements: [deposit("2026-01-05", 1_000_000)] };
const bd = businessDays("2026-01-05", "2026-03-16");
const gross = Math.round(1_000_000 * 1.0005 ** bd);
const cdbEstimate = estimate(cdb, "2026-03-16", rates);
assert.equal(cdbEstimate.status, "estimated");
assert.equal(cdbEstimate.grossCents, gross);
assert.equal(cdbEstimate.iofCents, 0);
close(cdbEstimate.irCents, (gross - 1_000_000) * 0.225);
assert.equal(cdbEstimate.netCents, gross - cdbEstimate.irCents);
assert.equal(cdbEstimate.referenceDate, "2026-12-11");

// IOF in the first days, applied before IR.
const early = estimate(cdb, "2026-01-15", rates);
const earlyGain = early.grossCents - 1_000_000;
close(early.iofCents, earlyGain * 0.66);
close(early.irCents, (earlyGain - early.iofCents) * 0.225);

// LCI exempt; poupança by anniversaries; Tesouro Selic custody above R$ 10.000.
const lci = estimate({ ...cdb, product: "lci", tax: "isento" }, "2026-03-16", rates);
assert.equal(lci.irCents, 0); assert.equal(lci.netCents, lci.grossCents);
const poup = estimate({ ...cdb, product: "poupanca", index: { kind: "poupanca" }, tax: "isento" }, "2026-03-16", rates);
assert.equal(poup.grossCents, Math.round(1_000_000 * 1.006 ** 2));
const selic = estimate({ ...cdb, product: "tesouro-selic", index: { kind: "selic", spread: 0 },
  movements: [deposit("2026-01-05", 2_000_000)] }, "2027-01-05", rates);
close(selic.custodyCents, (selic.grossCents - 1_000_000) * 0.002 * 365 / 365);
const prefix = estimate({ ...cdb, product: "tesouro-prefixado", index: { kind: "prefixado", annualPercent: 12 } }, "2026-03-16", {});
assert.equal(prefix.grossCents, Math.round(1_000_000 * 1.12 ** (bd / 252)));
assert.equal(prefix.referenceDate, undefined);

// Statement is the base; later deposit is a new lot; withdrawal takes the oldest lot first.
const withStatement = { ...cdb, statements: [{ id: "s", date: "2026-02-02", balanceCents: 1_010_000, movements: 1 }],
  movements: [deposit("2026-01-05", 1_000_000), deposit("2026-02-09", 500_000)] };
const est = estimate(withStatement, "2026-02-16", rates);
close(est.grossCents, 1_010_000 * 1.0005 ** businessDays("2026-02-02", "2026-02-16") + 500_000 * 1.0005 ** businessDays("2026-02-09", "2026-02-16"));

// Missing indicator: no invented value.
assert.deepEqual(estimate(cdb, "2026-03-16", { referenceDates: {} }), { status: "unavailable", reason: "CDI indisponível" });
assert.deepEqual(ratesFrom({ status: "unavailable" }, { status: "unavailable" }).cdiDaily, undefined);

// SGS client: dated quotes, cache and failure without invented data.
const answers = { 11: "0.055131", 432: "15.00", 433: "0.26", 195: "0.6721" };
const store = new Map();
const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
const now = () => Date.parse("2026-12-14T15:00:00Z");
const ok = url => { const code = /sgs\.(\d+)\//.exec(url)[1];
  return Promise.resolve(new Response(JSON.stringify([{ data: code === "433" ? "01/11/2026" : "12/12/2026", valor: answers[code] }]))); };
const client = createIndicatorClient({ request: ok, now, storage });
const first = await client.get();
assert.equal(first.status, "current");
assert.equal(first.snapshot.quotes.ipca.referenceDate, "2026-11-01");
assert.equal(ratesFrom(undefined, first).selicDaily, 0.055131);
const offline = createIndicatorClient({ request: () => Promise.reject(new Error("off")), now: () => now() + 7_200_000, storage });
const cached = await offline.refresh();
assert.equal(cached.origin, "cache"); assert.equal(cached.status, "stale");
const empty = createIndicatorClient({ request: () => Promise.reject(new Error("off")), now, storage: { getItem: () => null, setItem() {} } });
assert.equal((await empty.get()).status, "unavailable");
const bad = createIndicatorClient({ request: () => Promise.resolve(new Response('[{"data":"99/99/2026","valor":"x"}]')), now,
  storage: { getItem: () => null, setItem() {} } });
assert.equal((await bad.get()).issue, "invalid-response");
console.log("PASS rendimento estimado: CDI, Selic, IPCA, prefixado, poupança, IR, IOF, custódia, extrato e séries do Banco Central.");
