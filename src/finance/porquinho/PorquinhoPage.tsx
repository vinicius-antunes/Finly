import { monthLabel } from "@/lib/date-labels";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { MonthPicker } from "@/components/ui/month-picker";
import { Plus, RefreshCw } from "lucide-react";
import { cdi } from "../indicators/cdi";
import { today } from "../entry-system/ui/money";
import type { State } from "../model";
import { useDisplayMoney, usePrivacy } from "../privacy";
import { confirmedYield, netWithdrawal, porquinhoBalance, porquinhoHistory, porquinhoRate, totalPorquinhos,
  type Porquinho } from "./model";
import { dateLabel, Field, movementLabels } from "./fields";
import { allocationTotals, contribution } from "./integrations";
import PorquinhoForm, { type Action } from "./PorquinhoForm";
import PorquinhoSimulator from "./PorquinhoSimulator";
import "./porquinho.css";

const Chart = lazy(() => import("./PorquinhoCharts"));
const noItems: Porquinho[] = [];
type Quote = Awaited<ReturnType<typeof cdi.get>>;
const failures = { timeout: "Tempo limite da consulta excedido.", unavailable: "Banco Central indisponível no momento.",
  "invalid-response": "A resposta do Banco Central não pôde ser validada." };

function CdiPanel({ quote, loading, refresh }: { quote?: Quote; loading: boolean; refresh: () => void }) {
  return <section className="category-panel pig-panel pig-cdi">
    <div>
      <h2>Taxa CDI</h2>
      <div role="status">
        {!quote ? <p className="muted">Consultando o Banco Central…</p> :
          quote.status === "unavailable" ? <p className="muted pig-cdi-off">{failures[quote.issue]} A simulação aceita taxa hipotética.</p> : <>
            <p>{quote.snapshot.quotes.daily.percent.replace(".", ",")}% ao dia · {quote.snapshot.quotes.annualized.percent.replace(".", ",")}% ao ano</p>
            <p className="muted">{quote.source} · Referências diária {dateLabel(quote.snapshot.quotes.daily.referenceDate)} e anualizada {dateLabel(quote.snapshot.quotes.annualized.referenceDate)}.</p>
            {quote.status === "stale" ? <p>Última cotação desatualizada. {quote.issue && failures[quote.issue]}</p> :
              quote.origin === "cache" && <p className="muted">Cotação válida em cache.</p>}
          </>}
      </div>
    </div>
    <Button type="button" variant="outline" disabled={loading} onClick={refresh}>
      <RefreshCw aria-hidden="true" /> {loading ? "Consultando…" : "Atualizar CDI"}
    </Button>
  </section>;
}

