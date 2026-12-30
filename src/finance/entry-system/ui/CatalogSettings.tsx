import { NEW_CARD } from "../../navigation";
import type { FinancialCommit } from "@/finance/persistence/runtime";
import { useEffect, useState, useId, useRef, type Ref } from "react";
import { MASKED_MONEY, usePrivacy } from "@/finance/privacy";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import type { State } from "../../model";
import {
  addReadyCategories,
  configureAccount,
  configureCategory,
  createReadyCategory,
  deleteCategory,
  missingReadyCategories,
  normalizeCategory,
  READY_CATEGORIES,
  reclassifyCategory,
} from "../catalog";
import { configureCard, nextBestPurchaseDay } from "../credit/dates";
import { decimal, FormField, MoneyInput, parseMoney, today } from "./fields";
import { formatMoney } from "./money";
import type { Account, Card, Category, CategoryBehavior, EntryType } from "../contracts";
import type { CardColor } from "../credit/colors";
import { CardColorPicker } from "../../cards/CardColorPicker";
import { cardTint } from "../../cards/CardStrip";
const categoryModalities = {
  expense: "Despesa", income: "Receita", card: "Cartão", reimbursement: "Reembolso",
} as const;
/** The list can be long, and the message comes after it. */
const showError = (message: HTMLElement | null) => message?.scrollIntoView({ block: "nearest" });
type CategoryModality = keyof typeof categoryModalities;

