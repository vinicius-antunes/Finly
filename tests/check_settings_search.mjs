import assert from "node:assert/strict";
import { searchSettings } from "../src/finance/settings/search.ts";
import { APPEARANCE_KEY, defaultAppearance, savedAppearance } from "../src/theme/appearance.ts";

assert.equal(searchSettings("  DIAGNÓSTICO ").find(setting => setting.target === "diagnostics-check").tab, "diagnostico");
assert.equal(searchSettings("LiMiTe de CREDITO")[0].target, "card-limit");
assert.equal(searchSettings("backup exportar criptografado")[0].target, "backup-encrypted");
assert.equal(searchSettings("hover")[0].target, "sidebar-hover");
assert.equal(searchSettings("margem pessoal")[0].target, "cushion");
assert.equal(searchSettings("margem de segurança")[0].target, "cushion");
for (const hidden of ["goal", "dueDay", "cardLabel"])
  assert.ok(!searchSettings("referências financeiras").some(setting => setting.target === hidden), hidden);
assert.deepEqual(searchSettings(""), []);
assert.deepEqual(searchSettings("nome de lançamento sintético privado"), []);
const unique = searchSettings("backup").map(setting => setting.target);
assert.equal(new Set(unique).size, unique.length);

let raw;
globalThis.localStorage = {
  getItem(key) {
    assert.equal(key, APPEARANCE_KEY);
    return raw ?? null;
  },
};
assert.deepEqual(savedAppearance(), defaultAppearance);
raw = JSON.stringify({ lightRays: false, sidebarHover: false, reduceMotion: true });
assert.deepEqual(savedAppearance(), { lightRays: false, sidebarHover: false, reduceMotion: true });
raw = JSON.stringify({ lightRays: "false", reduceMotion: true });
assert.deepEqual(savedAppearance(), { ...defaultAppearance, reduceMotion: true });
raw = "{";
assert.deepEqual(savedAppearance(), defaultAppearance);
console.log("PASS: busca estática normalizada e preferências compatíveis com instalações existentes");
