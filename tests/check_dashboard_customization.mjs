import assert from "node:assert/strict";
import { dashboardFixture } from "./fixtures/dashboard.mjs";
import {
  breakpoints, isOriginal, originalDashboard, overlaps, setVisible, sizeLimits, validateDashboard, widgetIds,
} from "../src/finance/dashboard/layout.ts";
import {
  categoryReadings, comparisonReadings, dueReadings, goalsReading, historyReadings, limitReadings, subscriptionReadings,
} from "../src/finance/dashboard/readings.ts";
import { metrics } from "../src/finance/model.ts";
import { recordInvoicePayment } from "../src/finance/entry-system/commands.ts";
import { cardCommitted } from "../src/finance/entry-system/finance.ts";

const original = originalDashboard();
assert.equal(widgetIds.length, 17);
assert.equal(original.visible.length, 9);
assert.deepEqual(validateDashboard(original), original);
assert.deepEqual(validateDashboard({ version: 99 }), original);
const edited = widgetIds.reduce((dashboard, id) => setVisible(dashboard, id, true), original);
assert.equal(edited.visible.length, 17);
assert.equal(setVisible(edited, "due", true), edited);
assert.equal(setVisible(edited, "due", false).visible.length, 16);
const damaged = structuredClone(edited);
damaged.visible.push("due", "unknown");
damaged.layouts.mobile[0].w = -4;
damaged.layouts.mobile[1].y = 10000;
damaged.layouts.desktop.push({ ...damaged.layouts.desktop.at(-1) });
const recovered = validateDashboard(damaged);
assert.equal(recovered.visible.length, 17);
assert.deepEqual(recovered.layouts.tablet, edited.layouts.tablet);
assert.deepEqual(recovered.layouts.desktop, edited.layouts.desktop);
assert.deepEqual(recovered.layouts.mobile.find(row => row.i === "spending"), edited.layouts.mobile[2]);
for (const bp of breakpoints) {
  assert.ok(isOriginal(original, bp));
  const rows = recovered.layouts[bp];
  assert.equal(rows.length, 17);
  for (const [index, row] of rows.entries()) {
    const limits = sizeLimits(row.i, bp);
    assert.ok(row.w >= limits.minW && row.w <= limits.maxW && row.x + row.w <= 12);
    assert.ok(!rows.slice(index + 1).some(other => overlaps(row, other)));
  }
}
assert.equal(validateDashboard({ ...original, visible: [] }).layouts.mobile.length, 0);

const state = dashboardFixture();
const snapshot = JSON.stringify(state);
const month = "2026-12", today = "2026-12-01";
const due = dueReadings(state, today);
assert.equal(due.find(item => item.source.id === "dashboard-due").amountCents, 26_727);
assert.ok(due.every(item => !["received", "paid", "informational"].includes(item.status)));
assert.equal(new Set(due.map(item => item.id)).size, due.length);
const subscription = subscriptionReadings(state, month, today);
assert.equal(subscription.count, 1);
assert.equal(subscription.total, 2000);
assert.equal(subscription.next[0].date, "2026-12-31");
assert.equal(subscriptionReadings({ ...state, entryLedger: { ...state.entryLedger, categories: [] } }, month, today).count, 0);
assert.equal(goalsReading(state, month).active[0].planned, 10000);
assert.equal(goalsReading(state, month).reserved, 10000);
const limited = limitReadings(state).find(item => item.id === "second-card");
assert.equal(limited.limit, 50000);
assert.equal(limited.used, cardCommitted(state.entryLedger, limited.id));
assert.ok(categoryReadings(state, month).some(row => row.label === "Sem categoria"));
assert.equal(categoryReadings(state, month).find(row => row.label === "Assinaturas").recorded, 2000);
const comparison = comparisonReadings(state, month);
const m = metrics(state, month);
assert.equal(comparison[1].recorded + comparison[1].expected, m.cash + m.invoice);
assert.equal(comparison[0].recorded, m.income);
assert.equal(historyReadings(state, month).at(-1).expected, m.available);
assert.equal(historyReadings(state, "2000-01").length, 1);
assert.ok(!historyReadings(state, month).some(row => row.label === "2026-07"));
const afterPayment = { ...state, entryLedger: recordInvoicePayment(state.entryLedger, {
  id: "dashboard-invoice-payment", invoiceId: "invoice-a", accountId: "cash-a",
  amountCents: 1000, date: "2026-11-14", method: "Pix", note: "",
}) };
const previousMonth = "2026-11";
assert.deepEqual(categoryReadings(afterPayment, previousMonth), categoryReadings(state, previousMonth));
const before = comparisonReadings(state, previousMonth);
const after = comparisonReadings(afterPayment, previousMonth);
assert.equal(after[1].recorded - before[1].recorded, 1000);
assert.equal(before[1].expected - after[1].expected, 1000);
assert.deepEqual(after[0], before[0]);
assert.equal(JSON.stringify(state), snapshot);
console.log("PASS: 17 widgets, layouts independentes e recuperação, leituras financeiras sem duplicidade ou gravação");
