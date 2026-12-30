import assert from "node:assert/strict";
import { empty, validate } from "../src/finance/model.ts";
import { emptyLedgerDraft } from "../src/finance/entry-system/contracts.ts";
import { financialEvents, filterEvents, shiftDate } from "../src/finance/calendar/events.ts";
const s=empty(); s.entryLedger=emptyLedgerDraft();
const l=s.entryLedger;
l.accounts.push({id:"cash",name:"Sintética",type:"cash",archived:false});
l.operations.push({id:"expense",type:"expense",description:"Despesa sintética",amountCents:12000,period:"2026-11",dueDate:"2026-11-10",accountId:"cash",cancelled:false},
{id:"undated",type:"income",description:"Sem data",amountCents:1000,period:"2026-11",cancelled:false});
l.settlements.push({id:"paid",operationId:"expense",amountCents:2000,date:"2026-11-09",accountId:"cash",method:"Pix",note:""});
validate(s);
const raw=JSON.stringify(s);
let events=financialEvents(s,"2026-11-11");
assert.equal(events.length,2);
assert.equal(events.find(e=>e.status==="overdue").amountCents,10000);
assert.equal(events.find(e=>e.status==="paid").date,"2026-11-09");
assert.equal(filterEvents(events,"2026-11-01","2026-11-30","expense","paid").length,1);
assert.equal(filterEvents(events,"2026-12-01","2026-12-31","all","all").length,0);
assert.equal(JSON.stringify(s),raw);
l.settlements.push({...l.settlements[0],id:"undo",reversesId:"paid",date:"2026-11-11"});
events=financialEvents(s,"2026-11-11");
assert.equal(events.length,1);
assert.equal(events[0].amountCents,12000);
l.operations[0].cancelled=true;
assert.equal(financialEvents(s,"2026-11-11").length,0);
assert.equal(shiftDate("2028-02-28",1),"2028-02-29");
assert.equal(shiftDate("2026-12-31",1),"2027-01-01");
// Receita recorrente (salário) é receita; as demais recorrências ficam em Recorrência.
const repeated=financialEvents({...s,entryLedger:{...l,settlements:[],operations:[
  {id:"salary",type:"income",description:"Salário",amountCents:5000,period:"2026-11",expectedDate:"2026-11-20",recurrenceId:"r1",cancelled:false},
  {id:"rent",type:"expense",description:"Aluguel",amountCents:3000,period:"2026-11",expectedDate:"2026-11-20",recurrenceId:"r2",cancelled:false}]}},"2026-11-11");
assert.deepEqual(repeated.map(e=>[e.title,e.type]),[["Aluguel","subscription"],["Salário","income"]]);
console.log("PASS: calendário, datas explícitas, parciais, estorno, filtros, imutabilidade e calendário civil");
const cardState=empty(); cardState.entryLedger=emptyLedgerDraft();
const c=cardState.entryLedger;
c.accounts.push({id:"card-account",name:"Cartão",type:"credit_card",archived:false});
c.cards.push({id:"card",accountId:"card-account",name:"Sintético",dueDay:31});
c.operations.push({id:"part",type:"card",description:"Parcela sintética",amountCents:1234,
  period:"2028-02",cardId:"card",accountId:"card-account",confirmed:true,cancelled:false});
c.invoices.push({id:"invoice",cardId:"card",period:"2028-02",installmentIds:["part"]});
validate(cardState);
const cardEvents=financialEvents(cardState,"2028-03-01");
assert.equal(cardEvents.length,1);
assert.equal(cardEvents[0].date,"2028-02-29");
assert.equal(cardEvents[0].details[0].amountCents,1234);
assert.equal(filterEvents(cardEvents,"2028-02-01","2028-02-29","installment","all").length,1);
assert.equal(new Set(cardEvents.map(e=>e.id)).size,cardEvents.length);

