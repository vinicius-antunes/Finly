import { entryMenuProps, useEntryMenus } from "@/hooks/use-entry-menus";
import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { monthLabel, shortMonthLabel } from "@/lib/date-labels";
import type { FinancialCommit } from "@/finance/persistence/runtime";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { goalAllocation, goalProgress, linkedPorquinhos, monthlyNeeded } from "../porquinho/integrations";
import { useDisplayMoney, usePrivacy } from "@/finance/privacy";
import { Fragment, useEffect, useState } from "react";
import { ProgressBar } from "@/components/tremor/ProgressBar";
import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";
import { MoreHorizontal, Plus, ChevronLeft } from "lucide-react";
import { Empty } from "@/components/ui/empty";
import { type State } from "../model";
import { balance, type Goal } from "./data";
import { planningTotals, forecast } from "./rules";
import { GoalForm } from "./GoalForm";
import { Movements } from "./Movements";
import { Simulator } from "./Simulator";
import { SpendingProjection } from "./SpendingProjection";
import "../entries.css";
import "./planning.css";

type PlanningSection = "metas" | "objetivo" | "formulario" | "cofrinho" | "simulacoes";

const planningTabs = [
  ["goals", "Metas", "Junte dinheiro para algo que você quer, como um celular ou uma viagem."],
  ["projection", "Projeção de gastos", "Veja quanto seus gastos de hoje somam com o tempo. É só consulta: nada é criado nem alterado."],
] as const;
type PlanningTab = (typeof planningTabs)[number][0];
const goalViews = [["cofrinho", "Guardar e retirar"], ["simulacoes", "Simular compra"]] as const;
type GoalView = (typeof goalViews)[number][0];

const statuses = {
  active: "Em andamento",
  paused: "Pausado",
  purchased: "Compra realizada",
  cancelled: "Cancelado",
  archived: "Arquivado",
};
function displayValue(value: string | number) {
  if (typeof value === "number") return value;
  const groups = value.split(".");
  return groups.map((group, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {group}
      {index < groups.length - 1 && "."}
    </Fragment>
  ));
}

function formatDate(date: string) {
  return date.split("-").reverse().join("/");
}

