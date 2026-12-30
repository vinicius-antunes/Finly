import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";
import type { State } from "../model";
import { today } from "../entry-system/ui/money";
import { usePrivacy, useDisplayMoney } from "../privacy";
import { dateInMonth, monthOffset } from "../entry-system/credit/dates";
import { financialEvents, filterEvents, shiftDate, eventTypes, type FinancialEvent } from "./events";
import "./calendar.css";
const statuses = { expected: "Previsto", paid: "Pago", received: "Recebido", overdue: "Atrasado", informational: "Aviso",
  "contribution-planned": "A guardar", "contribution-partial": "Guardado em parte",
  "contribution-done": "Guardado", "contribution-pending": "Não guardado" };
const views = { month: "Mês", week: "Semana", list: "Lista" } as const;
const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(date + "T12:00:00Z").toLocaleDateString("pt-BR", { ...options, timeZone: "UTC" });
const longDate = (date: string) => {
  const text = format(date, { weekday: "long", day: "numeric", month: "long" }).replace("-feira", "");
  return text[0].toUpperCase() + text.slice(1);
};
const incoming = (event: FinancialEvent) => event.type === "income" || event.type === "reimbursement";
/** Cor do evento: atrasado, entrada, já resolvido, aviso ou previsto. */
const tone = (event: FinancialEvent) => event.status === "overdue" ? "late" : event.status === "informational" ? "note"
  : event.status === "paid" || event.status === "contribution-done" ? "done" : incoming(event) ? "in" : "due";
const legend = { late: "Atrasado", due: "Previsto", in: "Entrada", done: "Pago", note: "Aviso do cartão" } as const;

