import { validate, type State } from "../model.ts";
import { coordinatedSave } from "../receipts/storage.ts";
import { authorityEnabled } from "../../experimental/profile.ts";
import { authorityToken, saveConfirmed } from "../persistence/runtime.ts";
import { balance as goalBalance, type Goal } from "../planning/data.ts";
import { isAccountMovement, type ContributionPlan, type PigIcon, type Porquinho, type Posting, type RateChange } from "./model.ts";

type NewPorquinho = Omit<Porquinho, "rates" | "movements" | "archived" | "allocations" | "plans" | "reconcileDays" | "reconciledOn" | "goalId">;
export type GoalDraft = Pick<Goal, "id" | "category" | "target" | "monthly" | "deadline">;
type Slices = Pick<State, "porquinhos" | "planning">;

export type PorquinhoCommand =
  | { type: "create"; item: NewPorquinho; goal?: GoalDraft }
  | { type: "bring"; item: Omit<NewPorquinho, "openingCents" | "name">; goalId: string; movementId: string; accountId?: string }
  | { type: "restore"; before: Slices; after: Slices }
  | { type: "edit"; id: string; name: string; institution: string; icon?: PigIcon; goal?: GoalDraft | null }
  | { type: "archive"; id: string; archived: boolean }
  | { type: "change-rate"; id: string; change: RateChange }
  | { type: "allocate"; id: string; goalId: string; amountCents: number }
  | { type: "plan"; id: string; plan: ContributionPlan; reconcileDays: number }
  | { type: "reconcile"; id: string; date: string; movement?: Posting }
  | { type: "post"; id: string; movement: Posting }
  | { type: "reverse"; id: string; movementId: string; reversesId: string; date: string; note?: string };

const newGoal = (name: string, goal: GoalDraft): Goal =>
  ({ ...goal, name: name.slice(0, 100), note: "", status: "active", movements: [], months: {} });
const activeAccount = (state: State, id: string) =>
  state.entryLedger?.accounts.some(account => account.id === id && !account.archived && account.type !== "credit_card");

function update(item: Porquinho, command: Exclude<PorquinhoCommand, { type: "create" | "bring" | "restore" }>, state: State): Porquinho {
  if (command.type === "edit") return {
    ...item, name: command.name, institution: command.institution, ...(command.icon ? { icon: command.icon } : {}) };
  if (command.type === "archive") return { ...item, archived: command.archived };
  if (command.type === "allocate") {
    if (item.goalId) throw Error("O saldo deste porquinho já conta inteiro para a meta dele.");
    const current = item.allocations?.find(row => row.goalId === command.goalId)?.amountCents ?? 0;
    const goal = state.planning?.goals.find(row => row.id === command.goalId);
    if (!Number.isSafeInteger(command.amountCents) || command.amountCents < 0 || !goal ||
      (command.amountCents > current && (item.archived || goal.status !== "active")))
      throw Error("A destinação exige saldo disponível e uma meta ativa.");
    const allocations = (item.allocations ?? []).filter(row => row.goalId !== goal.id);
    if (command.amountCents) allocations.push({ goalId: goal.id, amountCents: command.amountCents });
    return { ...item, allocations };
  }
  if (item.archived) throw Error("Porquinho arquivado");
  if (command.type === "change-rate") return { ...item, rates: [...item.rates, command.change] };
  if (command.type === "plan") return {
    ...item, reconcileDays: command.reconcileDays,
    plans: [...(item.plans ?? []).filter(row => row.from !== command.plan.from), command.plan]
      .sort((a, b) => a.from.localeCompare(b.from)),
  };
  if (command.type === "reconcile") {
    if (item.reconciledOn && command.date < item.reconciledOn)
      throw Error("A conferência não pode ser anterior à última conciliação.");
    if (command.movement && (command.movement.date !== command.date ||
      !["adjustment-credit", "adjustment-debit", "yield-gross", "yield-net", "fee"].includes(command.movement.kind)))
      throw Error("Classificação inválida para conciliação.");
    const next = command.movement ? update(item, { type: "post", id: item.id, movement: command.movement }, state) : item;
    return { ...next, reconciledOn: command.date };
  }
  if (command.type === "post") {
    if ((command.movement.kind as string) === "reversal") throw Error("Use o comando de estorno");
    if (isAccountMovement(command.movement) &&
      !activeAccount(state, command.movement.accountId!))
      throw Error("Selecione uma conta financeira ativa");
    return { ...item, movements: [...item.movements, command.movement] };
  }
  const original = item.movements.find(row => row.id === command.reversesId);
  if (!original || original.kind === "reversal") throw Error("Movimentação original inexistente");
  return { ...item, movements: [...item.movements, {
    kind: "reversal", id: command.movementId, date: command.date, amountCents: original.amountCents,
    reversesId: original.id, ...(command.note === undefined ? {} : { note: command.note }),
  }] };
}