export function CatalogSettings({
  state,
  onCommit,
  onDirtyChange,
  focusCardId,
  section = "all",
  creationOnly = false,
}: {
  state: State;
  onCommit: FinancialCommit;
  onDirtyChange?: (dirty: boolean) => void;
  focusCardId?: string;
  section?: "all" | "finance" | "categories";
  creationOnly?: boolean;
}) {
  const l = state.entryLedger;
  const { hidden } = usePrivacy();
  /** Only one category open at a time. */
  const listName = useId();
  const accountNameField = useRef<HTMLInputElement>(null);
  const cardNameField = useRef<HTMLInputElement>(null);
  const cardsSection = useRef<HTMLDetailsElement>(null);
  const targetCard = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // "Novo cartão" (tela Cartões): abre a seção e leva ao nome do cartão.
    if (focusCardId === NEW_CARD && cardsSection.current) {
      cardsSection.current.open = true;
      const name = cardNameField.current;
      const frame = requestAnimationFrame(() => {
        name?.focus({ preventScroll: true });
        name?.scrollIntoView({ block: "center" });
      });
      return () => cancelAnimationFrame(frame);
    }
    if (!focusCardId || !cardsSection.current || !targetCard.current) return;
    cardsSection.current.open = true;
    const row = targetCard.current;
    const frame = requestAnimationFrame(() => {
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusCardId]);
  // Sem nenhuma conta, o cadastro de contas já abre expandido.
  const [noAccountsAtStart] = useState(() => !state.entryLedger?.accounts.length);
  const [editingAccount, setEditingAccount] = useState<string>();
  const [editingCard, setEditingCard] = useState<string>();
  const [name, setName] = useState(""),
    [type, setType] = useState<"bank" | "cash" | "savings" | "credit_card">(
      "bank",
    ),
    [cardName, setCardName] = useState(""),
    [account, setAccount] = useState(""),
    [close, setClose] = useState("10"),
    [due, setDue] = useState("20"),
    [rule, setRule] = useState<Card["onClosingDay"]>("next"),
    [limit, setLimit] = useState(""),
    [color, setColor] = useState<CardColor>(),
    [category, setCategory] = useState(""),
    [error, setError] = useState("");
  const dirty = !!(name || cardName || category || limit);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  if (!l) return null;
  async function apply(fn: () => NonNullable<State["entryLedger"]>) {
    try {
      if (!await onCommit({ ...state, entryLedger: fn() }))
        throw Error("Não foi possível salvar. Os dados foram preservados.");
      setError("");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Confira os dados.");
      return false;
    }
  }
  const field = (
    label: string,
    value: string,
    set: (v: string) => void,
    inputType = "text",
    inputRef?: Ref<HTMLInputElement>,
    setting?: string,
  ) => (
    <FormField label={label}>
      {(p) => (
        <Input
          {...p}
          ref={inputRef}
          data-setting={setting}
          value={value}
          type={inputType}
          onChange={(e) => {
            if (set === setName || set === setCardName || set === setCategory)
              onDirtyChange?.(
                !!(
                  e.target.value || limit ||
                  (set !== setName && name) ||
                  (set !== setCardName && cardName) ||
                  (set !== setCategory && category)
                ),
              );
            set(e.target.value);
          }}
        />
      )}
    </FormField>
  );
  function editAccount(account?: Account) {
    setEditingAccount(account?.id);
    setName(account?.name ?? "");
    setType(account?.type ?? "bank");
    if (account) accountNameField.current?.focus();
  }
  function editCard(card?: Card) {
    setEditingCard(card?.id);
    setCardName(card?.name ?? "");
    setAccount(card?.accountId ?? "");
    setClose(card ? String(card.closingDay ?? "") : "10");
    setDue(card ? String(card.dueDay ?? "") : "20");
    setRule(card ? card.onClosingDay : "next");
    setLimit(card?.limitCents === undefined ? "" : decimal(card.limitCents));
    setColor(card?.color);
    if (card) cardNameField.current?.focus();
  }
  const currentDay = today();
  const missing = missingReadyCategories(l);
  const missingNames = missing.length > 5
    ? `${missing.slice(0, 4).map((c) => c.name).join(", ")} e mais ${missing.length - 4}`
    : new Intl.ListFormat("pt-BR").format(missing.map((c) => c.name));

  const count = (n: number, one: string, many = one + "s") => n ? `${n} ${n === 1 ? one : many}` : "Nenhum cadastro";
  return (
    <section className="entry-catalog">
      <h2>{creationOnly ? (section === "categories" ? "Nova categoria" : "Nova conta") : section === "categories" ? "Suas categorias" : section === "finance" ? "Contas e cartões" : "Contas, cartões e categorias"}</h2>
      {section !== "categories" && <>
      <details open={creationOnly || noAccountsAtStart || undefined}>
        <summary data-setting="accounts"><span>Gerenciar contas</span>{!creationOnly && <small>{count(l.accounts.filter(a => !a.archived && a.type !== "credit_card").length, "conta")}</small>}</summary>
        <div className="entry-grid">
          {field("Nome da conta", name, setName, "text", accountNameField)}
          <FormField label="Tipo de conta">
            {(p) => (
              <select
                {...p}
                value={type}
                disabled={!!editingAccount}
                onChange={(e) => setType(e.target.value as typeof type)}
              >
                <option value="bank">Conta bancária</option>
                <option value="cash">Dinheiro</option>
                <option value="savings">Poupança</option>
                {!creationOnly && <option value="credit_card">Conta de cartão</option>}
              </select>
            )}
          </FormField>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            if (!name.trim()) {
              setError("Informe o nome da conta.");
              return;
            }
            const saved = await apply(() => {
              const old = l.accounts.find(row => row.id === editingAccount);
              if (editingAccount && !old) throw Error("Conta não encontrada.");
              return configureAccount(l, old
                ? { ...old, name: name.trim() }
                : { id: crypto.randomUUID(), name: name.trim(), type, archived: false });
            });
            if (saved) {
              if (editingAccount) editAccount();
              else setName("");
            }
          }}
        >
          {editingAccount ? "Salvar conta" : "Adicionar conta"}
        </Button>
        {editingAccount && <Button type="button" variant="ghost" onClick={() => editAccount()}>Cancelar edição da conta</Button>}
        {!creationOnly && !l.accounts.length && <p className="entry-hint">Nenhuma conta cadastrada.</p>}
        {!creationOnly && l.accounts.map((a) => (
          <div className="catalog-row" key={a.id} role="group" aria-label={a.name}>
            <strong>
              {a.name}
              {a.archived ? " · Arquivada" : ""}
            </strong>
            <Button
              type="button"
              variant="ghost"
              onClick={() => editAccount(a)}
            >
              Editar conta
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() =>
                apply(() =>
                  configureAccount(l, { ...a, archived: !a.archived }),
                )
              }
            >
              {a.archived ? "Reativar" : "Arquivar"}
            </Button>
          </div>
        ))}
      </details>
      {!creationOnly && <details ref={cardsSection}>
        <summary data-setting="cards"><span>Gerenciar cartões</span><small>{count(l.cards.filter(c => !c.archived).length, "cartão", "cartões")}</small></summary>
        <div className="entry-grid">
          {field("Nome do cartão", cardName, setCardName, "text", cardNameField)}
          <FormField label="Conta do cartão">
            {(p) => (
              <select
                {...p}
                value={account}
                disabled={!!editingCard}
                onChange={(e) => setAccount(e.target.value)}
              >
                <option value="">Selecione</option>
                {l.accounts
                  .filter((a) => a.type === "credit_card" && (!a.archived || a.id === account && editingCard))
                  .map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            )}
          </FormField>
          {field("Dia do fechamento", close, setClose, "number", undefined, "card-close")}
          {field("Dia do vencimento", due, setDue, "number", undefined, "card-due")}
          <FormField label="Compra no fechamento">
            {(p) => (
              <select
                {...p}
                data-setting="card-rule"
                value={rule ?? ""}
                onChange={(e) => setRule((e.target.value || undefined) as Card["onClosingDay"])}
              >
                <option value="">A configurar</option>
                <option value="next">Próxima fatura</option>
                <option value="current">Fatura atual</option>
              </select>
            )}
          </FormField>
          <div data-setting="card-limit">
            <FormField label="Limite de crédito (opcional)">
              {props => <MoneyInput {...props} aria-label="Limite de crédito (opcional)" value={limit} onChange={setLimit} />}
            </FormField>
          </div>
          <CardColorPicker value={color} onChange={setColor} autoTint={cardTint(editingCard ?? "novo-cartao")} />
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            const saved = await apply(() => {
              const old = l.cards.find(row => row.id === editingCard);
              if (editingCard && !old) throw Error("Cartão não encontrado.");
              const { color: _previous, ...rest } = old ?? {};
              return configureCard(l, {
                ...rest, id: old?.id ?? crypto.randomUUID(), accountId: old?.accountId ?? account,
                name: cardName.trim(), closingDay: close ? Number(close) : undefined,
                dueDay: due ? Number(due) : undefined, onClosingDay: rule,
                limitCents: limit ? parseMoney(limit) : undefined,
                ...(color ? { color } : {}),
              });
            });
            if (saved) {
              if (editingCard) editCard();
              else { setCardName(""); setLimit(""); setColor(undefined); }
            }
          }}
        >
          {editingCard ? "Salvar cartão" : "Adicionar cartão"}
        </Button>
        {editingCard && <Button type="button" variant="ghost" onClick={() => editCard()}>Cancelar edição do cartão</Button>}
        {l.cards.map((c) => {
          const best = c.archived ? undefined : nextBestPurchaseDay(c, currentDay);
          return <div className="catalog-row" key={c.id}
            ref={c.id === focusCardId ? targetCard : undefined}
            tabIndex={c.id === focusCardId ? -1 : undefined}
            role="group" aria-label={c.name}>
            <strong>
              {c.name} · fechamento {c.closingDay ?? "?"} · vencimento{" "}{c.dueDay ?? "?"}
              {c.archived && " · Arquivado"}
              <br />
              <small>
                {c.onClosingDay === "current" ? "Compra no fechamento entra na fatura atual" :
                  c.onClosingDay === "next" ? "Compra no fechamento entra na próxima fatura" : "Regra de fechamento a configurar"}
                {c.limitCents !== undefined && <> · Limite {hidden ? MASKED_MONEY : formatMoney(c.limitCents)}</>}
                {best && <> · Melhor dia estimado de compra {best.split("-").reverse().join("/")}</>}
              </small>
            </strong>
            <Button type="button" variant="ghost" onClick={() => editCard(c)}>Editar cartão</Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() =>
                apply(() => configureCard(l, { ...c, archived: !c.archived }))
              }
            >
              {c.archived ? "Reativar" : "Arquivar"}
            </Button>
          </div>
        })}
      </details>}
      </>}
      {section !== "finance" && <details open={section === "categories" || undefined}>
        <summary data-setting="categories">Gerenciar categorias</summary>
        {!!missing.length && (!creationOnly || !l.categories.length) && (
          <div className="entry-inline-actions">
            <p className="entry-hint">
              {l.categories.length
                ? `Categorias prontas que você ainda não tem: ${missingNames}. As suas não mudam.`
                : "Comece com categorias comuns e ajuste depois, ou crie as suas."}
            </p>
            <Button type="button" variant="outline" onClick={() => void apply(() => addReadyCategories(l))}>
              {l.categories.length ? "Adicionar as que faltam" : "Usar categorias prontas"}
            </Button>
          </div>
        )}
        <div className="category-new">
          {field("Nova categoria", category, setCategory)}
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              const saved = await apply(() =>
                configureCategory(l, {
                  id: crypto.randomUUID(),
                  name: category,
                  types: ["expense", "income", "card", "reimbursement"],
                  archived: false,
                }),
              );
              if (saved) setCategory("");
            }}
          >
            Adicionar categoria
          </Button>
        </div>
        {!creationOnly && l.categories.map((c) => (
          <details className="category-item" key={c.id} name={listName} role="group" aria-label={c.name}>
            <summary>
              <strong>{c.name}</strong>
              <span className="category-types">
                {[...(c.archived ? ["Arquivada"] : []),
                  ...(Object.keys(categoryModalities) as CategoryModality[]).filter(type => c.types.includes(type)).map(type => categoryModalities[type]),
                ].join(" · ")}
              </span>
              <span className="category-edit" aria-hidden="true" />
            </summary>
            <div className="category-options">
              <div data-setting="category-types" role="group" aria-label="Modalidades de lançamento" className="category-checks">
                {(Object.keys(categoryModalities) as CategoryModality[]).map(type => (
                  <label key={type} className="inline-flex items-center gap-1">
                    <input type="checkbox" checked={c.types.includes(type)}
                      disabled={c.types.length === 1 && c.types.includes(type)}
                      onChange={event => {
                        const types = event.target.checked ? [...c.types, type] : c.types.filter(kind => kind !== type);
                        apply(() => configureCategory(l, { ...c, types }));
                      }} /> {categoryModalities[type]}
                  </label>
                ))}
              </div>
              {c.types.filter((type): type is CategoryModality => type !== "transfer").map((type) => {
                const behavior = categoryBehavior(c, type);
                const label = categoryModalities[type];
                return <div className="category-default" key={type}><label>
                  <span>Padrão para {label}</span>
                  <select data-setting="category-defaults" aria-label={`Padrão de ${c.name} para ${label}`} value={behavior.mode === "single" ? "single" : behavior.frequency}
                    onChange={(event) => {
                      const value = event.target.value;
                      const next: CategoryBehavior = { ...behavior, mode: value === "single" ? "single" : "recurring", frequency: value === "annual" ? "annual" : "monthly" };
                      apply(() => configureCategory(l, { ...c, defaults: { ...c.defaults, [type]: next } }));
                    }}>
                    <option value="single">Único</option>
                    {type !== "reimbursement" && <><option value="monthly">Recorrente mensal</option><option value="annual">Recorrente anual</option></>}
                  </select></label>
                  {type === "income" && <label><input type="checkbox" checked={behavior.salary} onChange={(event) => {
                    const next = { ...behavior, salary: event.target.checked };
                    apply(() => configureCategory(l, { ...c, defaults: { ...c.defaults, income: next } }));
                  }} /> Identificar como salário</label>}
                </div>;
              })}
              <div className="category-actions">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    const name = prompt("Nome da categoria", c.name);
                    if (name) apply(() => configureCategory(l, { ...c, name }));
                  }}
                >
                  Renomear
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    apply(() =>
                      configureCategory(l, { ...c, archived: !c.archived }),
                    )
                  }
                >
                  {c.archived ? "Reativar" : "Arquivar"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={async () => {
                    const to = prompt(
                      "Reclassificar para qual categoria? Digite o nome da categoria ativa.",
                    );
                    const target = l.categories.find(
                      (x) => x.name === to && !x.archived,
                    );
                    if (!target) {
                      if (to) setError("Selecione uma categoria ativa existente.");
                      return;
                    }
                    if (
                      await confirmDialog({
                        title: "Reclassificar os registros desta categoria?",
                        description: "Os demais dados serão preservados.",
                        confirmLabel: "Reclassificar",
                      })
                    )
                      apply(() => reclassifyCategory(l, c.id, target.id, true));
                  }}
                >
                  Reclassificar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={async () => {
                    if (
                      await confirmDialog({
                        title: `Excluir a categoria ${c.name}?`,
                        description: "Categorias em uso serão protegidas.",
                        confirmLabel: "Excluir",
                        destructive: true,
                      })
                    )
                      apply(() => deleteCategory(l, c.id));
                  }}
                >
                  Excluir
                </Button>
              </div>
            </div>
          </details>
        ))}
      </details>}
      {error && (
        <p role="alert" className="field-error" ref={showError}>
          {error}
        </p>
      )}
    </section>
  );
}
/** Only suggested while registering a reimbursement; they are not ready categories. */
const reimbursementCategories = ["Compra compartilhada", "Empréstimo", "Reembolso de compra", "Reembolso empresarial", "Outros"];
const suggestedCategories = (type: EntryType) =>
  type === "reimbursement" ? reimbursementCategories : READY_CATEGORIES.filter((c) => c.types.includes(type)).map((c) => c.name);

