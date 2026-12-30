import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Empty } from "@/components/ui/empty";
import { useDisplayMoney, usePrivacy } from "@/finance/privacy";
import { monthLabel, shortMonthLabel } from "@/lib/date-labels";
import type { State } from "../model";
import { projectionLengths, spendingProjection, type ProjectionCategory, type ProjectionItem, type ProjectionLength,
  type SpendingProjection as Projection } from "./spending-projection";

const lengthLabels: Record<ProjectionLength, string> = { 6: "6 meses", 12: "1 ano", 60: "5 anos" };
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** What the category amount is made of: "R$ 250,00 por mês, fixo". */
function summary(category: ProjectionCategory, money: (cents: number) => string) {
  const has = (kind: ProjectionItem["kind"]) => category.items.some((item) => item.kind === kind);
  const kinds = [has("monthly") && "fixo", has("variable") && "média", has("annual") && "cobrança anual",
    has("installment") && "parcelas que faltam"].filter(Boolean).join(" + ");
  return capitalize(category.perMonth ? `${money(category.perMonth)} por mês, ${kinds}` : kinds);
}

function explain(item: ProjectionItem, category: ProjectionCategory, projection: Projection, money: (cents: number) => string) {
  const length = projection.periods.length;
  if (item.kind === "variable") {
    const months = projection.historyPeriods.map((period, index) =>
      `${monthLabel(period)} ${money(category.history[index])}`).join(", ");
    const above = item.total > item.unit! * length ? " Meses com mais do que isso já lançado usam o valor lançado." : "";
    return `Estimativa: média de ${money(item.unit!)} por mês. ${capitalize(months)}.${above}`;
  }
  const charges = item.kind === "installment" ? plural(item.count, "parcela", "parcelas")
    : item.kind === "annual" ? plural(item.count, "cobrança anual", "cobranças anuais")
      : plural(item.count, "mês", "meses");
  const amount = item.unit === undefined ? `${charges}, com valores diferentes` : `${charges} de ${money(item.unit)}`;
  const ends = item.kind === "installment" || (item.kind === "monthly" && item.lastPeriod !== projection.periods.at(-1));
  return `${amount}.${ends ? ` ${item.kind === "installment" ? "Última parcela" : "Última cobrança"} no período: ${monthLabel(item.lastPeriod!)}.` : ""}`;
}

