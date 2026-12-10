import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePrivacy } from "../../privacy";
import type { Field, MappingOverride, Region } from "../interpretation/contracts";
import { columnLabels } from "./presentation";

export function MappingEditor({ region, current, onApply, onCancel }: {
  region: Region; current?: MappingOverride;
  onApply: (mapping: MappingOverride) => void; onCancel: () => void;
}) {
  const { hidden } = usePrivacy();
  const [columns, setColumns] = useState<MappingOverride["columns"]>(() => current?.columns ?? Object.fromEntries(
    Object.entries(region.mapping).flatMap(([key, entry]) => entry.value === undefined ? [] : [[key, entry.value]]),
  ));
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const dateOrder = values.get("order"), decimalSeparator = values.get("separator");
    onApply({
      fileIndex: region.file.index, sheetIndex: region.sheet.index,
      headerRow: region.headerRows[0] ?? 0, firstColumn: region.start.column,
      columns: Object.fromEntries(Object.entries(columns ?? {}).filter(([, column]) => column !== undefined)),
      dateOrder: dateOrder === "dmy" || dateOrder === "mdy" ? dateOrder : undefined,
      decimalSeparator: decimalSeparator === "comma" || decimalSeparator === "dot" ? decimalSeparator : undefined,
    });
  }
  return <form className="finance-stack importer-panel" onSubmit={submit}>
    <div>
      <h3>Mapear colunas</h3>
      <p className="muted">{hidden ? "Aba " + region.sheet.index : region.sheet.name} · Linhas {region.start.row}–{region.end.row}</p>
      <p>Associe cada campo ao número da coluna na planilha. Deixe em branco os campos que a tabela não contém.</p>
    </div>
    <div className="importer-grid">
      <label>Ordem da data
        <select aria-label="Ordem da data" name="order" defaultValue={current?.dateOrder ?? ""}>
          <option value="">Automática</option><option value="dmy">Dia, mês, ano</option><option value="mdy">Mês, dia, ano</option>
        </select>
      </label>
      <label>Separador decimal
        <select aria-label="Separador decimal" name="separator" defaultValue={current?.decimalSeparator ?? ""}>
          <option value="">Automático</option><option value="comma">Vírgula</option><option value="dot">Ponto</option>
        </select>
      </label>
      {(Object.entries(columnLabels) as [Field, string][]).map(([field, label]) => <label key={field}>
        {label}
        <Input aria-label={label} type="number" min={region.start.column} max={region.end.column} step={1} value={columns?.[field] ?? ""}
          onChange={event => setColumns({ ...columns, [field]: event.currentTarget.value === "" ? undefined : event.currentTarget.valueAsNumber })} />
        {!hidden && typeof region.mapping[field]?.sources[0]?.raw === "string" &&
          <small className="muted">{String(region.mapping[field]?.sources[0]?.raw).slice(0, 80)}</small>}
      </label>)}
    </div>
    <div className="finance-actions"><Button type="submit">Reprocessar mapeamento</Button>
      <Button type="button" variant="outline" onClick={onCancel}>Voltar à revisão</Button></div>
  </form>;
}
