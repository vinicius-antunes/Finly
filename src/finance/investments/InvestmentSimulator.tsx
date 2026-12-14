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
    <p className="muted">Usa o índice mais recente durante todo o prazo, com IR, IOF e custódia. Feriados não entram na conta. Nada é salvo.</p>
    <form className="pig-form" onSubmit={run}>
      <fieldset>
        <MoneyField label="Valor inicial" name="initial" initial={0} />
        <MoneyField label="Aporte mensal" name="monthly" initial={0} />
        <Field label="Prazo em meses"><input type="number" name="months" defaultValue={12} min={1} max={600} required /></Field>
        <PercentField label="CDB (% do CDI)" name="cdb" defaultValue={100} required />
        <PercentField label="LCI/LCA (% do CDI)" name="lci" defaultValue={90} required />
        <PercentField label="Tesouro Prefixado (% a.a., opcional)" name="prefixed" />
        <PercentField label="Tesouro IPCA+ (taxa acima do IPCA, opcional)" name="ipca" />
      </fieldset>
      {error && <p role="alert" className="warning-banner">{error}</p>}
      <div className="pig-actions"><Button type="submit">Comparar</Button></div>
    </form>
    {rows && <section className="pig-results" aria-label="Resultado da comparação">
      <h3>Resultado estimado</h3>
      <p className="muted">{dates.length ? `Índices de ${dates.map(([key, date]) => `${key.toUpperCase()} ${dateLabel(date!)}`).join(", ")}` : "Índices indisponíveis"}
        {stale && dates.length ? " · desatualizados" : ""}</p>
      <div className="table-scroll" role="region" aria-label="Comparação entre investimentos" tabIndex={0}><table className="entries-table">
        <thead><tr><th scope="col">Investimento</th><th scope="col">Aplicado</th><th scope="col">Bruto</th><th scope="col">IR e IOF</th>
          <th scope="col">Custódia</th><th scope="col">Líquido</th><th scope="col">Ganho líquido</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.label} data-testid="simulation-row">
          <th scope="row">{row.label}{row === best && <small className="muted"> · melhor resultado</small>}</th>
          {"netCents" in row ? <>
            <td>{money(row.investedCents)}</td><td>{money(row.grossCents)}</td><td>{money(row.irCents + row.iofCents)}</td>
            <td>{money(row.custodyCents)}</td><td><strong>{money(row.netCents)}</strong></td><td>{money(row.netGainCents)}</td>
          </> : <td colSpan={6} className="muted">{row.unavailable}</td>}
        </tr>)}</tbody>
      </table></div>
    </section>}
  </section>;
}
