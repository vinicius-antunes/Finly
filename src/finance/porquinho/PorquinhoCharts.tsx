import { CartesianGrid, Line, LineChart, XAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { useDisplayMoney, usePrivacy } from "../privacy";

export default function PorquinhoChart({ label, data, config }: {
  label: string;
  data: Record<string, string | number>[];
  config: ChartConfig;
}) {
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  if (hidden) return <p className="muted">Gráfico oculto pelo modo privacidade.</p>;
  if (!data.length) return <p className="muted">Sem dados no período para o gráfico.</p>;
  return <ChartContainer className="pig-chart" config={config} role="region" aria-label={label}>
    <LineChart data={data} accessibilityLayer margin={{ top: 10, left: 12, right: 12, bottom: 0 }}>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={20}
        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
      <ChartLegend content={<ChartLegendContent />} />
      <ChartTooltip content={<ChartTooltipContent formatter={value => money(Number(value))} />} />
      {Object.keys(config).map((key, index) => <Line key={key} dataKey={key}
        stroke={`var(--color-${key})`} strokeWidth={2} strokeDasharray={index ? "5 3" : undefined}
        isAnimationActive={false} dot={data.length === 1} />)}
    </LineChart>
  </ChartContainer>;
}
