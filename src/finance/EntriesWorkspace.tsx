import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { PrivateInput } from "@/finance/privacy";
import { MASKED_MONEY, useDisplayMoney, usePrivacy } from "@/finance/privacy";
import type { State } from "./model";
import { entryTargets, linked } from "./receipts/model";
import { deletableOperation } from "./entry-system/commands";
import { ChevronDown, Download, MoreHorizontal, Paperclip, Pencil, X } from "lucide-react";
import { useId, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { monthLabel } from "@/lib/date-labels";
import { today } from "./entry-system/ui/money";
import { csv, names, type Entry, type Kind } from "./model";
import { download } from "./storage";
import {
  initialFilters,
  selectEntries,
  filteredTotals,
  entrySituation,
  categoryOptions,
  type EntryFilters,
} from "./entries";
import "./entries.css";

const situations = [
  ["all", "Todas"],
  ["pending", "Pendentes / a receber"],
  ["received", "Pagos / recebidos"],
  ["forecast", "Cartão previsto"],
  ["confirmed", "Cartão confirmado"],
  ["partial", "Parcialmente pago / recebido"],
  ["cancelled", "Cancelados"],
] as const;
const ordering = [
  ["date-desc", "Data mais recente"],
  ["period-asc", "Mês de referência mais antigo"],
  ["description", "Descrição A–Z"],
  ["amount-asc", "Menor valor"],
  ["amount-desc", "Maior valor"],
] as const;

export function EntriesWorkspace({
  entries,
  state,
  onReceipts,
  period,
  filters,
  setFilters,
  onEdit,
  onDuplicate,
  onRemove,
  onDelete,
  onToggle,
  onNew,
}: {
  entries: Entry[];
  state: State;
  onReceipts: (id: string) => void;
  period: string;
  filters: EntryFilters;
  setFilters: (next: EntryFilters) => void;
  onEdit: (x: Entry) => void;
  onDuplicate: (x: Entry) => void;
  onRemove: (x: Entry) => void;
  onDelete: (x: Entry) => void;
  onToggle: (x: Entry) => void;
  onNew: () => void;
}) {
  const { hidden } = usePrivacy();
  const displayMoney = useDisplayMoney();
  useEffect(() => {
    const close = (event?: Event) =>
      document
        .querySelectorAll<HTMLDetailsElement>(".entry-menu[open]")
        .forEach((e) => {
          if (
            !event ||
            !(event.target instanceof Node) ||
            !e.contains(event.target)
          )
            e.open = false;
        });
    const dismiss = () => close();
    document.addEventListener("pointerdown", close);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, []);
  const id = useId(),
    update = (patch: Partial<EntryFilters>) =>
      setFilters({ ...filters, ...patch });
  const slide = useSlidingSelection("fill");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const advancedFilters: { label: string; reset: Partial<EntryFilters> }[] = [];
  if (filters.status !== "all") {
    advancedFilters.push({
      label: situations.find(([key]) => key === filters.status)?.[1] ?? filters.status,
      reset: { status: "all" },
    });
  }
  if (filters.min.trim()) advancedFilters.push({ label: `Mínimo ${hidden ? MASKED_MONEY : filters.min.trim()}`, reset: { min: "" } });
  if (filters.max.trim()) advancedFilters.push({ label: `Máximo ${hidden ? MASKED_MONEY : filters.max.trim()}`, reset: { max: "" } });
  if (filters.all) advancedFilters.push({ label: "Todos os meses", reset: { all: false } });
  if (filters.category) advancedFilters.push({ label: filters.category, reset: { category: "" } });
  if (filters.order !== initialFilters.order) {
    advancedFilters.push({
      label: ordering.find(([key]) => key === filters.order)?.[1] ?? filters.order,
      reset: { order: initialFilters.order },
    });
  }
  const hasFilters = !!(advancedFilters.length || filters.query.trim() || filters.kind !== "all");
  const ledgerOperations = state.entryLedger?.operations;
  const operations = useMemo(
    () => new Map(ledgerOperations?.map((o) => [o.id, o])),
    [ledgerOperations],
  );
  const dates = useMemo(
    () => new Map(ledgerOperations?.map((o) => [o.id, o.operationDate ?? o.expectedDate])),
    [ledgerOperations],
  );
  const cardNames = useMemo(() => new Map(state.entryLedger?.cards.map((c) => [c.id, c.name])), [state.entryLedger?.cards]);
  const now = today();
  const { selected, error } = useMemo(() => {
    try {
      return { selected: selectEntries(entries, period, filters, dates), error: "" };
    } catch (e) {
      return {
        selected: [],
        error: e instanceof Error ? e.message : "Confira os filtros de valor.",
      };
    }
  }, [entries, period, filters, dates]);
  const totals = useMemo(() => filteredTotals(selected), [selected]);
  const categories = useMemo(() => categoryOptions(entries), [entries]);
  const recordsPerMonth = useMemo(() => {
    const counts = new Map<string, number>();
    if (filters.all) {
      for (const entry of selected) {
        counts.set(entry.period, (counts.get(entry.period) ?? 0) + 1);
      }
    }
    return counts;
  }, [filters.all, selected]);
  const [page, setPage] = useState(0);
  const pageSize = 50,
    pageCount = Math.max(1, Math.ceil(selected.length / pageSize)),
    currentPage = Math.min(page, pageCount - 1),
    pageRows = selected.slice(
      currentPage * pageSize,
      (currentPage + 1) * pageSize,
    );
  useEffect(() => setPage(0), [filters, period]);
  useEffect(() => setPage((p) => Math.min(p, pageCount - 1)), [pageCount]);
  const groups = filters.all
    ? Array.from(new Set(pageRows.map((x) => x.period))).sort((a, b) =>
        filters.order === "period-asc"
          ? a.localeCompare(b)
          : b.localeCompare(a),
      )
    : [period];
  const kinds: { id: Kind | "all"; label: string }[] = [
    { id: "all", label: "Todos" },
    { id: "out", label: "Despesas" },
    { id: "income", label: "Receitas" },
    { id: "credit", label: "Cartão" },
    { id: "reimbursement", label: "Reembolsos" },
  ];
  function actions(x: Entry, compact = false) {
    // Ledger records without links or receipts can be deleted straight from the menu.
    const quick = !!x.ledgerManaged && !!state.entryLedger && x.status !== "cancelled" &&
      deletableOperation(state.entryLedger, x.id) &&
      entryTargets(state, x.id).every((target) => !linked(state, target).length);
    return (
      <div className="entry-actions">
        {!compact && <Button
          variant="ghost"
          aria-label={"Comprovantes de " + x.description}
          title="Comprovantes"
          onClick={() => onReceipts(x.id)}
        >
          <Paperclip aria-hidden="true" />
        </Button>}
        {/* A credit on the invoice is corrected by deleting it and recording it again. */}
        {!compact && !operations.get(x.id)?.credit && <Button
          variant="ghost"
          onClick={() => onEdit(x)}
          aria-label={"Editar " + x.description}
          title="Editar lançamento"
        >
          <Pencil aria-hidden="true" />
          <span>Editar</span>
        </Button>}
        <details
          className="entry-menu"
          onToggle={(e) => {
            if (!e.currentTarget.open) return;
            const menu =
                e.currentTarget.querySelector<HTMLElement>(":scope>div"),
              button = e.currentTarget.querySelector("summary");
            if (menu && button) {
              const r = button.getBoundingClientRect(),
                m = menu.getBoundingClientRect();
              menu.style.left =
                Math.max(
                  12,
                  Math.min(innerWidth - m.width - 12, r.right - m.width),
                ) + "px";
              menu.style.top =
                Math.max(
                  12,
                  r.bottom + m.height + 8 > innerHeight
                    ? r.top - m.height - 8
                    : r.bottom + 6,
                ) + "px";
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.currentTarget.removeAttribute("open");
              e.currentTarget.querySelector("summary")?.focus();
            }
          }}
        >
          <summary aria-label={"Mais ações de " + x.description} title="Mais ações">
            <MoreHorizontal aria-hidden="true" />
          </summary>
          <div>
            {compact && !operations.get(x.id)?.credit && (
              <button
                onClick={(e) => {
                  const menu = e.currentTarget.closest("details");
                  menu?.removeAttribute("open");
                  menu?.querySelector("summary")?.focus();
                  onEdit(x);
                }}
              >
                Editar lançamento
              </button>
            )}
            {compact && (
              <button
                aria-label={"Comprovantes de " + x.description}
                onClick={(e) => {
                  const menu = e.currentTarget.closest("details");
                  menu?.removeAttribute("open");
                  menu?.querySelector("summary")?.focus();
                  onReceipts(x.id);
                }}
              >
                Comprovantes
              </button>
            )}
            <button
              onClick={(e) => {
                const menu = e.currentTarget.closest("details");
                menu?.removeAttribute("open");
                menu?.querySelector("summary")?.focus();
                onToggle(x);
              }}
            >
              {x.ledgerManaged
                ? "Gerenciar registro"
                : entrySituation(x).action}
            </button>
            <button
              onClick={(e) => {
                const menu = e.currentTarget.closest("details");
                menu?.removeAttribute("open");
                menu?.querySelector("summary")?.focus();
                onDuplicate(x);
              }}
            >
              Duplicar lançamento
            </button>
            <button
              onClick={(e) => {
                const menu = e.currentTarget.closest("details");
                menu?.removeAttribute("open");
                menu?.querySelector("summary")?.focus();
                if (quick) onDelete(x);
                else onRemove(x);
              }}
            >
              {x.ledgerManaged && !quick
                ? "Cancelar / regularizar obrigação"
                : "Excluir lançamento"}
            </button>
          </div>
        </details>
      </div>
    );
  }
  function kindLabel(x: Entry) {
    return (
      <span className="entry-kind">
        {operations.get(x.id)?.credit ? "Crédito no cartão" : x.legacyKind === "out" ? "Despesa" : names[x.legacyKind]}
        {x.legacyKind === "credit" && cardNames.has(operations.get(x.id)?.cardId ?? "") && ` ${cardNames.get(operations.get(x.id)!.cardId!)}`}
        {x.legacyKind === "credit" && x.owner !== "self" && (
          <small>{x.owner === "third" ? "Outra pessoa" : "Responsável a confirmar"}</small>
        )}
      </span>
    );
  }
  function description(x: Entry, compact = false) {
    const operation = operations.get(x.id);
    const date = operation?.operationDate ?? operation?.expectedDate;
    const receiptCount = entryTargets(state, x.id).reduce((count, target) => count + linked(state, target).length, 0);
    return (
      <>
        <strong>
          {compact && !operation?.credit
            ? <button type="button" className="entry-card-open" aria-label={"Editar " + x.description}
                onClick={() => onEdit(x)}>{x.description}</button>
            : x.description}
        </strong>
        <small className="entry-details">
          {compact && x.legacyKind !== "out" && <>{kindLabel(x)}{(x.category || date || x.legacyKind === "credit") && " · "}</>}
          {x.category || (x.legacyKind === "out" || x.legacyKind === "credit" ? "Sem categoria" : "")}
          {date && (
            <>
              {(x.category || x.legacyKind === "out" || x.legacyKind === "credit") && " · "}
              {operation?.operationDate || x.status === "received" ? "" : "Previsão "}
              <time dateTime={date}>{compact && date.slice(0, 4) === now.slice(0, 4) ? date.slice(8) + "/" + date.slice(5, 7) : date.split("-").reverse().join("/")}</time>
            </>
          )}
          {x.part && (x.parts ?? 0) > 1 ? ` · ${compact ? "" : "Parcela "}${x.part}/${x.parts}` : ""}
        </small>
        {receiptCount > 0 && (
          <span className="receipt-badge">
            <Paperclip aria-hidden="true" />
            {receiptCount} comprovante(s)
          </span>
        )}
        {x.ledgerManaged && x.ledgerPaidCents && x.status === "partial" ? (
          <small>
            {x.legacyKind === "out" ? "Pago" : "Recebido"} {displayMoney(x.ledgerPaidCents)} · Saldo {displayMoney(x.amountCents - x.ledgerPaidCents)}
          </small>
        ) : null}
        {x.note && <small>{x.note}</small>}
      </>
    );
  }
  function status(x: Entry) {
    const due = operations.get(x.id)?.dueDate ?? operations.get(x.id)?.expectedDate;
    const late = x.legacyKind === "out" && x.status !== "received" && x.status !== "cancelled" && !!due && due < now;
    const tone = late ? "late" : x.ledgerManaged && x.status === "cancelled"
      ? "cancelled"
      : x.legacyKind === "credit"
        ? x.confirmed ? "done" : "forecast"
        : x.status === "received" ? "done" : "pending";
    return (
      <span className={`entry-status ${tone}`} data-kind={x.legacyKind}>
        {late && x.status !== "partial" ? "Atrasada" : entrySituation(x).label}
      </span>
    );
  }
  function amount(x: Entry) {
    const incoming = x.legacyKind === "income" || (x.legacyKind === "reimbursement" && x.status === "received") || operations.get(x.id)?.credit;
    return <span data-incoming={!!incoming && x.status !== "cancelled"}>{incoming ? "+ " : ""}{displayMoney(x.amountCents)}</span>;
  }
  const cards = [
    {
      label: "Receitas",
      value: totals.income,
      detail: `Recebidas: ${displayMoney(totals.incomeReceived)} · A receber: ${displayMoney(totals.income - totals.incomeReceived)}`,
    },
    {
      label: "Despesas fora do cartão",
      value: totals.out,
      detail: `Pagas: ${displayMoney(totals.outPaid)} · Pendentes: ${displayMoney(totals.out - totals.outPaid)}`,
    },
    {
      label: "Compras no cartão",
      value: totals.credit,
      detail: "Não inclui pagamentos de fatura",
    },
    ...(selected.some((x) => x.legacyKind === "reimbursement")
      ? [
          {
            label: "Reembolsos recebidos",
            value: totals.refundReceived,
            detail: `A receber: ${displayMoney(totals.refundPending)}`,
          },
        ]
      : []),
  ];
  return (
    <section
      className="entries-workspace"
      aria-label="Gerenciamento de lançamentos"
    >
      <div className="entries-controls">
        <label className="entries-search" htmlFor={id + "-search"}>
          <span className="sr-only">Buscar lançamentos</span>
          <input
            id={id + "-search"}
            type="search"
            placeholder="Buscar lançamentos"
            value={filters.query}
            onChange={(e) => update({ query: e.target.value })}
          />
        </label>
        <div className="entries-control-actions">
          <Button
            id={id + "-filters-button"}
            type="button"
            variant="outline"
            aria-expanded={filtersOpen}
            aria-controls={id + "-filters"}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            Filtros{advancedFilters.length ? ` (${advancedFilters.length})` : ""}
            <ChevronDown aria-hidden="true" />
          </Button>
        </div>
        <div
          ref={slide}
          className="entries-quick"
          role="group"
          aria-label="Filtrar por tipo"
        >
          {kinds.map((k) => (
            <Button
              key={k.id}
              variant="ghost"
              aria-pressed={filters.kind === k.id}
              onClick={() => update({ kind: k.id })}
            >
              {k.label}
            </Button>
          ))}
        </div>
        <div
          id={id + "-filters"}
          className="entries-filter-grid"
          hidden={!filtersOpen}
        >
          <label>
            Situação
            <select
              aria-label="Situação"
              value={filters.status}
              onChange={(e) => update({ status: e.target.value })}
            >
              {situations.map(([key, label]) => (
                <option value={key} key={key}>{label}</option>
              ))}
            </select>
          </label>
          <label>
            Valor mínimo
            <PrivateInput currency
              aria-label="Valor mínimo"
              inputMode="decimal"
              value={filters.min}
              onChange={(e) => update({ min: e.target.value })}
            />
          </label>
          <label>
            Valor máximo
            <PrivateInput currency
              aria-label="Valor máximo"
              inputMode="decimal"
              value={filters.max}
              onChange={(e) => update({ max: e.target.value })}
            />
          </label>
          <label>
            Período da listagem
            <select
              aria-label="Período da listagem"
              value={filters.all ? "all" : "current"}
              onChange={(e) => update({ all: e.target.value === "all" })}
            >
              <option value="current">Mês de referência atual</option>
              <option value="all">Todos os meses</option>
            </select>
          </label>
          <label>
            Categoria
            <select
              aria-label="Categoria"
              value={filters.category}
              onChange={(e) => update({ category: e.target.value })}
            >
              <option value="">Todas as categorias</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label>
            Ordenação
            <select
              aria-label="Ordenação"
              value={filters.order}
              onChange={(e) => update({ order: e.target.value })}
            >
              {ordering.map(([key, label]) => (
                <option value={key} key={key}>{label}</option>
              ))}
            </select>
          </label>
        </div>
        {(hasFilters || filtersOpen) && (
          <div className="entries-active" role="group" aria-label="Filtros ativos">
            {advancedFilters.map(({ label, reset }) => (
              <Button
                type="button"
                variant="outline"
                size="sm"
                key={Object.keys(reset)[0]}
                aria-label={`Remover filtro ${label}`}
                onClick={() => {
                  update(reset);
                  document.getElementById(id + "-filters-button")?.focus();
                }}
              >
                {label}
                <X aria-hidden="true" />
              </Button>
            ))}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFilters({ ...initialFilters });
                document.getElementById(id + "-search")?.focus();
              }}
            >
              Limpar filtros
            </Button>
          </div>
        )}
      </div>
      {selected.length > 0 && (
        <section
          id={id + "-totals"}
          className="entries-indicators"
          aria-label="Totais dos resultados filtrados"
          data-breakdown={breakdownOpen}
        >
          {cards.map(({ label, value, detail }) => (
            <article key={label}>
              <h2>{label}</h2>
              <strong>{displayMoney(value)}</strong>
              <p>{detail}</p>
            </article>
          ))}
        </section>
      )}
      <div className="entries-results-header">
        <p className="entries-context" role="status">
          {selected.length} {selected.length === 1 ? "lançamento" : "lançamentos"}
          <span className="entries-context-month"> · {filters.all ? "Todos os meses" : monthLabel(period)}</span>
        </p>
        {selected.length > 0 && (
          <Button
            className="entries-breakdown"
            type="button"
            variant="ghost"
            size="sm"
            aria-controls={id + "-totals"}
            aria-expanded={breakdownOpen}
            onClick={() => setBreakdownOpen((open) => !open)}
          >
            {breakdownOpen ? "Ocultar detalhes" : "Detalhar totais"}
          </Button>
        )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="entries-export"
            aria-label="Exportar CSV"
            disabled={!!error}
            onClick={() => download(csv(selected), "Finly-filtrado.csv", "text/csv;charset=utf-8")}
          >
            <Download aria-hidden="true" />
            <span><span className="entries-export-verb">Exportar </span>CSV</span>
          </Button>
      </div>
      {error ? (
        <p role="alert" className="entries-error">{error}</p>
      ) : !selected.length ? (
        <div className="entries-empty">
          <h2>{entries.length ? "Nenhum lançamento encontrado" : "Nenhum lançamento cadastrado"}</h2>
          <p>{!entries.length
            ? "Cadastre uma movimentação para começar a acompanhar seus registros."
            : hasFilters
              ? "Remova filtros ou tente outra busca."
              : "Escolha outro mês de referência ou cadastre uma movimentação."}</p>
          {(!hasFilters || !entries.length) && (
            <Button type="button" variant="outline" onClick={onNew}>
              {entries.length ? "Cadastrar neste mês" : "Cadastrar primeiro lançamento"}
            </Button>
          )}
        </div>
      ) : (
        <>
          {pageCount > 1 && (
            <nav
              className="entries-pagination"
              aria-label="Páginas de lançamentos"
            >
              <Button
                variant="outline"
                disabled={currentPage === 0}
                onClick={() => setPage(0)}
              >
                Primeira página
              </Button>
              <Button
                variant="outline"
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
              >
                Página anterior
              </Button>
              <span>
                Mostrando {currentPage * pageSize + 1}–
                {Math.min((currentPage + 1) * pageSize, selected.length)} de{" "}
                {selected.length}. Totais e CSV incluem todos os resultados.
              </span>
              <Button
                variant="outline"
                disabled={currentPage === pageCount - 1}
                onClick={() => setPage(currentPage + 1)}
              >
                Próxima página
              </Button>
              <Button
                variant="outline"
                disabled={currentPage === pageCount - 1}
                onClick={() => setPage(pageCount - 1)}
              >
                Última página
              </Button>
            </nav>
          )}
          <div className="entries-desktop">
            <table aria-label="Lançamentos do período">
              <colgroup>
                <col className="entry-column-description" />
                <col className="entry-column-kind" />
                <col className="entry-column-value" />
                <col className="entry-column-status" />
                <col className="entry-column-actions" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Descrição</th>
                  <th scope="col">Tipo</th>
                  <th scope="col" className="entry-value-heading">Valor</th>
                  <th scope="col">Situação</th>
                  <th scope="col" className="entry-actions-heading">Ações</th>
                </tr>
              </thead>
              {groups.map((p) => (
                <tbody key={p}>
                  {filters.all && (
                    <tr className="entry-group">
                      <th colSpan={5}>
                        {monthLabel(p)} ·{" "}
                        {recordsPerMonth.get(p)}{" "}
                        registros
                      </th>
                    </tr>
                  )}
                  {pageRows
                    .filter((x) => x.period === p)
                    .map((x) => (
                      <tr key={x.id} className="entry-row" data-entry-id={x.id}>
                        <td>{description(x)}</td>
                        <td>{kindLabel(x)}</td>
                        <td className="entry-value">{amount(x)}</td>
                        <td>{status(x)}</td>
                        <td>{actions(x)}</td>
                      </tr>
                    ))}
                </tbody>
              ))}
            </table>
          </div>
          <div className="entries-mobile">
            {groups.map((p) => (
              <section key={p}>
                {filters.all && <h2>{monthLabel(p)}</h2>}
                {pageRows
                  .filter((x) => x.period === p)
                  .map((x) => (
                    <article
                      className="entry-card"
                      key={x.id}
                      data-entry-id={x.id}
                    >
                      <div className="entry-card-head">{description(x, true)}</div>
                      <div className="entry-card-side">
                        <strong className="entry-value">{amount(x)}</strong>
                        {status(x)}
                      </div>
                      {actions(x, true)}
                    </article>
                  ))}
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
