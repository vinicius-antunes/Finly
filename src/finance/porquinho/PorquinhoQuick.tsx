// Formulários curtos do Porquinho: guardar, resgatar, atualizar o saldo, criar em 3 passos, editar e levar o cofrinho de uma meta.
import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { MonthPicker } from "@/components/ui/month-picker";
import { EntryDialog } from "../entry-system/ui/EntryDialog";
import { dateInMonth } from "../entry-system/credit/dates";
import { accountVariation } from "../entry-system/finance";
import { decimal, parseMoney, today } from "../entry-system/ui/money";
import type { State } from "../model";
import { balance as goalBalance } from "../planning/data";
import { PrivateInput, useDisplayMoney, usePrivacy } from "../privacy";
import { applyPorquinho, savePorquinho, type GoalDraft, type PorquinhoCommand } from "./commands";
import { Field, percent } from "./fields";
import { goalOf, monthlyNeeded } from "./integrations";
import { iconFor, pigKinds } from "./kinds";
import { pigIcons, porquinhoBalance, porquinhoHistory, type MovementKind, type PigIcon, type Porquinho } from "./model";

export type QuickAction =
  | { type: "deposit" | "withdrawal" | "update" | "edit"; item: Porquinho }
  | { type: "new" }
  | { type: "bring"; goalId: string };
export type Undo = { before: Pick<State, "porquinhos" | "planning">; after: Pick<State, "porquinhos" | "planning"> };
export type Saved = (state: State, serialized: string, notice?: { text: string; undo: Undo }) => void;

const titles = { deposit: "Guardar", withdrawal: "Resgatar", update: "Atualizar saldo", edit: "Editar porquinho", bring: "Levar para um porquinho" };
const steps = ["Para que você quer guardar?", "Quanto você quer juntar?", "Onde o dinheiro fica?"];
const slices = (state: State) => ({
  ...(state.porquinhos ? { porquinhos: state.porquinhos } : {}), ...(state.planning ? { planning: state.planning } : {}) });
const centsOf = (value: string) => { try { return value.trim() ? parseMoney(value) : 0; } catch { return undefined; } };

