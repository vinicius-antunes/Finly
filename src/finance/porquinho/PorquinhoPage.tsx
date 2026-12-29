import { monthLabel } from "@/lib/date-labels";
import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { MonthPicker } from "@/components/ui/month-picker";
import { ChevronLeft, ChevronRight, Plus, RefreshCw } from "lucide-react";
import { ProgressBar } from "@/components/tremor/ProgressBar";
import { totalInvestments } from "../investments/model";
import { cdi } from "../indicators/cdi";
import { today } from "../entry-system/ui/money";
import type { State } from "../model";
import { useDisplayMoney, usePrivacy } from "../privacy";
import { confirmedYield, netWithdrawal, porquinhoBalance, porquinhoHistory, porquinhoRate, totalPorquinhos,
  type Porquinho } from "./model";
import { dateLabel, Field, movementLabels } from "./fields";
import { allocationTotals, contribution, goalOf, goalProgress } from "./integrations";
import { balance as goalBalance } from "../planning/data";
import { forecast } from "../planning/rules";
import { pigKinds } from "./kinds";
import PorquinhoQuick, { latestMoves, type QuickAction, type Saved } from "./PorquinhoQuick";
import PorquinhoForm, { type Action } from "./PorquinhoForm";
import PorquinhoSimulator from "./PorquinhoSimulator";
import "./porquinho.css";

const Chart = lazy(() => import("./PorquinhoCharts"));
const noItems: Porquinho[] = [];
const shortLabels: typeof movementLabels = { ...movementLabels, deposit: "Guardado", withdrawal: "Resgatado",
  "yield-gross": "Rendimento bruto", "yield-net": "Rendimento" };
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
    </div>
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

function Detail({ item, period, state, open, quick, back }: {
  item: Porquinho; period: string; state: State; open: (action: Action) => void; quick: (action: QuickAction) => void; back: () => void;
}) {
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  const [more, setMore] = useState(false);
  const { icon: Icon } = pigKinds[item.icon ?? "other"];
  const goal = goalOf(state, item);
  const saved = porquinhoBalance(item);
  const yielded = confirmedYield([item], period);
  const progress = goal ? Number(goalProgress(state, goal)) : 0;
  const rate = item.referenceDate > today() ? null : porquinhoRate(item, today());
  const allocation = allocationTotals(item);
  const monthly = contribution(state, item, period, today());
  const undone = new Set(item.movements.flatMap(row => row.kind === "reversal" ? [row.reversesId] : []));
  const arrival = goal && goal.monthly > 0 && progress < goal.target ? forecast(goal, today().slice(0, 7), progress).period : null;
  const option = (label: string, help: string, action: () => void) => <button type="button" className="pig-line" aria-label={label} onClick={action}>
    <span>{label}<small>{help}</small></span><ChevronRight aria-hidden="true" /></button>;
  return <>
    <section className="category-panel pig-panel pig-detail" aria-label="Porquinho selecionado">
      <div className="pig-detail-head">
        <button type="button" className="pig-back" aria-label="Voltar aos porquinhos" onClick={back}><ChevronLeft aria-hidden="true" /></button>
        <span className="pig-icon" aria-hidden="true"><Icon /></span>
        <div><h2 id="pig-detail-heading" tabIndex={-1}>{hidden ? "Porquinho" : item.name}</h2>
          <p className="muted">{hidden ? "Instituição ocultada" : <>{item.institution}{rate !== null && ` · ${rate}% do CDI`}</>}{item.archived && " · Arquivado"}</p></div>
      </div>
      <div><strong className="pig-big" data-testid="pig-detail-balance">{money(saved)}</strong>
        {yielded > 0 && <p className="pig-yield">Rendeu {money(yielded)} em {monthLabel(period)}</p>}</div>
      {goal && <div className="pig-goal">
        {!hidden && <ProgressBar value={Math.min(100, (progress / goal.target) * 100)} aria-label={`Progresso de ${item.name}`} />}
        <p><span>{progress >= goal.target ? "Meta atingida" : <>Faltam {money(goal.target - progress)}</>}</span>
          <span className="muted">Meta de {money(goal.target)}</span></p>
        {arrival && <p className="muted">Guardando {money(goal.monthly)} por mês, você chega lá em {monthLabel(arrival)}.</p>}
        {progress !== saved && <p className="muted">A meta também conta {money(progress - saved)} guardados em outro lugar.</p>}
      </div>}
      {!item.archived ? <>
        <div className="pig-main">
          <Button onClick={() => quick({ type: "deposit", item })}>Guardar</Button>
          <Button variant="outline" disabled={!saved} onClick={() => quick({ type: "withdrawal", item })}>Resgatar</Button>
        </div>
        {option("Atualizar saldo", "Informe o saldo do banco e o Finly calcula o rendimento", () => quick({ type: "update", item }))}
      </> : <p className="muted">Reative o porquinho para voltar a movimentar.</p>}
      <details className="pig-more"><summary>Mais opções</summary>
        {option("Editar cadastro", "Nome, ícone, banco e meta", () => quick({ type: "edit", item }))}
        {option(more ? "Fechar histórico" : "Histórico completo", "Com filtro por mês e tipo, gráfico e estorno", () => setMore(!more))}
        {!item.archived && option("Planejar contribuição", "Lembrete para guardar todo mês", () => open({ type: "plan", item }))}
        {!item.goalId && (!item.archived || !!item.allocations?.length) &&
          option("Destinar a metas", "Divide o saldo entre metas de Planejamentos", () => open({ type: "allocate", item }))}
        {!item.archived && <>
          {option("Registrar movimentação", "Imposto, taxa, ajuste ou resgate com desconto", () => open({ type: "movement", item }))}
          {option("Conciliar saldo", "Atualiza o saldo com data, classificação e justificativa", () => open({ type: "reconcile", item }))}
          {option("Alterar remuneração", "Percentual do CDI a partir de uma data", () => open({ type: "rate", item }))}
        </>}
        {option(item.archived ? "Reativar" : "Arquivar", item.archived ? "Volta a aceitar movimentações" : "O saldo e o histórico continuam guardados",
          () => open({ type: "archive", item }))}
      </details>
      {!!item.allocations?.length && <div>
        <p>Comprometido <strong>{money(allocation.committed)}</strong> · Livre <strong>{money(allocation.free)}</strong></p>
        <ul className="pig-links">
          {item.allocations.map((row, index) => {
            const target = state.planning?.goals.find(one => one.id === row.goalId);
            return <li key={row.goalId}>{hidden ? `Meta ${index + 1}` : target?.name} · {money(row.amountCents)}
              {target?.status !== "active" ? " · Inativa, destinação mantida" : ""}</li>;
          })}
        </ul></div>}
      {monthly && <p>Contribuição de {monthLabel(period)} · {dateLabel(monthly.date)} ·
        Prevista {monthly.expected === null ? "sem referência salarial" : money(monthly.expected)} ·
        Realizada {money(Number(monthly.realized))} ·
        Restante {monthly.remaining === null ? "indisponível" : money(monthly.remaining)}</p>}
      <div className="pig-latest">
        <h3>Últimas movimentações</h3>
        {item.movements.length ? <ul>{latestMoves(item).map(({ movement, posting, effectCents }) => {
          const account = state.entryLedger?.accounts.find(row => row.id === posting.accountId);
          return <li key={movement.id}><span>{shortLabels[movement.kind]}{undone.has(movement.id) && " (estornado)"}
            <small>{dateLabel(movement.date)}{account && !hidden && ` · ${account.name}`}</small></span><strong>{effectCents > 0 && "+ "}{money(effectCents)}</strong></li>;
        })}</ul> : <p className="muted">Nada movimentado ainda.</p>}
      </div>
    </section>
    {more && <History item={item} period={period} state={state} open={open} />}
  </>;
}

