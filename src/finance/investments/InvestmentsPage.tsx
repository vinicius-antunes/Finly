import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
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

function EstimateLine({ value }: { value?: Estimate }) {
  const money = useDisplayMoney();
  if (!value) return <p className="muted">Consultando índices…</p>;
  if (value.status === "unavailable") return <p className="muted">Estimativa indisponível · {value.reason}</p>;
  return <p className="muted" data-testid="investment-estimate">Estimado hoje {money(value.grossCents)} · líquido se resgatar {money(value.netCents)}
    {value.referenceDate ? ` · índice de ${dateLabel(value.referenceDate)}` : ""}</p>;
}

function Breakdown({ value }: { value?: Estimate }) {
  const money = useDisplayMoney();
  if (!value || value.status === "unavailable") return null;
  return <p data-testid="investment-breakdown">Estimativa de hoje: bruto <strong>{money(value.grossCents)}</strong> · rendimento {money(value.gainCents)}
    {value.iofCents ? ` · IOF ${money(value.iofCents)}` : ""}
    {value.irPercent ? ` · IR ${String(value.irPercent).replace(".", ",")}% ${money(value.irCents)}` : " · Isento de IR"}
    {value.custodyCents ? ` · custódia ${money(value.custodyCents)}` : ""} · líquido se resgatar <strong>{money(value.netCents)}</strong></p>;
}

