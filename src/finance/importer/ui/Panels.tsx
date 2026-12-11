import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { State } from "../../model";
import { MASKED_MONEY, useDisplayMoney, usePrivacy } from "../../privacy";
import type { ImportFailure } from "../contracts";
import type { ImportPreview } from "../integration/contracts";
import type { Interpretation } from "../interpretation/contracts";
import { exactMoney, fileFailures, fileName, formatBytes, location, sheetName } from "./presentation";

export function InterpretationPanel({ result, tabs }: { result: Interpretation; tabs: number }) {
  const { hidden } = usePrivacy();
  const failed = result.files.filter(item => item.status !== "read").length;
  return <section className="finance-stack importer-summary" aria-label="Resumo do reconhecimento">
    <p><strong>{result.counts.candidates} candidatos reconhecidos</strong> · {result.counts.needsReview} para revisar · {result.counts.ignored} ignorados</p>
    <details open={failed > 0 || undefined}>
      <summary>{result.files.length} arquivo(s) · {tabs} aba(s){failed > 0 && " · " + failed + " com falha"}</summary>
      <ul>{result.files.map(item => <li key={item.file.index}>
        <strong>{fileName(item.file, hidden)}</strong> · {item.status === "read" ? "Lido" : item.code && item.code in fileFailures ?
          fileFailures[item.code as ImportFailure] : "Leitura cancelada"}
        {item.diagnostics?.length ? " · " + item.diagnostics.length + " aviso(s) de leitura" : ""}
        {item.omittedDiagnostics ? " · " + item.omittedDiagnostics + " aviso(s) adicionais" : ""}
      </li>)}</ul>
    </details>
    {!!result.years.length && <details><summary>Períodos reconhecidos · {result.years.length} ano(s)</summary>
      <ul>{result.years.map(year => <li key={year.year}><strong>{year.year}</strong> · {year.count} candidato(s) · {
        year.periods.map(period => period.split("-").reverse().join("/")).join(", ")
      }</li>)}</ul>
      {!!result.counts.withoutPeriod && <p>{result.counts.withoutPeriod} candidato(s) sem mês identificado.</p>}
    </details>}
  </section>;
}

export function IssuesPanel({ result, preview, busy, onLocate }: {
  result: Interpretation; preview?: ImportPreview; busy: boolean; onLocate: (id: string) => void;
}) {
  const { hidden } = usePrivacy();
  const [selected, setSelected] = useState("");
  const candidates = useMemo(() => new Map(result.candidates.map(item => [item.id, item])), [result]);
  const group = useMemo(() => {
    const groups = new Map<string, { count: number; ids: string[]; blocked: boolean }>();
    function add(issue: string, blocked: boolean, count: number, id?: string) {
      const entry = groups.get(issue) ?? { count: 0, ids: [], blocked };
      entry.count += count;
      entry.blocked ||= blocked;
      if (id && candidates.has(id) && entry.ids.length < 25 && !entry.ids.includes(id)) entry.ids.push(id);
      groups.set(issue, entry);
    }
    for (const record of result.ignored) add(record.reason, false, record.count ?? 1);
    for (const item of candidates.values()) for (const issue of item.issues) add(issue, false, 1, item.id);
    for (const row of preview?.rows ?? []) {
      for (const issue of row.issues) add(issue, row.status === "blocked", 1, row.candidateId);
    }
    for (const issue of preview?.issues ?? []) add(issue, true, 1);
    return groups;
  }, [candidates, result.ignored, preview]);
  if (!group.size) return null;
  const related = group.get(selected);
  return <details className="importer-panel">
    <summary>Inconsistências e avisos · {group.size} tipo(s)</summary>
    <label>Problema<select aria-label="Problema" value={selected} onChange={event => setSelected(event.currentTarget.value)}>
      <option value="">Escolha um problema</option>
      {[...group].sort(([, a], [, b]) => Number(b.blocked) - Number(a.blocked)).map(([issue, entry]) =>
        <option key={issue} value={issue}>{entry.blocked ? "Impedimento" : "Aviso"} · {issue} ({entry.count})</option>)}
    </select></label>
    {related && <>
      <p>{selected}</p>
      {related.ids.length ? <ul>{related.ids.map(id => {
        const candidate = candidates.get(id)!;
        return <li key={id}><Button size="sm" variant="outline" disabled={busy} onClick={() => onLocate(id)}>
          {fileName(candidate.source.file, hidden)} · {sheetName(candidate.source, hidden)} · {location(candidate.source)}
        </Button></li>;
      })}</ul> : <p className="muted">Aviso do arquivo ou da preparação do lote.</p>}
    </>}
  </details>;
}

