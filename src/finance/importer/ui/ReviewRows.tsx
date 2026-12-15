import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { State } from "../../model";
import { useDisplayMoney, usePrivacy } from "../../privacy";
import type { ImportSelection, PreviewRow } from "../integration/contracts";
import type { ExceptionRow } from "../integration/exceptions";
import { investmentKindOf } from "../integration/validate";
import type { Interpretation } from "../interpretation/contracts";
import { confidenceLabels, currentFields, duplicateLabels, fileName, isBlockedDuplicate,
  natureLabels, searchKey, sheetKey, sheetName } from "./presentation";

const pageSize = 25;
const allFilters = {
  period: "", year: "", file: "", sheet: "", type: "", account: "", card: "", category: "", confidence: "", duplicate: "", status: "", situation: "",
};
const statuses = { ready: "Apto", caution: "Com ressalva", blocked: "Bloqueado", review: "Requer revisão", unchecked: "A conferir" };
const situations = { settled: "Liquidada", pending: "Pendente", cancelled: "Cancelada" };
type Filters = typeof allFilters;
type Option = [string, string];

export function ReviewRows({ interpretation, edits, selection, reports, exceptions, ledger, onSelect, onEligible, onEdit, onBulk, busy, focusId }: {
  interpretation: Interpretation; edits: Map<string, ImportSelection>; selection: Set<string>; reports: Map<string, PreviewRow>;
  ledger: State["entryLedger"]; onSelect: (ids: string[], checked: boolean) => void; onEligible: (ids: string[]) => void;
  onEdit: (id: string) => void; onBulk?: (ids: string[]) => void; busy: boolean; focusId?: string;
  exceptions?: ReadonlyMap<string, ExceptionRow>;
}) {
  const money = useDisplayMoney(), { hidden } = usePrivacy();
  const [filters, setFilters] = useState<Filters>(allFilters);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [page, setPage] = useState(0);
  const lastFocus = useRef<string | undefined>(undefined);

  function setFilter(key: keyof Filters, value: string) {
    setFilters(current => ({ ...current, [key]: value }));
    setPage(0);
  }
  const names = useMemo(() => {
    function build(list: readonly { id: string; name: string }[], type: string) {
      return new Map(list.map((row, i) => [row.id, hidden ? type + " " + (i + 1) : row.name]));
    }
    return { account: build(ledger?.accounts ?? [], "Conta"), card: build(ledger?.cards ?? [], "Cartão"),
      category: build(ledger?.categories ?? [], "Categoria") };
  }, [ledger, hidden]);
  const index = useMemo(() => interpretation.candidates.map(candidate => {
    const fields = currentFields(candidate, edits.get(candidate.id));
    return { candidate, fields, description: searchKey(hidden ? "" : fields.description ?? "") };
  }), [interpretation, edits, hidden]);
  const available = useMemo(() => {
    const months = new Set<string>(), sheets = new Map<string, string>();
    for (const { candidate, fields } of index) {
      const key = sheetKey(candidate.source);
      if (key) sheets.set(key, fileName(candidate.source.file, hidden) + " · " + sheetName(candidate.source, hidden));
      if (fields.period) months.add(fields.period);
    }
    const periods = [...months].sort();
    return { month: periods.map(period => [period, period] as Option),
      years: [...new Set(periods.map(period => period.slice(0, 4)))].map(year => [year, year] as Option), sheets: [...sheets] };
  }, [index, hidden]);
  function statusOf(id: string, needsReview: boolean) {
    const exception = exceptions?.get(id);
    if (exception) return exception.status;
    const status = reports.get(id)?.status;
    if (status === "ready" || status === "blocked") return status;
    return needsReview && !edits.get(id)?.reviewed ? "review" : "unchecked";
  }
  const term = searchKey(hidden ? "" : deferredQuery);
  const matching = useMemo(() => index.filter(({ candidate, fields, description }) => {
    const report = reports.get(candidate.id);
    return (!term || description.includes(term)) &&
      (!filters.period || fields.period === filters.period) &&
      (!filters.year || fields.period?.startsWith(filters.year)) &&
      (!filters.file || String(candidate.source.file.index) === filters.file) &&
      (!filters.sheet || sheetKey(candidate.source) === filters.sheet) &&
      (!filters.type || fields.nature === filters.type) &&
      (!filters.account || fields.accountId === filters.account) &&
      (!filters.card || fields.cardId === filters.card) &&
      (!filters.category || fields.categoryId === filters.category) &&
      (!filters.confidence || candidate.confidence === filters.confidence) &&
      (!filters.situation || fields.status === filters.situation) &&
      (!filters.duplicate || report?.duplicate.status === filters.duplicate ||
        (filters.duplicate === "unchecked" && !report)) &&
      (!filters.status || filters.status === statusOf(candidate.id, candidate.needsReview));
  }), [index, reports, edits, exceptions, filters, term]);
  useEffect(() => {
    if (!focusId || focusId === lastFocus.current) return;
    const position = index.findIndex(({ candidate }) => candidate.id === focusId);
    if (position < 0) return;
    lastFocus.current = focusId;
    setFilters(allFilters);
    setQuery("");
    setPage(Math.floor(position / pageSize));
  }, [focusId, index]);

  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const displayedPage = Math.min(page, pageCount - 1);
  const ids = matching.filter(({ candidate }) => !isBlockedDuplicate(reports.get(candidate.id)?.duplicate.status) && (!exceptions || exceptions.get(candidate.id)?.status === "ready"))
    .map(({ candidate }) => candidate.id);
  const matchingIds = matching.map(({ candidate }) => candidate.id);
  const allChosen = ids.every(id => selection.has(id)) && matchingIds.some(id => selection.has(id));
  function filter(label: string, key: keyof Filters, options: Option[]) {
    return <label key={key}>{label}<select aria-label={label} value={filters[key]} onChange={event => setFilter(key, event.currentTarget.value)}>
      <option value="">Todos</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select></label>;
  }
  return <section className="finance-stack" aria-label="Candidatos">
    <div className="importer-inline">
      {!hidden && <label>Buscar por descrição<Input type="search" value={query} onChange={event => { setQuery(event.currentTarget.value); setPage(0); }} /></label>}
      {filter("Mês de referência", "period", available.month)}
      {filter("Ano", "year", available.years)}
    </div>
    <details><summary>Mais filtros</summary>
      <div className="importer-grid">
        {filter("Arquivo", "file", interpretation.files.map(item => [String(item.file.index), fileName(item.file, hidden)]))}
        {filter("Aba", "sheet", available.sheets)}
        {filter("Tipo", "type", Object.entries(natureLabels))}
        {filter("Conta", "account", [...names.account])}{filter("Cartão", "card", [...names.card])}{filter("Categoria", "category", [...names.category])}
        {filter("Confiança", "confidence", Object.entries(confidenceLabels))}
        {filter("Duplicidade", "duplicate", [["unchecked", "Ainda não verificada"], ...Object.entries(duplicateLabels)])}
        {filter("Situação da revisão", "status", Object.entries(statuses))}
        {filter("Situação financeira", "situation", Object.entries(situations))}
      </div>
    </details>
    <div className="finance-actions importer-selection">
      <Button variant="outline" disabled={!ledger || (!ids.length && !allChosen) || busy}
        onClick={() => onSelect(allChosen ? matchingIds : ids, !allChosen)}>
        {allChosen ? "Desmarcar registros filtrados" : "Selecionar registros filtrados"}
      </Button>
      <Button variant="outline" disabled={!ledger || !ids.length || busy} onClick={() => onEligible(ids)}>Selecionar aptos do filtro</Button>
      {onBulk && <Button variant="outline" disabled={!matchingIds.length || busy || query !== deferredQuery}
        onClick={() => onBulk(matchingIds)}>Editar resultados do filtro</Button>}
      <Button variant="ghost" onClick={() => { setFilters(allFilters); setQuery(""); setPage(0); }}>Limpar filtros</Button>
    </div>
    <p className="muted" role="status">{selection.size} selecionado(s) · {matching.length} no filtro</p>
    {matching.length === 0 ? <p>Nenhum candidato corresponde aos filtros.</p> :
      <div role="region" aria-label="Tabela de candidatos" tabIndex={0} className="importer-table-scroll">
        <table className="importer-table"><thead><tr>
          {["Seleção", "Data", "Descrição", "Tipo", "Valor", "Categoria", "Conta ou cartão", "Mês de referência", "Situação", "Revisão"].map(title => <th scope="col" key={title}>{title}</th>)}
        </tr></thead>
        <tbody>{matching.slice(displayedPage * pageSize, (displayedPage + 1) * pageSize).map(({ candidate, fields }, row) => {
          const report = reports.get(candidate.id);
          const label = "Candidato " + (displayedPage * pageSize + row + 1);
          return <tr key={candidate.id} id={"import-candidate-" + candidate.id}>
            <td><input type="checkbox" aria-label={"Selecionar " + label.toLowerCase()} checked={selection.has(candidate.id)}
              disabled={!ledger || (isBlockedDuplicate(report?.duplicate.status) && !selection.has(candidate.id)) || busy}
              onChange={event => onSelect([candidate.id], event.currentTarget.checked)} /></td>
            <td className="importer-nowrap">{fields.operationDate?.split("-").reverse().join("/") ?? "—"}</td>
            <th scope="row">{hidden ? label : fields.description || "Descrição ausente"}</th>
            <td>{natureLabels[fields.nature ?? "unknown"]}</td>
            <td className="importer-money">{fields.amountCents === undefined ? "—" : money(fields.amountCents)}</td>
            <td>{names.category.get(fields.categoryId ?? "") ?? "—"}</td>
            <td>{names.card.get(fields.cardId ?? "") ?? names.account.get(fields.accountId ?? "") ?? "—"}</td>
            <td>{fields.period ?? "—"}</td>
            <td>{fields.nature === "card" && typeof fields.cardConfirmed === "boolean" ?
              fields.cardConfirmed ? "Compra confirmada" : "Compra prevista" :
              fields.nature === "investment" ? investmentKindOf(candidate, fields) === "withdrawal" ? "Resgate" : "Aplicação" :
              fields.status ? situations[fields.status] : "Situação a definir"}
              <small>{statuses[statusOf(candidate.id, candidate.needsReview)]} · {confidenceLabels[candidate.confidence]}</small>
              {report && report.duplicate.status !== "new" && <small>{duplicateLabels[report.duplicate.status]}</small>}
            </td>
            <td><Button variant="outline" size="sm" disabled={busy} onClick={() => onEdit(candidate.id)}
              aria-label={"Revisar " + label.toLowerCase()}>Revisar</Button></td>
          </tr>;
        })}</tbody></table>
      </div>}
    {pageCount > 1 && <nav aria-label="Páginas dos candidatos" className="finance-actions importer-pagination">
      <Button variant="outline" disabled={displayedPage === 0} onClick={() => setPage(displayedPage - 1)}>Anterior</Button>
      <span aria-live="polite">Página {displayedPage + 1} de {pageCount}</span>
      <Button variant="outline" disabled={displayedPage + 1 >= pageCount} onClick={() => setPage(displayedPage + 1)}>Próxima</Button>
    </nav>}
  </section>;
}
