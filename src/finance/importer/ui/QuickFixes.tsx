import type { LedgerDraft } from "../../entry-system/contracts";
import type { Investment } from "../../investments/model";
import { usePrivacy } from "../../privacy";
import type { Candidate } from "../interpretation/contracts";
import { rawText } from "../interpretation/normalize";
import type { ConfirmedFields, ImportSelection } from "../integration/contracts";
import { reviewedFields } from "../integration/validate";

const accountIssue = "Escolha uma conta de caixa ativa.";
const investmentIssue = "Escolha o investimento desta aplicação ou resgate.";
const noName = "sem nome na planilha";

/** The few choices only the person can make, asked in place, each answer applied to every row that needs it. */
export function QuickFixes({ candidates, ledger, investments, edits, issues, busy, onApply }: {
  candidates: readonly Candidate[]; ledger: LedgerDraft; investments: readonly Investment[];
  edits: ReadonlyMap<string, ImportSelection>; issues: ReadonlyMap<string, string[]>; busy: boolean;
  onApply: (ids: string[], patch: ConfirmedFields) => void;
}) {
  const { hidden } = usePrivacy();
  const accounts = new Map<string, string[]>(), investing: string[] = [];
  for (const candidate of candidates) {
    const problems = issues.get(candidate.id) ?? [];
    const fields = reviewedFields(candidate, edits.get(candidate.id) ?? { candidateId: candidate.id });
    if (problems.includes(accountIssue) && fields.nature !== "card") {
      const name = rawText(candidate.original.account).trim() || noName;
      accounts.set(name, [...accounts.get(name) ?? [], candidate.id]);
    }
    if (problems.includes(investmentIssue)) investing.push(candidate.id);
  }
  const cash = ledger.accounts.filter(item => !item.archived && item.type !== "credit_card");
  const active = investments.filter(item => !item.archived);
  if (!accounts.size && !investing.length) return null;
  return <section className="importer-panel finance-stack" aria-label="Escolhas que faltam">
    <strong>Falta só escolher</strong>
    {[...accounts].map(([name, ids], index) => <label key={name}>
      {hidden ? "Conta " + (index + 1) : name === noName ? "Conta das linhas sem conta" : "Qual conta é “" + name + "”?"} · {ids.length} linha(s)
      <select aria-label={hidden ? "Conta " + (index + 1) : "Conta para " + name} value="" disabled={busy || !cash.length}
        onChange={event => event.currentTarget.value && onApply(ids, { accountId: event.currentTarget.value })}>
        <option value="">{cash.length ? "Escolha a conta" : "Cadastre uma conta primeiro"}</option>
        {cash.map((item, i) => <option key={item.id} value={item.id}>{hidden ? "Conta " + (i + 1) : item.name}</option>)}
      </select></label>)}
    {investing.length > 0 && <label>
      Em qual investimento entram as aplicações e resgates? · {investing.length} linha(s)
      <select aria-label="Investimento das aplicações e resgates" value="" disabled={busy}
        onChange={event => event.currentTarget.value && onApply(investing, { investmentId: event.currentTarget.value })}>
        <option value="">Escolha o investimento</option>
        {active.map((item, i) => <option key={item.id} value={item.id}>{hidden ? "Investimento " + (i + 1) : item.name}</option>)}
      </select></label>}
  </section>;
}