export function PlanningPage({
  state,
  period,
  commit,
  onOpenOperation,
  onOpenPorquinho,
  onBringGoal,
  onNotice,
}: {
  state: State;
  period: string;
  commit: FinancialCommit;
  onOpenOperation: (id: string) => void;
  onOpenPorquinho: (id: string) => void;
  onBringGoal: (goalId: string) => void;
  onNotice?: (message: string) => void;
}) {
  const { hidden } = usePrivacy();
  const displayMoney = useDisplayMoney();
  const slide = useSlidingSelection("line"), slideView = useSlidingSelection("line");
  useEntryMenus();
  const [selected, setSelected] = useState<string | null>(null),
    [form, setForm] = useState(false),
    [editing, setEditing] = useState(false),
    [filter, setFilter] = useState("active"),
    [error, setError] = useState(""),
    [tab, setTab] = useState<PlanningTab>("goals"),
    [view, setView] = useState<GoalView>("cofrinho"),
    [destination, setDestination] = useState<PlanningSection | null>(null);
  const goals = state.planning?.goals ?? [],
    g = goals.find((x) => x.id === selected),
    active = goals.filter((x) => x.status === "active"),
    totals = planningTotals(state, period);
  const visibleGoals = goals.filter(
    (goal) => filter === "all" || goal.status === filter,
  );

  useEffect(() => {
    if (!destination) return;
    document.getElementById(`planning-${destination}`)?.focus();
    setDestination(null);
  }, [destination]);

  function openGoal(id: string, section: PlanningSection) {
    setError("");
    setSelected(id);
    setView(section === "simulacoes" ? "simulacoes" : "cofrinho");
    setDestination(section);
  }
  function linkedPurchase(goal: Goal) {
    if (!goal.ledgerPurchaseId) return null;
    const ledger = state.entryLedger;
    const purchase = ledger?.purchases.find(
      (p) => p.id === goal.ledgerPurchaseId,
    );
    const operationId =
      purchase?.installmentIds[0] ?? purchase?.downPaymentEntryId;
    const operation = ledger?.operations.find((o) => o.id === operationId);
    if (!operation) return null;
    return (
      <p className="planning-purchase">
        Compra vinculada:{" "}
        <button type="button" onClick={() => onOpenOperation(operation.id)}>
          {operation.description}
        </button>
      </p>
    );
  }
  /** Quanto já foi guardado, onde está e se o ritmo atual chega no prazo. */
  function goalStatus(g: Goal) {
    const progress = Number(goalProgress(state, g)), remaining = Math.max(0, g.target - progress);
    const own = balance(g), pig = goalAllocation(state, g.id);
    const f = forecast(g, period, progress), limit = g.deadline.slice(0, 7);
    const late = g.status === "active" && remaining > 0 && !!limit && (f.period === null || f.period > limit);
    const needed = late && limit >= period ? monthlyNeeded(remaining, period, limit) : 0;
    const place = own && pig ? `${displayMoney(own)} no cofrinho · ${displayMoney(pig)} no Porquinho` : own ? "No cofrinho" : pig ? "No Porquinho" : "Nada guardado ainda";
    // Depois da compra o dinheiro já saiu da meta: sobra o preço, não um progresso zerado.
    if (g.status === "purchased")
      return (
        <div className="planning-progress">
          <div className="planning-reserved"><p><strong>{displayValue(displayMoney(g.target))}</strong> <span>Compra realizada</span></p></div>
          {progress > 0 && <p className="muted">Ainda guardado: {displayMoney(progress)}</p>}
        </div>
      );
    return (
      <div className="planning-progress">
        <div className="planning-reserved">
          <p><strong>{displayValue(displayMoney(progress))}</strong> <span>de {displayValue(displayMoney(g.target))}</span></p>
          {!hidden && <b>{Math.round((progress / g.target) * 100)}%</b>}
        </div>
        {!hidden && <ProgressBar value={Math.min(100, (progress / g.target) * 100)} aria-label={`Progresso de ${g.name}`} />}
        <p className="muted planning-place"><span>{place}</span>{remaining > 0 && <span>Falta {displayMoney(remaining)}</span>}</p>
        {["active", "paused"].includes(g.status) && <dl className="planning-pace">
          <div><dt>Por mês</dt><dd>{g.monthly ? displayMoney(g.monthly) : "A definir"}</dd></div>
          <div><dt>Prazo</dt><dd>{g.deadline ? formatDate(g.deadline) : "Sem prazo"}</dd></div>
          <div><dt>Previsão</dt><dd data-late={late || undefined}>{!remaining ? "Meta atingida" : f.period ? shortMonthLabel(f.period).replace(".", "").replace(" de ", "/") : "A definir"}</dd></div>
        </dl>}
        {late && <p className="planning-late">{limit < period ? "O prazo desta meta já passou."
          : limit === period ? `Para chegar no prazo, guarde ${displayMoney(needed)} neste mês.`
            : `Para chegar no prazo, guarde ${displayMoney(needed)} por mês.`}</p>}
      </div>
    );
  }
  async function save(goal: Goal, message?: string) {
    const created = !goals.some((x) => x.id === goal.id);
    if (
      !await commit({
        ...state,
        planning: {
          version: 1,
          goals: goals.some((x) => x.id === goal.id)
            ? goals.map((x) => (x.id === goal.id ? goal : x))
            : [...goals, goal],
        },
      })
    )
      throw Error("Não foi possível salvar. Dados preservados.");
    onNotice?.(
      message ??
        (created ? "Meta criada." : "Meta atualizada."),
    );
    setForm(false);
    setEditing(false);
    if (form || editing) setDestination(g ? "objetivo" : "metas");
  }
  // Inside a goal or the form, "Voltar" and "Cancelar" lead back to the tabs.
  const tabs = !g && !form && !editing && (
    <div className="planning-tabs">
      <div
        ref={slide}
        role="tablist"
        aria-label="Planejamentos"
        className="planning-views"
        onKeyDown={(event) => {
          if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
          event.preventDefault();
          const next = tab === "goals" ? "projection" : "goals";
          setTab(next);
          document.getElementById(`planning-tab-${next}`)?.focus();
        }}
      >
        {planningTabs.map(([id, name]) => (
          <button
            type="button"
            key={id}
            role="tab"
            id={`planning-tab-${id}`}
            aria-controls={tab === id ? "planning-tab-panel" : undefined}
            aria-selected={tab === id}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="muted">{planningTabs.find(([id]) => id === tab)![2]}</p>
    </div>
  );
  const panel = tabs ? { role: "tabpanel", id: "planning-tab-panel", "aria-labelledby": `planning-tab-${tab}` } : {};
  if (tabs && tab === "projection")
    return (
      <div className="planning-page">
        {tabs}
        <div {...panel}><SpendingProjection state={state} /></div>
      </div>
    );
  return (
    <div className="planning-page">
      {tabs}
      <div className="planning-content" {...panel}>
      {!g && !form && !editing && <dl className="planning-summary" aria-label="Resumo das metas">
        {([
          ["Guardado nas metas", displayMoney(active.reduce((n, x) => n + Number(goalProgress(state, x)), 0))],
          ["Falta guardar", displayMoney(active.reduce((n, x) => n + Math.max(0, x.target - Number(goalProgress(state, x))), 0))],
          ["Aportes do mês", displayMoney(totals.planned), "O que ainda falta guardar neste mês, somando o aporte mensal das metas ativas."],
          ["Livre no mês", displayMoney(totals.free), `Estimativa do que sobra em ${monthLabel(period)} depois dos compromissos e do que você já guardou nas metas. Não é o saldo do banco.`],
        ] as [string, string, string?][]).map(([name, value, help]) => (
          <div key={name} className="planning-stat">
            <dt>{name}{help && <HelpTip label={name}>{help}</HelpTip>}</dt>
            <dd>{displayValue(value)}</dd>
          </div>
        ))}
      </dl>}
      {error && <p role="alert">{error}</p>}
      {form || editing ? (
        <GoalForm
          goal={editing ? g : undefined}
          period={period}
          save={save}
          cancel={() => {
            setForm(false);
            setEditing(false);
            setDestination(g ? "objetivo" : "metas");
          }}
        />
      ) : g ? (
        <>
          <button className="planning-back" onClick={() => { setError(""); setSelected(null); setDestination("metas"); }}>
            <ChevronLeft aria-hidden="true" /> Metas
          </button>
          <section className="planning-panel planning-detail">
            <header className="planning-goal-heading">
              <h2 id="planning-objetivo" tabIndex={-1}>{g.name}</h2>
              <span>{g.category} · {statuses[g.status]}</span>
            </header>
            {g.note && <p className="muted">{g.note}</p>}
            {goalStatus(g)}
            {linkedPurchase(g)}
            <div className="planning-actions">
              <button
                onClick={() => {
                  setEditing(true);
                  setDestination("formulario");
                }}
              >
                Editar meta
              </button>
              <label>
                <span className="sr-only">Situação</span>
                <select
                  aria-label="Situação"
                  value={g.status}
                  onChange={async (e) => {
                    try {
                      if (
                        g.purchaseIds !== undefined &&
                        e.target.value !== "archived"
                      )
                        throw Error("Compra concluída mantém seu histórico");
                      const status = e.target.value as Goal["status"];
                      if (
                        await confirmDialog({
                          title: "Alterar situação?",
                          description: "Os valores permanecem reservados. Para liberar, registre uma retirada explícita.",
                          confirmLabel: "Alterar situação",
                        })
                      )
                        await save({ ...g, status });
                    } catch (e) {
                      setError(String(e));
                    }
                  }}
                >
                  {Object.entries(statuses)
                    .filter(([k]) =>
                      g.purchaseIds !== undefined
                        ? ["purchased", "archived"].includes(k)
                        : k !== "purchased",
                    )
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          </section>
          <div ref={slideView} role="tablist" aria-label="Detalhes da meta" className="planning-views"
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
              event.preventDefault();
              const next = view === "cofrinho" ? "simulacoes" : "cofrinho";
              setView(next);
              document.getElementById(`goal-tab-${next}`)?.focus();
            }}>
            {goalViews.map(([id, name]) => (
              <button type="button" role="tab" key={id} id={`goal-tab-${id}`} aria-controls={`goal-panel-${id}`}
                aria-selected={view === id} tabIndex={view === id ? 0 : -1} onClick={() => setView(id)}>{name}</button>
            ))}
          </div>
          {/* As duas abas ficam montadas para não perder o que foi digitado ao trocar. */}
          <div className="planning-content" role="tabpanel" id="goal-panel-cofrinho" aria-labelledby="goal-tab-cofrinho" hidden={view !== "cofrinho"}>
          {g.status === "active" && g.monthly > 0 && <section className="planning-panel planning-month">
            <p><strong>Aporte de {monthLabel(period)}: {displayMoney(g.monthly)}</strong>
              <span className="muted">{g.months[period] ? { confirmed: "Confirmado", deferred: "Adiado", skipped: "Ignorado neste mês" }[g.months[period].status] : "Aguardando confirmação"}</span></p>
            {!g.months[period] && <div className="planning-actions">
              {(["deferred", "skipped"] as const).map((status, i) => (
                <button key={status} onClick={async () => {
                  try { await save({ ...g, months: { ...g.months, [period]: { status } } }); } catch (e) { setError(String(e)); }
                }}>{i ? "Ignorar neste mês" : "Adiar"}</button>
              ))}
            </div>}
          </section>}
          <Movements key={g.id} goal={g} period={period} save={save} porquinho={linkedPorquinhos(state, g.id)[0]} onOpenPorquinho={onOpenPorquinho} />
          </div>
          <div className="planning-content" role="tabpanel" id="goal-panel-simulacoes" aria-labelledby="goal-tab-simulacoes" hidden={view !== "simulacoes"}>
          <Simulator
            key={g.id + "sim"}
            goal={g}
            state={state}
            period={period}
            commit={commit}
          />
          </div>
        </>
      ) : (
        <>
          <div className="planning-toolbar">
            <h2 id="planning-metas" tabIndex={-1} className="sr-only">Metas</h2>
            <select aria-label="Situação das metas" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="active">Em andamento</option>
              <option value="all">Todas</option>
              {Object.entries(statuses).filter(([k]) => k !== "active").map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <button className="planning-primary" onClick={() => { setForm(true); setDestination("formulario"); }}>
              <Plus aria-hidden="true" /> Nova meta
            </button>
          </div>
          <div className="planning-goals">
            {visibleGoals.map((g) => {
              const linked = linkedPorquinhos(state, g.id)[0];
              const open = ["active", "paused"].includes(g.status);
              return (
                <article className="planning-goal" key={g.id}>
                  <header className="planning-goal-heading">
                    <h3>{g.name}</h3>
                    <details className="entry-menu" {...entryMenuProps}>
                      <summary aria-label={`Mais ações de ${g.name}`} title="Mais ações"><MoreHorizontal aria-hidden="true" /></summary>
                      <div>
                        <button onClick={() => { setSelected(g.id); setEditing(true); setDestination("formulario"); }}>Editar meta</button>
                        {linked
                          ? <button onClick={() => openGoal(g.id, "cofrinho")}>Ver histórico da meta</button>
                          : open && <button onClick={() => onBringGoal(g.id)}>Levar para um porquinho</button>}
                      </div>
                    </details>
                    <span>{g.category}{g.status !== "active" && ` · ${statuses[g.status]}`}</span>
                  </header>
                  {goalStatus(g)}
                  {linkedPurchase(g)}
                  <div className="planning-actions">
                    {linked ? <button onClick={() => onOpenPorquinho(linked.id)}>Abrir porquinho</button>
                      : <button onClick={() => openGoal(g.id, "cofrinho")}>{open ? "Guardar ou retirar" : "Ver detalhes"}</button>}
                    {open && <button className="planning-quiet" onClick={() => openGoal(g.id, "simulacoes")}>Simular compra</button>}
                  </div>
                </article>
              );
            })}
          </div>
          {!visibleGoals.length && (
            <Empty
              className="planning-empty"
              role="status"
              heading="strong"
              title={goals.length ? "Nenhuma meta nesse filtro" : "Nenhuma meta ainda"}
              description={
                goals.length
                  ? "Escolha outra situação no filtro acima."
                  : "Crie uma meta para definir o valor desejado e acompanhar seus aportes."
              }
              action={!goals.length && (
                <Button variant="outline" onClick={() => { setForm(true); setDestination("formulario"); }}>
                  Criar primeira meta
                </Button>
              )}
            />
          )}
        </>
      )}
      </div>
    </div>
  );
}
