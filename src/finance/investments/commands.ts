import { validate, type State } from "../model.ts";
import { coordinatedSave } from "../receipts/storage.ts";
import { authorityEnabled } from "../../experimental/profile.ts";
import { authorityToken, saveConfirmed } from "../persistence/runtime.ts";
import { informedBalance, type Investment, type InvestmentPosting, type Statement } from "./model.ts";

type Details = Pick<Investment, "name" | "institution" | "product" | "index" | "maturityDate" | "liquidity" | "tax">;
export type InvestmentCommand =
  | { type: "create"; item: Omit<Investment, "archived" | "movements" | "statements"> }
  | { type: "edit"; id: string; details: Details }
  | { type: "archive"; id: string; archived: boolean }
  | { type: "post"; id: string; movement: InvestmentPosting }
  | { type: "statement"; id: string; statement: Omit<Statement, "movements"> }
  | { type: "reverse"; id: string; movementId: string; reversesId: string; date: string; note?: string };

function update(item: Investment, command: Exclude<InvestmentCommand, { type: "create" }>, state: State): Investment {
  if (command.type === "edit") return { ...item, ...command.details };
  if (command.type === "archive") return { ...item, archived: command.archived };
  if (item.archived) throw Error("Investimento arquivado");
  if (command.type === "statement")
    return { ...item, statements: [...item.statements, { ...command.statement, movements: item.movements.length }] };
  if (command.type === "post") {
    if (!state.entryLedger?.accounts.some(account => account.id === command.movement.accountId && !account.archived && account.type !== "credit_card"))
      throw Error("Selecione uma conta financeira ativa");
    if (command.movement.kind === "withdrawal" && command.movement.amountCents > informedBalance(item).cents)
      throw Error("O resgate é maior que o saldo informado. Registre o saldo do extrato antes de resgatar.");
    const statement = item.statements.at(-1);
    if (statement && command.movement.date < statement.date)
      throw Error("A data precisa ser igual ou posterior ao último saldo informado.");
    return { ...item, movements: [...item.movements, command.movement] };
  }
  const original = item.movements.find(row => row.id === command.reversesId);
  if (!original || original.kind === "reversal") throw Error("Movimentação original inexistente");
  if ((item.statements.at(-1)?.date ?? "") > command.date)
    throw Error("A data precisa ser igual ou posterior ao último saldo informado.");
  return { ...item, movements: [...item.movements, {
    kind: "reversal", id: command.movementId, date: command.date, amountCents: original.amountCents,
    reversesId: original.id, ...(command.note === undefined ? {} : { note: command.note }),
  }] };
}

/** Pure command. The account leg of each aplicação or resgate is derived from the posting itself. */
export function applyInvestment(state: State, input: InvestmentCommand): State {
  validate(state);
  const command = structuredClone(input);
  const items = [...(state.investments?.items ?? [])];
  if (command.type === "create") items.push({ ...command.item, archived: false, movements: [], statements: [] });
  else {
    const index = items.findIndex(item => item.id === command.id);
    if (index < 0) throw Error("Investimento inexistente");
    items[index] = update(items[index], command, state);
  }
  const next: State = { ...state, revision: state.revision + 1, investments: { version: 1, items } };
  validate(next);
  return next;
}

/** Same protected write path as the Porquinho. */
export async function saveInvestment(expectedRaw: string, command: InvestmentCommand, draft?: State) {
  if (authorityEnabled) {
    if (!draft || authorityToken(draft) !== expectedRaw) throw Error("Revise o investimento na versão atual.");
    const saved = await saveConfirmed(applyInvestment(draft, command), expectedRaw);
    return { state: saved.state, raw: saved.token };
  }
  const state: unknown = JSON.parse(expectedRaw);
  validate(state);
  const next = applyInvestment(state, command);
  const raw = await coordinatedSave(next, [], expectedRaw);
  return { state: next, raw };
}