export function categoryBehavior(category: Category, type: EntryType): CategoryBehavior {
  if (type === "transfer") return { mode: "single", frequency: "monthly", salary: false };
  const configured = category.defaults?.[type];
  if (configured) return configured;
  const name = normalizeCategory(category.name);
  const recurring = (type === "expense" || type === "card") &&
    ["assinaturas", "aluguel", "internet", "energia", "agua"].includes(name) ||
    type === "income" && ["salario", "estagio"].includes(name);
  return { mode: recurring ? "recurring" : "single", frequency: "monthly", salary: type === "income" && name === "salario" };
}

export function CategoryPicker({
  state,
  type,
  value,
  onChange,
  onCreate,
  error: fieldError,
}: {
  state: State;
  type: EntryType;
  value: string;
  onChange: (v: string, category?: Category) => void;
  onCreate: FinancialCommit;
  error?: string;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState("");
  const l = state.entryLedger!;
  const choose = (id: string, selected?: Category) => {
    onChange(id, selected ?? l.categories.find((category) => category.id === id));
    setOpen(false);
    setError("");
  };
  const choices = [
    ...(query.trim()
      ? []
      : [{ label: "Sem categoria", run: () => choose("") }]),
    ...l.categories
      .filter(
        (c) =>
          !c.archived &&
          c.types.includes(type) &&
          c.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
      )
      .map((c) => ({ label: c.name, run: () => choose(c.id) })),
  ];
  for (const name of suggestedCategories(type)) {
    const matching = l.categories.find(
      (category) => normalizeCategory(category.name) === normalizeCategory(name),
    );
    if (!normalizeCategory(name).includes(normalizeCategory(query)) ||
        matching?.archived || matching?.types.includes(type)) continue;
    choices.push({
      label: name,
      run: async () => {
        try {
          const ready = type !== "reimbursement" && READY_CATEGORIES.find((c) => c.name === name);
          const created: Category = matching
            ? { ...matching, types: [...matching.types, type] }
            : ready
              ? createReadyCategory(l, ready)
              : { id: crypto.randomUUID(), name, types: [type], archived: false };
          const { id } = created;
          const next = configureCategory(l, created);
          if (!await onCreate({ ...state, entryLedger: next })) throw Error();
          choose(id, next.categories.find((category) => category.id === id));
        } catch {
          setError("Não foi possível criar ou atualizar a categoria.");
        }
      },
    });
  }
  if (
    query.trim() &&
    !suggestedCategories(type).some(
      (name) => normalizeCategory(name) === normalizeCategory(query),
    ) &&
    !l.categories.some(
      (c) => normalizeCategory(c.name) === normalizeCategory(query),
    )
  )
    choices.push({
      label: `Criar “${query.trim()}”`,
      run: async () => {
        try {
          const id = crypto.randomUUID();
          const next = configureCategory(l, {
            id,
            name: query.trim(),
            types: [type],
            archived: false,
          });
          if (!await onCreate({ ...state, entryLedger: next })) throw Error();
          choose(id, next.categories.find((category) => category.id === id));
        } catch {
          setError("Não foi possível criar a categoria.");
        }
      },
    });
  if (!choices.length)
    choices.push({
      label: "Sem categorias ativas — manter sem categoria",
      run: () => choose(""),
    });
  const selected = Math.min(active, choices.length - 1);
  return (
    <div>
      <FormField
        label="Categoria (opcional)"
        name="categoryId"
        error={fieldError}
      >
        {(p) => (
          <input
            {...p}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={open ? `${listId}-${selected}` : undefined}
            value={
              open
                ? query
                : (l.categories.find((c) => c.id === value)?.name ?? "")
            }
            placeholder="Pesquisar ou criar categoria"
            onFocus={() => {
              setQuery("");
              setActive(0);
              setOpen(true);
            }}
            onBlur={() => setOpen(false)}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setOpen(true);
                setActive(
                  (selected +
                    (e.key === "ArrowDown" ? 1 : choices.length - 1)) %
                    choices.length,
                );
              }
              if (e.key === "Enter" && open) {
                e.preventDefault();
                choices[selected].run();
              }
            }}
          />
        )}
      </FormField>
      {open && (
        <div
          id={listId}
          role="listbox"
          aria-label="Categorias disponíveis"
          className="entry-category-results"
        >
          {choices.map((choice, i) => (
            <button
              key={choice.label}
              type="button"
              role="option"
              id={`${listId}-${i}`}
              aria-selected={selected === i}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choice.run()}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
