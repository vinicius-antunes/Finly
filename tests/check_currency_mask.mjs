import assert from "node:assert/strict";
import { currencyFromDigits, formatCurrencyInput } from "../src/finance/entry-system/ui/currency.ts";
import { parseMoney } from "../src/finance/entry-system/ui/money.ts";

for (const [digits, cents] of [
  ["1", 1], ["12", 12], ["123", 123], ["1234", 1234],
  ["12345", 12345], ["120000", 120000],
  ["9007199254740991", Number.MAX_SAFE_INTEGER],
]) {
  assert.equal(parseMoney(currencyFromDigits(digits)), cents);
}
assert.equal(currencyFromDigits(""), "");
assert.equal(currencyFromDigits("9007199254740992"), "");
assert.equal(parseMoney(formatCurrencyInput("R$ 1.200,50")), 120050);
assert.equal(parseMoney(formatCurrencyInput("1200.5")), 120050);
assert.equal(formatCurrencyInput(""), "");
console.log("PASS: máscara reversa, limites em centavos e valores existentes");
