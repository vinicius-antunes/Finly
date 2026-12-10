import { usePrivacy } from "../../privacy";
import type { Candidate, Source } from "../interpretation/contracts";
import { fileName, location, sheetName } from "./presentation";

export function Evidence({ candidate }: { candidate: Candidate }) {
  const { hidden } = usePrivacy();
  const { source, fields } = candidate;
  function original(value?: Source) {
    if (!value || hidden) return "—";
    const raw = value.text ?? value.raw;
    return raw == null || raw === "" ? "—" : String(raw).slice(0, 160);
  }
  const entries = [
    ["Descrição", fields.description], ["Valor", fields.amountCents],
    ["Natureza", fields.nature], ["Data", fields.operationDate], ["Mês de referência", fields.period],
    ["Conta", fields.accountId], ["Cartão", fields.cardId], ["Categoria", fields.categoryId],
    ["Fatura", fields.invoicePeriod], ["Parcela", fields.installment], ["Situação", fields.status],
  ] as const;
  return <details>
    <summary>Evidências e conteúdo original</summary>
    <p>{fileName(source.file, hidden)} · {sheetName(source, hidden)} · {location(source)}</p>
    {hidden && <p className="muted">O modo privacidade oculta o conteúdo original.</p>}
    <dl className="importer-evidence">
      {entries.map(([label, evidence]) => <div key={label}>
        <dt>{label}</dt>
        <dd>{evidence.reason}{evidence.sources[0] && <> · {location(evidence.sources[0])}</>}
          {!hidden && evidence.sources[0] && <span> · Original: {original(evidence.sources[0])}</span>}
        </dd>
      </div>)}
    </dl>
  </details>;
}
