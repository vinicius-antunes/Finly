import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const reader = path => readFileSync(path, "utf8");
function sources(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sources(path) : /\.tsx?$/.test(path) ? [path] : [];
  });
}

const writers = [];
for (const path of sources("src")) {
  const source = ts.createSourceFile(path, reader(path), ts.ScriptTarget.Latest, true);
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
        ["setItem", "removeItem", "clear"].includes(node.expression.name.text)) {
      const target = node.expression.expression.getText(source).split(".").at(-1);
      const key = node.arguments[0]?.getText(source) ?? "";
      if (["localStorage", "profileStorage"].includes(target) &&
          (/\bV2_KEY\b|finly-v2|saldoclaro-v1/.test(key) || node.expression.name.text === "clear"))
        writers.push([path, node.expression.name.text, key]);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
assert.deepEqual(writers, [["src/finance/storage.ts", "setItem", "V2_KEY"]]);
const storage = reader("src/finance/storage.ts");
assert.match(storage, /function save[^\n]*\{\s*if \(authorityEnabled\) throw/);
assert.match(storage, /function load[^\n]*\{\s*if \(authorityEnabled\) throw/);
const profile = reader("src/experimental/profile.ts");
assert.equal([...profile.matchAll(/if \(authorityEnabled && key === "finly-v2"\) throw/g)].length, 2);
const receipts = reader("src/finance/receipts/storage.ts").split("export function coordinatedSave(").at(-1);
assert.match(receipts, /if \(authorityEnabled\)[\s\S]*await saveConfirmed[\s\S]*return receiptLock/);
const main = reader("src/main.tsx");
assert.match(main, /ensureExperimentOrigin\(\);\s*if \(__FINLY_SEED__ && !authorityEnabled\)[\s\S]*initializeExperiment/);
assert.match(reader("src/finance/persistence/AuthorityRoot.tsx"), /if \(__FINLY_SEED__ && snapshot\.origin === "new-installation"\)[\s\S]*initializeSeedNotifications/);
assert.match(reader("src/finance/FinanceApp.tsx"), /authorityEnabled[\s\S]*import\("\.\/persistence\/AuthorityRoot"\)/);
const importer = reader("src/finance/importer/integration/index.ts");
const publicConfirmation = importer.split("export async function confirmImport")[1].split("export async function confirmExperimentalImport")[0];
assert.match(publicConfirmation, /if \(!authorityEnabled\)[\s\S]*throw Error\(blocked\);\s*\}[\s\S]*return confirmExperimentalImport/);
assert.doesNotMatch(publicConfirmation, /saveConfirmed|store\.commit|confirmWithAtomicStore/);
assert.match(importer, /if \(!authorityEnabled \|\| !token\) throw/);
assert.match(importer, /if \(observed\.adoption\) throw Error\(isolated\)/);
assert.equal([...importer.matchAll(/await saveConfirmed\(/g)].length, 1);
console.log("IndexedDB: escritores antigos cercados e confirmação do Importador restrita à autoridade habilitada");
