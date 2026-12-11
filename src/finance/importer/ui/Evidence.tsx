import { usePrivacy } from "../../privacy";
import type { Candidate, Source } from "../interpretation/contracts";
import type { ImportSelection } from "../integration/contracts";
import { fileName, location, sheetName } from "./presentation";

export function Evidence({ candidate, selection }: { candidate: Candidate; selection?: ImportSelection }) {
  const { hidden } = usePrivacy();
  const { source, fields } = candidate;
  function original(value?: Source) {
    if (!value || hidden) return "—";
    const raw = value.text ?? value.raw;
    return raw == null || raw === "" ? "—" : String(raw).slice(0, 160);
  }
  const entries = [
    ["Descrição", fields.description, "description"], ["Valor", fields.amountCents, "amountCents"],
    ["Natureza", fields.nature, "nature"], ["Data", fields.operationDate, "operationDate"], ["Mês de referência", fields.period, "period"],
    ["Conta", fields.accountId, "accountId"], ["Cartão", fields.cardId, "cardId"], ["Categoria", fields.categoryId, "categoryId"],
    ["Fatura", fields.invoicePeriod, "invoicePeriod"], ["Parcela", fields.installment, "purchase"], ["Situação", fields.status, "status"],
    ["Situação da compra", fields.cardConfirmed, "cardConfirmed"], ["Data efetiva da liquidação", fields.settlementDate, "settlementDate"],
  ] as const;
  return <details>
    <summary>Evidências e conteúdo original</summary>
    <p>{fileName(source.file, hidden)} · {sheetName(source, hidden)} · {location(source)}</p>
    {hidden && <p className="muted">O modo privacidade oculta o conteúdo original.</p>}
    <dl className="importer-evidence">
      {entries.map(([label, evidence, field]) => evidence && <div key={label}>
        <dt>{label}</dt>
        <dd>{evidence.confidence === "secure" ? "Evidência da origem" : evidence.value === undefined ? "A conferir" : "Sugestão"}
          {" · "}{evidence.reason}{evidence.sources[0] && <> · {location(evidence.sources[0])}</>}
          {selection?.fields && Object.hasOwn(selection.fields, field) && selection.fields[field] !== undefined &&
            (evidence.confidence !== "secure" || !Object.is(selection.fields[field], evidence.value)) && <> · Escolha registrada na revisão</>}
          {!hidden && evidence.sources[0] && <span> · Original: {original(evidence.sources[0])}</span>}
        </dd>
      </div>)}
    </dl>
  </details>;
}
