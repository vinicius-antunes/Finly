import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { State } from "../model";
import { today } from "../entry-system/ui/money";
import { usePrivacy, useDisplayMoney } from "../privacy";
import { dateInMonth, monthOffset } from "../entry-system/credit/dates";
import { financialEvents, filterEvents, shiftDate, eventTypes, type FinancialEvent } from "./events";
import "./calendar.css";
const statuses = { expected: "Previsto", paid: "Pago", received: "Recebido", overdue: "Atrasado", informational: "Informativo",
  "contribution-planned": "Contribuição prevista", "contribution-partial": "Contribuição parcial",
  "contribution-done": "Contribuição realizada", "contribution-pending": "Contribuição pendente" };
const labelDate = (date: string) => new Date(date + "T12:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC" });
export function CalendarPage({ state, period, onPeriod, onSource }: {
  state: State; period: string; onPeriod: (month: string) => void; onSource: (event: FinancialEvent) => void;
}) {
  const now = today();
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const slide = useSlidingSelection("ring");
  const [view, setView] = useState("month");
  const [day, setDay] = useState(period === now.slice(0,7) ? now : period + "-01");
  const [type, setType] = useState("all"), [status, setStatus] = useState("all");
  // Celular: começa mostrando só os dias com eventos (o dia escolhido e hoje sempre aparecem).
  const [onlyBusy, setOnlyBusy] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 600px)").matches);
  const selected = day.startsWith(period) ? day : period + "-01";
  const weekStart = shiftDate(selected, -(new Date(selected + "T12:00:00Z").getUTCDay() + 6) % 7);
  const start = view === "week" ? weekStart : period + "-01";
  const offset = (new Date(start + "T12:00:00Z").getUTCDay() + 6) % 7;
  const end = view === "week" ? shiftDate(start,6) : dateInMonth(period,31);
  const events = useMemo(() => financialEvents(state, now, { start, end }), [state, now, start, end]);
  const visible = filterEvents(events,start,end,type,status);
  const dates: string[] = [];
  for (let date=start;date<=end;date=shiftDate(date,1)) dates.push(date);
  function navigate(delta: number) {
    try {
      const date = view === "week" ? shiftDate(selected,delta*7) : monthOffset(period,delta) + "-01";
      onPeriod(date.slice(0,7)); setDay(date);
    } catch { /* supported years are bounded by the existing month selector */ }
  }
  function renderEvent(event: FinancialEvent) {
    const informational = event.status === "informational";
    return <li key={event.id} className={"calendar-event calendar-" + event.status}>
      <div>
        <strong>{informational ? event.dateKind : event.type === "porquinho" && hidden ? "Porquinho" : event.title}</strong>
        <p>{informational ? event.title : eventTypes[event.type]} · {statuses[event.status]}</p>
        <small>{!informational && event.dateKind + " em "}{labelDate(event.date)}{event.period ? " · Mês de referência " + event.period : ""}</small>
      </div>
      {!informational && <strong>{event.amountCents === null ? "Referência salarial ausente" : money(event.amountCents)}</strong>}
      {"details" in event && event.details?.length ? <details><summary>Parcelas e assinaturas da fatura</summary><ul>
        {event.details.map((detail,i) => <li key={i}>{eventTypes[detail.type]} · {detail.title} · {money(detail.amountCents)}</li>)}
      </ul></details> : null}
      <Button variant="outline" onClick={() => onSource(event)}>{event.source.kind === "card" ? "Ver cartão" : event.source.kind === "porquinho" ? "Ver porquinho" : "Abrir origem"}</Button>
    </li>;
  }
  return <section className="calendar-page" aria-label="Calendário financeiro">
    <div className="finance-actions calendar-controls">
      <Button variant="outline" aria-label="Período anterior" onClick={() => navigate(-1)}>Anterior</Button>
      <Button variant="outline" onClick={() => { onPeriod(now.slice(0,7)); setDay(now); }}>Hoje</Button>
      <Button variant="outline" aria-label="Próximo período" onClick={() => navigate(1)}>Próximo</Button>
      <label>Visualização<select aria-label="Visualização" value={view} onChange={e=>setView(e.target.value)}>
        <option value="month">Mensal</option><option value="week">Semanal</option><option value="list">Lista</option>
      </select></label>
      <label>Tipo<select aria-label="Tipo" value={type} onChange={e=>setType(e.target.value)}><option value="all">Todos</option>
        {Object.entries(eventTypes).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      <label>Situação<select aria-label="Situação" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">Todas</option>
        {Object.entries(statuses).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      {view !== "list" && <label className="calendar-only-busy"><input type="checkbox" checked={onlyBusy} onChange={e=>setOnlyBusy(e.target.checked)} /> Só dias com eventos</label>}
    </div>
    {/* P5: explicação recolhida, abre ao tocar. */}
    <details className="calendar-help">
      <summary>Como o calendário funciona</summary>
      <p className="muted">Parcelas e assinaturas aparecem na fatura. Pagamentos usam a data efetiva. Datas dos cartões seguem a configuração atual. Registros sem dia definido ficam fora da agenda.</p>
    </details>
    {view !== "list" && <div ref={slide} className="calendar-days" aria-label="Selecionar dia" data-only-busy={onlyBusy || undefined}>
      {view === "month" && !onlyBusy && Array.from({length:offset},(_,i)=><span key={"blank"+i} className="calendar-spacer" aria-hidden="true" />)}
      {dates.filter(date => !onlyBusy || date === selected || date === now || visible.some(e=>e.date===date)).map(date => <button key={date} type="button" aria-pressed={date===selected} onClick={()=>setDay(date)}
        className={date===now ? "calendar-today" : ""}>
        <time dateTime={date}>{new Date(date + "T12:00:00Z").toLocaleDateString("pt-BR", {weekday:"short",day:"2-digit",month:"2-digit",timeZone:"UTC"})}</time>
        <span>{(n => n + (n === 1 ? " evento" : " eventos"))(visible.filter(e=>e.date===date).length)}</span>
        <small>{[...new Set(visible.filter(e=>e.date===date).map(e=>eventTypes[e.type]))].join(" · ")}</small>
      </button>)}
    </div>}
    <h2>{view==="list" ? "Eventos do período" : "Eventos de " + labelDate(selected)}</h2>
    <ul className="calendar-events">{visible.filter(e=>view==="list" || e.date===selected).map(renderEvent)}</ul>
    {!visible.some(e=>view==="list" || e.date===selected) && <p>Nenhum evento com estes filtros.</p>}
  </section>;
}
