import { validate, type State } from "../model.ts";
import { coordinatedSave } from "../receipts/storage.ts";
import { isAccountMovement, type Porquinho, type Posting, type RateChange } from "./model.ts";

export type PorquinhoCommand =
  | { type: "create"; item: Omit<Porquinho, "rates" | "movements" | "archived"> }
  | { type: "edit"; id: string; name: string; institution: string }
  | { type: "archive"; id: string; archived: boolean }
  | { type: "change-rate"; id: string; change: RateChange }
  | { type: "post"; id: string; movement: Posting }
  | { type: "reverse"; id: string; movementId: string; reversesId: string; date: string; note?: string };

function update(item: Porquinho, command: Exclude<PorquinhoCommand, { type: "create" }>, state: State): Porquinho {
  if (command.type === "edit") return { ...item, name: command.name, institution: command.institution };
  if (command.type === "archive") return { ...item, archived: command.archived };
  if (item.archived) throw Error("Porquinho arquivado");
  if (command.type === "change-rate") return { ...item, rates: [...item.rates, command.change] };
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
export async function savePorquinho(expectedRaw: string, command: PorquinhoCommand) {
  const state: unknown = JSON.parse(expectedRaw);
  validate(state);
  const next = applyPorquinho(state, command);
  const raw = await coordinatedSave(next, [], expectedRaw);
  return { state: next, raw };
}
