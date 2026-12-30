import { useDisplayMoney, usePrivacy } from "@/finance/privacy";
import { overviewDetails } from "./overview";
import { dueReadings } from "./dashboard/readings";
import { combinedInvoiceStatus, invoiceBalance, settlementTotals } from "./entry-system/finance";
import { ledgerChartEntries } from "./entry-system/state";
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { isOriginal, readDashboard, type Breakpoint } from "./dashboard/layout";
import type { CoreWidgets, WidgetData } from "./dashboard/types";
import {
  CreditCard,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PanelSkeleton } from "@/components/ui/app-skeleton";
import { MagicCard } from "@/components/visual/MagicCard";
import { ProgressBar } from "@/components/tremor/ProgressBar";
import { type metrics, type State } from "./model";
const Chart = lazy(() =>
  import("./MonthlySpendingChart").then((m) => ({
    default: m.MonthlySpendingChart,
  })),
);
const WidgetGrid = lazy(() => import("./dashboard/WidgetGrid"));

function dashboardBreakpoint(): Breakpoint {
  return matchMedia("(max-width: 600px)").matches ? "mobile"
    : matchMedia("(max-width: 1300px)").matches ? "tablet" : "desktop";
}

type Props = {
  state: State;
  metrics: ReturnType<typeof metrics>;
  period: string;
  onEntries: () => void;
  onSettings: () => void;
  onInvoicePage: () => void;
  onRefunds: () => void;
  onStart: { newEntry: () => void; importFile: () => void; restore: () => void; /** Tutorial de primeiro acesso; só em base nova. */ setup?: () => void; /** Só no site de testes. */ demo?: ReactNode };
  widgetData: WidgetData;
  editingDashboard: boolean;
  onCloseDashboard: () => void;
  reduceMotion: boolean;
};
export function HomeOverview({
  state: s,
  metrics: m,
  period,
  onEntries,
  onSettings,
  onInvoicePage,
  onRefunds,
  onStart,
  widgetData,
  editingDashboard,
  onCloseDashboard,
  reduceMotion,
}: Props) {
  const [dashboard, setDashboard] = useState(readDashboard);
  const [breakpoint, setBreakpoint] = useState(dashboardBreakpoint);
  useEffect(() => {
    const queries = [matchMedia("(max-width: 600px)"), matchMedia("(max-width: 1300px)")];
    const update = () => setBreakpoint(dashboardBreakpoint());
    queries.forEach(query => query.addEventListener("change", update));
    return () => queries.forEach(query => query.removeEventListener("change", update));
  }, []);
  const { hidden } = usePrivacy();
  const displayMoney = useDisplayMoney();
  const details = useMemo(() => overviewDetails(s, period), [s, period]);
  const chartEntries = useMemo(() => ledgerChartEntries(s), [s]);
  const ledger = s.entryLedger;
  const paid = useMemo(() => ledger ? settlementTotals(ledger) : null, [ledger]);
  const a = s.transactions.filter((x) => x.period === period),
    pending =
      (s.entryLedger?.operations.filter(
        (o) =>
          o.type === "reimbursement" &&
          o.period === period &&
          !o.cancelled &&
          (paid?.get(o.id) ?? 0) < o.amountCents,
      ).length ?? 0) +
      a.filter(
        (x) => x.legacyKind === "reimbursement" && x.status !== "received",
      ).length;
  const legacyCredit = a
    .filter((x) => x.legacyKind === "credit")
    .reduce((n, x) => n + x.amountCents, 0);
  const status = combinedInvoiceStatus(
    s.entryLedger,
    period,
    legacyCredit,
    s.invoiceStatuses[period],
  );
  const empty = !s.transactions.length && !s.entryLedger?.operations.length;
  const { today } = widgetData.notifications;
  // O que vence no mês aparece com data e valor, antes dos avisos gerais.
  const due = useMemo(() => dueReadings(s, today).filter(event => event.period === period), [s, today, period]);
  const shown = due.length > 3 ? 2 : 3;
  // Fatura sem dia de vencimento, ou fora dos próximos 30 dias, não entra em `due`: o aviso geral cobre.
  const openInvoices = useMemo(() => ledger?.invoices.filter(invoice =>
    invoice.period === period && invoiceBalance(ledger, invoice.id).remaining > 0).length ?? 0, [ledger, period]);
  const uncoveredInvoice = legacyCredit > 0 || openInvoices > due.filter(event => event.type === "invoice").length;
  const shortDay = (date: string) => date.slice(8) + "/" + date.slice(5, 7);
  const attention: { id?: string; text: string; detail?: string; value?: number; late?: boolean; action: () => void }[] = [
    ...due.slice(0, shown).flatMap(event => event.type === "card" || event.type === "porquinho" ? [] : [{
      id: event.id,
      text: hidden ? "Compromisso financeiro" : event.type === "invoice" ? event.title.replace(" · ", " ") : event.title,
      detail: hidden ? undefined : event.date === today ? "Vence hoje"
        : `${event.status === "overdue" ? "Venceu" : "Vence"} em ${shortDay(event.date)}`,
      value: event.amountCents, late: event.status === "overdue",
      action: () => widgetData.openEvent(event),
    }]),
    ...(due.length > shown ? [{ text: `Ver mais ${due.length - shown} deste mês`, action: () => widgetData.navigate("calendar") }] : []),
    ...(uncoveredInvoice && m.invoice > 0 && status !== "Paga"
      ? [{ text: "Fatura em aberto ou a confirmar", action: onInvoicePage }]
      : []),
    ...(m.unconfirmed > 0
      ? [{ text: "Compras previstas para confirmar", action: onEntries }]
      : []),
    ...(s.pending.length
      ? [
          {
            text: s.pending.length === 1
              ? "1 pendência sem mês de referência"
              : `${s.pending.length} pendências sem mês de referência`,
            action: onInvoicePage,
          },
        ]
      : []),
  ];
  const core: CoreWidgets = {
    balance: <MagicCard className="home-balance">
          <h2>Saldo projetado</h2>
          <strong
            className={m.available < 0 ? "home-negative" : "tone-positive"}
          >
            {displayMoney(m.available)}
          </strong>
          <p className="muted">
            Entradas do mês menos gastos e margem de segurança.
          </p>
          <div className="home-balance-bottom widget-secondary">
            <div>
              <span>Saldo atual registrado</span>
              <strong>{displayMoney(details.recordedCash)}</strong>
            </div>
            <div>
              <span>Margem de segurança</span>
              <strong>{displayMoney(s.settings.cushion)}</strong>
            </div>
          </div>
        </MagicCard>,
    reserve: <MagicCard className="home-reserve">
          <h2>Reserva protegida</h2>
          <strong>{displayMoney(s.settings.reserve)}</strong>
          <dl className="home-reserve-rows widget-secondary">
            <div><dt>Cofrinhos</dt><dd data-testid="goal-reserve">{displayMoney(details.goalReserve)}</dd></div>
            {!!s.porquinhos?.items.length &&
              <div><dt>Porquinhos</dt><dd data-testid="home-porquinhos">{displayMoney(details.porquinhos)}</dd></div>}
            {!!s.investments?.items.length &&
              <div><dt>Investimentos</dt><dd data-testid="home-investments">{displayMoney(details.investments)}</dd></div>}
          </dl>
          <Button variant="ghost" onClick={onSettings}>
            Ajustar referências
            <ChevronRight aria-hidden="true" />
          </Button>
        </MagicCard>,
    spending: <Suspense fallback={<PanelSkeleton label="Carregando gráfico…" />}>
          <Chart entries={chartEntries} period={period} />
        </Suspense>,
    budget: <MagicCard className="home-panel">
          <h2>Comprometimento do orçamento</h2>
          <div className="budget-amount">
            <strong>{displayMoney(m.commitment)}</strong>
            <span>
              {hidden ? "Percentual oculto" : m.revenue
                ? `${Math.round((m.commitment / m.revenue) * 100)}% de ${displayMoney(m.revenue)}`
                : "Sem referência"}
            </span>
          </div>
          {!hidden && <ProgressBar
            aria-label="Comprometimento do orçamento"
            variant={
              !m.revenue ? "default"
                : m.commitment > m.revenue ? "error"
                : m.commitment >= m.revenue * 0.8 ? "warning" : "default"
            }
            value={
              m.revenue ? Math.min(100, (m.commitment / m.revenue) * 100) : 0
            }
          /> }
          <dl className="home-budget-parts">
            <div><dt>Fatura</dt><dd>{displayMoney(m.invoice)}</dd></div>
            <div><dt>Fora do cartão</dt><dd>{displayMoney(m.cash)}</dd></div>
            <div><dt>Margem</dt><dd>{displayMoney(s.settings.cushion)}</dd></div>
          </dl>
        </MagicCard>,
    attention: <MagicCard className="home-panel home-attention">
          <h2>Atenção do mês</h2>
          {attention.length ? (
            <ul>
              {attention.map((x) => (
                <li key={x.id ?? x.text}>
                  <Button variant="ghost" onClick={x.action}>
                    <span className="home-attention-text">
                      {x.text}
                      {x.detail && <>{" "}<small data-late={x.late}>{x.detail}</small></>}
                    </span>
                    {x.value !== undefined && <strong>{displayMoney(x.value)}</strong>}
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{empty ? "Nada para conferir ainda" : "Tudo em dia"}</p>
          )}
        </MagicCard>,
  };
  for (const { id, label, value, detail, Icon, actionLabel, action } of [
          {
            id: "invoice" as const,
            label: "Fatura do cartão",
            value: m.invoice,
            detail: status,
            Icon: CreditCard,
            actionLabel: "Abrir fatura",
            action: onInvoicePage,
          },
          {
            id: "expenses" as const,
            label: "Despesas fora do cartão",
            value: m.cash,
            detail: `Pago ${displayMoney(details.expensePaid)} · pendente ${displayMoney(details.expensePending)}`,
            Icon: ArrowUpRight,
            actionLabel: "Conferir despesas",
            action: onEntries,
          },
          {
            id: "income" as const,
            label: "Entradas recebidas",
            value: m.income + m.received,
            detail: `Previsto no mês ${displayMoney(details.incomeExpected)}`,
            Icon: ArrowDownLeft,
            actionLabel: "Conferir entradas",
            action: onEntries,
          },
          {
            id: "refunds" as const,
            label: "Reembolsos a receber",
            value: m.pending,
            detail: pending === 1 ? "1 pendente" : `${pending} pendentes`,
            Icon: RefreshCw,
            actionLabel: "Ver reembolsos",
            action: onRefunds,
          },
        ]) {
    core[id] = (
      <MagicCard className="home-indicator">
        <Icon aria-hidden="true" />
        <div>
          <h3>{label}</h3>
          <strong>{displayMoney(value)}</strong>
          <small className="widget-secondary">{detail}</small>
          <Button variant="ghost" onClick={action}>
            {actionLabel}
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </MagicCard>
    );
  }
  const standard = breakpoint === "mobile" ? (
    <>
      <div className="home-primary-grid">{core.balance}{core.attention}</div>
      <div className="home-indicators">{core.invoice}{core.expenses}{core.income}{core.refunds}</div>
      <div className="home-middle-grid">{core.budget}{core.spending}{core.reserve}</div>
    </>
  ) : (
    <>
      <div className="home-primary-grid">{core.balance}{core.reserve}{core.spending}</div>
      <div className="home-indicators">{core.invoice}{core.expenses}{core.income}{core.refunds}</div>
      <div className="home-middle-grid">{core.budget}{core.attention}</div>
    </>
  );
  return (
    <div className="home-overview executive-dashboard">
      {empty && !editingDashboard && (
        <MagicCard className="home-panel home-start">
          <h2>Primeiros passos</h2>
          <p className="muted">
            Seus dados ficam só neste aparelho. Comece pelo jeito que preferir:
          </p>
          <div className="home-start-actions">
            {onStart.setup && <Button onClick={onStart.setup}>Cadastrar contas e cartão</Button>}
            <Button variant={onStart.setup ? "outline" : "default"} onClick={onStart.newEntry}>Criar primeiro lançamento</Button>
            <Button variant="outline" onClick={onStart.importFile}>Importar planilha</Button>
            <Button variant="outline" onClick={onStart.restore}>Restaurar backup</Button>
            {onStart.demo}
          </div>
        </MagicCard>
      )}
      {editingDashboard || !isOriginal(dashboard, breakpoint) ? (
        <Suspense fallback={<PanelSkeleton label="Carregando widgets…" />}>
          <WidgetGrid dashboard={dashboard} onSave={setDashboard} onClose={onCloseDashboard}
            editing={editingDashboard} breakpoint={breakpoint} reduceMotion={reduceMotion}
            core={core} data={widgetData} standard={standard} />
        </Suspense>
      ) : standard}
    </div>
  );
}
