import assert from "node:assert/strict";
import { defaultRecurrenceHorizon } from "../src/finance/entry-system/ui/draft.ts";
assert.equal(defaultRecurrenceHorizon("2027-01-31"), "2027-06");
assert.equal(defaultRecurrenceHorizon("2028-02-29"), "2028-07");
assert.equal(defaultRecurrenceHorizon("2027-02-29"), "");
assert.equal(defaultRecurrenceHorizon("2099-11-30"), "2099-12");
assert.equal(defaultRecurrenceHorizon("2099-12-31"), "2099-12");
console.log("PASS: horizonte recorrente e limites do calendário");