export default function PorquinhoQuick({ action, state, snapshot, onClose, onSaved }: {
  action: QuickAction; state: State; snapshot: string | null; onClose: () => void; onSaved: Saved;
}) {
  const [ids] = useState(() => ({ item: crypto.randomUUID(), goal: crypto.randomUUID(), movement: crypto.randomUUID() }));
  const [expected, setExpected] = useState(snapshot);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const inFlight = useRef(false);
  const money = useDisplayMoney();
  const { hidden } = usePrivacy();
  const now = today();
  const item = "item" in action ? state.porquinhos?.items.find(row => row.id === action.item.id) : undefined;
  const goal = action.type === "bring" ? state.planning?.goals.find(row => row.id === action.goalId) : item && goalOf(state, item);
  const missing = ("item" in action && !item) || (action.type === "bring" && !goal);
  const accounts = useMemo(() => (state.entryLedger?.accounts ?? []).filter(row => !row.archived && row.type !== "credit_card")
    .map(row => ({ id: row.id, name: row.name,
      cents: accountVariation(state.entryLedger!, row.id, undefined, state.porquinhos, state.investments) })), [state]);
  const lastAccount = [...item?.movements ?? []].reverse().find(row => row.kind !== "reversal" && row.accountId && accounts.some(account => account.id === row.accountId));

  const slide = useSlidingSelection("ring");
  const [step, setStep] = useState(0);
  const [value, setValue] = useState("");
  const [accountId, setAccountId] = useState((lastAccount && "accountId" in lastAccount && lastAccount.accountId) || accounts[0]?.id || "");
  const [date, setDate] = useState(now);
  const [name, setName] = useState(item?.name ?? "");
  const [icon, setIcon] = useState<PigIcon>(item?.icon ?? (action.type === "bring" && goal ? iconFor(goal.category) : action.type === "new" ? "travel" : "other"));
  const [target, setTarget] = useState(action.type === "edit" && goal ? decimal(goal.target) : "");
  const [until, setUntil] = useState(goal?.deadline.slice(0, 7) ?? "");
  const [monthly, setMonthly] = useState(action.type === "edit" && goal?.monthly ? decimal(goal.monthly) : "");
  const [institution, setInstitution] = useState(item?.institution ?? "");
  const [opening, setOpening] = useState("");
  const [rate, setRate] = useState(action.type === "new" ? "100" : "none");
  const [where, setWhere] = useState<"account" | "elsewhere">(accounts.length ? "account" : "elsewhere");
  const [reason, setReason] = useState<MovementKind>();
  const stale = expected !== snapshot;

  const saved = item ? porquinhoBalance(item) : 0;
  const cofrinho = action.type === "bring" && goal ? goalBalance(goal) : 0;
  const typed = centsOf(value) ?? 0;
  const account = accounts.find(row => row.id === accountId);
  const difference = action.type === "update" && value ? typed - saved : 0;
  const kind = reason ?? (difference > 0 ? "yield-net" : "fee");
  const already = item && goal ? saved : centsOf(opening) ?? 0;
  const perMonth = until && until > now.slice(0, 7) ? monthlyNeeded((centsOf(target) ?? 0) - already, now.slice(0, 7), until) : 0;
  const pigName = (row?: { name: string }) => hidden ? "Porquinho" : row?.name ?? "";
  const accountName = (row: { name: string }, index = accounts.findIndex(one => one.name === row.name)) => hidden ? `Conta ${index + 1}` : row.name;

  function goalDraft(id: string): GoalDraft | undefined {
    const cents = centsOf(target);
    if (cents === undefined) throw Error("Confira o valor da meta.");
    if (!cents) return undefined;
    if (until && until < now.slice(0, 7) && until !== goal?.deadline.slice(0, 7)) throw Error("Escolha um mês a partir deste.");
    const plan = perMonth || centsOf(monthly);
    if (plan === undefined) throw Error("Confira o valor por mês.");
    // An unchanged month keeps the exact day the goal already had.
    const deadline = !until ? "" : until === goal?.deadline.slice(0, 7) ? goal.deadline : dateInMonth(until, 31);
    return { id, category: pigKinds[icon].category, target: cents, monthly: plan, deadline };
  }
  function command(): { command: PorquinhoCommand; text: string } {
    const cents = centsOf(value);
    const label = (row: { name: string }) => hidden ? "no porquinho" : `em ${row.name}`;
    if (action.type === "deposit" || action.type === "withdrawal") {
      if (!cents) throw Error("Digite um valor maior que zero.");
      if (date > now) throw Error("Escolha uma data até hoje.");
      if (action.type === "withdrawal" && cents > saved) throw Error(`O porquinho tem ${money(saved)}.`);
      return { command: { type: "post", id: item!.id, movement: { id: ids.movement, kind: action.type, date, amountCents: cents,
        ...(accountId ? { accountId } : {}) } },
        text: action.type === "deposit" ? `${money(cents)} guardados ${label(item!)}.` : `Resgate de ${money(cents)} registrado.` };
    }
    if (action.type === "update") {
      if (!value.trim() || cents === undefined) throw Error("Digite o saldo que o banco mostra.");
      return { command: { type: "reconcile", id: item!.id, date: now, ...(difference ? { movement: {
        id: ids.movement, date: now, kind, amountCents: Math.abs(difference), note: "Saldo atualizado" } } : {}) },
        text: !difference ? "Saldo conferido." : kind === "yield-net" ? `Rendimento de ${money(difference)} registrado.` : "Saldo atualizado." };
    }
    if (action.type === "bring") {
      if (!institution.trim()) throw Error("Informe onde o dinheiro fica.");
      return { command: { type: "bring", goalId: goal!.id, movementId: ids.movement,
        ...(where === "account" && accountId && cofrinho ? { accountId } : {}),
        item: { id: ids.item, icon, institution: institution.trim(), referenceDate: now, initialCdiPercent: contracted() } },
        text: hidden ? "Meta levada para um porquinho." : `${goal!.name} agora tem um porquinho.` };
    }
    if (!name.trim()) throw Error("Dê um nome ao porquinho.");
    if (!institution.trim()) throw Error("Informe onde o dinheiro fica.");
    if (action.type === "edit") {
      const allocated = !!item!.allocations?.length;
      const draft = allocated ? undefined : goalDraft(item!.goalId ?? ids.goal);
      return { command: { type: "edit", id: item!.id, name: name.trim(), institution: institution.trim(), icon,
        ...(draft ? { goal: draft } : item!.goalId ? { goal: null } : {}) }, text: "Porquinho atualizado." };
    }
    const openingCents = centsOf(opening);
    if (openingCents === undefined) throw Error("Confira o valor que já está lá.");
    const draft = goalDraft(ids.goal);
    return { command: { type: "create", item: { id: ids.item, name: name.trim(), icon, institution: institution.trim(), openingCents,
      referenceDate: now, initialCdiPercent: contracted() }, ...(draft ? { goal: draft } : {}) }, text: "Porquinho criado." };
  }
  function contracted() {
    if (rate === "none") return null;
    const form = new FormData();
    form.set("rate", rate);
    const result = percent(form, "rate");
    if (result < 0) throw Error("Informe um percentual válido.");
    return result;
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || stale || missing) return;
    setError("");
    try {
      if (action.type === "new" && step < 2) {
        if (step === 0 && !name.trim()) throw Error("Dê um nome ao porquinho.");
        if (step === 1) goalDraft(ids.goal);
        setStep(step + 1);
        return;
      }
      if (!expected) throw Error("Não foi possível ler a versão atual dos dados.");
      const next = command();
      applyPorquinho(state, next.command); // the rules answer before anything is saved
      inFlight.current = true;
      setBusy(true);
      const before = slices(state);
      const result = await savePorquinho(expected, next.command, state);
      onSaved(result.state, result.raw, { text: next.text, undo: { before, after: slices(result.state) } });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.replace(/^Porquinho: /, "").replace(/^./, first => first.toUpperCase()) : "Não foi possível salvar.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const moneyField = (label: string, current: string, change: (value: string) => void, big = false) =>
    <Field label={label}><PrivateInput currency aria-label={label} inputMode="decimal" autoComplete="off" placeholder="R$ 0,00"
      className={big ? "pig-money" : undefined} value={current} onChange={event => change(event.target.value)} /></Field>;
  const pair = (label: string, cents: number) => <p><span>{label}</span><strong>{money(cents)}</strong></p>;
  const accountField = (label: string, optional = true) => !!accounts.length && <Field label={label}>
    <select aria-label={label} value={accountId} onChange={event => setAccountId(event.target.value)}>
      {accounts.map((row, index) => <option key={row.id} value={row.id}>{accountName(row, index)} · {money(row.cents)}</option>)}
      {optional && <option value="">Nenhuma conta do Finly</option>}
    </select></Field>;
  const kindPicker = <div ref={slide} className="pig-kinds" role="group" aria-label="Objetivo">
    {pigIcons.map(id => { const { icon: Icon, label } = pigKinds[id];
      return <button key={id} type="button" aria-pressed={icon === id} onClick={() => { setIcon(id); setDirty(true); }}><Icon aria-hidden="true" />{label}</button>; })}
  </div>;
  const placeFields = <>
    <Field label="Banco ou lugar"><input maxLength={240} value={institution} placeholder="Ex.: nome do banco" onChange={event => setInstitution(event.target.value)} /></Field>
    {action.type === "new" && moneyField("Já tem quanto lá? (opcional)", opening, setOpening)}
    {action.type !== "edit" && <Field label="Rendimento"><select aria-label="Rendimento" value={rate === "none" || rate === "100" ? rate : "other"}
      onChange={event => setRate(event.target.value === "other" ? "" : event.target.value)}>
      <option value="100">100% do CDI</option><option value="other">Outro percentual do CDI</option><option value="none">Não rende</option>
    </select></Field>}
    {action.type !== "edit" && rate !== "none" && rate !== "100" && <Field label="Percentual do CDI"><PrivateInput inputMode="decimal"
      aria-label="Percentual do CDI" value={rate} onChange={event => setRate(event.target.value)} /></Field>}
  </>;
  const goalFields = <>
    {moneyField("Meta (opcional)", target, setTarget, action.type === "new")}
    <Field label="Até quando? (opcional)"><MonthPicker type="month" aria-label="Até quando?" value={until} min={now.slice(0, 7)} max="2099-12"
      onChange={event => { setUntil(event.target.value); setDirty(true); }} /></Field>
    {until && <Button type="button" variant="ghost" className="pig-clear" onClick={() => setUntil("")}>Deixar sem data</Button>}
    {perMonth > 0 ? <div className="pig-effect" aria-live="polite">{pair("Guarde por mês", perMonth)}</div>
      : !!centsOf(target) && moneyField("Quanto quer guardar por mês? (opcional)", monthly, setMonthly)}
  </>;

  return <EntryDialog className="pig-dialog pig-quick" title={action.type === "new" ? steps[step] : titles[action.type]}
    closeLabel="Fechar formulário do Porquinho"
    description={action.type === "new" ? `Passo ${step + 1} de 3` : action.type === "bring" ? `${hidden ? "A meta" : goal?.name ?? "A meta"} tem ${money(cofrinho)} no cofrinho.`
      : `${pigName(item)} tem ${money(saved)}.`}
    onClose={() => { if (!inFlight.current) onClose(); }} dirty={dirty && !busy}>
    {(error || stale || missing) && <p role="alert" className="warning-banner">
      {missing ? "Este porquinho não existe mais." : stale ? "Os dados mudaram em outra aba. Seu formulário foi mantido." : error}</p>}
    {stale && !missing && <Button variant="outline" type="button" onClick={() => { setExpected(snapshot); setError(""); }}>Usar dados atualizados e revisar</Button>}
    <form className="pig-form" noValidate onSubmit={submit} onChange={() => { setDirty(true); setError(""); }}>
      <fieldset disabled={busy || missing}>
        {(action.type === "deposit" || action.type === "withdrawal") && <>
          {moneyField(action.type === "deposit" ? "Quanto você guardou?" : "Quanto você resgatou?", value, setValue, true)}
          <div className="pig-chips">
            {action.type === "withdrawal" && <button type="button" onClick={() => { setValue(decimal(saved)); setDirty(true); }}>Tudo</button>}
            {(action.type === "deposit" ? [5000, 10000, 20000] : [5000, 10000]).map(cents => <button key={cents} type="button"
              onClick={() => { setValue(decimal(typed + cents)); setDirty(true); setError(""); }}>+ R$ {cents / 100}</button>)}
          </div>
          {accountField(action.type === "deposit" ? "De qual conta saiu?" : "Para qual conta foi?")}
          <Field label="Quando?"><DatePicker aria-label="Quando?" value={date} min={item?.movements.at(-1)?.date ?? item?.referenceDate} max={now}
            onChange={event => { setDate(event.target.value); setDirty(true); }} /></Field>
          <div className="pig-effect" aria-live="polite">
            {pair(pigName(item), Math.max(0, saved + (action.type === "deposit" ? typed : -typed)))}
            {account && pair(accountName(account), account.cents + (action.type === "deposit" ? -typed : typed))}
          </div>
          <p className="muted">O Finly só anota. A transferência você faz no app do banco.
            {action.type === "withdrawal" && " Se houve imposto no resgate, use Registrar movimentação, em Mais opções."}</p>
        </>}
        {action.type === "update" && <>
          {moneyField("Quanto o banco mostra agora?", value, next => { setValue(next); setReason(undefined); }, true)}
          {!!difference && <Field label="O que mudou?"><select aria-label="O que mudou?" value={kind} onChange={event => setReason(event.target.value as MovementKind)}>
            {difference > 0 ? <><option value="yield-net">Rendimento</option><option value="adjustment-credit">Ajuste</option></>
              : <><option value="fee">Imposto ou taxa</option><option value="adjustment-debit">Ajuste</option></>}
          </select></Field>}
          <div className="pig-effect" aria-live="polite">{!value ? <p>Digite o saldo para ver a diferença.</p>
            : !difference ? <p>Saldo igual. Fica marcado como conferido hoje.</p>
              : pair(kind === "yield-net" ? "Rendimento a registrar" : "Diferença a registrar", difference)}</div>
          <p className="muted">Guardou ou resgatou algo que não anotou? Registre antes, para não virar rendimento.</p>
        </>}
        {action.type === "new" && step === 0 && <>{kindPicker}
          <Field label="Nome do porquinho"><input maxLength={100} value={name} placeholder="Ex.: viagem de férias" onChange={event => setName(event.target.value)} /></Field></>}
        {action.type === "new" && step === 1 && goalFields}
        {action.type === "new" && step === 2 && placeFields}
        {action.type === "edit" && <>
          <Field label="Nome"><input maxLength={240} value={name} onChange={event => setName(event.target.value)} /></Field>
          <Field label="Instituição financeira"><input maxLength={240} value={institution} onChange={event => setInstitution(event.target.value)} /></Field>
          {kindPicker}
          {item?.allocations?.length ? <p className="muted">Este porquinho já é dividido entre metas, em Destinar a metas.</p> : goalFields}
          {!!item?.goalId && !centsOf(target) && <p className="muted">Sem valor, a meta é arquivada em Planejamentos. O dinheiro continua no porquinho.</p>}
        </>}
        {action.type === "bring" && <>
          {cofrinho > 0 && <div ref={slide} className="pig-where" role="group" aria-label="Onde esse dinheiro está hoje?">
            <p>Onde esse dinheiro está hoje?</p>
            {!!accounts.length && <button type="button" aria-pressed={where === "account"} onClick={() => setWhere("account")}>Ainda na minha conta<small>Eu só tinha separado no Finly</small></button>}
            <button type="button" aria-pressed={where === "elsewhere"} onClick={() => setWhere("elsewhere")}>Já guardado em outro lugar<small>A saída da conta já foi registrada</small></button>
          </div>}
          {cofrinho > 0 && where === "account" && accountField("Conta", false)}
          {placeFields}
          {cofrinho > 0 && <div className="pig-effect">{pair("Cofrinho da meta", 0)}{pair("Porquinho", cofrinho)}
            {where === "account" && account ? pair(accountName(account), account.cents - cofrinho) : <p>Suas contas não mudam.</p>}</div>}
        </>}
      </fieldset>
      <div className="pig-actions pig-foot">
        {action.type === "new" && step > 0 && <Button type="button" variant="outline" disabled={busy} onClick={() => { setError(""); setStep(step - 1); }}>Voltar</Button>}
        <Button type="submit" disabled={busy || stale || missing}>{busy ? "Salvando…" : action.type === "new" ? step < 2 ? "Continuar" : "Criar porquinho"
          : { deposit: "Registrar", withdrawal: "Registrar resgate", update: "Atualizar", edit: "Salvar", bring: cofrinho ? `Levar ${money(cofrinho)}` : "Criar porquinho" }[action.type]}</Button>
      </div>
    </form>
  </EntryDialog>;
}

/** Moves of the last days, newest first, for the short list in the detail. */
export const latestMoves = (item: Porquinho, count = 5) => [...porquinhoHistory(item)].slice(-count).reverse();