const february = { start: "2028-02-01", end: "2028-03-03" };
const archived = { ...c.cards[0], id: "archived", archived: true, closingDay: 8, onClosingDay: "next" };
c.cards.push(
  archived,
  { ...c.cards[0], id: "next", name: "Cartão próxima", closingDay: 31, dueDay: 10, onClosingDay: "next" },
  { ...c.cards[0], id: "current", name: "Cartão atual", closingDay: 31, dueDay: 10, onClosingDay: "current" },
  { ...c.cards[0], id: "undecided", name: "Sem regra", closingDay: 31 },
  { id: "closing-only", accountId: "card-account", name: "Só fechamento", closingDay: 30 },
  { id: "no-dates", accountId: "card-account", name: "Sem datas" },
  { ...c.cards[0], id: "clamped", name: "Dia ajustado", closingDay: 30, onClosingDay: "current" },
);
validate(cardState);
const beforeCalendar = JSON.stringify(cardState);
const schedule = financialEvents(cardState, "2028-02-01", february);
const info = schedule.filter(e => e.status === "informational");
const cardDates = (rows, id, label) => rows.filter(e => e.source.id === id && e.dateKind.startsWith(label)).map(e => e.date);
assert.deepEqual(cardDates(info, "next", "Melhor"), ["2028-02-29"]);
assert.deepEqual(cardDates(info, "current", "Melhor"), ["2028-02-01", "2028-03-01"]);
assert.deepEqual(cardDates(info, "next", "Vencimento"), ["2028-02-10"]);
assert.deepEqual(cardDates(info, "next", "Fechamento"), ["2028-02-29"]);
assert.deepEqual(cardDates(info, "undecided", "Melhor"), []);
assert.deepEqual(cardDates(info, "closing-only", "Fechamento"), ["2028-02-29"]);
assert.deepEqual(cardDates(info, "closing-only", "Vencimento"), []);
assert.deepEqual(cardDates(info, "clamped", "Melhor"), []);
assert.ok(info.every(e => !["archived", "no-dates"].includes(e.source.id) && !Object.hasOwn(e, "amountCents")));
assert.ok(info.some(e => e.source.id === "next" && e.title === "Cartão próxima"));
assert.equal(schedule.filter(e => e.date === "2028-02-29" && (e.source.id === "invoice" || e.source.id === "card")).length, 1);
assert.deepEqual(filterEvents(schedule, february.start, february.end, "card", "informational"), info);
assert.equal(filterEvents(schedule, february.start, february.end, "card", "overdue").length, 0);
assert.equal(filterEvents(schedule, february.start, february.end, "invoice", "expected").length, 1);
assert.equal(new Set(schedule.map(e => e.id)).size, schedule.length);
assert.equal(JSON.stringify(cardState), beforeCalendar);

const yearEnd = { start: "2028-12-31", end: "2029-01-02" };
const newYear = financialEvents(cardState, "2028-12-31", yearEnd);
assert.deepEqual(cardDates(newYear, "next", "Melhor"), ["2028-12-31"]);
assert.deepEqual(cardDates(newYear, "current", "Melhor"), ["2029-01-01"]);
const ordinary = financialEvents(cardState, "2029-02-01", { start: "2029-02-01", end: "2029-03-01" });
assert.deepEqual(cardDates(ordinary, "next", "Fechamento"), ["2029-02-28"]);
assert.deepEqual(cardDates(ordinary, "next", "Melhor"), ["2029-02-28"]);
assert.ok(financialEvents(cardState, "2028-03-01", february)
  .every(e => e.status !== "informational" || e.date >= "2028-03-01"));

c.accounts.push({ id: "cash", name: "Conta sintética", type: "cash", archived: false });
c.invoicePayments.push({ id: "settled", invoiceId: "invoice", accountId: "cash",
  date: "2028-02-20", amountCents: 1234, method: "Pix", note: "" });
validate(cardState);
const noBalance = financialEvents(cardState, "2028-02-01", february);
assert.deepEqual(cardDates(noBalance, "card", "Vencimento"), ["2028-02-29"]);
assert.equal(noBalance.filter(e => e.source.id === "invoice" && e.dateKind === "Vencimento").length, 0);
assert.equal(noBalance.filter(e => e.source.id === "invoice" && e.dateKind === "Pagamento").length, 1);
console.log("PASS: múltiplos cartões, fechamento, estimativa, ano bissexto, viradas, faturas, arquivados e configuração incompleta");
