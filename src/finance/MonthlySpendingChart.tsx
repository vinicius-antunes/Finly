import { monthLabel } from "@/lib/date-labels";
import { useDisplayMoney, usePrivacy } from "@/finance/privacy";
import { MagicCard } from "@/components/visual/MagicCard";
import { Empty } from "@/components/ui/empty";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Text, XAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { type Entry } from "./model";
import { monthlySpending } from "./monthlySpending";
const config = {
  total: { label: "Gastos", color: "var(--primary)" },
} satisfies ChartConfig;
export function MonthlySpendingChart({
  entries,
  period,
}: {
  entries: Entry[];
  period: string;
}) {
  const displayMoney = useDisplayMoney();
  const data = useMemo(() => monthlySpending(entries, period), [entries, period]);
  const hidden = usePrivacy().hidden;
  const current = data.at(-1)?.total ?? 0, before = data.at(-2)?.total ?? 0;
  const change = before ? Math.round((current / before - 1) * 100) : 0;
  const empty = data.every((month) => !month.total);
  if (hidden || empty)
    return (
      <MagicCard className="home-panel monthly-spending">
        <h2>Gastos mensais</h2>
        {hidden ? (
          <Empty role="status" heading="strong" title="Gráfico oculto pelo modo privacidade."
            description="Revele os valores no ícone de olho para ver os gastos." />
        ) : (
          <Empty heading="strong" title="Nenhuma despesa nos últimos seis meses"
            description="Os gastos de cada mês aparecem aqui assim que houver despesas lançadas." />
        )}
      </MagicCard>
    );
  return (
    <MagicCard className="home-panel monthly-spending">
      <h2>Gastos mensais</h2>
      <div className="spending-now">
        <strong className="widget-month-total">{displayMoney(current)}</strong>
        <span className="muted">{!before ? "Sem gastos no mês anterior" : !change ? "Igual ao mês anterior"
          : `${Math.abs(change)}% ${change < 0 ? "menos" : "mais"} que ${data.at(-2)!.label}`}</span>
      </div>
      <ChartContainer
        role="region"
        config={config}
        className="monthly-bars"
        aria-label="Gastos dos últimos seis meses de referência"
      >
        <BarChart
          accessibilityLayer
          data={data}
          margin={{ top: 8, left: 8, right: 8, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="period"
            tickLine={false}
            axisLine={false}
            interval={0}
            tick={({ x, y, payload }) => {
              const month = data.find((item) => item.period === payload.value);
              const selected = month?.period === period;
              return (
                <Text
                  x={x}
                  y={y}
                  textAnchor="middle"
                  verticalAnchor="start"
                  fontSize={12}
                  fontWeight={selected ? 600 : 500}
                  style={{
                    fill: selected ? "var(--primary)" : "var(--muted-foreground)",
                  }}
                >
                  {month?.label ?? payload.value}
                </Text>
              );
            }}
            tickMargin={8}
          />
          <ChartTooltip
            cursor={{ fill: "var(--muted)" }}
            content={
              <ChartTooltipContent
                labelFormatter={(p) =>
                  new Intl.DateTimeFormat("pt-BR", {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(String(p) + "-01T12:00:00Z"))
                }
                formatter={(v) => displayMoney(Number(v))}
              />
            }
          />
          <Bar dataKey="total" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((month) => (
              <Cell
                key={month.period}
                fill={month.period === period ? "var(--color-total)" : "var(--monthly-history)"}
              />
            ))}
          </Bar>
        </BarChart>
      </ChartContainer>
      <table className="sr-only">
        <caption>Gastos por mês de referência, em reais</caption>
        <thead>
          <tr>
            <th scope="col">Mês de referência</th>
            <th scope="col">Gastos</th>
          </tr>
        </thead>
        <tbody>
          {data.map((x) => (
            <tr key={x.period}>
              <th scope="row" aria-current={x.period === period ? "true" : undefined}>
                {monthLabel(x.period)}
              </th>
              <td>{displayMoney(x.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </MagicCard>
  );
}
