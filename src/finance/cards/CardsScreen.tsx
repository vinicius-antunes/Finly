// Tela Cartões (etapa A): escolhe um cartão e mostra a fatura do mês, o limite,
// as próximas faturas e os lançamentos dele. Só reorganiza dados que já existem:
// nenhum cálculo de saldo ou de fatura é novo aqui.
import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { dayLabel, monthLabel } from "@/lib/date-labels";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { useDisplayMoney } from "@/finance/privacy";
import type { FinancialCommit } from "@/finance/persistence/runtime";
import type { State } from "../model";
import type { Card, InvoicePayment, LedgerDraft, Operation } from "../entry-system/contracts";
import { cardAmount, cardCommitted, invoiceBalance } from "../entry-system/finance";
import { dateInMonth, monthOffset } from "../entry-system/credit/dates";
import { InvoicePayments } from "../entry-system/ui/Payments";
import { CardStrip } from "./CardStrip";
import { CardEditDialog } from "./CardEditDialog";
import { Pencil, Plus } from "lucide-react";

/** Identificador do cartão do formato antigo (antes do novo motor) na seleção. */
export const LEGACY_CARD = "formato-antigo";
const filters = [
  ["all", "Todos"],
  ["buy", "Compras"],
  ["inst", "Parcelas"],
  ["credit", "Créditos e pagamentos"],
] as const;
type Filter = (typeof filters)[number][0];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthName = (period: string) => MONTHS[Number(period.slice(5, 7)) - 1] + "/" + period.slice(0, 4);

type Option = { id: string; label: string; card?: Card };

/** Cartões que aparecem na seleção: ativos, arquivados com fatura no mês e o cartão do formato antigo. */
export function cardOptions(state: State, period: string): Option[] {
  const l = state.entryLedger;
  const out: Option[] = [];
  for (const card of l?.cards ?? []) {
    if (card.archived && !l!.invoices.some((i) => i.cardId === card.id && i.period === period)) continue;
    out.push({ id: card.id, label: card.archived ? card.name + " (arquivado)" : card.name, card });
  }
  if (!l || state.transactions.some((x) => x.legacyKind === "credit"))
    out.push({ id: LEGACY_CARD, label: state.settings.cardLabel + (l ? " (formato antigo)" : "") });
  return out;
}

type Row =
  | { kind: "op"; op: Operation }
  | { kind: "pay"; pay: InvoicePayment };

function invoiceOf(l: LedgerDraft, cardId: string, period: string) {
  return l.invoices.find((i) => i.cardId === cardId && i.period === period);
}

