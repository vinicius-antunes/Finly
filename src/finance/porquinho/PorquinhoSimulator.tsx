import { lazy, Suspense, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { cdiQuoteToDailyPercent, projectMonthlyCdi } from "../indicators/yield";
import type { cdi } from "../indicators/cdi";
import { useDisplayMoney, usePrivacy } from "../privacy";
import { amount, dateLabel, Field, MoneyField, percent, PercentField, text } from "./fields";

const Chart = lazy(() => import("./PorquinhoCharts"));
type Quote = Awaited<ReturnType<typeof cdi.get>>;
type Projection = ReturnType<typeof projectMonthlyCdi>;
type Result = { primary: Projection; other: Projection; basis: string; first: number; second: number; data: Record<string, number>[] };

export default function PorquinhoSimulator({ quote, capital, contracted }: {
  quote?: Quote; capital?: number; contracted?: number | null;
}) {
  const [source, setSource] = useState(quote?.status !== "unavailable" && quote ? "official" : "hypothetical");
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const display = useDisplayMoney();
  const { hidden } = usePrivacy();
  const available = quote && quote.status !== "unavailable";
  function simulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(undefined);
    const form = new FormData(event.currentTarget);
    try {
      if (source === "official" && !available) throw Error("Selecione uma taxa hipotética enquanto o CDI estiver indisponível.");
      const official = available ? quote.snapshot.quotes.daily : undefined;
      const dailyPercent = source === "official" && official ? cdiQuoteToDailyPercent(official) : percent(form, "daily");
      const months = Number(text(form, "months"));
      if (!Number.isInteger(months) || months < 1 || months > 600) throw Error("Informe um prazo de 1 a 600 meses.");
      const config = {
        initialCents: amount(form, "capital"), contributionCents: amount(form, "deposit", 0),
        dailyPercent, timing: text(form, "timing") as "start" | "end",
      };
      const first = percent(form, "contract"), second = percent(form, "comparison");
      const run = (months: number, percentOfCdi: number) => projectMonthlyCdi({ ...config, months, percentOfCdi });
      const sample = Math.ceil(months / 24);
      const data = Array.from({ length: Math.floor((months - 1) / sample) + 1 }, (_, i) => i * sample)
        .concat(months).map(label => ({ label, primary: run(label, first).finalCents, other: run(label, second).finalCents }));
      setResult({ primary: run(months, first), other: run(months, second), data, first, second, basis:
        source === "official" && official ? `CDI do SGS de ${dateLabel(official.referenceDate)}${quote?.status === "stale" ? " · cotação desatualizada" : ""}`
          : "Taxa hipotética informada" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível calcular.");
    }
  }
  const metrics = result && [
    ["Capital inicial", result.primary.initialCents, result.other.initialCents],
    ["Contribuições", result.primary.contributionsCents, result.other.contributionsCents],
    ["Rendimento bruto estimado", result.primary.earningsCents, result.other.earningsCents],
    ["Saldo final estimado", result.primary.finalCents, result.other.finalCents],
  ] as const;
  return <section className="category-panel pig-panel" aria-label="Simulador e comparador">
    <h2>Simulador e comparador</h2>
    <p className="muted">Estimativa bruta com taxa constante e aproximadamente 21 dias úteis por mês.</p>
    <form className="pig-form" onSubmit={simulate}>
      <fieldset>
        <MoneyField label="Capital inicial" name="capital" initial={capital ?? 0} required />
        <MoneyField label="Aporte mensal" name="deposit" initial={0} />
        <Field label="Prazo em meses"><input type="number" name="months" defaultValue={12} min={1} max={600} required /></Field>
        <Field label="Momento dos aportes"><select name="timing"><option value="end">Fim do mês</option><option value="start">Início do mês</option></select></Field>
        <Field label="Fonte da taxa"><select value={source} onChange={event => setSource(event.target.value)}>
          <option value="official" disabled={!available}>CDI oficial do Banco Central</option>
          <option value="hypothetical">Taxa diária hipotética</option>
        </select></Field>
        {source === "hypothetical" && <PercentField label="Taxa diária hipotética (%)" name="daily" required />}
        <PercentField label="Percentual do CDI · Cenário A" name="contract" defaultValue={contracted ?? 100} required />
        <PercentField label="Percentual do CDI · Cenário B" name="comparison" defaultValue={(contracted ?? 100) + 10} required />
      </fieldset>
      {error && <p role="alert" className="warning-banner">{error}</p>}
      <div className="pig-actions"><Button type="submit">Calcular projeção</Button></div>
    </form>
    {result && metrics && <section className="pig-results" aria-label="Resultado da simulação">
      <h3>Resultado estimado</h3><p className="muted">{result.basis}</p>
      <div className="table-scroll"><table className="entries-table">
        <thead><tr><th scope="col">Indicador</th><th scope="col">Cenário A{!hidden && ` · ${result.first}% do CDI`}</th><th scope="col">Cenário B{!hidden && ` · ${result.second}% do CDI`}</th></tr></thead>
        <tbody>{metrics.map(([label, first, second]) => <tr key={label}>
          <th scope="row">{label}</th><td>{display(first)}</td><td>{display(second)}</td>
        </tr>)}</tbody>
      </table></div>
      {hidden ? <p className="muted">Gráfico oculto pelo modo privacidade.</p> :
        <Suspense fallback={<p role="status">Carregando gráfico…</p>}>
          <Chart label="Projeção estimada por mês" data={result.data} config={{
            primary: { label: "Cenário A", color: "var(--primary)" },
            other: { label: "Cenário B", color: "var(--muted-foreground)" },
          }} />
        </Suspense>}
    </section>}
  </section>;
}
