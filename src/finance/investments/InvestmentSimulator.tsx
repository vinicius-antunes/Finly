import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useDisplayMoney } from "../privacy";
import { amount, dateLabel, Field, MoneyField, percent, PercentField, text } from "../porquinho/fields";
import { today } from "../entry-system/ui/money";
import type { Rates } from "./returns";
import { simulate, type Row } from "./simulate";

const optional = (form: FormData, name: string) => text(form, name) ? percent(form, name) : undefined;
const net = (row: Row) => "netCents" in row ? row.netCents : -Infinity;

/** Compares products with the same rules as the estimate of registered investments. Nothing is saved. */
export default function InvestmentSimulator({ rates, stale }: { rates?: Rates; stale?: boolean }) {
  const [rows, setRows] = useState<Row[]>();
  const [error, setError] = useState("");
  const money = useDisplayMoney();
  function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setRows(undefined);
    const form = new FormData(event.currentTarget);
    try {
      if (!rates) throw Error("Aguarde a consulta dos índices.");
      const months = Number(text(form, "months"));
      if (!Number.isInteger(months) || months < 1 || months > 600) throw Error("Informe um prazo de 1 a 600 meses.");
      const result = simulate({
        initialCents: amount(form, "initial", 0), monthlyCents: amount(form, "monthly", 0), months, start: today(),
        cdbPercent: percent(form, "cdb"), lciPercent: percent(form, "lci"),
        prefixedPercent: optional(form, "prefixed"), ipcaSpread: optional(form, "ipca"),
      }, rates);
      setRows(result.sort((a, b) => net(b) - net(a)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível calcular.");
    }
  }
  const best = rows?.find(row => "netCents" in row);
  const dates = rates ? Object.entries(rates.referenceDates).filter(([, date]) => date) : [];
  return <section className="category-panel pig-panel" aria-label="Simular e comparar investimentos">
    <h2>Simular e comparar</h2>
    <p className="muted">Compare quanto cada opção rende, já sem os impostos. Nada é salvo.</p>
    <form className="pig-form" onSubmit={run}>
      <fieldset>
        <MoneyField label="Valor inicial" name="initial" initial={0} />
        <MoneyField label="Aporte mensal" name="monthly" initial={0} />
        <Field label="Prazo em meses"><input type="number" name="months" defaultValue={12} min={1} max={600} required /></Field>
        <PercentField label="CDB (% do CDI)" name="cdb" defaultValue={100} required />
        <PercentField label="LCI/LCA (% do CDI)" name="lci" defaultValue={90} required />
      </fieldset>
      <details className="pig-details"><summary>Incluir Tesouro Prefixado e IPCA+</summary><fieldset>
        <PercentField label="Tesouro Prefixado (% ao ano)" name="prefixed" />
        <PercentField label="Tesouro IPCA+ (% acima do IPCA)" name="ipca" />
      </fieldset></details>
      {error && <p role="alert" className="warning-banner">{error}</p>}
      <div className="pig-actions"><Button type="submit">Comparar</Button></div>
    </form>
    {rows && <section className="pig-results" aria-label="Resultado da comparação">
      <h3>Quanto você teria no fim</h3>
      <ol className="inv-ranking">{rows.map(row => <li key={row.label} data-testid="simulation-row" data-best={row === best || undefined}>
        <div><strong>{row.label}</strong>{row === best && <span className="inv-best">Melhor resultado</span>}</div>
        {"netCents" in row ? <>
          <strong>{money(row.netCents)}</strong>
          <span className="pig-track" aria-hidden="true"><i style={{ width: `${best && "netGainCents" in best && best.netGainCents > 0 ? Math.max(2, row.netGainCents / best.netGainCents * 100) : 0}%` }} /></span>
          <small>Ganho de {money(row.netGainCents)}{row.irCents + row.iofCents > 0 && ` · já sem ${money(row.irCents + row.iofCents)} de imposto`}{row.custodyCents > 0 && ` · custódia ${money(row.custodyCents)}`}</small>
        </> : <small>{row.unavailable}</small>}
      </li>)}</ol>
      <p className="muted">{dates.length ? `Índices de ${dateLabel(dates[0][1]!)}` : "Índices indisponíveis"}{stale && dates.length ? ", desatualizados" : ""}. Usa a mesma taxa durante todo o prazo, sem contar feriados.</p>
    </section>}
  </section>;
}
