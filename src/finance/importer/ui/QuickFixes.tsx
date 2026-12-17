import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MonthPicker } from "@/components/ui/month-picker";
import type { LedgerDraft } from "../../entry-system/contracts";
import { configureAccount } from "../../entry-system/catalog";
import { configureCard } from "../../entry-system/credit/dates";
import type { Investment } from "../../investments/model";
import type { State } from "../../model";
import { usePrivacy } from "../../privacy";
import type { Candidate } from "../interpretation/contracts";
import { rawText } from "../interpretation/normalize";
import type { ConfirmedFields, ImportSelection } from "../integration/contracts";
import { reviewedFields } from "../integration/validate";
import { undatedCardRow, undatedInvoiceFields } from "../integration/undated";

const accountIssue = "Escolha uma conta de caixa ativa.";
const investmentIssue = "Escolha o investimento desta aplicação ou resgate.";
const natureIssue = "Confirme a natureza da movimentação.";
const cardIssue = "Escolha um cartão ativo.";
const noInvestmentIssue = "Cadastre o investimento em Investimentos antes de importar esta linha.";
const noName = "sem nome na planilha";
const create = "create:";

/** The few choices only the person can make, asked in place, each answer applied to every row that needs it. */
export function QuickFixes({ candidates, state, ledger, investments, edits, issues, busy, onApply, onApplyEach, onCreateAccount,
  twins = [], onAllowTwins }: {
  candidates: readonly Candidate[]; state: State; ledger: LedgerDraft; investments: readonly Investment[];
  edits: ReadonlyMap<string, ImportSelection>; issues: ReadonlyMap<string, string[]>; busy: boolean;
  onApply: (ids: string[], patch: ConfirmedFields) => void;
  /** One answer that fills each row differently, such as the invoice month of rows from different cards. */
  onApplyEach: (patches: ReadonlyMap<string, ConfirmedFields>) => void;
  /** Rows equal to another row of the file; onAllowTwins imports them all as different purchases. */
  twins?: readonly string[]; onAllowTwins?: (ids: readonly string[]) => void;
  /** Saves a new account in the Finly; absent where the base cannot be written. */
  onCreateAccount?: (next: State) => Promise<boolean>;
}) {
  const { hidden } = usePrivacy();
  const [error, setError] = useState("");
  // Rows with no account name in the file: the person names the new account here.
  const [newAccount, setNewAccount] = useState("");
  const accounts = new Map<string, string[]>(), categories = new Map<string, string[]>(), cardNames = new Map<string, string[]>();
  const closing = new Map<string, number>();
  const undated: { id: string; cardId?: string; candidate: Candidate }[] = [];
  const yearless: { id: string; month: number; day: number }[] = [];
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
    if (problems.includes(cardIssue) && fields.nature === "card") {
      const name = rawText(candidate.original.card).trim() || noName;
      cardNames.set(name, [...cardNames.get(name) ?? [], candidate.id]);
      // "VISA - FECHA DIA 06": the closing day written next to the name helps create the card.
      const day = /\bfecha(?:mento)?\b\D{0,8}(\d{1,2})\b/i.exec(String(candidate.original.card?.raw ?? ""))?.[1];
      if (day && +day >= 1 && +day <= 31) closing.set(name, +day);
    }
    if (undatedCardRow(candidate, fields)) undated.push({ id: candidate.id, cardId: fields.cardId, candidate });
    if (candidate.yearless && fields.operationDate === undefined) yearless.push({ id: candidate.id, ...candidate.yearless });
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
  if (!accounts.size && !investing.length && !untyped.out.length && !untyped.in.length && !categories.size && !withoutInvestment &&
    !cardNames.size && !undated.length && !yearless.length && !twins.length) return null;
  const thisYear = new Date().getFullYear();
  // One question per table: each card table is its own invoice and may belong to a different month.
  const undatedTables = new Map<string, typeof undated>();
  for (const row of undated) {
    const name = rawText(row.candidate.original.card).trim() || noName;
    undatedTables.set(name, [...undatedTables.get(name) ?? [], row]);
  }
  const ready = (rows: typeof undated) => rows.every(row => row.cardId && cards.some(card => card.id === row.cardId));

  function chooseInvoice(rows: typeof undated, month: string) {
    const patches = new Map<string, ConfirmedFields>();
    for (const row of rows) {
      const card = cards.find(item => item.id === row.cardId);
      const patch = card && undatedInvoiceFields(row.candidate, card, month, new Date().toISOString().slice(0, 10));
      if (patch) patches.set(row.id, patch);
    }
    if (patches.size) onApplyEach(patches);
  }

  /** The file says day and month only: one year for all those rows; a 29/02 outside a leap year stays for Revisar. */
  function chooseYear(year: number) {
    const patches = new Map<string, ConfirmedFields>();
    for (const row of yearless) {
      const period = year + "-" + String(row.month).padStart(2, "0");
      const operationDate = period + "-" + String(row.day).padStart(2, "0");
      if (new Date(operationDate + "T00:00:00Z").getUTCDate() === row.day) patches.set(row.id, { operationDate, period });
    }
    if (patches.size) onApplyEach(patches);
  }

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
  async function chooseCard(ids: string[], value: string) {
    const existing = cards.find(item => item.id === value);
    if (existing) return onApply(ids, { cardId: existing.id, accountId: existing.accountId });
    if (!value.startsWith(create) || !onCreateAccount || !state.entryLedger) return;
    const name = value.slice(create.length);
    const account = { id: crypto.randomUUID(), name, type: "credit_card" as const, archived: false };
    const card = { id: crypto.randomUUID(), accountId: account.id, name, closingDay: closing.get(name) };
    try {
      const ledgerWithCard = configureCard(configureAccount(state.entryLedger, account), card);
      if (!await onCreateAccount({ ...state, entryLedger: ledgerWithCard }))
        throw Error("Não foi possível criar o cartão. Nada foi alterado.");
      setError("");
      onApply(ids, { cardId: card.id, accountId: account.id });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível criar o cartão. Nada foi alterado.");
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
    {yearless.length > 0 && <label>
      De que ano são as {yearless.length} linha(s) com dia e mês sem ano{sample(yearless.map(row => row.id))}?
      <select aria-label="Ano das linhas sem ano" value="" disabled={busy}
        onChange={event => event.currentTarget.value && chooseYear(+event.currentTarget.value)}>
        <option value="">Escolha o ano</option>
        {[thisYear, thisYear - 1, thisYear - 2, thisYear + 1].map(year => <option key={year} value={year}>{year}</option>)}
      </select></label>}
    {[...cardNames].map(([name, ids], index) => <label key={"card:" + name}>
      {hidden ? "Cartão " + (index + 1) : name === noName ? "De qual cartão são as linhas sem cartão" : "Qual cartão é “" + name + "”"}? · {ids.length} linha(s)
      <select aria-label={hidden ? "Cartão " + (index + 1) : "Cartão para " + name} value="" disabled={busy || (!cards.length && !onCreateAccount)}
        onChange={event => event.currentTarget.value && void chooseCard(ids, event.currentTarget.value)}>
        <option value="">{cards.length || onCreateAccount ? "Escolha o cartão" : "Cadastre o cartão em Contas e cartões"}</option>
        {cards.map((card, i) => <option key={card.id} value={card.id}>{hidden ? "Cartão " + (i + 1) : card.name}</option>)}
        {onCreateAccount && name !== noName && <option value={create + name}>{hidden ? "Criar cartão novo" :
          "Criar cartão “" + name + "” no Finly" + (closing.has(name) ? " (fecha dia " + closing.get(name) + ")" : "")}</option>}
      </select></label>)}
    {cardNames.size > 0 && onCreateAccount && <span className="muted">Cartão criado aqui fica sem vencimento. Complete depois em Contas e cartões.</span>}
    {undated.length > 0 && <p className="muted">A planilha não tem datas. Escolha o mês da fatura de cada cartão. O dia da compra fica como o último dia
      que entra nessa fatura (ou hoje, se esse dia ainda não chegou), e parcelas como 03/04 entram só com o valor desta fatura. Uma linha de outro mês pode ser ajustada em Revisar.</p>}
    {[...undatedTables].map(([name, rows], index) => <label key={"month:" + name}>
      {hidden ? "Mês da fatura " + (index + 1) : name === noName ? "Mês da fatura das compras sem cartão" : "Mês da fatura de “" + name + "”"} · {rows.length} compra(s)
      <MonthPicker aria-label={hidden ? "Mês da fatura " + (index + 1) : "Mês da fatura de " + name} value="" disabled={busy || !ready(rows)}
        onChange={event => event.currentTarget.value && chooseInvoice(rows, event.currentTarget.value)} />
      {!ready(rows) && <span className="muted">Escolha primeiro o cartão desta tabela.</span>}
    </label>)}
    {[...accounts].map(([name, ids], index) => <label key={name}>
      {hidden ? "Conta " + (index + 1) : name === noName ? "De qual conta são as linhas sem conta" : "Qual conta é “" + name + "”"}? · {ids.length} linha(s)
      <select aria-label={hidden ? "Conta " + (index + 1) : "Conta para " + name} value="" disabled={busy}
        onChange={event => event.currentTarget.value && void chooseAccount(ids, event.currentTarget.value)}>
        <option value="">Escolha a conta</option>
        {cash.map((item, i) => <option key={item.id} value={item.id}>{hidden ? "Conta " + (i + 1) : item.name}</option>)}
        {onCreateAccount && name !== noName && <option value={create + name}>{hidden ? "Criar conta nova" : "Criar conta “" + name + "” no Finly"}</option>}
      </select>
      {onCreateAccount && name === noName && <span className="finance-actions">
        <Input aria-label="Nome da nova conta" placeholder={cash.length ? "Ou crie uma conta: nome" : "Nome da conta, ex.: Conta corrente"}
          value={newAccount} maxLength={100} disabled={busy} onChange={event => setNewAccount(event.currentTarget.value)} />
        <Button variant="outline" disabled={busy || !newAccount.trim()}
          onClick={() => void chooseAccount(ids, create + newAccount.trim()).then(() => setNewAccount(""))}>Criar conta e usar</Button>
      </span>}
    </label>)}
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
    {twins.length > 0 && onAllowTwins && <div className="finance-actions">
      <span>{twins.length} linha(s) repetem outra da planilha (mesma data, descrição e valor){sample([...twins])}. Ficam fora, a não ser que sejam compras diferentes.</span>
      <Button variant="outline" disabled={busy} onClick={() => onAllowTwins(twins)}>São compras diferentes: importar todas</Button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
