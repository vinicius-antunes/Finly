import type { LedgerDraft, Account, Category, CategoryBehavior, EntryType } from "./contracts.ts";
import { validateFinancialLedger } from "./finance.ts";
export function configureAccount(l: LedgerDraft, account: Account) {
  const old = l.accounts.find((a) => a.id === account.id);
  if (old && old.type !== account.type)
    throw Error("O tipo da conta não pode mudar. Crie outra conta.");
  const next = {
    ...l,
    accounts: old
      ? l.accounts.map((a) => (a.id === account.id ? { ...account } : a))
      : [...l.accounts, { ...account }],
  };
  validateFinancialLedger(next);
  return next;
}
export function configureCategory(l: LedgerDraft, category: Category) {
  const old = l.categories.find((c) => c.id === category.id);
  if (old && old.name !== category.name)
    category = {
      ...category,
      previousNames: [...(old.previousNames ?? []), old.name],
    };
  const next = {
    ...l,
    categories: l.categories.some((c) => c.id === category.id)
      ? l.categories.map((c) => (c.id === category.id ? { ...category } : c))
      : [...l.categories, { ...category }],
  };
  validateFinancialLedger(next);
  return next;
}
export function deleteCategory(l: LedgerDraft, id: string) {
  if (
    l.operations.some((o) => o.categoryId === id) ||
    l.recurrences.some((r) => r.categoryId === id) ||
    l.corrections.some((c) => c.previousOperation?.categoryId === id)
  )
    throw Error(
      "Categoria com registros ou histórico. Arquive para preservar as classificações.",
    );
  const next = { ...l, categories: l.categories.filter((c) => c.id !== id) };
  validateFinancialLedger(next);
  return next;
}
export function reclassifyCategory(
  l: LedgerDraft,
  from: string,
  to: string,
  confirmed: boolean,
) {
  if (
    !confirmed ||
    from === to ||
    !l.categories.some((c) => c.id === to && !c.archived)
  )
    throw Error("Escolha outra categoria ativa e confirme a reclassificação.");
  const at = new Date().toLocaleDateString("sv-SE");
  const target = l.categories.find((c) => c.id === to)!;
  if (
    l.operations.some(
      (o) => o.categoryId === from && !target.types.includes(o.type),
    ) ||
    l.recurrences.some(
      (r) =>
        r.categoryId === from &&
        r.operationType &&
        !target.types.includes(r.operationType),
    )
  )
    throw Error(
      "A categoria de destino precisa aceitar os tipos dos registros selecionados.",
    );
  const revision = crypto.randomUUID();
  const next = {
    ...l,
    corrections: [
      ...l.corrections,
      ...l.operations
        .filter((o) => o.categoryId === from)
        .map((o) => ({
          id: `category:${revision}:${o.id}`,
          operationId: o.id,
          at,
          reason: `Reclassificação confirmada de ${l.categories.find((c) => c.id === from)?.name ?? from}`,
          previousAmountCents: o.amountCents,
          nextAmountCents: o.amountCents,
          previousOperation: structuredClone(o),
          nextOperation: { ...o, categoryId: to },
        })),
    ],
    operations: l.operations.map((o) =>
      o.categoryId === from ? { ...o, categoryId: to } : o,
    ),
    recurrences: l.recurrences.map((r) =>
      r.categoryId === from ? { ...r, categoryId: to } : r,
    ),
  };
  validateFinancialLedger(next);
  return next;
}
/** Same name for people, ignoring accents, case and spaces around it. */
export const normalizeCategory = (value: string) =>
  value.trim().normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

const monthly: CategoryBehavior = { mode: "recurring", frequency: "monthly", salary: false };
const ready = (types: Exclude<EntryType, "transfer">[], names: string[], defaults?: CategoryBehavior): Category[] =>
  names.map((name) => ({
    // Fixed id: two devices that create the same ready category end up with one after the sync.
    id: `ready-category-${normalizeCategory(name).replaceAll(" ", "-")}`,
    name,
    types: [...types],
    archived: false,
    ...(defaults ? { defaults: Object.fromEntries(types.map((type) => [type, { ...defaults }])) } : {}),
  }));
const spending = ["expense", "card"] as const;
/** The only list of ready categories: a new base starts with it and the entry form suggests from it. */
export const READY_CATEGORIES: readonly Category[] = [
  ...ready([...spending], ["Alimentação", "Mercado", "Moradia"]),
  ...ready([...spending], ["Aluguel", "Energia", "Água", "Internet"], monthly),
  ...ready([...spending], ["Transporte", "Saúde", "Educação", "Lazer", "Viagens", "Compras", "Vestuário", "Eletrônicos"]),
  ...ready([...spending], ["Assinaturas"], monthly),
  ...ready([...spending], ["Outros"]),
  ...ready(["income"], ["Salário"], { ...monthly, salary: true }),
  ...ready(["income"], ["Estágio"], monthly),
  ...ready(["income"], ["Renda extra", "Comissão", "Bonificação", "Venda", "Outras receitas"]),
];
/** A copy to save. The id changes only when that category was already added and renamed. */
export function createReadyCategory(l: LedgerDraft, category: Category): Category {
  return {
    ...structuredClone(category),
    id: l.categories.some((c) => c.id === category.id) ? crypto.randomUUID() : category.id,
  };
}
/** Ready categories whose name is not in use, not even archived or as the previous name of another one. */
export function missingReadyCategories(l: LedgerDraft) {
  const used = new Set(l.categories.flatMap((c) => [c.name, ...(c.previousNames ?? [])]).map(normalizeCategory));
  return READY_CATEGORIES.filter((c) => !used.has(normalizeCategory(c.name)));
}
/** Adds the missing ready categories. The ones already there do not change. */
export function addReadyCategories(l: LedgerDraft) {
  const next = {
    ...l,
    categories: [...l.categories, ...missingReadyCategories(l).map((c) => createReadyCategory(l, c))],
  };
  validateFinancialLedger(next);
  return next;
}
