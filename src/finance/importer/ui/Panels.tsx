import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { State } from "../../model";
import { MASKED_MONEY, useDisplayMoney, usePrivacy } from "../../privacy";
import type { ImportFailure } from "../contracts";
import type { ImportPreview } from "../integration/contracts";
import type { ExceptionRow } from "../integration/exceptions";
import type { Interpretation } from "../interpretation/contracts";
import { exactMoney, fileFailures, fileName, formatBytes, location, sheetName } from "./presentation";

export function InterpretationPanel({ result, tabs, pending }: { result: Interpretation; tabs: number; pending?: number }) {
  const { hidden } = usePrivacy();
  const failed = result.files.filter(item => item.status !== "read").length;
  return <section className="finance-stack importer-summary" aria-label="Resumo do reconhecimento">
    <p><strong>{result.counts.candidates} candidatos reconhecidos</strong> · {pending ?? result.counts.needsReview} com pendências de revisão · {result.counts.ignored} ignorados</p>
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
    {!!result.tableTotals?.length && <details open={result.tableTotals.some(item => item.declaredCents !== item.sumCents) || undefined}>
      <summary>Totais da planilha · {result.tableTotals.filter(item => item.declaredCents === item.sumCents).length} de {result.tableTotals.length} conferem</summary>
      <ul>{result.tableTotals.map((item, index) => <li key={item.regionId}>
        <strong>{hidden ? "Tabela " + (index + 1) : item.title ?? "Tabela " + (index + 1)}</strong> · {item.rows} linha(s) · {
          item.declaredCents === item.sumCents ? "a soma bate com o TOTAL" :
            "a soma difere do TOTAL em " + (hidden ? MASKED_MONEY : exactMoney(String(item.sumCents - item.declaredCents)))}
        {item.carriedCents ? " · " + (hidden ? MASKED_MONEY : exactMoney(String(item.carriedCents))) + " de fatura anterior fica fora da importação" : ""}
      </li>)}</ul>
    </details>}
  </section>;
}

const issuePageSize = 25;

export function IssuesPanel({ result, preview, liveIssues, exceptions, busy, onLocate, onBulk, canBulk }: {
  result: Interpretation; preview?: ImportPreview; liveIssues?: Map<string, string[]>;
  busy: boolean; onLocate: (id: string) => void;
  canBulk?: (ids: string[], issue: string) => string | undefined;
  onBulk?: (ids: string[], issue: string) => void;
  exceptions?: ReadonlyMap<string, ExceptionRow>;
}) {
  const { hidden } = usePrivacy();
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(0);
  const candidates = useMemo(() => new Map(result.candidates.map(item => [item.id, item])), [result]);
  const groups = useMemo(() => {
    const issues = new Map<string, { issue: string; count: number; ids: Set<string>; blocked: boolean }>();
    function add(issue: string, blocked: boolean, count: number, id?: string) {
      const key = (blocked ? "blocked:" : "notice:") + issue;
      const entry = issues.get(key) ?? { issue, count: 0, ids: new Set<string>(), blocked };
      if (!id) entry.count += count;
      else if (candidates.has(id)) entry.ids.add(id);
      issues.set(key, entry);
    }
    // Header rows are expected in every spreadsheet: not a problem to show.
    for (const record of result.ignored) if (record.reason !== "Cabeçalho da tabela.") add(record.reason, false, record.count ?? 1);
    for (const item of candidates.values()) {
      const status = exceptions?.get(item.id)?.status;
      if (!status || status === "blocked") for (const issue of item.issues) add(issue, false, 1, item.id);
    }
    for (const [id, problems] of liveIssues ?? []) for (const issue of problems) add(issue, true, 1, id);
    for (const [id, row] of exceptions ?? [])
      if (row.status === "caution") for (const issue of row.issues) add(issue, false, 1, id);
    for (const row of preview?.rows ?? [])
      for (const issue of row.issues) add(issue, row.status === "blocked", 1, row.candidateId);
    for (const issue of preview?.issues ?? []) add(issue, true, 1);
    return new Map([...issues].sort(([, a], [, b]) => Number(b.blocked) - Number(a.blocked) ||
      (b.count + b.ids.size) - (a.count + a.ids.size)));
  }, [candidates, result.ignored, preview, liveIssues, exceptions]);
  if (!groups.size) return null;
  const related = groups.get(selected);
  const ids = [...related?.ids ?? []];
  const pages = Math.max(1, Math.ceil(ids.length / issuePageSize));
  const activePage = Math.min(page, pages - 1);
  return <details className="importer-panel">
    <summary>Inconsistências e avisos · {groups.size} tipo(s)</summary>
    <label>Problema<select aria-label="Problema" value={related ? selected : ""} onChange={event => {
      setSelected(event.currentTarget.value);
      setPage(0);
    }}>
      <option value="">Escolha um problema</option>
      {[...groups].map(([key, entry]) =>
        <option key={key} value={key}>{entry.blocked ? "Impedimento" : "Aviso"} · {entry.issue} ({entry.count + entry.ids.size})</option>)}
    </select></label>
    {related && <div className="importer-issue" data-severity={related.blocked ? "blocked" : "notice"}>
      <p><strong>{related.blocked ? "Impedimento" : "Aviso"}</strong> · {related.issue}</p>
      {onBulk && ids.length > 0 && (canBulk?.(ids, related.issue) ?
        <Button size="sm" variant="outline" disabled={busy}
          onClick={() => onBulk(ids, related.issue)}>Editar candidatos deste problema</Button> :
        <p className="muted">Este impedimento não tem uma ação coletiva aplicável. Consulte as linhas de origem.</p>)}
      {ids.length ? <ul>{ids.slice(activePage * issuePageSize, (activePage + 1) * issuePageSize).map(id => {
        const candidate = candidates.get(id)!;
        return <li key={id}><Button size="sm" variant="outline" disabled={busy} onClick={() => onLocate(id)}>
          {fileName(candidate.source.file, hidden)} · {sheetName(candidate.source, hidden)} · {location(candidate.source)}
        </Button></li>;
      })}</ul> : <p className="muted">Mensagem do arquivo ou da preparação do lote.</p>}
      {pages > 1 && <nav className="finance-actions" aria-label="Registros deste problema">
        <Button variant="outline" size="sm" disabled={!activePage} onClick={() => setPage(activePage - 1)}>Anterior</Button>
        <span aria-live="polite">Página {activePage + 1} de {pages}</span>
        <Button variant="outline" size="sm" disabled={activePage + 1 === pages} onClick={() => setPage(activePage + 1)}>Próxima</Button>
      </nav>}
    </div>}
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
    {impact.investments !== undefined && <p data-testid="impact-investments">Investimentos: {impact.investments > 0 ? "+" : ""}{money(impact.investments)} · não conta como receita nem despesa</p>}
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