export function ImpactPanel({ preview, ledger }: { preview: Pick<ImportPreview, "impact" | "operations" | "capacity">; ledger: State["entryLedger"] }) {
  const money = useDisplayMoney(), { hidden } = usePrivacy();
  const impact = preview.impact;
  if (!impact) return null;
  const capacity = preview.capacity;
  const accountName = (id: string) => {
    const index = ledger?.accounts.findIndex(item => item.id === id) ?? -1;
    return index < 0 ? "Conta" : hidden ? "Conta " + (index + 1) : ledger?.accounts[index]?.name ?? "Conta";
  };
  const invoiceName = (id: string) => {
    const invoice = ledger?.invoices.find(row => row.id === id) ?? preview.operations.invoices?.find(row => row.id === id);
    const card = ledger?.cards.find(row => row.id === invoice?.cardId);
    return [hidden ? "Cartão" : card?.name ?? "Cartão", invoice?.period].filter(Boolean).join(" · ");
  };
  const display = (value: string) => hidden ? MASKED_MONEY : exactMoney(value);
  return <section className="finance-stack importer-summary" aria-label="Impacto financeiro">
    <p>{impact.transfers} transferência(s) · {impact.invoicePayments} pagamento(s) de fatura · {impact.settlements} liquidação(ões)</p>
    {!!impact.years.length && <div className="importer-table-scroll" tabIndex={0} role="region" aria-label="Impacto anual">
      <table className="importer-table"><thead><tr>
        {["Ano", "Receitas", "Despesas", "Caixa", "Faturas", "Reembolsos"].map(label => <th key={label} scope="col">{label}</th>)}
      </tr></thead><tbody>{impact.years.map(row => <tr key={row.year}><th scope="row">{row.year}</th>
        {[row.income, row.expenses, row.cash, row.invoices, row.reimbursements].map((value, i) => <td className="importer-money" key={i}>{display(value)}</td>)}</tr>)}</tbody></table>
    </div>}
    {!!impact.periods.length && <details><summary>Impacto por mês</summary>
      <div className="importer-table-scroll" tabIndex={0} role="region" aria-label="Impacto mensal">
        <table className="importer-table"><thead><tr>
          {["Mês", "Receitas", "Receitas previstas", "Despesas", "Caixa", "Faturas", "Reembolsos", "Reembolsos pendentes"].map(label => <th scope="col" key={label}>{label}</th>)}
        </tr></thead><tbody>{impact.periods.map(row => <tr key={row.period}><th scope="row">{row.period}</th>
          {[row.income, row.expectedIncome, row.expenses, row.cash, row.invoices, row.reimbursements, row.pendingReimbursements]
            .map((value, i) => <td className="importer-money" key={i}>{money(value)}</td>)}</tr>)}</tbody></table>
      </div></details>}
    {!!(impact.accounts.length || impact.invoices.length) && <details><summary>Impacto em contas e cartões</summary>
      <ul>{impact.accounts.map(row => <li key={row.accountId}>{accountName(row.accountId)} · {money(row.cents)}</li>)}
        {impact.invoices.map(row => <li key={row.invoiceId}>{invoiceName(row.invoiceId)} · Faturado {money(row.billed)} · Pago {money(row.paid)} · Em aberto {money(row.remaining)}</li>)}
      </ul></details>}
    {capacity && <p className="muted">Armazenamento do estado proposto · JSON {formatBytes(capacity.jsonBytes)} de {formatBytes(capacity.jsonLimit)}
      {capacity.zipBytes !== undefined && capacity.zipLimit !== undefined && <> · ZIP {formatBytes(capacity.zipBytes)} de {formatBytes(capacity.zipLimit)}</>}</p>}
  </section>;
}
