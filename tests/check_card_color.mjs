// Cor do cartão (etapa D, 17/12): campo opcional, só cores prontas, backup antigo sem cor continua válido. Dados sintéticos.
import assert from "node:assert/strict";
import { syntheticCreditState } from "./fixtures/credit-ledger.mjs";
import { configureCard } from "../src/finance/entry-system/credit/dates.ts";
import { CARD_COLORS } from "../src/finance/entry-system/credit/colors.ts";
import { validate } from "../src/finance/model.ts";

const state = syntheticCreditState();
const card = state.entryLedger.cards.find((c) => c.id === "second-card");

// 1. Base atual (sem cor) é válida e continua válida depois de ida e volta em JSON, como um backup.
assert.equal(card.color, undefined);
validate(JSON.parse(JSON.stringify(state)));

// 2. Cada cor pronta grava e sobrevive ao backup; nada mais no cartão muda.
assert.equal(CARD_COLORS.length, 8);
for (const { id } of CARD_COLORS) {
  const ledger = configureCard(state.entryLedger, { ...card, color: id });
  const saved = JSON.parse(JSON.stringify({ ...state, entryLedger: ledger }));
  validate(saved);
  const back = saved.entryLedger.cards.find((c) => c.id === "second-card");
  assert.equal(back.color, id);
  assert.deepEqual({ ...back, color: undefined }, { ...card, color: undefined });
  assert.equal(saved.entryLedger.operations.length, state.entryLedger.operations.length);
}

// 3. Cor fora da lista é recusada (backup adulterado ou digitado à mão).
assert.throws(() => configureCard(state.entryLedger, { ...card, color: "#ff0000" }), /Cor de cartão inválida/);
const forged = JSON.parse(JSON.stringify(state));
forged.entryLedger.cards[1].color = "<script>";
assert.throws(() => validate(forged));

// 4. Voltar para automática remove o campo.
const colored = configureCard(state.entryLedger, { ...card, color: "vinho" });
const { color: _drop, ...plain } = colored.cards.find((c) => c.id === "second-card");
const auto = configureCard(colored, plain);
assert.equal("color" in auto.cards.find((c) => c.id === "second-card"), false);

console.log("PASS cor do cartão: opcional, 8 cores, backup, recusa de cor inválida e volta para automática.");
