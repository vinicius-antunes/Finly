import { lazy, Suspense, useState, type FormEvent } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cdiQuoteToDailyPercent, projectMonthlyCdi } from "../indicators/yield";
import type { cdi } from "../indicators/cdi";
import { useDisplayMoney, usePrivacy } from "../privacy";
import { amount, dateLabel, Field, MoneyField, percent, PercentField, text } from "./fields";

const Chart = lazy(() => import("./PorquinhoCharts"));
type Quote = Awaited<ReturnType<typeof cdi.get>>;
type Projection = ReturnType<typeof projectMonthlyCdi>;
type Result = { primary: Projection; other: Projection; basis: string; first: number; second: number; data: Record<string, number>[] };

export default function PorquinhoSimulator({ quote, capital, contracted, name, loading, refresh }: {
  name: string; loading: boolean; refresh: () => void; quote?: Quote; capital?: number; contracted?: number | null;
}) {
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const display = useDisplayMoney();
  const { hidden } = usePrivacy();
  const available = quote && quote.status !== "unavailable";
  const [picked, setSource] = useState<string>();
  const source = picked ?? (available || loading ? "official" : "hypothetical");
  function simulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(undefined);
    const form = new FormData(event.currentTarget);
    try {
      if (source === "official" && !available) throw Error("Escolha uma taxa diária em Mais opções enquanto o CDI estiver indisponível.");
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
        .concat(months).map(label => ({ label, primary: run(label, first).earningsCents, other: run(label, second).earningsCents }));
      setResult({ primary: run(months, first), other: run(months, second), data, first, second, basis:
        source === "official" && official ? `CDI do Banco Central de ${dateLabel(official.referenceDate)}${quote?.status === "stale" ? " · cotação desatualizada" : ""}`
          : "Taxa diária informada por você" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível calcular.");
    }
  }
  return <section className="category-panel pig-panel" aria-label="Simulador e comparador">
    <h2>Simular e comparar</h2>
    <p className="muted">Veja quanto o dinheiro rende e compare com outra taxa. Valores antes do imposto. Nada é salvo.</p>
    <form className="pig-form" onSubmit={simulate}>
      <fieldset>
        <MoneyField label="Capital inicial" name="capital" initial={capital ?? 0} required />
        <MoneyField label="Aporte mensal" name="deposit" initial={0} />
        <Field label="Prazo em meses"><input type="number" name="months" defaultValue={12} min={1} max={600} required /></Field>
        <PercentField label="Taxa deste porquinho (% do CDI)" name="contract" defaultValue={contracted ?? 100} required />
        <PercentField label="Comparar com (% do CDI)" name="comparison" defaultValue={(contracted ?? 100) + 10} required />
        {source === "hypothetical" && <PercentField label="Taxa diária (%)" name="daily" required />}
      </fieldset>
      <details className="pig-details"><summary>Mais opções</summary><fieldset>
        <Field label="Momento dos aportes"><select name="timing"><option value="end">Fim do mês</option><option value="start">Início do mês</option></select></Field>
        <Field label="Fonte da taxa"><select value={source} onChange={event => setSource(event.target.value)}>
          <option value="official" disabled={!available}>CDI oficial do Banco Central</option>
          <option value="hypothetical">Taxa diária que eu escolher</option>
        </select></Field>
      </fieldset></details>
      {error && <p role="alert" className="warning-banner">{error}</p>}
      <div className="pig-actions"><Button type="submit">Comparar</Button></div>
    </form>
    {result && <section className="pig-results" aria-label="Resultado da simulação">
      <h3>Quanto você teria no fim</h3>
      <div className="sim-pair">
        {([[name, result.first, result.primary], ["Comparação", result.second, result.other]] as const).map(([label, rate, row], index) =>
          <div key={index}><p className="muted">{hidden ? label : `${label} · ${rate}% do CDI`}</p><strong className="pig-big">{display(row.finalCents)}</strong>
            <p className="pig-yield">Rende {display(row.earningsCents)}</p></div>)}
      </div>
      <p>{result.other.finalCents === result.primary.finalCents ? "As duas rendem o mesmo." : <>Diferença de <strong>{display(Math.abs(result.other.finalCents - result.primary.finalCents))}</strong> no período.</>}</p>
      {hidden ? <p className="muted">Gráfico oculto pelo modo privacidade.</p> :
        <Suspense fallback={<p role="status">Carregando gráfico…</p>}>
          <Chart label="Rendimento acumulado por mês" data={result.data} config={{
            primary: { label: name, color: "var(--primary)" },
            other: { label: "Comparação", color: "var(--muted-foreground)" },
          }} />
        </Suspense>}
      <p className="muted">{result.basis}. Taxa constante, com cerca de 21 dias úteis por mês.</p>
    </section>}
    <button type="button" className="inv-index" disabled={loading} onClick={refresh}>
      {loading ? "Consultando o Banco Central…" : available ? `CDI de ${quote.snapshot.quotes.annualized.percent.replace(".", ",")}% ao ano, em ${dateLabel(quote.snapshot.quotes.annualized.referenceDate)}${quote.status === "stale" ? " (desatualizado)" : ""}` : "CDI indisponível no momento"}
      <span className="sr-only">Atualizar CDI</span> <RefreshCw aria-hidden="true" /></button>
  </section>;
}
