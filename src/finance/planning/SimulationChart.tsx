import { useDisplayMoney, usePrivacy } from "@/finance/privacy";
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
        existing: { label: "Registrado", color: "var(--muted-foreground)" },
        hypothetical: { label: "Hipótese", color: "var(--primary)" },
      }}
    >
      <BarChart data={data.slice(0, 12)} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="period" />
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
