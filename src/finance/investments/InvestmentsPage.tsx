import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, RefreshCw, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { Empty } from "@/components/ui/empty";
import type { State } from "../model";
import { useDisplayMoney, usePrivacy } from "../privacy";
import { dateLabel } from "../porquinho/fields";
import "../porquinho/porquinho.css";
import { cdi } from "../indicators/cdi";
import { indicators } from "../indicators/sgs";
import { today } from "../entry-system/ui/money";
import { estimate, ratesFrom, type Estimate } from "./returns";
import InvestmentForm, { type Action } from "./InvestmentForm";
import InvestmentSimulator from "./InvestmentSimulator";
import { indexLabel, movementLabels, productLabel } from "./labels";
import { informedBalance, investedCents, investmentHistory, netWithdrawal, products, totalInvestments,
  type Investment, type Product } from "./model";

const noItems: Investment[] = [];

type Quotes = { cdi?: Awaited<ReturnType<typeof cdi.get>>; sgs?: Awaited<ReturnType<typeof indicators.get>> };

/** Conta da estimativa, linha por linha, do bruto ao que cairia na conta. */
function Breakdown({ item, value }: { item: Investment; value?: Estimate }) {
  const money = useDisplayMoney();
  if (!informedBalance(item).cents) return null;
  if (!value) return <p className="muted">Consultando índices…</p>;
  if (value.status === "unavailable") return <p className="muted">Estimativa indisponível · {value.reason}</p>;
  const invested = investedCents(item), gain = value.grossCents - invested;
  const line = (label: string, cents: number, sign = "") => <div><dt>{label}</dt><dd>{sign}{money(cents)}</dd></div>;
  return <div className="inv-estimate" data-testid="investment-breakdown">
    <h3>Se resgatar hoje <small>estimativa</small></h3>
    <dl>
      {line(item.movements.some(row => row.kind === "withdrawal") ? "Aplicado, menos resgates" : "Aplicado", invested)}
      {line("Rendimento", gain, gain > 0 ? "+ " : "")}
      {value.irPercent ? line(`Imposto de renda (${String(value.irPercent).replace(".", ",")}%)`, value.irCents, "- ") : null}
      {value.iofCents ? line("IOF", value.iofCents, "- ") : null}
      {value.custodyCents ? line("Custódia", value.custodyCents, "- ") : null}
      <div className="inv-net"><dt>Você recebe</dt><dd>{money(value.netCents)}</dd></div>
    </dl>
    <p className="muted">Usa o índice{value.referenceDate ? ` de ${dateLabel(value.referenceDate)}` : " mais recente"} para todo o período. O saldo do extrato sempre prevalece.</p>
  </div>;
}

