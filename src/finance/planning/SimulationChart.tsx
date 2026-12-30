import { useDisplayMoney, usePrivacy } from "@/finance/privacy";
import { shortMonthLabel } from "@/lib/date-labels";
import { BarChart, Bar, XAxis, CartesianGrid } from "recharts";
import { useAppReducedMotion } from "@/theme/appearance";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
export function SimulationChart({
  data,
}: {
  data: { period: string; existing: number; hypothetical: number }[];
}) {
  const displayMoney = useDisplayMoney();
  const reduce = useAppReducedMotion();
  if (usePrivacy().hidden) return <p role="status">Gráfico oculto pelo modo privacidade.</p>;
  return (
    <ChartContainer
      className="planning-impact"
      config={{
        existing: { label: "Já comprometido", color: "var(--muted-foreground)" },
        hypothetical: { label: "Esta compra", color: "var(--primary)" },
      }}
    >
      <BarChart data={data.slice(0, 12)} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="period" tickLine={false} axisLine={false} tickFormatter={(p) => shortMonthLabel(p).slice(0, 3)} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
        <ChartTooltip
          content={<ChartTooltipContent formatter={(v) => displayMoney(Number(v))} />}
        />
        <Bar
          dataKey="existing"
          fill="var(--color-existing)"
          isAnimationActive={!reduce}
        />
        <Bar
          dataKey="hypothetical"
          fill="var(--color-hypothetical)"
          isAnimationActive={!reduce}
        />
      </BarChart>
    </ChartContainer>
  );
}