export function CardsScreen({
  state,
  period,
  cardId,
  onCard,
  onCommit,
  onEdit,
  onNewCard,
  onPeriod,
  legacy,
}: {
  state: State;
  period: string;
  cardId?: string;
  onCard: (id: string) => void;
  onCommit: FinancialCommit;
  onEdit: (operationId: string) => void;
  /** Abre o cadastro de cartão novo (Configurações > Gerenciar cartões). */
  onNewCard: () => void;
  /** Troca o mês de referência ao tocar em uma das próximas faturas. */
  onPeriod: (period: string) => void;
  /** Painel da fatura do formato antigo, mostrado quando esse cartão está selecionado. */
  legacy: ReactNode;
}) {
  const displayMoney = useDisplayMoney();
  const slide = useSlidingSelection("fill");
  const [filter, setFilter] = useState<Filter>("all");
  const [paying, setPaying] = useState<string>();
  const [editing, setEditing] = useState(false);
  // As quatro faturas não andam ao tocar em uma delas: a lista só muda quando o mês sai da janela.
  const [first, setFirst] = useState(period);
  const start = period < first || period > monthOffset(first, 3) ? period : first;
  if (start !== first) setFirst(start);
  const options = useMemo(() => cardOptions(state, period), [state, period]);
  const selected = options.find((o) => o.id === cardId) ?? options[0];

  if (!selected)
    return (
      <section className="category-panel cards-screen">
        <Empty
          heading="h2"
          title="Nenhum cartão cadastrado"
          description="Cadastre um cartão para acompanhar a fatura, o limite e os lançamentos dele."
          action={<Button onClick={onNewCard}>Cadastrar cartão</Button>}
        />
      </section>
    );

  const picker = (options.length > 1 || !!selected.card) && (
    <CardStrip
      options={options.map((o) => ({ ...o, used: o.card ? cardCommitted(state.entryLedger!, o.card.id) : undefined }))}
      selected={selected.id}
      onSelect={onCard}
    />
  );

  if (!selected.card)
    return (
      <>
        {picker && <section className="category-panel cards-screen">{picker}</section>}
        {legacy}
      </>
    );

  const l = state.entryLedger!;
  const card = selected.card;
  const invoice = invoiceOf(l, card.id, period);
  const balance = invoice && invoiceBalance(l, invoice.id);
  const ops = (invoice?.installmentIds ?? [])
    .map((id) => l.operations.find((o) => o.id === id))
    .filter((o): o is Operation => !!o);
  const credits = ops.filter((o) => o.credit && !o.cancelled).reduce((n, o) => n + o.amountCents, 0);
  const payments = invoice ? l.invoicePayments.filter((p) => p.invoiceId === invoice.id) : [];
  const committed = cardCommitted(l, card.id);
  const next = [0, 1, 2, 3].map((n) => {
    const p = monthOffset(start, n);
    const inv = invoiceOf(l, card.id, p);
    return { period: p, empty: !inv?.installmentIds.length, total: inv ? invoiceBalance(l, inv.id).total : 0 };
  });
  const top = Math.max(1, ...next.map((x) => x.total));
  const categoryName = (id?: string) => l.categories.find((c) => c.id === id)?.name;

  const all: Row[] = [
    ...ops.map((op) => ({ kind: "op" as const, op })),
    ...payments.map((pay) => ({ kind: "pay" as const, pay })),
  ];
  const kindOf = (r: Row): Filter =>
    r.kind === "pay" || r.op.credit ? "credit" : (r.op.installmentCount ?? 1) > 1 ? "inst" : "buy";
  // Só os filtros que têm algo nesta fatura; com um tipo só, não há o que filtrar.
  const kinds = filters.filter(([id]) => id === "all" || all.some((r) => kindOf(r) === id));
  const current = kinds.some(([id]) => id === filter) ? filter : "all";
  const rows = all.filter((r) => current === "all" || kindOf(r) === current);
  const today = new Date().toLocaleDateString("sv-SE");
  const total = balance?.total ?? 0, paid = balance?.paid ?? 0, remaining = balance?.remaining ?? 0;
  const due = card.dueDay ? dateInMonth(period, card.dueDay) : undefined;
  const late = remaining > 0 && !!due && due < today;
  const situation = remaining <= 0 ? (total > 0 ? "Paga" : "")
    : due ? (late ? "Venceu em " : "Vence em ") + dayLabel(due) : "Vencimento a configurar";
  const usage = card.limitCents ? Math.round((committed / card.limitCents) * 100) : 0;

  return (
    <>
      <section className="category-panel cards-screen">
        <div className="cards-top">
          {picker}
          <div className="cards-limit">
            {card.limitCents ? (
              <>
                <p><span>Limite usado</span><b>{usage}%</b></p>
                <div className="cards-meter" role="img" aria-label={"Limite usado: " + usage + "%"}>
                  <i style={{ width: Math.min(100, Math.max(0, usage)) + "%" }} />
                </div>
                <p className="cards-limit-values"><strong>{displayMoney(committed)}</strong> de {displayMoney(card.limitCents)}</p>
              </>
            ) : (
              <>
                <p><span>Em aberto nas faturas</span></p>
                <p className="cards-limit-values"><strong>{displayMoney(committed)}</strong></p>
              </>
            )}
            {(!card.closingDay || !card.dueDay) && <p>Fechamento e vencimento a configurar em "Editar cartão".</p>}
            <div className="cards-strip-actions">
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden="true" /> Editar cartão
              </Button>
              <Button variant="outline" onClick={onNewCard}>
                <Plus aria-hidden="true" /> Novo cartão
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="category-panel invoice-panel">
        <header className="cards-invoice-head">
          <h2>{card.name} · fatura de {monthLabel(period)}</h2>
          {situation && <span data-late={late || undefined}>{situation}</span>}
        </header>
        <div className="cards-invoice">
          <div className="cards-invoice-now">
            <span>{remaining > 0 ? "Falta pagar" : total < 0 ? "Saldo a favor" : "Total da fatura"}</span>
            <strong>{displayMoney(remaining > 0 ? remaining : Math.abs(total))}</strong>
            {invoice && (paid > 0 || credits > 0) && (
              <p>
                {[remaining > 0 ? "Total " + displayMoney(total) : "",
                  credits > 0 ? "Créditos " + displayMoney(-credits) : "",
                  paid > 0 ? "Pago " + displayMoney(paid) : ""].filter(Boolean).join(" · ")}
              </p>
            )}
            {invoice && (
              <Button variant="outline" onClick={() => setPaying(invoice.id)}>
                {remaining > 0 ? "Pagar fatura" : "Ver pagamentos"}
              </Button>
            )}
          </div>
          <div>
            <h3>Próximas faturas</h3>
            <ol className="cards-next">
              {next.map((x) => (
                <li key={x.period}>
                  <button type="button" aria-current={x.period === period || undefined}
                    aria-label={`Abrir fatura de ${monthLabel(x.period)}`} onClick={() => onPeriod(x.period)}>
                    <span>{monthName(x.period)}</span>
                    <span className="cards-next-bar" aria-hidden="true">
                      <i style={{ width: Math.max(0, (x.total / top) * 100) + "%" }} />
                    </span>
                    {!x.empty ? <strong>{displayMoney(x.total)}</strong> : <small>Sem compras</small>}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="cards-list-head">
          <h3>Lançamentos da fatura</h3>
          {kinds.length > 2 && <div ref={slide} className="cards-filters" role="group" aria-label="Filtrar lançamentos">
            {kinds.map(([id, label]) => (
              <Button
                key={id}
                size="sm"
                variant={current === id ? "secondary" : "ghost"}
                aria-pressed={current === id}
                onClick={() => setFilter(id)}
              >
                {label}
              </Button>
            ))}
          </div>}
        </div>
        {!invoice && <p className="ledger-empty">Nenhum lançamento neste cartão em {monthLabel(period)}.</p>}
        {invoice && !rows.length && <p className="ledger-empty">Nenhum lançamento neste filtro.</p>}
        {rows.map((r) =>
          r.kind === "op" ? (
            <article className="catalog-row cards-row" key={r.op.id}>
              <div>
                <span>{r.op.description}</span>
                <small>
                  {[
                    r.op.operationDate ? dayLabel(r.op.operationDate) : "",
                    categoryName(r.op.categoryId),
                    (r.op.installmentCount ?? 1) > 1 ? `Parcela ${r.op.installmentNumber} de ${r.op.installmentCount}` : "",
                    r.op.credit ? "Crédito na fatura" : r.op.confirmed ? "" : "Prevista",
                    r.op.cancelled ? "Cancelada" : "",
                  ].filter(Boolean).join(" · ")}
                </small>
              </div>
              <strong data-incoming={r.op.credit || undefined}>{displayMoney(r.op.credit ? cardAmount(r.op) : r.op.amountCents)}</strong>
              {r.op.credit ? <span className="cards-row-gap" /> : (
                <Button variant="ghost" className="cards-row-edit" aria-label={"Editar compra " + r.op.description} onClick={() => onEdit(r.op.id)}>
                  <Pencil aria-hidden="true" /> <span>Editar</span>
                </Button>
              )}
            </article>
          ) : (
            <article className="catalog-row cards-row" key={r.pay.id}>
              <div>
                <span>{r.pay.reversesId ? "Estorno de pagamento" : "Pagamento da fatura"}</span>
                <small>
                  {[dayLabel(r.pay.date), l.accounts.find((a) => a.id === r.pay.accountId)?.name].filter(Boolean).join(" · ")}
                </small>
              </div>
              <strong data-incoming={!r.pay.reversesId || undefined}>{displayMoney(r.pay.reversesId ? r.pay.amountCents : -r.pay.amountCents)}</strong>
              <span className="cards-row-gap" />
            </article>
          ),
        )}
      </section>
      {editing && (
        <CardEditDialog state={state} card={card} onCommit={onCommit} onClose={() => setEditing(false)} />
      )}
      {paying && (
        <InvoicePayments state={state} invoiceId={paying} onCommit={onCommit} onClose={() => setPaying(undefined)} />
      )}
    </>
  );
}