function Detail({ item, state, open, estimated, back }: {
  item: Investment; state: State; open: (action: Action) => void; estimated?: Estimate; back: () => void;
}) {
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  const balance = informedBalance(item);
  const rows = useMemo(() => [...investmentHistory(item)].reverse(), [item]);
  const undone = new Set(item.movements.flatMap(row => row.kind === "reversal" ? [row.reversesId] : []));
  const option = (label: string, help: string, action: () => void) => <button type="button" className="pig-line" aria-label={label} onClick={action}>
    <span>{label}<small>{help}</small></span><ChevronRight aria-hidden="true" /></button>;
  return <section className="category-panel pig-panel pig-detail" aria-labelledby="investment-detail-heading">
    <div className="pig-detail-head">
      <button type="button" className="pig-back" aria-label="Voltar aos investimentos" onClick={back}><ChevronLeft aria-hidden="true" /></button>
      <span className="pig-icon" aria-hidden="true"><TrendingUp /></span>
      <div><h2 id="investment-detail-heading" tabIndex={-1}>{hidden ? "Investimento" : item.name}</h2>
        <p className="muted">{productLabel(item)} · {hidden ? "Instituição ocultada" : <>{item.institution} · {indexLabel(item.index)}</>}{item.archived && " · Arquivado"}</p></div>
    </div>
    <div><strong className="pig-big">{money(balance.cents)}</strong>
      <p className="muted">{balance.statementDate ? `Pelo extrato de ${dateLabel(balance.statementDate)}` : "Valor aplicado, ainda sem extrato"}</p></div>
    {!item.archived ? <>
      <div className="pig-main">
        <Button onClick={() => open({ type: "deposit", item })}>Aplicar</Button>
        <Button variant="outline" onClick={() => open({ type: "withdrawal", item })}>Resgatar</Button>
      </div>
      {option("Atualizar saldo", "Informe o saldo que aparece no extrato", () => open({ type: "statement", item }))}
    </> : <p className="muted">Reative o investimento para voltar a movimentar.</p>}
    <details className="pig-more"><summary>Mais opções</summary>
      {option("Editar cadastro", "Nome, instituição, taxa e vencimento", () => open({ type: "edit", item }))}
      {option(item.archived ? "Reativar" : "Arquivar", item.archived ? "Volta a aceitar movimentações" : "O saldo e o histórico continuam guardados", () => open({ type: "archive", item }))}
    </details>
    <Breakdown item={item} value={estimated} />
    <dl className="inv-facts">
      <div><dt>Desde</dt><dd>{dateLabel(item.startDate)}</dd></div>
      <div><dt>Vencimento</dt><dd>{item.maturityDate ? dateLabel(item.maturityDate) : "Sem data"}</dd></div>
      <div><dt>Resgate</dt><dd>{item.liquidity === "diaria" ? "Qualquer dia" : "No vencimento"}</dd></div>
    </dl>
    {!!item.statements.length && <details className="pig-details">
      <summary>Saldos informados</summary>
      <ul>{[...item.statements].reverse().map(row => <li key={row.id}>{dateLabel(row.date)} · {money(row.balanceCents)}</li>)}</ul>
    </details>}
    <div className="pig-latest">
      <h3>Movimentações</h3>
      {rows.length ? <ul>{rows.map(({ movement, posting, effectCents }) => {
        const account = state.entryLedger?.accounts.find(row => row.id === posting.accountId);
        return <li key={movement.id}><span>{movementLabels[movement.kind]}{undone.has(movement.id) && " (estornada)"}
          <small>{dateLabel(movement.date)}{account && !hidden && ` · ${account.name}`}{movement.note && !hidden && ` · ${movement.note}`}</small>
          {posting.withholding && <small>Líquido {money(netWithdrawal(posting))}</small>}</span>
          <strong data-in={effectCents > 0 || undefined}>{effectCents > 0 && "+ "}{money(effectCents)}</strong>
          {movement.kind !== "reversal" && !item.archived && !undone.has(movement.id) &&
            <Button variant="ghost" onClick={() => open({ type: "reverse", item, original: movement })}>Estornar</Button>}</li>;
      })}</ul> : <p className="muted">Nenhuma aplicação registrada.</p>}
    </div>
  </section>;
}

