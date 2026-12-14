import assert from "node:assert/strict";
import { syntheticCreditState } from "./fixtures/credit-ledger.mjs";
import { metrics, validate } from "../src/finance/model.ts";
import { accountVariation } from "../src/finance/entry-system/finance.ts";
import { applyInvestment } from "../src/finance/investments/commands.ts";
import { informedBalance, investedCents, totalInvestments } from "../src/finance/investments/model.ts";
import { applyPorquinho } from "../src/finance/porquinho/commands.ts";

const month = "2026-12";
const create = (id, product = "cdb", index = { kind: "cdi", percent: 102 }) => ({ type: "create", item: {
  id, name: "CDB sintético", institution: "Banco sintético", product, index, startDate: "2026-12-01",
  maturityDate: "2028-12-01", liquidity: "vencimento", tax: "ir-regressivo",
} });
const post = (kind, id, date, amountCents, extra = {}) =>
  ({ type: "post", id: "inv", movement: { kind, id, date, amountCents, accountId: "cash-a", ...extra } });
const variation = state => accountVariation(state.entryLedger, "cash-a", month, state.porquinhos, state.investments);
const item = state => state.investments.items[0];

const base = JSON.parse(JSON.stringify(syntheticCreditState()));
const created = applyInvestment(base, create("inv"));
assert.equal(totalInvestments(created.investments), 0);

// Aplicação: leaves the account, never an expense.
const applied = applyInvestment(created, post("deposit", "dep-1", "2026-12-02", 100000));
assert.deepEqual(metrics(applied, month), metrics(base, month));
assert.equal(variation(applied) - variation(base), -100000);
assert.equal(informedBalance(item(applied)).cents, 100000);
assert.equal(informedBalance(item(applied)).statementDate, undefined);

// Extrato: informed balance with earnings, then movements after it are added.
const informed = applyInvestment(applied, { type: "statement", id: "inv", statement: { id: "st-1", date: "2026-12-10", balanceCents: 101234 } });
assert.deepEqual(informedBalance(item(informed)), { cents: 101234, statementDate: "2026-12-10" });
assert.equal(investedCents(item(informed)), 100000);
assert.equal(item(informed).statements[0].movements, 1);
// Same-day movement after the statement counts on top of it; earlier dates are refused.
const sameDay = applyInvestment(informed, post("deposit", "dep-same", "2026-12-10", 100));
assert.equal(informedBalance(item(sameDay)).cents, 101334);
assert.throws(() => applyInvestment(informed, { type: "reverse", id: "inv", movementId: "r-old", reversesId: "dep-1", date: "2026-12-09" }), /último saldo/);
const tampered = JSON.parse(JSON.stringify(informed));
tampered.investments.items[0].statements[0].movements = 0;

assert.throws(() => validate(tampered), /saldo informado inválido/);

// Resgate with withholding: account gets the net amount, still not income.
const withdrawn = applyInvestment(informed, post("withdrawal", "wd-1", "2026-12-11", 50000, { withholding: { taxCents: 300, feeCents: 0 } }));
assert.deepEqual(metrics(withdrawn, month), metrics(base, month));
assert.equal(variation(withdrawn) - variation(base), -100000 + 49700);
assert.equal(informedBalance(item(withdrawn)).cents, 51234);

// Resgate above the informed balance is refused.
assert.throws(() => applyInvestment(withdrawn, post("withdrawal", "wd-2", "2026-12-12", 60000)), /maior que o saldo/);

// Estorno da aplicação gives the money back on the reversal date.
const reversed = applyInvestment(applied, { type: "reverse", id: "inv", movementId: "rev-1", reversesId: "dep-1", date: "2026-12-03" });
assert.equal(variation(reversed), variation(base));
assert.equal(informedBalance(item(reversed)).cents, 0);
assert.throws(() => applyInvestment(reversed, { type: "reverse", id: "inv", movementId: "rev-2", reversesId: "dep-1", date: "2026-12-04" }), /estorno/);

// Validation: credit card account, unknown account, date order, duplicated id with Porquinho.
assert.throws(() => applyInvestment(created, { ...post("deposit", "dep-x", "2026-12-02", 100), movement: { ...post("deposit", "dep-x", "2026-12-02", 100).movement, accountId: "card-account" } }), /conta/);
assert.throws(() => applyInvestment(applied, post("deposit", "dep-old", "2026-11-30", 100)), /cronológica/);
const piggy = applyPorquinho(base, { type: "create", item: { id: "inv", openingCents: 0, name: "Reserva", institution: "Banco", referenceDate: "2026-12-01", initialCdiPercent: null } });
assert.throws(() => applyInvestment(piggy, create("inv")), /duplicado/);
assert.throws(() => applyInvestment(created, { type: "edit", id: "inv", details: { ...create("inv").item, maturityDate: "2026-11-01" } }), /cadastro inválido/);
for (const index of [{ kind: "cdi", percent: -1 }, { kind: "poupanca", extra: 1 }, { kind: "ipca" }])
  assert.throws(() => applyInvestment(base, create("bad", "cdb", index)), /cadastro inválido/);

// Archive blocks movements; state stays valid through JSON (backup).
const archived = applyInvestment(applied, { type: "archive", id: "inv", archived: true });
assert.throws(() => applyInvestment(archived, post("deposit", "dep-2", "2026-12-05", 100)), /arquivado/);
validate(JSON.parse(JSON.stringify(withdrawn)));
assert.equal(totalInvestments(withdrawn.investments), 51234);

// Old backups without investments stay valid.
validate(JSON.parse(JSON.stringify(base)));
console.log("PASS investimentos: aplicação e resgate como transferência, extrato, retenção, estorno, validação e backup.");