export function CalendarPage({ state, period, onPeriod, onSource }: {
  state: State; period: string; onPeriod: (month: string) => void; onSource: (event: FinancialEvent) => void;
}) {
  const now = today();
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const slide = useSlidingSelection("ring");
  const slideView = useSlidingSelection("fill");
  const [view, setView] = useState<keyof typeof views>("month");
  const [day, setDay] = useState(period === now.slice(0,7) ? now : period + "-01");
  const [type, setType] = useState("all"), [status, setStatus] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const selected = day.startsWith(period) ? day : period + "-01";
  const weekStart = shiftDate(selected, -(new Date(selected + "T12:00:00Z").getUTCDay() + 6) % 7);
  const start = view === "week" ? weekStart : period + "-01";
  const offset = (new Date(start + "T12:00:00Z").getUTCDay() + 6) % 7;
  const end = view === "week" ? shiftDate(start,6) : dateInMonth(period,31);
  const events = useMemo(() => financialEvents(state, now, { start, end }), [state, now, start, end]);
  const visible = filterEvents(events,start,end,type,status);
  const active = Number(type !== "all") + Number(status !== "all");
  const byDay = new Map<string, FinancialEvent[]>();
  for (const event of visible) byDay.set(event.date, [...byDay.get(event.date) ?? [], event]);
  // O que pede atenção vem primeiro no dia.
  const priority = ["late", "due", "in", "done", "note"];
  for (const rows of byDay.values()) rows.sort((a, b) => priority.indexOf(tone(a)) - priority.indexOf(tone(b)));
  const dates: string[] = [];
  for (let date=start;date<=end;date=shiftDate(date,1)) dates.push(date);
  // Só obrigações e entradas em dinheiro: metas, Porquinho e avisos de cartão não entram na soma.
  const cash = events.filter(event => event.date >= start && event.date <= end && !["planning", "porquinho", "card"].includes(event.type));
  const sum = (test: (event: FinancialEvent) => boolean) => cash.reduce((total, event) => total + (test(event) ? Number("amountCents" in event ? event.amountCents : 0) : 0), 0);
  const open = (event: FinancialEvent) => event.status === "expected" || event.status === "overdue";
  const late = sum(event => event.status === "overdue" && !incoming(event));
  const range = view === "week" ? "na semana" : "no mês";
  function navigate(delta: number) {
    try {
      const date = view === "week" ? shiftDate(selected,delta*7) : monthOffset(period,delta) + "-01";
      onPeriod(date.slice(0,7)); setDay(date);
    } catch { /* supported years are bounded by the existing month selector */ }
  }
  const title = (event: FinancialEvent) => event.type === "porquinho" && hidden ? "Porquinho" : event.title;
  function renderEvent(event: FinancialEvent) {
    const informational = event.status === "informational";
    return <li key={event.id} className="calendar-event" data-tone={tone(event)}>
      <button type="button" onClick={() => onSource(event)}>
        <i aria-hidden="true" />
        <span><strong>{informational ? event.dateKind : title(event)}</strong>
          <small>{informational ? event.title : <>{eventTypes[event.type]} · <span className="calendar-status">{statuses[event.status]}</span></>}</small></span>
        {!informational && <strong className="calendar-value">{event.amountCents === null ? "Sem referência salarial" : <>{incoming(event) && "+ "}{money(event.amountCents)}</>}</strong>}
        <ChevronRight aria-hidden="true" />
      </button>
      {"details" in event && event.details?.length ? <details><summary>{event.details.length === 1 ? "1 item na fatura" : event.details.length + " itens na fatura"}</summary><ul>
        {event.details.map((detail,i) => <li key={i}><span>{detail.title}</span><span>{money(detail.amountCents)}</span></li>)}
      </ul></details> : null}
    </li>;
  }
  const chosen = byDay.get(selected) ?? [];
  const next = visible.find(event => event.date > selected);
  return <section className="calendar-page" aria-label="Calendário financeiro">
    <div className="calendar-controls">
      <div className="calendar-nav">
        <Button variant="outline" size="icon" aria-label="Período anterior" onClick={() => navigate(-1)}><ChevronLeft aria-hidden="true" /></Button>
        <Button variant="outline" onClick={() => { onPeriod(now.slice(0,7)); setDay(now); }}>Hoje</Button>
        <Button variant="outline" size="icon" aria-label="Próximo período" onClick={() => navigate(1)}><ChevronRight aria-hidden="true" /></Button>
      </div>
      <div ref={slideView} className="calendar-views" role="group" aria-label="Visualização">
        {Object.entries(views).map(([id, name]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id as keyof typeof views)}>{name}</button>)}
      </div>
      <Button variant="outline" className="calendar-filter" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(open => !open)}>
        <SlidersHorizontal aria-hidden="true" /> <span>Filtros</span>{active ? ` (${active})` : ""}</Button>
    </div>
    {filtersOpen && <div className="calendar-filters">
      <label>Tipo<select aria-label="Tipo" value={type} onChange={e=>setType(e.target.value)}><option value="all">Todos</option>
        {Object.entries(eventTypes).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      <label>Situação<select aria-label="Situação" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">Todas</option>
        {Object.entries(statuses).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      {active > 0 && <Button variant="ghost" onClick={() => { setType("all"); setStatus("all"); }}>Limpar</Button>}
    </div>}
    <dl className="calendar-summary">
      <div><dt>Falta pagar {range}</dt><dd>{money(sum(event => open(event) && !incoming(event)))}</dd>{late > 0 && <dd className="calendar-late">{money(late)} em atraso</dd>}</div>
      <div><dt>Falta receber {range}</dt><dd>{money(sum(event => open(event) && incoming(event)))}</dd></div>
      <div><dt>Já pago {range}</dt><dd>{money(sum(event => event.status === "paid"))}</dd></div>
    </dl>
    {view === "list" ? <section className="calendar-panel calendar-list" aria-label="Eventos do período">
      {[...byDay].map(([date, rows]) => <div key={date}><h2>{longDate(date)}{date === now && <span className="calendar-now">Hoje</span>}</h2>
        <ul className="calendar-events">{rows.map(renderEvent)}</ul></div>)}
      {!visible.length && <p className="muted">Nenhum evento {active ? "com estes filtros" : range}.</p>}
    </section> : <div className="calendar-cols">
      <section className="calendar-panel" aria-label="Dias">
        <div className="calendar-week" aria-hidden="true">{weekdays.map(name => <span key={name}>{name}</span>)}</div>
        <div ref={slide} className="calendar-days" role="group" aria-label="Selecionar dia" data-view={view}>
          {view === "month" && Array.from({length:offset},(_,i)=><span key={"blank"+i} className="calendar-spacer" aria-hidden="true" />)}
          {dates.map(date => {
            const rows = byDay.get(date) ?? [], limit = view === "week" ? 5 : rows.length > 2 ? 1 : 2;
            return <button key={date} type="button" aria-pressed={date===selected} aria-current={date===now ? "date" : undefined} onClick={()=>setDay(date)}
              aria-label={`${longDate(date)}, ${rows.length || "nenhum"} ${rows.length > 1 ? "eventos" : "evento"}`} data-empty={!rows.length || undefined}>
              <time dateTime={date}>{Number(date.slice(8))}</time>
              {rows.slice(0, limit).map(event => <span key={event.id} className="calendar-chip" data-tone={tone(event)}><i />{event.status === "informational" ? event.dateKind : title(event)}</span>)}
              {rows.length > limit && <small>+ {rows.length - limit}</small>}
              <span className="calendar-dots">{rows.slice(0, 3).map(event => <i key={event.id} data-tone={tone(event)} />)}</span>
            </button>;
          })}
        </div>
        <p className="calendar-legend">{(Object.keys(legend) as (keyof typeof legend)[]).filter(id => visible.some(event => tone(event) === id)).map(id => <span key={id} data-tone={id}><i aria-hidden="true" />{legend[id]}</span>)}
          <HelpTip label="Calendário">Compras no cartão aparecem dentro da fatura. Pagamentos ficam no dia em que foram feitos. Registros sem dia definido não aparecem aqui.</HelpTip></p>
      </section>
      <section className="calendar-panel calendar-day" aria-live="polite" aria-labelledby="calendar-day-heading">
        <h2 id="calendar-day-heading">{longDate(selected)}{selected === now && <span className="calendar-now">Hoje</span>}</h2>
        {chosen.length ? <ul className="calendar-events">{chosen.map(renderEvent)}</ul>
          : <p className="muted">Nada neste dia{active ? " com estes filtros" : ""}.</p>}
        {!chosen.length && next && <button type="button" className="calendar-next" onClick={() => setDay(next.date)}>
          <span><small>Próximo, em {format(next.date, { day: "2-digit", month: "2-digit" })}</small>{next.status === "informational" ? next.dateKind : title(next)}</span><ChevronRight aria-hidden="true" /></button>}
      </section>
    </div>}
  </section>;
}
