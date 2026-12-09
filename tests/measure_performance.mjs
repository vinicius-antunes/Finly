// Reproducible, synthetic benchmark. Keep timing thresholds out of CI.
import assert from "node:assert/strict";
import { initialFilters, selectEntries } from "../src/finance/entries.ts";
import { entryViews } from "../src/finance/entry-system/ui/views.ts";
import { ledgerChartEntries } from "../src/finance/entry-system/state.ts";
import { metrics, money, validate, V2_KEY } from "../src/finance/model.ts";
import { monthlySpending } from "../src/finance/monthlySpending.ts";
import { prepareBackup } from "../src/finance/backup.ts";
import { load, save } from "../src/finance/storage.ts";
import { defaults, generateNotices } from "../src/finance/notifications/rules.ts";
import { period, syntheticPerformanceState } from "./fixtures/performance.mjs";

const count = Number(process.argv[2]);
const state = syntheticPerformanceState(count);
const serialized = JSON.stringify(state);
if (process.argv.includes("--fixture")) {
  process.stdout.write(serialized);
} else {
  const records = new Map([[V2_KEY, serialized]]);
  Object.defineProperty(globalThis, "localStorage", {
    value: { getItem: (key) => records.get(key) ?? null, setItem: (key, value) => records.set(key, value) },
  });
  const timings = { bytes: Buffer.byteLength(serialized) };
  try {
    validate(state);
  } catch (error) {
    if (count !== 50000) throw error;
    console.log(JSON.stringify({ ...timings, rejected: error.message }));
    process.exit(0);
  }
  const realEntries = entryViews(state);
  const tasks = {
    metrics: () => metrics(state, period),
    formatPage: () => realEntries.slice(0, 50).map((entry) => money(entry.amountCents)),
    entryViews: () => entryViews(state),
    listAll: () => selectEntries(realEntries, period, { ...initialFilters, all: true }),
    queryAll: () => selectEntries(realEntries, period, { ...initialFilters, all: true, query: "mérCado" }),
    chart: () => monthlySpending(ledgerChartEntries(state), period),
    notifications: () => generateNotices(state, period + "-15", defaults, period + "-01"),
    load: () => load(),
    save: () => save(state, serialized),
    jsonExport: () => JSON.stringify(state, null, 2),
    jsonRestorePreview: () => prepareBackup(serialized),
  };
  for (const [name, task] of Object.entries(tasks)) {
    const samples = [];
    for (let i = 0; i < 28; i++) {
      const start = performance.now();
      await task();
      if (i >= 3) samples.push(performance.now() - start);
    }
    timings[name] = samples.sort((a, b) => a - b)[12];
  }
  assert.equal(load().transactions.length + load().entryLedger.operations.length, count);
  console.log(JSON.stringify(timings));
}
