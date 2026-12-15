import { useState } from "react";
import type { LedgerDraft } from "../../entry-system/contracts";
import { configureAccount } from "../../entry-system/catalog";
import type { Investment } from "../../investments/model";
import type { State } from "../../model";
import { usePrivacy } from "../../privacy";
import type { Candidate } from "../interpretation/contracts";
import { rawText } from "../interpretation/normalize";
import type { ConfirmedFields, ImportSelection } from "../integration/contracts";
import { reviewedFields } from "../integration/validate";

const accountIssue = "Escolha uma conta de caixa ativa.";
const investmentIssue = "Escolha o investimento desta aplicação ou resgate.";
const natureIssue = "Confirme a natureza da movimentação.";
const noInvestmentIssue = "Cadastre o investimento em Investimentos antes de importar esta linha.";
const noName = "sem nome na planilha";
const create = "create:";

/** The few choices only the person can make, asked in place, each answer applied to every row that needs it. */
export function QuickFixes({ candidates, state, ledger, investments, edits, issues, busy, onApply, onCreateAccount }: {
  candidates: readonly Candidate[]; state: State; ledger: LedgerDraft; investments: readonly Investment[];
  edits: ReadonlyMap<string, ImportSelection>; issues: ReadonlyMap<string, string[]>; busy: boolean;
  onApply: (ids: string[], patch: ConfirmedFields) => void;
  /** Saves a new account in the Finly; absent where the base cannot be written. */
  onCreateAccount?: (next: State) => Promise<boolean>;
}) {
  const { hidden } = usePrivacy();
  const [error, setError] = useState("");
  const accounts = new Map<string, string[]>(), categories = new Map<string, string[]>();
  const untyped = { out: [] as string[], in: [] as string[] }, investing: string[] = [];
  let withoutInvestment = 0;
  const examples = new Map<string, string>();
  for (const candidate of candidates) {
    const problems = issues.get(candidate.id) ?? [];
    const fields = reviewedFields(candidate, edits.get(candidate.id) ?? { candidateId: candidate.id });
    if (problems.includes(natureIssue)) {
      const group = (fields.amountCents ?? 0) < 0 ? untyped.out : untyped.in;
      group.push(candidate.id);
      continue;
    }
    if (problems.includes(accountIssue) && fields.nature !== "card") {
      const name = rawText(candidate.original.account).trim() || noName;
      accounts.set(name, [...accounts.get(name) ?? [], candidate.id]);
    }
    if (problems.includes(investmentIssue)) investing.push(candidate.id);
    if (problems.includes(noInvestmentIssue)) withoutInvestment++;
    // Optional: a category written in the file that the Finly does not have. Without an answer the row has no category.
    const category = rawText(candidate.original.category).trim();
    if (category && fields.categoryId === undefined && fields.nature !== "investment")
      categories.set(category, [...categories.get(category) ?? [], candidate.id]);
  }
  for (const candidate of candidates) examples.set(candidate.id, reviewedFields(candidate, { candidateId: candidate.id }).description ?? "");
  const cash = ledger.accounts.filter(item => !item.archived && item.type !== "credit_card");
  const cards = ledger.cards.filter(card => !card.archived &&
    ledger.accounts.some(account => account.id === card.accountId && account.type === "credit_card" && !account.archived));
  const active = investments.filter(item => !item.archived);
  const categoryChoices = ledger.categories.filter(item => !item.archived);
  if (!accounts.size && !investing.length && !untyped.out.length && !untyped.in.length && !categories.size && !withoutInvestment) return null;

  async function chooseAccount(ids: string[], value: string) {
    if (!value.startsWith(create)) return onApply(ids, { accountId: value });
    if (!onCreateAccount || !state.entryLedger) return;
    const account = { id: crypto.randomUUID(), name: value.slice(create.length), type: "bank" as const, archived: false };
    try {
      if (!await onCreateAccount({ ...state, entryLedger: configureAccount(state.entryLedger, account) }))
        throw Error("Não foi possível criar a conta. Nada foi alterado.");
      setError("");
      onApply(ids, { accountId: account.id });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível criar a conta. Nada foi alterado.");
    }
  }
  function chooseType(ids: string[], value: string) {
    if (value === "income" || value === "expense") onApply(ids, { nature: value });
    else if (value.startsWith("card:")) {
      const card = cards.find(item => item.id === value.slice(5));
      if (card) onApply(ids, { nature: "card", cardId: card.id, accountId: card.accountId, cardConfirmed: true });
    }
  }
  const sample = (ids: string[]) => hidden ? "" : " (ex.: " + ids.slice(0, 2).map(id => examples.get(id)).filter(Boolean).join(", ") + ")";

  return <section className="importer-panel finance-stack" aria-label="Escolhas que faltam">
    <strong>Falta só escolher</strong>
    {([["out", "saída"], ["in", "entrada"]] as const).map(([side, label]) => untyped[side].length > 0 && <label key={side}>
      O que são as {untyped[side].length} linha(s) de {label}{sample(untyped[side])}?
      <select aria-label={"Tipo das linhas de " + label} value="" disabled={busy}
        onChange={event => event.currentTarget.value && chooseType(untyped[side], event.currentTarget.value)}>
        <option value="">Escolha o tipo</option>
        <option value={side === "out" ? "expense" : "income"}>{side === "out" ? "Despesa" : "Receita"}</option>
        <option value={side === "out" ? "income" : "expense"}>{side === "out" ? "Receita" : "Despesa"}</option>
        {cards.map((card, i) => <option key={card.id} value={"card:" + card.id}>Compra no cartão {hidden ? i + 1 : card.name}</option>)}
      </select></label>)}
    {[...accounts].map(([name, ids], index) => <label key={name}>
      {hidden ? "Conta " + (index + 1) : name === noName ? "De qual conta são as linhas sem conta" : "Qual conta é “" + name + "”"}? · {ids.length} linha(s)
      <select aria-label={hidden ? "Conta " + (index + 1) : "Conta para " + name} value="" disabled={busy}
        onChange={event => event.currentTarget.value && void chooseAccount(ids, event.currentTarget.value)}>
        <option value="">Escolha a conta</option>
        {cash.map((item, i) => <option key={item.id} value={item.id}>{hidden ? "Conta " + (i + 1) : item.name}</option>)}
        {onCreateAccount && name !== noName && <option value={create + name}>{hidden ? "Criar conta nova" : "Criar conta “" + name + "” no Finly"}</option>}
      </select></label>)}
    {investing.length > 0 && <label>
      Em qual investimento entram as aplicações e resgates? · {investing.length} linha(s)
      <select aria-label="Investimento das aplicações e resgates" value="" disabled={busy}
        onChange={event => event.currentTarget.value && onApply(investing, { investmentId: event.currentTarget.value })}>
        <option value="">Escolha o investimento</option>
        {active.map((item, i) => <option key={item.id} value={item.id}>{hidden ? "Investimento " + (i + 1) : item.name}</option>)}
      </select></label>}
    {withoutInvestment > 0 && <p>
      {withoutInvestment} aplicação(ões) ou resgate(s) precisam de um investimento. Cadastre em Investimentos e importe de novo; as outras linhas podem ser importadas agora.
    </p>}
    {categories.size > 0 && <details>
      <summary>Categorias da planilha que não existem no Finly (opcional)</summary>
      {[...categories].map(([name, ids], index) => <label key={name}>
        {hidden ? "Categoria " + (index + 1) : "“" + name + "”"} · {ids.length} linha(s)
        <select aria-label={hidden ? "Categoria " + (index + 1) : "Categoria para " + name} value="" disabled={busy}
          onChange={event => event.currentTarget.value && onApply(ids, { categoryId: event.currentTarget.value === "none" ? null : event.currentTarget.value })}>
          <option value="">Sem categoria</option>
          {categoryChoices.map((item, i) => <option key={item.id} value={item.id}>{hidden ? "Categoria " + (i + 1) : item.name}</option>)}
        </select></label>)}
    </details>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
