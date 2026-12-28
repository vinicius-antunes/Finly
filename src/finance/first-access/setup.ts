// Primeiro acesso: transforma o que a pessoa preencheu no tutorial em contas, cartões e renda, numa gravação só.
import type { Account, Card } from "../entry-system/contracts.ts";
import { configureAccount } from "../entry-system/catalog.ts";
import { configureCard } from "../entry-system/credit/dates.ts";
import { activateEntryLedger, isEmptyEntryInstallation } from "../entry-system/state.ts";
import type { State } from "../model.ts";

export type NewAccount = { id: string; name: string; type: Exclude<Account["type"], "credit_card"> };
export type NewCard = Pick<Card, "id" | "name" | "closingDay" | "dueDay" | "limitCents" | "color">;
export type Setup = { accounts: NewAccount[]; cards: NewCard[]; salaryCents: number };

/**
 * Base sem nada da pessoa. As categorias prontas não contam: elas entram sozinhas na base nova.
 * `legacyRaw` são os dados do Finly antigo neste navegador: com eles, vale a preparação protegida.
 */
export function isNewBase(s: State, legacyRaw: string | null) {
  const l = s.entryLedger;
  if (!l && !isEmptyEntryInstallation(s, legacyRaw)) return false;
  return !s.transactions.length && !l?.accounts.length && !l?.cards.length && !l?.operations.length &&
    !s.porquinhos?.items.length && !s.investments?.items.length && !s.planning?.goals.length && !s.settings.salary;
}

/** Dia de 1 a 31, vazio (a completar depois) ou erro. */
export function parseDay(value: string): number | undefined {
  const text = value.trim();
  if (!text) return undefined;
  const day = Number(text);
  if (!/^\d{1,2}$/.test(text) || day < 1 || day > 31) throw Error("Use dias de 1 a 31.");
  return day;
}

export const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase("pt-BR") === b.trim().toLocaleLowerCase("pt-BR");

/** Cada cartão ganha a própria conta de cartão, com o mesmo nome, porque o modelo exige as duas. */
export async function applySetup(s: State, setup: Setup, legacyRaw: string | null): Promise<State> {
  const ready = await activateEntryLedger(s, null, { emptyInstallation: true, legacyRaw });
  let ledger = ready.entryLedger!;
  for (const account of setup.accounts) ledger = configureAccount(ledger, { ...account, archived: false });
  for (const { id, name, closingDay, dueDay, limitCents, color } of setup.cards) {
    const accountId = `${id}:conta`;
    ledger = configureAccount(ledger, { id: accountId, name, type: "credit_card", archived: false });
    ledger = configureCard(ledger, {
      id, accountId, name, closingDay, dueDay, onClosingDay: "next",
      ...(limitCents ? { limitCents } : {}),
      ...(color ? { color } : {}),
    });
  }
  return {
    ...ready,
    entryLedger: ledger,
    ...(setup.salaryCents > 0 ? { settings: { ...ready.settings, salary: setup.salaryCents } } : {}),
  };
}
