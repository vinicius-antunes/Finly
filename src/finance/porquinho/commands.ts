import { validate, type State } from "../model.ts";
import { coordinatedSave } from "../receipts/storage.ts";
import { authorityEnabled } from "../../experimental/profile.ts";
import { authorityToken, saveConfirmed } from "../persistence/runtime.ts";
import { isAccountMovement, type ContributionPlan, type Porquinho, type Posting, type RateChange } from "./model.ts";

export type PorquinhoCommand =
  | { type: "create"; item: Omit<Porquinho, "rates" | "movements" | "archived" | "allocations" | "plans" | "reconcileDays" | "reconciledOn"> }
  | { type: "edit"; id: string; name: string; institution: string }
  | { type: "archive"; id: string; archived: boolean }
  | { type: "change-rate"; id: string; change: RateChange }
  | { type: "allocate"; id: string; goalId: string; amountCents: number }
  | { type: "plan"; id: string; plan: ContributionPlan; reconcileDays: number }
  | { type: "reconcile"; id: string; date: string; movement?: Posting }
  | { type: "post"; id: string; movement: Posting }
  | { type: "reverse"; id: string; movementId: string; reversesId: string; date: string; note?: string };

function update(item: Porquinho, command: Exclude<PorquinhoCommand, { type: "create" }>, state: State): Porquinho {
  if (command.type === "edit") return { ...item, name: command.name, institution: command.institution };
  if (command.type === "archive") return { ...item, archived: command.archived };
  if (command.type === "allocate") {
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
      !state.entryLedger?.accounts.some(account => account.id === command.movement.accountId && !account.archived && account.type !== "credit_card"))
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
  if (command.type === "create") items.push({ ...command.item, archived: false, rates: [], movements: [] });
  else {
    const index = items.findIndex(item => item.id === command.id);
    if (index < 0) throw Error("Porquinho inexistente");
    items[index] = update(items[index], command, state);
  }
  const next: State = { ...state, revision: state.revision + 1, porquinhos: { version: 1, items } };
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
