import { emptyLedgerDraft, type Account } from "../entry-system/contracts.ts";
import { validateInvestments, type Investment } from "../investments/model.ts";
import { validatePlanning, type Goal } from "../planning/data.ts";
import { validatePorquinhos, type Porquinho } from "../porquinho/model.ts";
import { same } from "./compare.ts";

type Row = { id: string; date: string };

/** Both copies only added to the end: keeps the two additions, by date. Undefined when the past was changed. */
function appended<T extends Row>(base: readonly T[], a: readonly T[], b: readonly T[]): T[] | undefined {
  const keeps = (rows: readonly T[]) => rows.length >= base.length && base.every((row, index) => same(row, rows[index]));
  if (!keeps(a) || !keeps(b)) return undefined;
  // The order cannot depend on which device is doing the merge.
  const [first, second] = [a.slice(base.length), b.slice(base.length)]
    .sort((x, y) => (x[0]?.id ?? "") < (y[0]?.id ?? "") ? -1 : 1);
  const known = new Set(first.map(row => row.id));
  if (second.some(row => known.has(row.id))) return undefined;
  const result = [...base];
  let left = 0, right = 0;
  while (left < first.length || right < second.length)
    result.push(right >= second.length || (left < first.length && first[left].date <= second[right].date) ? first[left++] : second[right++]);
  return result;
}

/** Anything besides the listed fields must be untouched on both sides. */
function onlyChanged<T extends object>(base: T, copies: readonly T[], fields: readonly (keyof T)[]) {
  const rest = (item: T) => Object.fromEntries(Object.entries(item).filter(([key]) => !fields.includes(key as keyof T)));
  return copies.every(copy => same(rest(copy), rest(base)));
}

/** Runs the Finly's own rules on the result: negative balance, repeated reversal or month order refuse the merge. */
function accepted<T>(item: T, check: (item: T) => void): T | undefined {
  try {
    check(item);
    return item;
  } catch {
    return undefined;
  }
}

function mergeGoal(base: Goal, a: Goal, b: Goal) {
  if (!onlyChanged(base, [a, b], ["movements", "months"])) return undefined;
  const movements = appended(base.movements, a.movements, b.movements);
  if (!movements) return undefined;
  const months: Goal["months"] = {};
  for (const period of new Set([base, a, b].flatMap(goal => Object.keys(goal.months)))) {
    const [before, left, right] = [base.months[period], a.months[period], b.months[period]];
    // The same month confirmed on both devices would save the monthly amount twice.
    if (!same(left, before) && !same(right, before)) return undefined;
    const value = same(left, before) ? right : left;
    if (value) months[period] = value;
  }
  return accepted({ ...base, movements, months }, goal => validatePlanning({ version: 1, goals: [goal] }));
}

const ledgerWith = (accounts: readonly Account[]) => ({ ...emptyLedgerDraft(), accounts: [...accounts] });

function mergePorquinho(base: Porquinho, a: Porquinho, b: Porquinho, accounts: readonly Account[]) {
  if (!onlyChanged(base, [a, b], ["movements"])) return undefined;
  const movements = appended(base.movements, a.movements, b.movements);
  return movements && accepted({ ...base, movements }, item => validatePorquinhos({ version: 1, items: [item] },
    ledgerWith(accounts), new Set([...(item.allocations ?? []).map(row => row.goalId), ...(item.goalId ? [item.goalId] : [])])));
}

function mergeInvestment(base: Investment, a: Investment, b: Investment, accounts: readonly Account[]) {
  // A statement counts the movements that existed on that device, so it never joins movements from the other.
  if (!onlyChanged(base, [a, b], ["movements"])) return undefined;
  const movements = appended(base.movements, a.movements, b.movements);
  return movements && accepted({ ...base, movements }, item => validateInvestments({ version: 1, items: [item] }, ledgerWith(accounts)));
}

/** Movements added on both devices to the same goal, Porquinho or investment. */
export function mergeHistory(kind: string, base: unknown, a: unknown, b: unknown, accounts: readonly Account[]): unknown {
  if (kind === "goal") return mergeGoal(base as Goal, a as Goal, b as Goal);
  if (kind === "porquinho") return mergePorquinho(base as Porquinho, a as Porquinho, b as Porquinho, accounts);
  if (kind === "investment") return mergeInvestment(base as Investment, a as Investment, b as Investment, accounts);
  return undefined;
}
