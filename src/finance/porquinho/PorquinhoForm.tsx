import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/month-picker";
import { DatePicker } from "@/components/ui/date-picker";
import { EntryDialog } from "../entry-system/ui/EntryDialog";
import { monthOK } from "../model";
import { allocationTotals } from "./integrations";
import { today } from "../entry-system/ui/money";
import { useDisplayMoney, usePrivacy } from "../privacy";
import type { State } from "../model";
import { savePorquinho, type PorquinhoCommand } from "./commands";
import { netWithdrawal, porquinhoBalance, type ContributionPlan, type MovementKind, type Porquinho, type Posting } from "./model";
import { amount, dateLabel, Field, MoneyField, movementLabels, percent, PercentField, text } from "./fields";

export type Action = { type: "create" } | {
  type: "edit" | "rate" | "archive" | "movement" | "reconcile" | "reverse" | "allocate" | "plan";
  item: Porquinho;
  original?: Posting;
};
type Review = { command: PorquinhoCommand; before?: number; target?: number; withdrawal?: Posting };
type Props = {
  action: Action;
  state: State;
  snapshot: string | null;
  period: string;
  onClose: () => void;
  onSaved: (state: State, serialized: string) => void;
};

export default function PorquinhoForm({ action, state, snapshot, period, onClose, onSaved }: Props) {
  const [id] = useState(() => crypto.randomUUID());
  const [expected, setExpected] = useState(snapshot);
  const [kind, setKind] = useState<MovementKind>("deposit");
  const [interest, setInterest] = useState(false);
  const [withholding, setWithholding] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review>();
  const [dirty, setDirty] = useState(false);
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const originalItem = action.type === "create" ? undefined : action.item;
  const item = state.porquinhos?.items.find(row => row.id === originalItem?.id);
  const asOf = period < today().slice(0, 7) ? today().slice(0, 7) : period;
  const originalPlan = originalItem?.plans?.filter(plan => plan.from <= asOf).at(-1);
  const [mode, setMode] = useState<ContributionPlan["mode"]>(originalPlan?.mode ?? "fixed");
  const [goalId, setGoalId] = useState("");
  const goals = (state.planning?.goals ?? []).filter(goal =>
    (!item?.archived && goal.status === "active") || item?.allocations?.some(row => row.goalId === goal.id));
  const removed = !!originalItem && !item;
  const stale = expected !== snapshot;
  const lastDate = item?.movements.at(-1)?.date ?? item?.referenceDate;
  const currentDate = today();
  const titles = { create: "Novo porquinho", edit: "Editar porquinho", rate: "Alterar remuneração",
    archive: item?.archived ? "Reativar porquinho" : "Arquivar porquinho", movement: "Registrar movimentação",
    reconcile: "Conciliar saldo", allocate: "Destinar a uma meta", plan: "Planejar contribuição", reverse: "Estornar movimentação" };
  const origin = new Set(item?.movements.flatMap(row => row.kind === "reversal" ? [row.reversesId] : []));
  const origins = item?.movements.flatMap(row => (row.kind === "yield-gross" || row.kind === "withdrawal") &&
    !row.withholding && !origin.has(row.id) ? [row] : []) ?? [];
  const accounts = state.entryLedger?.accounts.filter(row => !row.archived && row.type !== "credit_card") ?? [];

  async function save(command: PorquinhoCommand) {
    if (inFlight.current || stale || removed) return;
    if (!expected) { setError("Não foi possível ler a versão atual dos dados."); return; }
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await savePorquinho(expected, command, state);
      onSaved(result.state, result.raw);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível gravar a movimentação.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (review || stale || removed || inFlight.current) return;
    const form = new FormData(event.currentTarget);
    const name = text(form, "name"), institution = text(form, "institution");
    const date = text(form, "date");
    const note = text(form, "note") || undefined;
    try {
      if (action.type === "create") {
        if (date > currentDate) throw Error("Informe uma data de referência até hoje.");
        void save({ type: "create", item: { id, name, institution, openingCents: amount(form, "amount", 0),
          referenceDate: date, initialCdiPercent: interest ? percent(form, "percent") : null } });
        return;
      }
      if (!item) throw Error("Porquinho indisponível.");
      if (action.type === "edit") { void save({ type: "edit", id: item.id, name, institution }); return; }
      if (action.type === "archive") { void save({ type: "archive", id: item.id, archived: !item.archived }); return; }
      if (action.type === "allocate") {
        void save({ type: "allocate", id: item.id, goalId, amountCents: amount(form, "amount", 0) });
        return;
      }
      if (action.type === "plan") {
        const since = text(form, "since");
        if (!monthOK(since) || since < currentDate.slice(0, 7)) throw Error("Informe o mês atual ou um mês futuro.");
        const enabled = form.has("enabled");
        const value = mode === "fixed" ? amount(form, "amount", enabled ? undefined : 0)
          : !enabled && !text(form, "salary-percent") ? 0 : Math.round(percent(form, "salary-percent") * 100);
        void save({ type: "plan", id: item.id, plan: {
          from: since, enabled, day: Number(text(form, "day")), mode, value,
        }, reconcileDays: Number(text(form, "reconcile-days")) });
        return;
      }
      if (action.type === "rate") {
        void save({ type: "change-rate", id: item.id, change: { id, effectiveOn: date, cdiPercent: interest ? percent(form, "percent") : null } });
        return;
      }
      if (date > currentDate) throw Error("Movimentações confirmadas precisam ter data até hoje.");
      if (action.type === "reverse" && action.original) {
        void save({ type: "reverse", id: item.id, movementId: id, reversesId: action.original.id, date, note });
        return;
      }
      if (action.type === "reconcile") {
        const before = porquinhoBalance(item), target = amount(form, "amount");
        const difference = target - before;
        if (!difference) {
          setError("");
          setReview({ before, target, command: { type: "reconcile", id: item.id, date } });
          return;
        }
        const classification = text(form, "classification") as MovementKind;
        if (!(difference > 0
          ? ["adjustment-credit", "yield-gross", "yield-net"].includes(classification)
          : ["adjustment-debit", "fee"].includes(classification)))
          throw Error("Escolha uma classificação compatível com o sinal da diferença.");
        if (!note) throw Error("Informe a justificativa da diferença.");
        const movement = { id, date, kind: classification, amountCents: Math.abs(difference), note };
        setError("");
        setReview({ before, target, command: { type: "reconcile", id: item.id, date, movement } });
        return;
      }
      const accountId = kind === "deposit" || kind === "withdrawal" ? text(form, "account") || undefined : undefined;
      const appliesToId = kind === "tax" || kind === "fee" ? text(form, "origin") || undefined : undefined;
      const movement: Posting = { id, date, kind, amountCents: amount(form, "amount"), note, accountId, appliesToId };
      if (kind === "withdrawal" && withholding) {
        movement.withholding = { taxCents: amount(form, "tax", 0), feeCents: amount(form, "fee", 0) };
        const net = netWithdrawal(movement);
        if (net <= 0 || net === movement.amountCents) throw Error("A retenção precisa ser maior que zero e menor que o resgate bruto.");
        setError("");
        setReview({ withdrawal: movement, command: { type: "post", id: item.id, movement } });
      } else void save({ type: "post", id: item.id, movement });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return <EntryDialog className="pig-dialog" title={titles[action.type]} closeLabel="Fechar formulário do Porquinho"
    description="Registre apenas valores que você conferiu."
    onClose={() => { if (!inFlight.current) onClose(); }} dirty={dirty && !busy}>
    {(error || stale || removed) && <p role="alert" className="warning-banner">
      {removed ? "O porquinho foi removido em outra aba." : stale ? "Os dados mudaram em outra aba. Seu formulário foi mantido." : error}
    </p>}
    {stale && !removed && <Button variant="outline" type="button" onClick={() => {
      setExpected(snapshot); setReview(undefined); setError("");
    }}>Usar dados atualizados e revisar</Button>}
    <form className="pig-form" onSubmit={submit} onChange={() => setDirty(true)}>
      <fieldset disabled={busy || !!review || removed}>
        {(action.type === "create" || action.type === "edit") && <>
          <Field label="Nome"><input required maxLength={240} name="name" defaultValue={originalItem?.name} /></Field>
          <Field label="Instituição financeira"><input required maxLength={240} name="institution" defaultValue={originalItem?.institution} /></Field>
        </>}
        {action.type === "create" && <>
          <MoneyField label="Saldo inicial" name="amount" />
          <Field label="Data de referência"><DatePicker aria-label="Data de referência" required name="date" defaultValue={currentDate} min="2000-01-01" max={currentDate} /></Field>
        </>}
        {(action.type === "create" || action.type === "rate") && <>
          <label className="pig-check"><input type="checkbox" checked={interest} onChange={event => setInterest(event.target.checked)} /> Remunerado pelo CDI</label>
          {interest && <PercentField label="Percentual contratado do CDI" name="percent" required />}
          {action.type === "rate" && <Field label="Vigência"><DatePicker aria-label="Vigência" required name="date"
            min={item?.rates.at(-1)?.effectiveOn ?? item?.referenceDate} max="2099-12-31" defaultValue={currentDate} /></Field>}
        </>}
        {action.type === "allocate" && item && <>
          <p>Saldo livre <strong>{money(allocationTotals(item).free)}</strong>. Use zero para liberar uma destinação.</p>
          <Field label="Meta financeira"><select required value={goalId} onChange={event => setGoalId(event.target.value)}>
            <option value="">Selecione uma meta</option>
            {goals.map((goal, index) => <option key={goal.id} value={goal.id}>
              {hidden ? `Meta ${index + 1}` : goal.name}{goal.status !== "active" ? " · Inativa" : ""}
            </option>)}
          </select></Field>
          <MoneyField key={goalId} label="Total destinado à meta" name="amount"
            initial={item.allocations?.find(row => row.goalId === goalId)?.amountCents ?? 0} />
        </>}
        {action.type === "plan" && <>
          <label className="pig-check"><input type="checkbox" name="enabled" defaultChecked={originalPlan?.enabled ?? true} /> Contribuição planejada ativa</label>
          <Field label="Mês inicial"><MonthPicker type="month" aria-label="Mês inicial" name="since" min={currentDate.slice(0, 7)} defaultValue={asOf} required /></Field>
          <Field label="Dia planejado"><input type="number" name="day" required min={1} max={31} defaultValue={originalPlan?.day ?? 10} /></Field>
          <Field label="Referência da contribuição"><select value={mode} onChange={event => setMode(event.target.value as ContributionPlan["mode"])}>
            <option value="fixed">Valor fixo mensal</option>
            <option value="declared">Percentual do salário declarado em Configurações</option>
            <option value="received">Percentual do salário identificado e recebido no mês</option>
          </select></Field>
          {mode === "fixed" ? <MoneyField label="Valor mensal" name="amount" required
            initial={originalPlan?.mode === "fixed" ? originalPlan.value : undefined} /> :
            <PercentField label="Percentual do salário" name="salary-percent" required
              defaultValue={originalPlan && originalPlan.mode !== "fixed" ? originalPlan.value / 100 : ""} />}
          <Field label="Lembrete de conciliação em dias"><input type="number" name="reconcile-days" min={0} max={365}
            defaultValue={originalItem?.reconcileDays ?? 0} required /></Field>
          <p className="muted">Use 0 para desativar o lembrete. A contribuição planejada não movimenta dinheiro.</p>
        </>}
        {action.type === "archive" && <p>{item?.archived ? "O porquinho voltará a aceitar movimentações." :
          "O saldo continuará no total guardado e o histórico será preservado."}</p>}
        {action.type === "movement" && <>
          <Field label="Tipo de movimentação"><select name="kind" value={kind} onChange={event => setKind(event.target.value as MovementKind)}>
            {Object.entries(movementLabels).filter(([value]) => value !== "reversal").map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></Field>
          <MoneyField label={kind === "withdrawal" && withholding ? "Valor bruto do resgate" : "Valor da movimentação"} name="amount" required />
          {(kind === "deposit" || kind === "withdrawal") && !!accounts.length && <Field label={kind === "deposit" ? "Conta de origem" : "Conta de destino"}>
            <select name="account"><option value="">Sem vínculo com conta</option>
              {accounts.map((account, index) => <option key={account.id} value={account.id}>{hidden ? `Conta ${index + 1}` : account.name}</option>)}
            </select>
          </Field>}
          {kind === "withdrawal" && <>
            <label className="pig-check"><input type="checkbox" checked={withholding} onChange={event => setWithholding(event.target.checked)} /> Houve retenção no resgate</label>
            {!withholding && <p className="muted">Se houve desconto antes de o dinheiro chegar à conta, informe a retenção acima.</p>}
            {withholding && <>
              <MoneyField label="Imposto retido" name="tax" /><MoneyField label="Taxa retida" name="fee" />
              <p className="muted">Informe os descontos do resgate. O líquido será creditado na conta vinculada.</p>
            </>}
          </>}
          {(kind === "tax" || kind === "fee") && <>
            <Field label="Operação relacionada"><select name="origin" required={kind === "tax"} key={kind}>
              <option value="">{kind === "tax" ? "Selecione a operação" : "Taxa independente debitada da reserva"}</option>
              {origins.map(row => <option key={row.id} value={row.id}>{movementLabels[row.kind]} · {dateLabel(row.date)} · {money(row.amountCents)}</option>)}
            </select></Field>
            <p className="muted">Use este registro para descontos debitados da reserva. Retenções na fonte entram no resgate.</p>
          </>}
        </>}
        {action.type === "reconcile" && <>
          <p>Saldo registrado <strong>{money(porquinhoBalance(item ?? action.item))}</strong></p>
          <MoneyField label="Saldo informado pela instituição" name="amount" required />
          <Field label="Classificação da diferença"><select name="classification" defaultValue="">
            <option value="">Selecione</option>
            {["adjustment-credit", "adjustment-debit", "yield-gross", "yield-net", "fee"].map(value =>
              <option key={value} value={value}>{movementLabels[value as MovementKind]}</option>)}
          </select></Field>
        </>}
        {action.type === "reverse" && action.original && <p>
          {movementLabels[action.original.kind]} de {money(action.original.amountCents)} em {dateLabel(action.original.date)}.
        </p>}
        {["movement", "reconcile", "reverse"].includes(action.type) && <>
          <Field label="Data da movimentação"><DatePicker aria-label="Data da movimentação" name="date" required
            min={lastDate} max={currentDate} defaultValue={currentDate} /></Field>
          <Field label="Justificativa ou observação"><input name="note" maxLength={240}
            required={action.type === "movement" && kind.startsWith("adjustment-")} /></Field>
        </>}
      </fieldset>
      {review && <section aria-label="Prévia da movimentação" className="pig-review">
        {review.before !== undefined && review.target !== undefined &&
          <p>Diferença <strong>{money(review.target - review.before)}</strong> · Saldo após a confirmação <strong>{money(review.target)}</strong></p>}
        {review.withdrawal && <p>Saída bruta <strong>{money(review.withdrawal.amountCents)}</strong> ·
          Valor líquido {review.withdrawal.accountId ? "na conta" : "do resgate"} <strong>{money(netWithdrawal(review.withdrawal))}</strong></p>}
        <div className="pig-actions">
          <Button variant="outline" type="button" disabled={busy} onClick={() => setReview(undefined)}>Voltar à edição</Button>
          <Button type="button" disabled={busy || stale || removed} onClick={() => void save(review.command)}>{review.before === review.target && review.target !== undefined ? "Confirmar conferência" : "Confirmar movimentação"}</Button>
        </div>
      </section>}
      {!review && <div className="pig-actions">
        <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={busy || stale || removed}>{busy ? "Salvando…" :
          action.type === "reconcile" ? "Conferir diferença" : action.type === "archive" ? titles.archive :
          action.type === "reverse" ? "Confirmar estorno" : "Salvar"}</Button>
      </div>}
    </form>
  </EntryDialog>;
}
