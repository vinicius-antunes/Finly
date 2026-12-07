import assert from "node:assert/strict";
import {
  annualCdiToDailyPercent, cdiQuoteToDailyPercent, compareCdi,
  compoundPeriods, estimateCdi, projectDailyCdi, projectMonthlyCdi,
} from "../src/finance/indicators/yield.ts";

assert.deepEqual(projectDailyCdi(100000, [0.04, 0.04, 0.04], 110),
  { initialCents: 100000, contributionsCents: 0, earningsCents: 132, finalCents: 100132 });
const options = { initialCents: 100000, contributionCents: 30000, months: 6, dailyPercent: 0, percentOfCdi: 100, timing: "end" };
assert.deepEqual(projectMonthlyCdi(options),
  { initialCents: 100000, contributionsCents: 180000, earningsCents: 0, finalCents: 280000 });
assert.equal(compoundPeriods(100000, 1, 2).finalCents, 102010);
assert.equal(projectDailyCdi(100000, [1, -2, 3], 100).finalCents, 101949);
assert.equal(compoundPeriods(1, 20, 3).finalCents, 2);
assert.equal(compoundPeriods(0, 0, 0).finalCents, 0);
assert.equal(projectDailyCdi(123, [], 100).finalCents, 123);
assert.equal(cdiQuoteToDailyPercent({ code: 12, percent: "0.0400" }), 0.04);
assert.ok(Math.abs(annualCdiToDailyPercent(10) - 0.0378286531534) < 1e-12);
assert.equal(cdiQuoteToDailyPercent({ code: 4389, percent: "10" }), annualCdiToDailyPercent(10));
assert.equal(estimateCdi(100000, annualCdiToDailyPercent(10), 100).annual.finalCents, 110000);
assert.deepEqual(compareCdi(100000, 0.04, [0, 100, 110]).map(row => row.daily.earningsCents), [0, 40, 44]);
assert.equal(projectMonthlyCdi({ ...options, months: 2, dailyPercent: 0.04, timing: "start" }).finalCents, 162455);
assert.equal(projectMonthlyCdi({ ...options, months: 2, dailyPercent: 0.04 }).finalCents, 161947);
for (const invalid of [NaN, Infinity, -100, -101]) {
  assert.throws(() => annualCdiToDailyPercent(invalid), RangeError);
  assert.throws(() => projectDailyCdi(100, [invalid], 0), RangeError);
}
for (const invalid of [-1, 0.5, 100001, NaN])
  assert.throws(() => compoundPeriods(100, 1, invalid), RangeError);
assert.throws(() => compoundPeriods(0.1, 1, 1), RangeError);
assert.throws(() => compoundPeriods(2 ** 51, 1, 1), RangeError);
assert.throws(() => projectMonthlyCdi({ ...options, contributionCents: -1 }), RangeError);
assert.throws(() => projectMonthlyCdi({ ...options, timing: "middle" }), RangeError);
assert.throws(() => estimateCdi(100, 0.04, -1), RangeError);
console.log("PASS: rendimento 132, saldo com aportes 280000, capitalização 102010, histórico 101949 e aportes 162455/161947 centavos");