function CategoryChart({ category, projection }: { category: ProjectionCategory; projection: Projection }) {
  const money = useDisplayMoney();
  const yearly = projection.periods.length > 12;
  const data = yearly
    ? Array.from({ length: projection.periods.length / 12 }, (_, year) => ({
      label: `${year + 1}º ano`, name: `${year + 1}º ano`,
      total: category.months.slice(year * 12, year * 12 + 12).reduce((sum, value) => sum + value, 0),
    }))
    : projection.periods.map((period, index) => ({
      label: shortMonthLabel(period).slice(0, 3), name: capitalize(monthLabel(period)), total: category.months[index],
    }));
  // Equal months say nothing in a chart.
  const highest = Math.max(...data.map((row) => row.total)), lowest = Math.min(...data.map((row) => row.total));
  if (highest - lowest <= highest * 0.05) return null;
  const title = yearly ? "Ano a ano" : "Mês a mês";
  return <>
    <h3>{title}</h3>
    <ChartContainer role="region" aria-label={`${title}: ${category.name}`} className="projection-chart"
      config={{ total: { label: "Gastos", color: "var(--primary)" } }}>
      <BarChart data={data} accessibilityLayer margin={{ top: 8, left: 0, right: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="name" tickLine={false} axisLine={false} interval={0} tickMargin={8}
          tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
          tickFormatter={(name) => data.find((row) => row.name === name)?.label ?? name} />
        <ChartTooltip cursor={{ fill: "var(--muted)" }}
          content={<ChartTooltipContent formatter={(value) => money(Number(value))} />} />
        <Bar dataKey="total" fill="var(--color-total)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
    <table className="sr-only">
      <caption>{title}: {category.name}, em reais</caption>
      <thead><tr><th scope="col">Período</th><th scope="col">Gastos</th></tr></thead>
      <tbody>{data.map((row) => <tr key={row.name}><th scope="row">{row.name}</th><td>{money(row.total)}</td></tr>)}</tbody>
    </table>
  </>;
}

/** Read only: what today's spending adds up to. On a wide screen the list and the category stay side by side. */
export function SpendingProjection({ state }: { state: State }) {
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  const slideLength = useSlidingSelection("ring"), slideRow = useSlidingSelection("fill");
  const [length, setLength] = useState<ProjectionLength>(12);
  const [selected, setSelected] = useState<string>();
  const [open, setOpen] = useState(false);
  const [showUnused, setShowUnused] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const today = new Date().toLocaleDateString("sv-SE");
  const projection = useMemo(() => spendingProjection(state, today, length), [state, today, length]);
  const { categories, periods, unused } = projection;
  const current = categories.find((category) => category.id === selected) ?? categories[0];

  // On a small screen the category takes the place of the list.
  useEffect(() => {
    if (!open || !backButton.current?.offsetParent) return;
    heading.current?.focus({ preventScroll: true });
    document.getElementById("planning-tab-projection")?.scrollIntoView({ block: "nearest" });
  }, [open, selected]);

  if (!current)
    return <Empty className="planning-empty" role="status" heading="strong" title="Nenhum gasto para projetar"
      description="Cadastre despesas, compras no cartão ou assinaturas em Lançamentos e a projeção aparece aqui." />;

  function back() {
    setOpen(false);
    requestAnimationFrame(() => document.getElementById(`projection-${current.id}`)?.focus());
  }
  const range = (cents: number) => `Cerca de ${money(Math.round(cents / length))} por mês, até ${monthLabel(periods[length - 1])}`;
  return (
    <div className={"projection" + (open ? " projection-open" : "")}
      onKeyDown={(event) => { if (event.key === "Escape" && open && backButton.current?.offsetParent) back(); }}>
      <div ref={slideLength} className="projection-lengths" role="group" aria-label="Período da projeção">
        {projectionLengths.map((value) => (
          <Button key={value} type="button" aria-pressed={value === length} variant={value === length ? "default" : "outline"}
            onClick={() => setLength(value)}>{lengthLabels[value]}</Button>
        ))}
      </div>
      <section className="planning-panel projection-list" aria-label="Todas as categorias">
        <div>
          <strong className="projection-total" data-testid="projection-total">{money(projection.total)}</strong>
          <p className="muted">{range(projection.total)}</p>
        </div>
        <dl className="projection-split">
          <div><dt>Fixos</dt><dd>{money(projection.fixed)}</dd></div>
          <div><dt>Variáveis (estimativa)</dt><dd>{money(projection.variable)}</dd></div>
          <div><dt>Parcelas que faltam</dt><dd>{money(projection.installments)}</dd></div>
        </dl>
        {projection.partialHistory && projection.variable > 0 && <p className="muted">
          Ainda não há um mês fechado. A média usa só {monthLabel(projection.historyPeriods[0])}, que não terminou.
        </p>}
        {!projection.partialHistory && projection.historyPeriods.length < 3 && <p className="muted">
          Pouco histórico: a média usa {plural(projection.historyPeriods.length, "mês", "meses")}, e o ideal são 3.
        </p>}
        <ul ref={slideRow} className="projection-rows">
          {categories.map((category) => (
            <li key={category.id}>
              <button type="button" id={`projection-${category.id}`} className="projection-row"
                aria-current={category.id === current.id ? "true" : undefined}
                onClick={() => { setSelected(category.id); setOpen(true); }}>
                <span className="projection-name">{category.name}</span>
                <span className="projection-value">{!hidden && <small>{Math.round((category.total / projection.total) * 100)}%</small>}{money(category.total)}</span>
                <span className="projection-detail">{summary(category, money)}</span>
                {!hidden && <span className="projection-track" aria-hidden="true">
                  <span style={{ width: `${(category.total / categories[0].total) * 100}%` }} />
                </span>}
                <ChevronRight aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {unused.length > 0 && <div>
          <button type="button" className="projection-unused" aria-expanded={showUnused} onClick={() => setShowUnused(!showUnused)}>
            {showUnused ? "Ocultar" : "Mostrar"} {plural(unused.length, "categoria sem gastos", "categorias sem gastos")}
          </button>
          {showUnused && <p className="muted">{unused.join(", ")}</p>}
        </div>}
        <p className="muted">Valores de hoje, sem inflação nem reajuste.</p>
      </section>
      <section className="planning-panel projection-category" aria-labelledby="projection-category-title">
        <div className="projection-category-heading">
          <button type="button" ref={backButton} className="projection-back" aria-label="Voltar para todas as categorias" onClick={back}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <h2 id="projection-category-title" ref={heading} tabIndex={-1}>{current.name}</h2>
        </div>
        <div>
          <strong className="projection-total">{money(current.total)}</strong>
          <p className="muted">{range(current.total)}</p>
        </div>
        {!hidden && <CategoryChart category={current} projection={projection} />}
        <h3>De onde vem esse valor</h3>
        <ul className="projection-items">
          {current.items.map((item) => (
            <li key={item.id}>
              <span className="projection-name">{item.title}</span>
              <span className="projection-value">{money(item.total)}</span>
              <span className="projection-detail">{explain(item, current, projection, money)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