export default function PorquinhoPage({ state, period, selectedId, bringGoal, snapshot, onSaved }: {
  state: State; period: string; selectedId?: string; bringGoal?: string; snapshot: string | null; onSaved: Saved;
}) {
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  const [action, setAction] = useState<Action>();
  const [quick, setQuick] = useState<QuickAction | undefined>(() => bringGoal ? { type: "bring", goalId: bringGoal } : undefined);
  const [selected, setSelected] = useState(selectedId);
  useEffect(() => { if (selectedId) setSelected(selectedId); }, [selectedId]);
  const [view, setView] = useState<"records" | "simulator">("records");
  const [quote, setQuote] = useState<Quote>();
  const [loading, setLoading] = useState(true);
  const list = useRef<HTMLUListElement>(null);
  const slide = useSlidingSelection("fill");
  const listRef = useCallback((node: HTMLUListElement | null) => { list.current = node; return slide(node); }, [slide]);
  const items = state.porquinhos?.items ?? noItems;
  const sorted = useMemo(() => [...items].sort((a, b) => Number(a.archived) - Number(b.archived)), [items]);
  // On a wide screen the first one is already open; on the phone the list comes first.
  const current = items.find(item => item.id === selected) ?? sorted[0];
  const chosen = items.some(item => item.id === selected);
  const totals = useMemo(() => ({ saved: totalPorquinhos(state.porquinhos), yield: confirmedYield(items, period) }),
    [items, state.porquinhos, period]);
  const applied = useMemo(() => totalInvestments(state.investments), [state.investments]);
  const waiting = (state.planning?.goals ?? []).filter(goal => ["active", "paused"].includes(goal.status) &&
    goalBalance(goal) > 0 && !items.some(item => item.goalId === goal.id));
  useEffect(() => {
    let mounted = true;
    void cdi.get().then(result => { if (mounted) { setQuote(result); setLoading(false); } });
    return () => { mounted = false; };
  }, []);
  function choose(id: string) {
    setSelected(id);
    requestAnimationFrame(() => {
      const heading = document.getElementById("pig-detail-heading");
      heading?.focus({ preventScroll: true });
      if (window.matchMedia("(max-width: 900px)").matches) heading?.scrollIntoView({ block: "center" });
    });
  }
  const saved: Saved = (next, serialized, notice) => {
    const known = new Set(items.map(item => item.id));
    const created = next.porquinhos?.items.find(item => !known.has(item.id));
    onSaved(next, serialized, notice);
    if (created) choose(created.id);
  };

  return <div className="pig-page">
    {view === "simulator" ? <>
      <Button variant="outline" className="pig-leave" onClick={() => setView("records")}>Voltar aos porquinhos</Button>
      <CdiPanel quote={quote} loading={loading} refresh={() => {
        setLoading(true);
        void cdi.refresh().then(result => { setQuote(result); setLoading(false); });
      }} />
      <PorquinhoSimulator quote={quote} capital={current && porquinhoBalance(current)}
        contracted={current && porquinhoRate(current, current.referenceDate > today() ? current.referenceDate : today())} />
    </> : <div className="pig-cols" data-open={chosen || undefined}>
      <section className="category-panel pig-panel pig-overview" aria-label="Porquinhos cadastrados">
        <div className="pig-top">
          <div><p className="muted">Total guardado</p>
            <strong className="pig-big" data-testid="pig-total">{money(totals.saved)}</strong>
            {totals.yield !== 0 && <p className="pig-yield">{totals.yield > 0 ? "Rendeu" : "Rendimento de"} {money(totals.yield)} em {monthLabel(period)}</p>}
            {applied > 0 && <p className="muted">{money(totals.saved + applied)} somando as aplicações</p>}</div>
          <Button onClick={() => setQuick({ type: "new" })}><Plus aria-hidden="true" /> Novo porquinho</Button>
        </div>
        {items.length ? <ul className="pig-cards" ref={listRef}>
          {sorted.map((item, index) => {
            const { icon: Icon } = pigKinds[item.icon ?? "other"];
            const goal = goalOf(state, item);
            const percent = goal ? Math.floor(Number(goalProgress(state, goal)) / goal.target * 100) : 0;
            return <li key={item.id} data-testid="pig-item"><button type="button" aria-pressed={current?.id === item.id} data-chosen={chosen || undefined}
              onClick={() => choose(item.id)}>
              <span className="pig-icon" aria-hidden="true"><Icon /></span>
              <span className="pig-name">{hidden ? `Porquinho ${index + 1}` : item.name}</span>
              <strong data-testid="pig-balance">{money(porquinhoBalance(item))}</strong>
              <small>{hidden ? "Detalhes ocultados" : goal ? <>{Math.min(100, percent)}% de {money(goal.target)}</> : item.institution}{item.archived && " · Arquivado"}</small>
              {goal && !hidden && <span className="pig-track" aria-hidden="true"><i style={{ width: `${Math.min(100, percent)}%` }} /></span>}
            </button></li>;
          })}
        </ul> : <Empty title="Nenhum porquinho cadastrado" description="Cadastre um porquinho para guardar dinheiro para um objetivo."
          action={<Button variant="outline" onClick={() => setQuick({ type: "new" })}>Criar primeiro porquinho</Button>} />}
        {waiting.map((goal, index) => <div key={goal.id} className="pig-offer">
          <p><strong>{hidden ? `Meta ${index + 1}` : goal.name}: {money(goalBalance(goal))}</strong>
            <small>Está no cofrinho da meta, em Planejamentos.</small></p>
          <Button variant="outline" aria-label={hidden ? "Trazer meta" : `Trazer ${goal.name}`} onClick={() => setQuick({ type: "bring", goalId: goal.id })}>Trazer</Button>
        </div>)}
        <Button variant="ghost" className="pig-leave" onClick={() => setView("simulator")}>Simular e comparar</Button>
      </section>
      {current && <div className="pig-side"><Detail key={current.id} item={current} period={period} state={state} open={setAction} quick={setQuick}
        back={() => {
          const id = current.id;
          setSelected(undefined);
          requestAnimationFrame(() => list.current?.querySelectorAll("button")[sorted.findIndex(item => item.id === id)]?.focus());
        }} /></div>}
    </div>}
    {action && <PorquinhoForm period={period} action={action} state={state} snapshot={snapshot} onClose={() => setAction(undefined)} onSaved={onSaved} />}
    {quick && <PorquinhoQuick action={quick} state={state} snapshot={snapshot} onClose={() => setQuick(undefined)} onSaved={saved} />}
  </div>;
}
