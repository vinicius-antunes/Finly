import assert from "node:assert/strict";
import { addMonths, simulate } from "../src/finance/investments/simulate.ts";
import { businessDays } from "../src/finance/investments/returns.ts";

const rates = { cdiDaily: 0.05, selicDaily: 0.05, ipcaMonthly: 0.4, poupancaPeriod: 0.6,
  referenceDates: { cdi: "2026-12-11", selic: "2026-12-11", ipca: "2026-11-01", poupanca: "2026-12-14" } };
const byLabel = rows => Object.fromEntries(rows.map(row => [row.label, row]));

// Month arithmetic keeps the day or clamps to the end of the month.
assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
assert.equal(addMonths("2026-12-15", 1), "2027-01-15");
assert.equal(addMonths("2026-03-10", 24), "2028-03-10");

// R$ 10.000 for 12 months, no aportes. Independent calculation per product.
const start = "2026-01-05", end = "2027-01-05", bd = businessDays(start, end), P = 1_000_000;
const rows = byLabel(simulate({ initialCents: P, monthlyCents: 0, months: 12, start, cdbPercent: 100, lciPercent: 90 }, rates));
assert.deepEqual(Object.keys(rows), ["Poupança", "CDB 100% do CDI", "LCI/LCA 90% do CDI", "Tesouro Selic"]);

const poup = rows["Poupança"];
assert.equal(poup.grossCents, Math.round(P * 1.006 ** 12));
assert.equal(poup.irCents + poup.iofCents + poup.custodyCents, 0);

const cdbGross = Math.round(P * 1.0005 ** bd), cdbIr = Math.round((cdbGross - P) * 0.175); // 365 dias: 17,5%
const cdb = rows["CDB 100% do CDI"];
assert.equal(cdb.grossCents, cdbGross);
assert.equal(cdb.irCents, cdbIr);
assert.equal(cdb.netCents, cdbGross - cdbIr);
assert.equal(cdb.netGainCents, cdb.netCents - P);

const lci = rows["LCI/LCA 90% do CDI"];
assert.equal(lci.grossCents, Math.round(P * (1 + 0.0005 * 0.9) ** bd));
assert.equal(lci.netCents, lci.grossCents);

const selic = rows["Tesouro Selic"];
assert.equal(selic.grossCents, cdbGross);
assert.equal(selic.custodyCents, Math.round((cdbGross - P) * 0.002 * 365 / 365)); // só acima de R$ 10.000
assert.equal(selic.netCents, cdbGross - cdbIr - selic.custodyCents);

// Aportes: R$ 0 inicial + R$ 500/mês por 6 meses = 6 aportes, o primeiro na data de início.
const monthly = byLabel(simulate({ initialCents: 0, monthlyCents: 50_000, months: 6, start, cdbPercent: 100, lciPercent: 90 }, rates));
assert.equal(monthly["CDB 100% do CDI"].investedCents, 300_000);
const lciEnd = addMonths(start, 6);
const lciExpected = Math.round(Array.from({ length: 6 }, (_, i) => 50_000 * (1 + 0.00045) ** businessDays(addMonths(start, i), lciEnd))
  .reduce((a, b) => a + b, 0));
assert.ok(Math.abs(monthly["LCI/LCA 90% do CDI"].grossCents - lciExpected) <= 1);

// Inicial + aportes: inicial no início, aportes nos meses seguintes (prazo - 1 aportes).
const mixed = simulate({ initialCents: 100_000, monthlyCents: 10_000, months: 4, start, cdbPercent: 100, lciPercent: 90 }, rates);
assert.equal(mixed[0].investedCents, 130_000);

// Opcionais: prefixado e IPCA+ entram só quando informados.
const extra = byLabel(simulate({ initialCents: P, monthlyCents: 0, months: 24, start, cdbPercent: 110, lciPercent: 95,
  prefixedPercent: 12.5, ipcaSpread: 6 }, rates));
const bd24 = businessDays(start, addMonths(start, 24));
assert.equal(extra["Tesouro Prefixado 12,5% a.a."].grossCents, Math.round(P * 1.125 ** (bd24 / 252)));
assert.equal(extra["Tesouro IPCA+ IPCA + 6% a.a."].grossCents, Math.round(P * 1.004 ** (bd24 / 21) * 1.06 ** (bd24 / 252)));
assert.ok(extra["CDB 110% do CDI"].irCents > 0);

// Índice indisponível vira linha "indisponível", sem derrubar as outras.
const offline = byLabel(simulate({ initialCents: P, monthlyCents: 0, months: 12, start, cdbPercent: 100, lciPercent: 90, prefixedPercent: 12 },
  { referenceDates: {} }));
assert.equal(offline["CDB 100% do CDI"].unavailable, "CDI indisponível");
assert.ok(offline["Tesouro Prefixado 12% a.a."].netCents > P);

// Entradas inválidas.
for (const bad of [{ months: 0 }, { months: 601 }, { initialCents: 0, monthlyCents: 0 }, { initialCents: 1.5 }, { monthlyCents: -1 }])
  assert.throws(() => simulate({ initialCents: P, monthlyCents: 0, months: 12, start, cdbPercent: 100, lciPercent: 90, ...bad }, rates), RangeError);

console.log("Simulador de investimentos: ok");
