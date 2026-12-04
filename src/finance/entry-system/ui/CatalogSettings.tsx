import { useEffect, useState, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { State } from "../../model";
import {
  configureAccount,
  configureCategory,
  deleteCategory,
  reclassifyCategory,
} from "../catalog";
import { configureCard } from "../credit/dates";
import { FormField } from "./fields";
import type { Category, CategoryBehavior, EntryType } from "../contracts";
export function CatalogSettings({
  state,
  onCommit,
  onDirtyChange,
  focusCardId,
}: {
  state: State;
  onCommit: (s: State) => boolean;
  onDirtyChange?: (dirty: boolean) => void;
  focusCardId?: string;
}) {
  const l = state.entryLedger;
  const cardsSection = useRef<HTMLDetailsElement>(null);
  const targetCard = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusCardId || !cardsSection.current || !targetCard.current) return;
    cardsSection.current.open = true;
    const row = targetCard.current;
    const frame = requestAnimationFrame(() => {
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusCardId]);
  const [name, setName] = useState(""),
    [type, setType] = useState<"bank" | "cash" | "savings" | "credit_card">(
      "bank",
    ),
    [cardName, setCardName] = useState(""),
    [account, setAccount] = useState(""),
    [close, setClose] = useState("10"),
    [due, setDue] = useState("20"),
    [rule, setRule] = useState<"current" | "next">("next"),
    [category, setCategory] = useState(""),
    [error, setError] = useState("");
  const dirty = !!(name || cardName || category);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  if (!l) return null;
  function apply(fn: () => NonNullable<State["entryLedger"]>) {
    try {
      if (!onCommit({ ...state, entryLedger: fn() }))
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
  ) => (
    <FormField label={label}>
      {(p) => (
        <input
          {...p}
          value={value}
          type={inputType}
          onChange={(e) => {
            if (set === setName || set === setCardName || set === setCategory)
              onDirtyChange?.(
                !!(
                  e.target.value ||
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
  return (
    <section className="entry-catalog">
      <h2>Contas, cartões e categorias</h2>
      <p className="entry-hint">
        Edite os cadastros usados nos lançamentos.
      </p>
      <details>
        <summary>Gerenciar contas</summary>
        <div className="entry-grid">
          {field("Nome da conta", name, setName)}
          <FormField label="Tipo de conta">
            {(p) => (
              <select
                {...p}
                value={type}
                onChange={(e) => setType(e.target.value as typeof type)}
              >
                <option value="bank">Conta bancária</option>
                <option value="cash">Dinheiro</option>
                <option value="savings">Poupança</option>
                <option value="credit_card">Conta de cartão</option>
              </select>
            )}
          </FormField>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (!name.trim()) {
              setError("Informe o nome da conta.");
              return;
            }
            const saved = apply(() =>
              configureAccount(l, {
                id: crypto.randomUUID(),
                name: name.trim(),
                type,
                archived: false,
              }),
            );
            if (saved) setName("");
          }}
        >
          Adicionar conta
        </Button>
        {!l.accounts.length && <p className="entry-hint">Nenhuma conta cadastrada.</p>}
        {l.accounts.map((a) => (
          <div className="catalog-row" key={a.id}>
            <strong>
              {a.name}
              {a.archived ? " · Arquivada" : ""}
            </strong>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                const name = prompt("Novo nome da conta", a.name);
                if (name?.trim())
                  apply(() => configureAccount(l, { ...a, name: name.trim() }));
              }}
            >
              Renomear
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
      <details ref={cardsSection}>
        <summary>Gerenciar cartões</summary>
        <div className="entry-grid">
          {field("Nome do cartão", cardName, setCardName)}
          <FormField label="Conta do cartão">
            {(p) => (
              <select
                {...p}
                value={account}
                onChange={(e) => setAccount(e.target.value)}
              >
                <option value="">Selecione</option>
                {l.accounts
                  .filter((a) => a.type === "credit_card" && !a.archived)
                  .map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            )}
          </FormField>
          {field("Dia do fechamento", close, setClose, "number")}
          {field("Dia do vencimento", due, setDue, "number")}
          <FormField label="Compra no fechamento">
            {(p) => (
              <select
                {...p}
                value={rule}
                onChange={(e) => setRule(e.target.value as typeof rule)}
              >
                <option value="next">Próxima fatura</option>
                <option value="current">Fatura atual</option>
              </select>
            )}
          </FormField>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const saved = apply(() =>
              configureCard(l, {
                id: crypto.randomUUID(),
                name: cardName,
                accountId: account,
                closingDay: Number(close),
                dueDay: Number(due),
                onClosingDay: rule,
                archived: false,
              }),
            );
            if (saved) setCardName("");
          }}
        >
          Adicionar cartão
        </Button>
        {l.cards.map((c) => (
          <div className="catalog-row" key={c.id}
            ref={c.id === focusCardId ? targetCard : undefined}
            tabIndex={c.id === focusCardId ? -1 : undefined}
            role="group" aria-label={c.name}>
            <strong>
              {c.name} · fechamento {c.closingDay ?? "?"} · vencimento{" "}
              {c.dueDay ?? "?"}
            </strong>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                const name = prompt("Nome do cartão", c.name);
                if (!name) return;
                const closingDay = Number(
                  prompt("Dia de fechamento", String(c.closingDay ?? 10)),
                );
                const dueDay = Number(
                  prompt("Dia de vencimento", String(c.dueDay ?? 20)),
                );
                if (
                  confirm(
                    "Atualizar o cartão? As faturas históricas permanecem nos meses de referência originais.",
                  )
                )
                  apply(() =>
                    configureCard(l, { ...c, name, closingDay, dueDay }),
                  );
              }}
            >
              Editar cartão
            </Button>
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
        ))}
      </details>
      <details>
        <summary>Gerenciar categorias</summary>
        {field("Nova categoria", category, setCategory)}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const saved = apply(() =>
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
        {l.categories.map((c) => (
          <div className="catalog-row" key={c.id}>
            <strong>
              {c.name}
              {c.archived ? " · Arquivada" : ""}
            </strong>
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
            {c.types.filter((type): type is Exclude<EntryType, "transfer"> => type !== "transfer").map((type) => {
              const behavior = categoryBehavior(c, type);
              const label = { expense: "Despesa", income: "Receita", card: "Cartão", reimbursement: "Reembolso" }[type];
              return <label key={type}>
                Padrão para {label}
                <select aria-label={`Padrão de ${c.name} para ${label}`} value={behavior.mode === "single" ? "single" : behavior.frequency}
                  onChange={(event) => {
                    const value = event.target.value;
                    const next: CategoryBehavior = { ...behavior, mode: value === "single" ? "single" : "recurring", frequency: value === "annual" ? "annual" : "monthly" };
                    apply(() => configureCategory(l, { ...c, defaults: { ...c.defaults, [type]: next } }));
                  }}>
                  <option value="single">Único</option>
                  {type !== "reimbursement" && <><option value="monthly">Recorrente mensal</option><option value="annual">Recorrente anual</option></>}
                </select>
                {type === "income" && <label><input type="checkbox" checked={behavior.salary} onChange={(event) => {
                  const next = { ...behavior, salary: event.target.checked };
                  apply(() => configureCategory(l, { ...c, defaults: { ...c.defaults, income: next } }));
                }} /> Identificar como salário</label>}
              </label>;
            })}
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
              onClick={() => {
                const to = prompt(
                  "Reclassificar para qual categoria? Digite o nome da categoria ativa.",
                );
                const target = l.categories.find(
                  (x) => x.name === to && !x.archived,
                );
                if (
                  target &&
                  confirm(
                    "Reclassificar os registros desta categoria? Os demais dados serão preservados.",
                  )
                )
                  apply(() => reclassifyCategory(l, c.id, target.id, true));
                else if (to)
                  setError("Selecione uma categoria ativa existente.");
              }}
            >
              Reclassificar
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (
                  confirm(
                    "Excluir esta categoria? Categorias em uso serão protegidas.",
                  )
                )
                  apply(() => deleteCategory(l, c.id));
              }}
            >
              Excluir
            </Button>
          </div>
        ))}
      </details>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
    </section>
  );
}
const suggestedCategories: Partial<Record<EntryType, string[]>> = {
  expense: ["Alimentação", "Transporte", "Vestuário", "Saúde", "Educação", "Lazer", "Compras", "Assinaturas", "Aluguel", "Internet", "Energia", "Água", "Outros"],
  income: ["Salário", "Estágio", "Renda extra", "Comissão", "Bonificação", "Venda", "Outros"],
  card: ["Alimentação", "Compras", "Eletrônicos", "Vestuário", "Assinaturas", "Transporte", "Saúde", "Educação", "Viagens", "Outros"],
  reimbursement: ["Compra compartilhada", "Empréstimo", "Reembolso de compra", "Reembolso empresarial", "Outros"],
};
const normalizeCategory = (value: string) =>
  value.trim().normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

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
  onCreate: (s: State) => boolean;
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
  for (const name of suggestedCategories[type] ?? []) {
    const matching = l.categories.find(
      (category) => normalizeCategory(category.name) === normalizeCategory(name),
    );
    if (!normalizeCategory(name).includes(normalizeCategory(query)) ||
        matching?.archived || matching?.types.includes(type)) continue;
    choices.push({
      label: name,
      run: () => {
        try {
          const id = matching?.id ?? crypto.randomUUID();
          const next = configureCategory(l, matching
            ? { ...matching, types: [...matching.types, type] }
            : { id, name, types: [type], archived: false,
                defaults: type === "transfer" ? undefined : {
                  [type]: categoryBehavior({ id, name, types: [type], archived: false }, type),
                } });
          if (!onCreate({ ...state, entryLedger: next })) throw Error();
          choose(id, next.categories.find((category) => category.id === id));
        } catch {
          setError("Não foi possível criar ou atualizar a categoria.");
        }
      },
    });
  }
  if (
    query.trim() &&
    !(suggestedCategories[type] ?? []).some(
      (name) => normalizeCategory(name) === normalizeCategory(query),
    ) &&
    !l.categories.some(
      (c) => normalizeCategory(c.name) === normalizeCategory(query),
    )
  )
    choices.push({
      label: `Criar “${query.trim()}”`,
      run: () => {
        try {
          const id = crypto.randomUUID();
          const next = configureCategory(l, {
            id,
            name: query.trim(),
            types: [type],
            archived: false,
          });
          if (!onCreate({ ...state, entryLedger: next })) throw Error();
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