export default function InvestmentsPage({ state, snapshot, onSaved }: {
  state: State; snapshot: string | null; onSaved: (state: State, serialized: string) => void;
}) {
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  const [action, setAction] = useState<Action>();
  const [selected, setSelected] = useState<string>();
  const [view, setView] = useState<"records" | "simulator">("records");
  const items = state.investments?.items ?? noItems;
  const selectedItem = items.find(item => item.id === selected);
  const byProduct = useMemo(() => {
    const totals = new Map<Product, number>();
    for (const item of items) totals.set(item.product, (totals.get(item.product) ?? 0) + informedBalance(item).cents);
    return [...totals].sort(([a], [b]) => Object.keys(products).indexOf(a) - Object.keys(products).indexOf(b));
  }, [items]);
  const invested = useMemo(() => items.reduce((sum, item) => sum + investedCents(item), 0), [items]);
  const [quotes, setQuotes] = useState<Quotes>();
  const [loading, setLoading] = useState(true);
  const load = (manual: boolean) => {
    setLoading(true);
    return Promise.all([manual ? cdi.refresh() : cdi.get(), manual ? indicators.refresh() : indicators.get()])
      .then(([cdiResult, sgs]) => { setQuotes({ cdi: cdiResult, sgs }); setLoading(false); });
  };
  useEffect(() => {
    let mounted = true;
    void Promise.all([cdi.get(), indicators.get()]).then(([cdiResult, sgs]) => {
      if (mounted) { setQuotes({ cdi: cdiResult, sgs }); setLoading(false); }
    });
    return () => { mounted = false; };
  }, []);
  const rates = useMemo(() => quotes && ratesFrom(quotes.cdi, quotes.sgs), [quotes]);
  const estimates = useMemo(() => {
    if (!rates) return new Map<string, Estimate>();
    const now = today();
    return new Map(items.map(item => [item.id, estimate(item, now, rates)]));
  }, [items, rates]);
  const estimatedTotal = [...estimates.values()].every(row => row.status === "estimated") && estimates.size ?
    [...estimates.values()].reduce((sum, row) => sum + (row.status === "estimated" ? row.netCents : 0), 0) : undefined;
  const stale = quotes && (quotes.cdi?.status !== "current" || quotes.sgs?.status !== "current");

  const list = useRef<HTMLUListElement>(null);
  const slide = useSlidingSelection("fill");
  const listRef = useCallback((node: HTMLUListElement | null) => { list.current = node; return slide(node); }, [slide]);
  function choose(id: string) {
    setSelected(id);
    requestAnimationFrame(() => {
      const heading = document.getElementById("investment-detail-heading");
      heading?.focus({ preventScroll: true });
      if (window.matchMedia("(max-width: 900px)").matches) heading?.scrollIntoView({ block: "center" });
    });
  }
  const saved = (next: State, serialized: string) => {
    const created = next.investments?.items.find(item => !items.some(old => old.id === item.id));
    onSaved(next, serialized);
    if (created) choose(created.id);
  };
  const sorted = [...items].sort((a, b) => Number(a.archived) - Number(b.archived));
  const current = selectedItem ?? sorted[0];
  const total = totalInvestments(state.investments);
  const indexDate = quotes?.cdi && quotes.cdi.status !== "unavailable" ? quotes.cdi.snapshot.quotes.daily.referenceDate : undefined;
  return <div className="pig-page">
    {view === "simulator" ? <>
      <button type="button" className="pig-return" onClick={() => setView("records")}><ChevronLeft aria-hidden="true" /> Aplicações</button>
      <InvestmentSimulator rates={rates} stale={stale} />
    </> : <div className="pig-cols" data-open={selectedItem ? true : undefined}>
      <section className="category-panel pig-panel pig-overview" aria-label="Investimentos cadastrados">
        <div className="pig-top">
          <div><p className="muted">Saldo das aplicações</p>
            <strong className="pig-big" data-testid="investments-total">{money(total)}</strong>
            {estimatedTotal !== undefined && <p className="pig-yield">Cerca de <span data-testid="investments-estimate">{money(estimatedTotal)}</span> se resgatar tudo hoje</p>}
            {items.length > 0 && <p className="muted">{money(invested)} aplicados, menos os resgates</p>}</div>
          <Button onClick={() => setAction({ type: "create" })}><Plus aria-hidden="true" /> Novo investimento</Button>
        </div>
        {items.length ? <ul className="pig-cards inv-cards" ref={listRef}>
          {sorted.map((item, index) => {
            const value = estimates.get(item.id), balance = informedBalance(item).cents;
            return <li key={item.id} data-testid="investment-item"><button type="button" aria-pressed={current?.id === item.id} data-chosen={selectedItem ? true : undefined}
              onClick={() => choose(item.id)}>
              <span className="pig-icon" aria-hidden="true"><TrendingUp /></span>
              <span className="pig-name">{hidden ? `Investimento ${index + 1}` : item.name}</span>
              <strong data-testid="investment-balance">{money(balance)}</strong>
              <small className="inv-sub"><span>{productLabel(item)}{!hidden && ` · ${indexLabel(item.index)}`}{item.archived && " · Arquivado"}</span>
                {value?.status === "estimated" && value.gainCents > 0 && <span className="pig-yield">+ {money(value.gainCents)}</span>}</small>
            </button></li>;
          })}
        </ul> : <Empty title="Nenhum investimento cadastrado" description="Cadastre um investimento para acompanhar aplicações, resgates e o saldo de cada instituição."
          action={<Button variant="outline" onClick={() => setAction({ type: "create" })}>Criar primeiro investimento</Button>} />}
        {byProduct.length > 1 && <details className="pig-details"><summary>Ver por tipo</summary>
          <dl className="inv-lines">{byProduct.map(([product, cents]) => <div key={product}><dt>{products[product]}</dt>
            <dd>{!hidden && total > 0 && <small>{Math.round(cents / total * 100)}%</small>} {money(cents)}</dd></div>)}</dl></details>}
        <div className="pig-foot-row">
          <Button variant="ghost" onClick={() => setView("simulator")}>Simular e comparar</Button>
          <button type="button" className="inv-index" disabled={loading} onClick={() => void load(true)}>
            {loading ? "Consultando índices…" : indexDate ? `Índices de ${dateLabel(indexDate)}` : "Índices indisponíveis"}{!loading && indexDate && stale && " (desatualizados)"}
            <span className="sr-only">Atualizar índices</span> <RefreshCw aria-hidden="true" /></button>
        </div>
      </section>
      {current && <div className="pig-side"><Detail key={current.id} item={current} state={state} open={setAction} estimated={estimates.get(current.id)} back={() => {
          const id = current.id;
          setSelected(undefined);
          requestAnimationFrame(() => list.current?.querySelectorAll("button")[sorted.findIndex(item => item.id === id)]?.focus());
        }} /></div>}
    </div>}
    {action && <InvestmentForm action={action} state={state} snapshot={snapshot} onClose={() => setAction(undefined)} onSaved={saved} />}
  </div>;
}
