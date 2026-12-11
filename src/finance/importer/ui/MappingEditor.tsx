import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePrivacy } from "../../privacy";
import type { Field, MappingOverride, Region } from "../interpretation/contracts";
import type { Sheet } from "../contracts";
import { applyTemplate, compatibleTemplates, createTemplate, readPreferences, updatePreferences, type Defaults } from "../preferences/local";
import { columnLabels } from "./presentation";

export function MappingEditor({ region, current, onApply, onCancel, sheet, institutions }: {
  region: Region; current?: MappingOverride; sheet?: Sheet; institutions: readonly string[];
  onApply: (mapping: MappingOverride, defaults?: Defaults) => void; onCancel: () => void;
}) {
  const { hidden } = usePrivacy();
  const [columns, setColumns] = useState<MappingOverride["columns"]>(() => current?.columns ?? Object.fromEntries(
    Object.entries(region.mapping).flatMap(([key, entry]) => entry.value === undefined ? [] : [[key, entry.value]]),
  ));
  const [templates, setTemplates] = useState(() => { try { return readPreferences().templates; } catch { return []; } });
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [compatible, setCompatible] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    void compatibleTemplates(templates, region, sheet, institutions).then(matches => {
      if (!active) return;
      setCompatible(matches.map(template => template.id));
      if (matches.length === 1) setSelected(current => current || matches[0].id);
    }, () => { if (active) setCompatible([]); });
    return () => { active = false; };
  }, [templates, region, sheet, institutions]);
  async function operate(work: () => Promise<void>) {
    setWorking(true); setError(""); setMessage("");
    try { await work(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível usar o modelo."); }
    finally { setWorking(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const dateOrder = values.get("order"), decimalSeparator = values.get("separator");
    const mapping: MappingOverride = {
      fileIndex: region.file.index, sheetIndex: region.sheet.index,
      headerRow: region.headerRows[0] ?? 0, firstColumn: region.start.column,
      columns: Object.fromEntries(Object.entries(columns ?? {}).filter(([, column]) => column !== undefined)),
      dateOrder: dateOrder === "dmy" || dateOrder === "mdy" ? dateOrder : undefined,
      decimalSeparator: decimalSeparator === "comma" || decimalSeparator === "dot" ? decimalSeparator : undefined,
    };
    if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !== "save-model") return onApply(mapping);
    void operate(async () => {
      if (!name.trim()) throw Error("Dê um nome ao modelo.");
      const template = await createTemplate(name, region, mapping, sheet);
      setTemplates(updatePreferences(value => { value.templates.push(template); }).templates);
      setSelected(template.id); setName(""); setMessage("Modelo salvo.");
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
    <details className="importer-panel">
      <summary>Modelos de importação</summary>
      {!!templates.length && <>
        {compatible.length > 0 && <p className="muted" role="status">{compatible.length} modelo(s) compatível(is) com esta tabela.</p>}
        <label>Modelo<select value={selected} onChange={event => setSelected(event.currentTarget.value)}>
          <option value="">Selecione</option>{templates.map((row, index) => <option key={row.id} value={row.id}>{hidden ? "Modelo " + (index + 1) : row.name}</option>)}
        </select></label>
        <Button type="button" variant="outline" disabled={!selected || working} onClick={() => void operate(async () => {
          const template = templates.find(row => row.id === selected)!;
          onApply(await applyTemplate(template, region, sheet, institutions), template.defaults);
        })}>Aplicar modelo</Button>
      </>}
      <label>Nome do novo modelo<Input value={name} onChange={event => setName(event.currentTarget.value)} maxLength={80} /></label>
      <Button type="submit" value="save-model" variant="outline" disabled={working || !name.trim()}>Salvar como modelo</Button>
      {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
    </details>
  </form>;
}