function History({ item, state, open, estimated }: { item: Investment; state: State; open: (action: Action) => void; estimated?: Estimate }) {
  const { hidden } = usePrivacy();
  const money = useDisplayMoney();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: false }); }, [item.id]);
  const rows = useMemo(() => [...investmentHistory(item)].reverse(), [item]);
  const undone = new Set(item.movements.flatMap(row => row.kind === "reversal" ? [row.reversesId] : []));
  return <section className="category-panel pig-panel" aria-labelledby="investment-history-heading">
    <div className="pig-section-head">
      <div><h2 id="investment-history-heading" ref={heading} tabIndex={-1}>Histórico do investimento</h2>
        <p className="muted">{hidden ? "Identificação ocultada" : item.name} · Desde {dateLabel(item.startDate)}
          {item.maturityDate ? ` · Vence em ${dateLabel(item.maturityDate)}` : ""}</p></div>
      <div className="pig-actions">
        {!item.archived && <>
          <Button onClick={() => open({ type: "deposit", item })}>Aplicar</Button>
          <Button variant="outline" onClick={() => open({ type: "withdrawal", item })}>Resgatar</Button>
          <Button variant="outline" onClick={() => open({ type: "statement", item })}>Registrar saldo do extrato</Button>
        </>}
        <Button variant="outline" onClick={() => open({ type: "edit", item })}>Editar cadastro</Button>
      </div>
    </div>
    <p>Aplicado líquido <strong>{money(investedCents(item))}</strong> · {hidden ? "Rentabilidade ocultada" : indexLabel(item.index)} ·
      {item.tax === "isento" ? " Isento de IR" : " IR pela tabela regressiva"} · Liquidez {item.liquidity === "diaria" ? "diária" : "no vencimento"}</p>
    <Breakdown value={estimated} />
    <p className="muted">A estimativa aplica o índice mais recente a todo o período e conta só dias úteis sem feriados. O saldo do extrato sempre prevalece.</p>
    {!!item.statements.length && <details className="pig-details">
      <summary>Saldos informados</summary>
      <ul>{[...item.statements].reverse().map(row => <li key={row.id}>{dateLabel(row.date)} · {money(row.balanceCents)}</li>)}</ul>
    </details>}
    {rows.length ? <div className="table-scroll" role="region" aria-label="Movimentações do investimento" tabIndex={0}>
      <table className="entries-table">
        <thead><tr><th scope="col">Data e tipo</th><th scope="col">Valor</th><th scope="col">Ações</th></tr></thead>
        <tbody>{rows.map(({ movement, posting, effectCents }) => {
          const account = state.entryLedger?.accounts.find(row => row.id === posting.accountId);
          return <tr key={movement.id}>
            <td>{dateLabel(movement.date)}<small>{movementLabels[movement.kind]}
              {movement.kind === "reversal" ? ` de ${movementLabels[posting.kind].toLowerCase()}` : undone.has(movement.id) ? " · Estornada" : ""}</small>
              {account && <small>{hidden ? "Conta vinculada" : account.name}</small>}
              {movement.note && !hidden && <small>{movement.note}</small>}
            </td>
            <td>{money(effectCents)}
              {posting.withholding && <small>Líquido {money(netWithdrawal(posting))}
                {posting.withholding.taxCents ? ` · Imposto ${money(posting.withholding.taxCents)}` : ""}
                {posting.withholding.feeCents ? ` · Taxa ${money(posting.withholding.feeCents)}` : ""}</small>}
            </td>
            <td>{movement.kind !== "reversal" && !item.archived && !undone.has(movement.id) &&
              <Button variant="ghost" onClick={() => open({ type: "reverse", item, original: movement })}>Estornar</Button>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div> : <p className="muted">Nenhuma aplicação registrada.</p>}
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

  return <div className="pig-page">
    <section className="category-panel pig-panel pig-summary" aria-label="Saldos dos investimentos">
      <dl>
        <div><dt>Saldo informado</dt><dd><span data-testid="investments-total">{money(totalInvestments(state.investments))}</span>
          <small>Pelo último extrato, com as movimentações posteriores</small></dd></div>
        <div><dt>Aplicado líquido</dt><dd>{money(invested)}<small>Aplicações menos resgates, sem rendimento</small></dd></div>
        {estimatedTotal !== undefined && <div><dt>Estimado hoje</dt><dd><span data-testid="investments-estimate">{money(estimatedTotal)}</span>
          <small>Líquido se resgatar hoje, sem IR, IOF e custódia{stale ? " · índices desatualizados" : ""}</small></dd></div>}
      </dl>
      <div className="pig-actions">
        <Button variant="outline" disabled={loading} onClick={() => void load(true)}>
          <RefreshCw aria-hidden="true" /> {loading ? "Consultando…" : "Atualizar índices"}
        </Button>
        <Button variant="outline" aria-pressed={view === "simulator"} onClick={() => setView(value => value === "records" ? "simulator" : "records")}>
          {view === "records" ? "Simular e comparar" : "Voltar aos investimentos"}
        </Button>
        <Button onClick={() => setAction({ type: "create" })}><Plus aria-hidden="true" /> Novo investimento</Button>
      </div>
    </section>
    {view === "simulator" ? <InvestmentSimulator rates={rates} stale={stale} /> : <>
    {!!byProduct.length && <section className="category-panel pig-panel" aria-label="Saldo por produto">
      <h2>Por produto</h2>
      <ul className="pig-links">{byProduct.map(([product, cents]) => <li key={product}>{products[product]} · {money(cents)}</li>)}</ul>
    </section>}
    <section className="category-panel pig-panel" aria-label="Investimentos cadastrados">
      <h2>Investimentos cadastrados</h2>
      {items.length ? <ul className="pig-list">
        {[...items].sort((a, b) => Number(a.archived) - Number(b.archived)).map((item, index) => {
          const balance = informedBalance(item);
          return <li key={item.id} data-testid="investment-item">
            <div><h3>{hidden ? `Investimento ${index + 1}` : item.name}</h3>
              <p className="muted">{productLabel(item)} · {hidden ? "Instituição ocultada" : item.institution} · {item.archived ? "Arquivado" : "Ativo"}</p></div>
            <div><strong data-testid="investment-balance">{money(balance.cents)}</strong>
              <p className="muted">{balance.statementDate ? `Extrato de ${dateLabel(balance.statementDate)}` : "Sem extrato · valor aplicado"}
                {hidden ? "" : ` · ${indexLabel(item.index)}`}</p>
              {quotes && <EstimateLine value={estimates.get(item.id)} />}</div>
            <div className="pig-actions">
              <Button variant="outline" aria-pressed={selected === item.id} onClick={() => setSelected(value => value === item.id ? undefined : item.id)}>Ver histórico</Button>
              <Button variant="ghost" onClick={() => setAction({ type: "archive", item })}>{item.archived ? "Reativar" : "Arquivar"}</Button>
            </div>
          </li>;
        })}
      </ul> : <Empty title="Nenhum investimento cadastrado" description="Cadastre um investimento para acompanhar aplicações, resgates e o saldo de cada instituição."
          action={<Button variant="outline" onClick={() => setAction({ type: "create" })}>Criar primeiro investimento</Button>} />}
    </section>
    {selectedItem && <History key={selectedItem.id} item={selectedItem} state={state} open={setAction} estimated={estimates.get(selectedItem.id)} />}
    </>}
    {action && <InvestmentForm action={action} state={state} snapshot={snapshot} onClose={() => setAction(undefined)} onSaved={onSaved} />}
  </div>;
}