function History({ item, period, state, open }: {
  item: Porquinho; period: string; state: State; open: (action: Action) => void;
}) {
  const [filterMonth, setFilterMonth] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [showChart, setShowChart] = useState(false);
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  const rows = useMemo(() => [...porquinhoHistory(item)], [item]);
  const selectedMonth = filterMonth || period;
  const allocation = allocationTotals(item);
  const monthly = contribution(state, item, period, today());
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: false }); }, [item.id]);
  const filtered = rows.filter(row => row.movement.date.startsWith(selectedMonth + "-") &&
    (!kind || row.movement.kind === kind)).reverse();
  const visible = filtered.slice(0, page * 20);
  const undone = new Set(item.movements.flatMap(row => row.kind === "reversal" ? [row.reversesId] : []));
  const chartData = useMemo(() => {
    if (!showChart || hidden) return [];
    const points = new Map<string, Record<string, string | number>>();
    let capital = BigInt(item.openingCents), yieldTotal = 0n;
    const add = (iso: string, balance: number) => points.set(iso, { label: dateLabel(iso).slice(0, 5), balance,
      capital: Number(capital), yield: Number(yieldTotal) });
    if (item.referenceDate.startsWith(selectedMonth + "-")) add(item.referenceDate, item.openingCents);
    for (const row of rows) {
      if (row.posting.kind === "deposit" || row.posting.kind === "withdrawal") capital += BigInt(row.effectCents);
      if (!row.movement.date.startsWith(selectedMonth + "-")) continue;
      yieldTotal += row.yieldEffect;
      add(row.movement.date, row.balanceCents);
    }
    return [...points.values()];
  }, [item.openingCents, item.referenceDate, rows, selectedMonth, hidden, showChart]);
  return <section className="category-panel pig-panel" aria-labelledby="pig-history-heading">
    <div className="pig-section-head">
      <div><h2 id="pig-history-heading" ref={heading} tabIndex={-1}>Histórico do porquinho</h2>
        <p className="muted">{hidden ? "Identificação ocultada" : item.name} · Desde {dateLabel(item.referenceDate)}</p></div>
      <div className="pig-actions">
        {!item.archived && <>
          <Button onClick={() => open({ type: "movement", item })}>Registrar movimentação</Button>
          <Button variant="outline" onClick={() => open({ type: "reconcile", item })}>Conciliar saldo</Button>
        </>}
        <Button variant="outline" onClick={() => open({ type: "edit", item })}>Editar cadastro</Button>
        {(!item.archived || !!item.allocations?.length) && <Button variant="outline" onClick={() => open({ type: "allocate", item })}>Destinar a metas</Button>}
        {!item.archived && <Button variant="outline" onClick={() => open({ type: "plan", item })}>Planejar contribuição</Button>}
        {!item.archived && <Button variant="outline" onClick={() => open({ type: "rate", item })}>Alterar remuneração</Button>}
      </div>
    </div>
    <div className="pig-filters">
      <p>Comprometido <strong>{money(allocation.committed)}</strong> · Livre <strong>{money(allocation.free)}</strong></p>
    </div>
    {!!item.allocations?.length && <ul className="pig-links">
      {item.allocations.map((row, index) => {
        const goal = state.planning?.goals.find(goal => goal.id === row.goalId);
        return <li key={row.goalId}>{hidden ? `Meta ${index + 1}` : goal?.name} · {money(row.amountCents)}
          {goal?.status !== "active" ? " · Inativa, destinação mantida" : ""}</li>;
      })}
    </ul>}
    {monthly && <p>Contribuição de {monthLabel(period)} · {dateLabel(monthly.date)} ·
      Prevista {monthly.expected === null ? "sem referência salarial" : money(monthly.expected)} ·
      Realizada {money(Number(monthly.realized))} ·
      Restante {monthly.remaining === null ? "indisponível" : money(monthly.remaining)}</p>}
    <div className="pig-filters">
      <Field label="Mês do histórico"><MonthPicker type="month" value={selectedMonth} required
        aria-label="Mês do histórico" onChange={event => { setFilterMonth(event.target.value); setPage(1); }} /></Field>
      <Field label="Tipo no histórico"><select value={kind} onChange={event => { setKind(event.target.value); setPage(1); }}>
        <option value="">Todos</option>
        {Object.entries(movementLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></Field>
    </div>
    <details className="pig-details" onToggle={event => setShowChart(event.currentTarget.open)}>
      <summary>Evolução confirmada</summary>
      <p className="muted">O capital considera saldo inicial, aportes e retiradas. Os rendimentos acumulam apenas os lançamentos do mês.</p>
      {hidden ? <p>Gráfico oculto pelo modo privacidade.</p> :
        showChart && <Suspense fallback={<p role="status">Carregando gráfico…</p>}>
          <Chart label="Histórico de saldo, capital e rendimento confirmado" data={chartData} config={{
            balance: { label: "Saldo", color: "var(--primary)" },
            capital: { label: "Capital", color: "var(--muted-foreground)" },
            yield: { label: "Rendimentos do mês", color: "var(--foreground)" },
          }} />
        </Suspense>}
    </details>
    <details className="pig-details">
      <summary>Histórico da remuneração</summary>
      {hidden ? <p>Percentuais ocultos.</p> : <ul>
        {[{ id: "initial", effectiveOn: item.referenceDate, cdiPercent: item.initialCdiPercent }, ...item.rates].map(row =>
          <li key={row.id}>{dateLabel(row.effectiveOn)} · {row.cdiPercent === null ? "Sem rendimento" : `${row.cdiPercent}% do CDI`}</li>)}
      </ul>}
    </details>
    {visible.length ? <div className="table-scroll" role="region" aria-label="Movimentações do porquinho" tabIndex={0}>
      <table className="entries-table">
        <thead><tr><th scope="col">Data e classificação</th><th scope="col">Movimentação</th><th scope="col">Saldo</th><th scope="col">Ações</th></tr></thead>
        <tbody>{visible.map(({ movement, posting, effectCents, balanceCents }) => {
          const account = state.entryLedger?.accounts.find(row => row.id === posting.accountId);
          return <tr key={movement.id}>
            <td>{dateLabel(movement.date)}<small>{movementLabels[movement.kind]}
              {movement.kind === "reversal" ? ` de ${movementLabels[posting.kind].toLowerCase()}` : undone.has(movement.id) ? " · Estornada" : ""}</small>
              {account && <small>{hidden ? "Conta vinculada" : account.name}</small>}
              {movement.note && !hidden && <small>{movement.note}</small>}
            </td>
            <td>{money(effectCents)}
              {posting.withholding && <small>Líquido {money(netWithdrawal(posting))}
                {" · Imposto "}{money(posting.withholding.taxCents)}{" · Taxa "}{money(posting.withholding.feeCents)}</small>}
            </td>
            <td>{money(balanceCents)}</td>
            <td>{movement.kind !== "reversal" && !item.archived && !undone.has(movement.id) &&
              <Button variant="ghost" onClick={() => open({ type: "reverse", item, original: movement })}>Estornar</Button>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div> : <p className="muted">Nenhuma movimentação para os filtros selecionados.</p>}
    {visible.length < filtered.length && <Button variant="outline" onClick={() => setPage(value => value + 1)}>Mais movimentações</Button>}
  </section>;
}

export default function PorquinhoPage({ state, period, selectedId, snapshot, onSaved }: {
  state: State; period: string; selectedId?: string; snapshot: string | null; onSaved: (state: State, serialized: string) => void;
}) {
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  const [action, setAction] = useState<Action>();
  const [selected, setSelected] = useState(selectedId);
  useEffect(() => { if (selectedId) setSelected(selectedId); }, [selectedId]);
  const [view, setView] = useState<"records" | "simulator">("records");
  const [quote, setQuote] = useState<Quote>();
  const [loading, setLoading] = useState(true);
  const items = state.porquinhos?.items ?? noItems;
  const selectedItem = items.find(item => item.id === selected);
  const totals = useMemo(() => ({ saved: totalPorquinhos(state.porquinhos), yield: confirmedYield(items, period) }),
    [items, state.porquinhos, period]);
  useEffect(() => {
    let mounted = true;
    void cdi.get().then(result => { if (mounted) { setQuote(result); setLoading(false); } });
    return () => { mounted = false; };
  }, []);

  return <div className="pig-page">
    <section className="category-panel pig-panel pig-summary" aria-label="Saldos do Porquinho">
      <dl><div><dt>Total guardado</dt><dd><span data-testid="pig-total">{money(totals.saved)}</span><small>Inclui porquinhos arquivados</small></dd></div>
        <div><dt>Rendimentos confirmados</dt><dd>{money(totals.yield)}<small>{monthLabel(period)} · Após descontos vinculados registrados</small></dd></div></dl>
      <div className="pig-actions">
        <Button variant="outline" aria-pressed={view === "simulator"} onClick={() => setView(value => value === "records" ? "simulator" : "records")}>
          {view === "records" ? "Simular e comparar" : "Voltar aos porquinhos"}
        </Button>
        <Button onClick={() => setAction({ type: "create" })}><Plus aria-hidden="true" /> Novo porquinho</Button>
      </div>
    </section>
    <CdiPanel quote={quote} loading={loading} refresh={() => {
      setLoading(true);
      void cdi.refresh().then(result => { setQuote(result); setLoading(false); });
    }} />
    {view === "records" ? <>
      <section className="category-panel pig-panel" aria-label="Porquinhos cadastrados">
        <h2>Porquinhos cadastrados</h2>
        {items.length ? <ul className="pig-list">
          {[...items].sort((a, b) => Number(a.archived) - Number(b.archived)).map((item, index) => {
            const rate = item.referenceDate > today() ? null : porquinhoRate(item, today());
            return <li key={item.id} data-testid="pig-item">
              <div><h3>{hidden ? `Porquinho ${index + 1}` : item.name}</h3>
                <p className="muted">{hidden ? "Instituição ocultada" : item.institution} · {item.archived ? "Arquivado" : "Ativo"}</p></div>
              <div><strong data-testid="pig-balance">{money(porquinhoBalance(item))}</strong>
                <p className="muted">{hidden ? "Remuneração ocultada" : item.referenceDate > today() ? "Vigência futura" : rate === null ? "Sem rendimento" : `${rate}% do CDI`}</p></div>
              <div className="pig-actions">
                <Button variant="outline" aria-pressed={selected === item.id} onClick={() => setSelected(value => value === item.id ? undefined : item.id)}>Ver histórico</Button>
                <Button variant="ghost" onClick={() => setAction({ type: "archive", item })}>{item.archived ? "Reativar" : "Arquivar"}</Button>
              </div>
            </li>;
          })}
        </ul> : <Empty title="Nenhum porquinho cadastrado" description="Cadastre um porquinho para acompanhar uma reserva."
          action={<Button variant="outline" onClick={() => setAction({ type: "create" })}>Criar primeiro porquinho</Button>} />}
      </section>
      {selectedItem && <History key={selectedItem.id} item={selectedItem} period={period} state={state} open={setAction} />}
    </> : <PorquinhoSimulator quote={quote} capital={selectedItem && porquinhoBalance(selectedItem)}
      contracted={selectedItem && porquinhoRate(selectedItem, selectedItem.referenceDate > today() ? selectedItem.referenceDate : today())} />}
    {action && <PorquinhoForm period={period} action={action} state={state} snapshot={snapshot} onClose={() => setAction(undefined)} onSaved={onSaved} />}
  </div>;
}
