import assert from "node:assert/strict";
import { syntheticLedgerState } from "./fixtures/entry-ledger.mjs";
import { recordInvoicePayment } from "../src/finance/entry-system/commands.ts";
import { invoiceBalance } from "../src/finance/entry-system/finance.ts";
import { validate } from "../src/finance/model.ts";
const state=syntheticLedgerState();
const base=state.entryLedger;
const payment={id:"allocated",invoiceId:"invoice-a",accountId:"cash-a",date:"2026-11-20",amountCents:1000,method:"Pix",note:"sintético",allocations:[{operationId:"c",amountCents:1000}],advance:true};
const next=recordInvoicePayment(base,payment);
assert.equal(invoiceBalance(next,"invoice-a").paid,invoiceBalance(base,"invoice-a").paid+1000);
assert.deepEqual(recordInvoicePayment(next,payment),next);
assert.throws(()=>recordInvoicePayment(next,{...payment,id:"excess",amountCents:4001,allocations:[{operationId:"c",amountCents:4001}]}));
assert.throws(()=>recordInvoicePayment(base,{...payment,id:"invalid",allocations:[{operationId:"e",amountCents:1000}]}));
const reversal={id:"reversal",invoiceId:"invoice-a",accountId:"cash-a",date:"2026-11-21",amountCents:1000,method:"Pix",note:"",reversesId:payment.id};
const reversed=recordInvoicePayment(next,reversal);
assert.equal(invoiceBalance(reversed,"invoice-a").paid,invoiceBalance(base,"invoice-a").paid);
assert.throws(()=>recordInvoicePayment(reversed,{...reversal,id:"reversal-again"}));
state.entryLedger=reversed;validate(JSON.parse(JSON.stringify(state)));
console.log("PASS: associação explícita, limite, idempotência, estorno e backup");

const { syntheticCreditState } = await import("./fixtures/credit-ledger.mjs");
const { recordInstallmentPayments, reverseInvoicePayment } = await import("../src/finance/entry-system/commands.ts");
const { installmentPayment, pendingInstallments } = await import("../src/finance/installment-summary.ts");
const { overviewDetails } = await import("../src/finance/overview.ts");
const { financialEvents, filterEvents } = await import("../src/finance/calendar/events.ts");
const { prepareBackup } = await import("../src/finance/backup.ts");
const { exportZip, importZip } = await import("../src/finance/receipts/zip.ts");
const s=syntheticCreditState();
const old=JSON.stringify(s);
const buy=s.entryLedger.purchases[0];
const [december,january]=buy.installmentIds.slice(1).map(id=>s.entryLedger.operations.find(o=>o.id===id));
const batch={id:"batch",accountId:"cash-a",date:"2026-11-20",today:"2026-11-20",advance:true,
  rows:[{operationId:december.id,amountCents:1000},{operationId:january.id,amountCents:january.amountCents}]};
const ledger=recordInstallmentPayments(s.entryLedger,batch);
assert.equal(JSON.stringify(s),old);
assert.deepEqual(recordInstallmentPayments(ledger,batch),ledger);
assert.deepEqual(ledger.settlements,s.entryLedger.settlements);
assert.throws(() => recordInstallmentPayments(s.entryLedger, {
  ...batch, rows: [batch.rows[0], { ...batch.rows[1], amountCents: january.amountCents + 1 }],
}), /saldo/);
assert.equal(JSON.stringify(s), old);
assert.throws(() => recordInstallmentPayments(s.entryLedger, {
  ...batch, date: "2026-11-12",
}), /anterior à compra/);
const updated={...s,entryLedger:ledger};
assert.equal(installmentPayment(updated,december).paid,1000);
assert.equal(installmentPayment(updated,january).remaining,0);
const decInvoice=ledger.invoices.find(i=>i.installmentIds.includes(december.id));
const remaining=invoiceBalance(ledger,decInvoice.id).remaining;
const paid=recordInvoicePayment(ledger,{id:"remaining",invoiceId:decInvoice.id,amountCents:remaining,
  accountId:"cash-a",date:batch.date,method:"Pix",note:""});
assert.equal(installmentPayment({...s,entryLedger:paid},december).remaining,0);
const cash=overviewDetails(s,"2026-11").recordedCash;
assert.equal(overviewDetails(updated,"2026-11").recordedCash,cash-1000-january.amountCents);
const calendar=financialEvents(updated,batch.today,{start:batch.date,end:"2027-01-31"});
assert.ok(calendar.some(e=>e.status==="informational" && e.cardDate==="closing"));
const actual=filterEvents(calendar,batch.date,batch.date,"installment","paid");
assert.equal(actual.length,2);
assert.equal(actual.reduce((sum,e)=>sum+e.amountCents,0),1000+january.amountCents);
assert.ok(actual.every(e=>e.title.includes("Antecipação") && e.details.length===1));
const decPayment=ledger.invoicePayments.find(p=>p.id.startsWith("batch:") && p.invoiceId===decInvoice.id);
const reversedLedger=reverseInvoicePayment(ledger,decPayment,"undo",batch.date,"");
assert.equal(installmentPayment({...s,entryLedger:reversedLedger},december).paid,0);
assert.equal(overviewDetails({...s,entryLedger:reversedLedger},"2026-11").recordedCash,cash-january.amountCents);
assert.ok(!financialEvents({...s,entryLedger:reversedLedger},batch.today).some(e=>e.id==="invoice-payment:"+decPayment.id));
assert.throws(()=>recordInstallmentPayments(ledger,{...batch,id:"duplicate"}),/saldo/);
assert.throws(()=>recordInstallmentPayments(s.entryLedger,{...batch,date:"2027-01-01",today:"2027-01-01"}),/vencimento/);
assert.throws(()=>recordInstallmentPayments(s.entryLedger,{...batch,rows:[...batch.rows,{operationId:"missing",amountCents:100}]}));
const historical=recordInvoicePayment(s.entryLedger,{id:"historic",invoiceId:decInvoice.id,amountCents:400,
  accountId:"cash-a",date:batch.date,method:"Pix",note:""});
const historicalState={...s,entryLedger:historical};
assert.equal(installmentPayment(historicalState,december).known,false);
assert.equal(pendingInstallments(historicalState,new Set([december.id])).minimum,december.amountCents-400);
assert.deepEqual(await prepareBackup(JSON.stringify(updated)),JSON.parse(JSON.stringify(updated)));
assert.deepEqual(await prepareBackup(old),JSON.parse(old));
for (const snapshot of [s, updated, { ...s, entryLedger: reversedLedger }]) {
  const restored = await importZip(new Blob([await exportZip(snapshot)]));
  assert.deepEqual(restored.state, JSON.parse(JSON.stringify(snapshot)));
}
assert.deepEqual(updated.planning,s.planning);
assert.deepEqual(updated.entryLedger.agreements,s.entryLedger.agreements);
console.log("PASS: lote, parcial, quitação, antecipação, calendário, saldo, estorno e restauração");
