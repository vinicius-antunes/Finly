import { monthLabel } from "@/lib/date-labels";
import { useMemo, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { MagicCard } from "@/components/visual/MagicCard";
import { ProgressBar } from "@/components/tremor/ProgressBar";
import { confirmedYield, porquinhoBalance, porquinhoHistory, totalPorquinhos } from "../porquinho/model";
import { financialEvents } from "../calendar/events";
import { checkedSum } from "../entry-system/finance";
import { useDisplayMoney, usePrivacy } from "../privacy";
import { types as noticeTypes } from "../notifications/rules";
import {
  categoryReadings, comparisonReadings, dueReadings, goalsReading, historyReadings, limitReadings, subscriptionReadings,
} from "./readings";
import { widgets, type WidgetId } from "./layout";
import type { WidgetData } from "./types";

const shortDate = (date: string) => date.split("-").reverse().join("/");
type Row = { id: string; label: string; detail?: ReactNode; urgent?: boolean; action?: () => void };

function Rows({ rows, empty }: { rows: Row[]; empty: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return <ul className="widget-rows">{rows.slice(0, 4).map(row => (
    <li key={row.id} data-urgent={row.urgent}>
      {row.action ? <button type="button" onClick={row.action}>{row.label}</button> : <span>{row.label}</span>}
      {row.detail && <div className="widget-row-detail">{row.detail}</div>}
    </li>
  ))}</ul>;
}

function Panel({ id, children, action, actionLabel }: { id: WidgetId; children: ReactNode; action?: () => void; actionLabel?: string }) {
  return <MagicCard className="home-panel widget-extra">
    <h2>{widgets[id].title}</h2>
    <div className="widget-extra-body">{children}</div>
    {action && <Button variant="ghost" onClick={action}>{actionLabel}</Button>}
  </MagicCard>;
}

function Due({ data }: { data: WidgetData }) {
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const { state, notifications: { today }, navigate, openEvent } = data;
  const events = useMemo(() => dueReadings(state, today), [state, today]);
  return <Panel id="due" action={() => navigate("calendar")} actionLabel="Abrir calendário">
    <p className="muted">Em atraso ou nos próximos 30 dias a partir de hoje</p>
    <Rows empty="Nenhum vencimento com data registrada." rows={events.flatMap(event => (event.status === "informational" || event.type === "porquinho") ? [] : [{
      id: event.id, label: hidden ? "Compromisso financeiro" : event.title,
      urgent: event.status === "overdue" || event.date === today,
      detail: <>{event.status === "overdue" ? "Em atraso · " : event.date === today ? "Hoje · " : ""}
        {hidden ? money(event.amountCents) : shortDate(event.date) + " · " + money(event.amountCents)}</>,
      action: () => openEvent(event),
    }])} />
  </Panel>;
}

function Notices({ data }: { data: WidgetData }) {
  const { hidden } = usePrivacy();
  const { notifications: center, openNotifications } = data;
  const active = center.groups.flatMap(group => group.current ? [group.current] : []);
  return <Panel id="notices" action={openNotifications} actionLabel="Abrir notificações">
    <strong className="widget-value">{center.unread} não lidas</strong>
    <p className="muted">Avisos ativos hoje</p>
    <Rows empty={!center.local.onboarded ? "Configure as preferências na Central."
      : !center.local.preferences.enabled ? "Notificações desativadas." : "Nenhum aviso ativo."}
      rows={active.map(item => ({ id: item.id, label: hidden ? noticeTypes[item.type][0] : item.text ?? noticeTypes[item.type][0],
        urgent: item.urgent, detail: item.urgent ? "Urgente" : undefined }))} />
  </Panel>;
}

function Goals({ data }: { data: WidgetData }) {
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const { state, period, navigate } = data;
  const goals = useMemo(() => goalsReading(state, period), [state, period]);
  return <Panel id="goals" action={() => navigate("planning")} actionLabel="Abrir planejamentos">
    <strong className="widget-value">{money(goals.reserved)}</strong>
    <p className="muted">Guardado nos cofrinhos · {goals.active.length} metas ativas</p>
    <Rows empty="Nenhuma meta ativa." rows={goals.active.map(goal => ({
      id: goal.id, label: hidden ? "Meta ativa" : goal.title,
      detail: <>{money(goal.saved)} de {money(goal.target)}{goal.planned > 0 && (
        <span className="widget-secondary"> · Aporte previsto em {monthLabel(period)}: {money(goal.planned)}</span>
      )}{!hidden && <ProgressBar className="widget-goal-progress widget-secondary"
        aria-label={`Progresso de ${goal.title}`} value={Math.min(100, 100 * goal.saved / goal.target)} />}</>,
    }))} />
  </Panel>;
}

function Subscriptions({ data }: { data: WidgetData }) {
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const { state, period, notifications: { today }, openSubscriptions, openOperation } = data;
  const reading = useMemo(() => subscriptionReadings(state, period, today), [state, period, today]);
  return <Panel id="subscriptions" action={openSubscriptions} actionLabel="Abrir recorrências">
    <strong className="widget-value">{money(reading.total)}</strong>
    <p className="muted">Previsto em {monthLabel(period)} · {reading.count} ativas hoje</p>
    <Rows empty="Nenhuma próxima cobrança categorizada como assinatura." rows={reading.next.map(row => ({
      id: row.id + row.date, label: hidden ? "Assinatura" : row.title,
      action: row.operationId ? () => openOperation(row.operationId!) : undefined,
      detail: hidden ? money(row.amount) : shortDate(row.date) + " · " + money(row.amount),
    }))} />
  </Panel>;
}

function Limits({ data }: { data: WidgetData }) {
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const cards = useMemo(() => limitReadings(data.state), [data.state]);
  return <Panel id="limits">
    <p className="muted">Estimativas do Finly com base nas faturas registradas hoje.</p>
    <Rows empty="Nenhum cartão ativo." rows={cards.map(card => ({
      id: card.id, label: hidden ? "Ver cartão" : card.title, action: () => data.openCard(card.id),
      detail: card.limit ? <>
        {money(card.used)} de {money(card.limit)}{!hidden && ` · ${(100 * card.used / card.limit).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
        <span className="widget-secondary"> · Disponível: {money(Math.max(0, card.limit - card.used))}</span>
      </> : `${money(card.used)} comprometidos · sem limite registrado`,
    }))} />
  </Panel>;
}

const chartConfig = {
  recorded: { label: "Registrado", color: "var(--primary)" },
  expected: { label: "Previsto / em aberto", color: "var(--muted-foreground)" },
} satisfies ChartConfig;
const chartNotes = {
  categories: "Despesas e parcelas confirmadas no mês. Pagamentos de faturas ficam fora da distribuição.",
  comparison: "Receitas recebidas e despesas pagas, com o restante previsto ou em aberto. Sem transferências ou reembolsos.",
  history: "Variação de caixa por mês e projeção do período selecionado. Os registros disponíveis não representam patrimônio líquido ou saldo bancário.",
};
type ChartId = keyof typeof chartNotes;
function WidgetChart({ id, data }: { id: ChartId; data: WidgetData }) {
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  const { state, period, metrics } = data;
  const values = useMemo<{ label: string; recorded?: number; expected?: number }[]>(() => hidden ? [] : id === "categories" ? categoryReadings(state, period)
    : id === "comparison" ? comparisonReadings(state, period, metrics) : historyReadings(state, period),
  [hidden, id, state, period, metrics]);
  const items = id === "categories" && values.length > 5 ? [
    ...values.slice(0, 5),
    { label: "Demais categorias", recorded: checkedSum(values.slice(5).map(row => row.recorded ?? 0)) },
  ] : values;
  const tooltip = <ChartTooltip content={<ChartTooltipContent formatter={value => money(Number(value))} />} />;
  const axis = <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
    tickFormatter={label => id === "categories" && label.length > 10 ? label.slice(0, 9) + "…" : label} />;
  return <Panel id={id}>
    <p className="muted">{chartNotes[id]}</p>
    {hidden ? <p>Gráfico oculto pelo modo privacidade.</p> : !items.length ? <p>Sem dados para o período.</p> : <>
      <ChartContainer config={chartConfig} className="widget-chart" role="region" aria-label={widgets[id].title}>
        {id === "history" ? (
          <LineChart data={items} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border)" />{axis}{tooltip}
            <Line dataKey="recorded" stroke="var(--color-recorded)" strokeWidth={2} isAnimationActive={false} />
            <Line dataKey="expected" stroke="var(--color-expected)" isAnimationActive={false}
              dot={{ r: 5 }} strokeDasharray="4 4" />
          </LineChart>
        ) : (
          <BarChart data={items} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border)" />{axis}{tooltip}
            <Bar dataKey="recorded" fill="var(--color-recorded)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            {id === "comparison" && <Bar dataKey="expected" fill="var(--color-expected)" radius={[4, 4, 0, 0]} isAnimationActive={false} />}
          </BarChart>
        )}
      </ChartContainer>
      {id !== "categories" && <p className="widget-chart-legend">
        <span>Registrado</span><span>Previsto / em aberto</span>
      </p>}
      <table className="sr-only">
        <caption>{widgets[id].title} · {monthLabel(period)}</caption>
        <thead><tr><th scope="col">Referência</th><th scope="col">Registrado</th>
          {id !== "categories" && <th scope="col">Previsto / em aberto</th>}</tr></thead>
        <tbody>{items.map(row => <tr key={row.label}>
          <th scope="row">{row.label}</th><td>{row.recorded === undefined ? "Sem registro" : money(row.recorded)}</td>
          {id !== "categories" && <td>{row.expected !== undefined ? money(row.expected) : "—"}</td>}
        </tr>)}</tbody>
      </table>
    </>}
  </Panel>;
}

function Invoice({ data, children }: { data: WidgetData; children: ReactNode }) {
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const { state, period, notifications: { today } } = data;
  const invoices = useMemo(() => hidden ? [] : financialEvents(state, today).filter(event =>
    event.type === "invoice" && event.dateKind === "Vencimento" && event.period === period),
  [state, today, period, hidden]);
  return <div className="widget-invoice">
    {children}
    {!!invoices.length && <div className="widget-invoice-details">
      <Rows empty="" rows={invoices.map(event => ({
        id: event.id, label: event.title,
        detail: <>{shortDate(event.date)}{"details" in event && !!event.details?.length && (
          <span className="widget-invoice-purchases"> · {event.details.slice(0, 2).map(item =>
            `${item.title} (${money(item.amountCents)})`).join(" · ")}</span>
        )}</>,
      }))} />
    </div>}
  </div>;
}

function Piggy({ data }: { data: WidgetData }) {
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const { state, period, navigate } = data;
  const items = state.porquinhos?.items ?? [];
  const dataSet = useMemo(() => {
    if (hidden) return [];
    const changes = new Map<string, bigint>();
    let baseline = 0n;
    const add = (date: string, delta: bigint) => {
      if (date.slice(0, 7) < period) baseline += delta;
      if (date.startsWith(period + "-")) changes.set(date, (changes.get(date) ?? 0n) + delta);
    };
    for (const item of state.porquinhos?.items ?? []) {
      add(item.referenceDate, BigInt(item.openingCents));
      for (const row of porquinhoHistory(item)) add(row.movement.date, BigInt(row.effectCents));
    }
    return [...changes].sort(([a], [b]) => a.localeCompare(b)).map(([date, delta]) => {
      baseline += delta;
      return { date: shortDate(date).slice(0, 5), confirmed: Number(baseline) };
    });
  }, [hidden, state.porquinhos, period]);
  return <Panel id="porquinho" action={() => navigate("porquinho")} actionLabel="Abrir Porquinho">
    <strong className="widget-value" data-testid="pig-widget-total">{money(totalPorquinhos(state.porquinhos))}</strong>
    <p className="muted pig-widget-medium">Rendimentos confirmados em {monthLabel(period)} · {money(confirmedYield(items, period))}</p>
    <div className="pig-widget-large">
      <Rows empty="Nenhum porquinho cadastrado." rows={items.slice(0, 4).map((item, index) => ({
        id: item.id, label: hidden ? `Porquinho ${index + 1}` : item.name, detail: money(porquinhoBalance(item)),
      }))} />
      {!!dataSet.length && <ChartContainer className="widget-chart" role="region" aria-label="Evolução registrada do Porquinho"
        config={{ confirmed: { label: "Saldo confirmado", color: "var(--primary)" } }}>
        <LineChart data={dataSet} accessibilityLayer>
          <XAxis dataKey="date" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
          <ChartTooltip content={<ChartTooltipContent formatter={value => money(Number(value))} />} />
          <Line dataKey="confirmed" stroke="var(--color-confirmed)" isAnimationActive={false} />
        </LineChart>
      </ChartContainer>}
      <p className="muted">Projeções disponíveis no simulador.</p>
    </div>
  </Panel>;
}

export default function ExtraWidget({ id, data, coreInvoice }: { id: WidgetId; data: WidgetData; coreInvoice?: ReactNode }) {
  switch (id) {
    case "invoice": return <Invoice data={data}>{coreInvoice}</Invoice>;
    case "porquinho": return <Piggy data={data} />;
    case "due": return <Due data={data} />;
    case "notices": return <Notices data={data} />;
    case "goals": return <Goals data={data} />;
    case "subscriptions": return <Subscriptions data={data} />;
    case "limits": return <Limits data={data} />;
    case "categories":
    case "comparison":
    case "history": return <WidgetChart id={id} data={data} />;
    default: return null;
  }
}