/** Pure command. Both legs of linked transfers are represented by a single validated posting. */
export function applyPorquinho(state: State, input: PorquinhoCommand): State {
  validate(state);
  const command = structuredClone(input);
  const items = [...(state.porquinhos?.items ?? [])];
  let goals = state.planning?.goals ?? [];
  if (command.type === "restore") {
    // Undo only while nothing else touched the same records.
    if (JSON.stringify([state.porquinhos, state.planning]) !== JSON.stringify([command.after.porquinhos, command.after.planning]))
      throw Error("Os porquinhos ou as metas já mudaram depois disso. Use o estorno no histórico.");
    const { porquinhos: _items, planning: _goals, ...rest } = state;
    const next = { ...rest, ...command.before, revision: state.revision + 1 } as State;
    validate(next);
    return next;
  }
  if (command.type === "create") {
    items.push({ ...command.item, archived: false, rates: [], movements: [], ...(command.goal ? { goalId: command.goal.id } : {}) });
    if (command.goal) goals = [...goals, newGoal(command.item.name, command.goal)];
  } else if (command.type === "bring") {
    const goal = goals.find(row => row.id === command.goalId);
    if (!goal || !["active", "paused"].includes(goal.status)) throw Error("Escolha uma meta em andamento.");
    if (items.some(row => row.goalId === goal.id)) throw Error("Esta meta já tem um porquinho.");
    if (command.accountId && !activeAccount(state, command.accountId)) throw Error("Selecione uma conta financeira ativa");
    const amountCents = goalBalance(goal), posted = !!command.accountId && amountCents > 0;
    items.push({ ...command.item, name: goal.name, goalId: goal.id, openingCents: posted ? 0 : amountCents, archived: false, rates: [],
      movements: posted ? [{ id: command.movementId, kind: "deposit", date: command.item.referenceDate, amountCents,
        accountId: command.accountId, note: "Veio do cofrinho da meta" }] : [] });
    // The same save empties the cofrinho, so the money is never in both places.
    if (amountCents) goals = goals.map(row => row !== goal ? row : { ...goal, movements: [...goal.movements, {
      id: crypto.randomUUID(), delta: -amountCents, date: command.item.referenceDate, period: command.item.referenceDate.slice(0, 7),
      note: "Levado para o porquinho", porquinhoId: command.item.id, ...(posted ? { postingId: command.movementId } : {}) }] });
  } else {
    const index = items.findIndex(item => item.id === command.id);
    if (index < 0) throw Error("Porquinho inexistente");
    const old = items[index];
    items[index] = update(old, command, state);
    if (command.type === "edit" && old.goalId) goals = goals.map(goal => goal.id !== old.goalId ? goal : {
      ...goal, ...(goal.name === old.name.slice(0, 100) ? { name: command.name.slice(0, 100) } : {}),
      ...(command.goal ? { target: command.goal.target, monthly: command.goal.monthly, deadline: command.goal.deadline } : {}),
      // Without a target the goal leaves the active list and keeps its history.
      ...(command.goal === null && goal.status !== "purchased" ? { status: "archived" as const } : {}),
    });
    if (command.type === "edit" && command.goal === null) delete items[index].goalId;
    if (command.type === "edit" && command.goal && !old.goalId) {
      items[index] = { ...items[index], goalId: command.goal.id };
      goals = [...goals, newGoal(command.name, command.goal)];
    }
  }
  const next: State = { ...state, revision: state.revision + 1, porquinhos: { version: 1, items },
    ...(!state.planning && !goals.length ? {} : { planning: { version: 1, goals } }) };
  validate(next);
  return next;
}

/** Uses the same origin-wide lock and snapshot comparison as protected backup restoration. */
export async function savePorquinho(expectedRaw: string, command: PorquinhoCommand, draft?: State) {
  if (authorityEnabled) {
    if (!draft || authorityToken(draft) !== expectedRaw) throw Error("Revise o Porquinho na versão atual.");
    const saved = await saveConfirmed(applyPorquinho(draft, command), expectedRaw);
    return { state: saved.state, raw: saved.token };
  }
  const state: unknown = JSON.parse(expectedRaw);
  validate(state);
  const next = applyPorquinho(state, command);
  const raw = await coordinatedSave(next, [], expectedRaw);
  return { state: next, raw };
}
