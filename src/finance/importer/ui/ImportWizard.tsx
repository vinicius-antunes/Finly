import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authorityEnabled } from "../../../experimental/profile";
import { setSkipImportGuide, shouldSkipImportGuide } from "./preferences";
import type { State } from "../../model";
import type { CommitReceipt } from "../../persistence/contracts";
import { authorityReadyToWrite, authorityToken, confirmedSnapshot, type FinancialCommit } from "../../persistence/runtime";
import { usePrivacy } from "../../privacy";
import { readImportBatch, interpretImportBatch } from "..";
import type { ImportResult } from "../contracts";
import { limits } from "../limits";
import { confirmImport, prepareImport } from "../integration";
import { finishBulkDraft, prepareBulkDraft, type BulkChange, type BulkRules } from "../integration/bulk";
import type { ConfirmedFields, ImportPreview, ImportSelection, PreviewRow } from "../integration/contracts";
import { reviewedFields, rowProblems, validationCatalog } from "../integration/validate";
import type { Candidate, Interpretation, MappingOverride } from "../interpretation/contracts";
import type { Defaults } from "../preferences/local";
import { CandidateEditor } from "./CandidateEditor";
import { BulkEditor, type BulkResult, type BulkScope } from "./BulkEditor";
import { MappingEditor } from "./MappingEditor";
import { ImpactPanel, InterpretationPanel, IssuesPanel } from "./Panels";
import { ReviewRows } from "./ReviewRows";
import { currentFields, formatBytes, fileName, isBlockedDuplicate, sheetKey, sheetName } from "./presentation";
import "./import-wizard.css";

const formats = [".xlsx", ".xls", ".csv", ".ofx"];
type Phase = "guide" | "files" | "review" | "confirm" | "result";
type ModalShell = ComponentType<{ title: string; children: ReactNode; onClose: () => void; hideCancel?: boolean; className?: string }>;

export default function ImportWizard({ state, guide, Modal, onClose, onImported, onEntries, onCatalogCommit }: {
  state: State; guide: boolean; Modal: ModalShell; onClose: () => void;
  onImported: (receipt: CommitReceipt) => Promise<boolean>; onEntries: () => void;
  onCatalogCommit: FinancialCommit;
}) {
  const { hidden } = usePrivacy();
  const [phase, setPhase] = useState<Phase>(() => {
    try { return guide || !shouldSkipImportGuide() ? "guide" : "files"; }
    catch { return "guide"; }
  });
  const [skipGuide, setSkipGuide] = useState(() => {
    try { return shouldSkipImportGuide(); } catch { return false; }
  });
  const [files, setFiles] = useState<File[]>([]);
  const [source, setSource] = useState<ImportResult[]>([]);
  const [interpretation, setInterpretation] = useState<Interpretation>();
  const [mappings, setMappings] = useState<Map<string, MappingOverride>>(new Map());
  const [modelDefaults, setModelDefaults] = useState<Map<string, Defaults>>(new Map());
  const [editingRegion, setEditingRegion] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const [focusId, setFocusId] = useState<string>();
  const [edits, setEdits] = useState<Map<string, ImportSelection>>(new Map());
  const [manual, setManual] = useState<Map<string, Set<keyof ConfirmedFields>>>(new Map());
  const [bulk, setBulk] = useState<{ scope?: BulkScope }>();
  const [bulkPreview, setBulkPreview] = useState<{ result: BulkResult; state: State; edits: typeof edits }>();
  const [bulkUndo, setBulkUndo] = useState<BulkChange[]>();
  const bulkTrigger = useRef<HTMLElement | null>(null);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [analysis, setAnalysis] = useState<ImportPreview>();
  const [preview, setPreview] = useState<ImportPreview>();
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [result, setResult] = useState<{ receipt: CommitReceipt; current: boolean }>();
  const task = useRef<AbortController | undefined>(undefined);
  const writing = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const ledger = state.entryLedger;
  const catalog = useMemo(() => ({
    accounts: ledger?.accounts, cards: ledger?.cards, categories: ledger?.categories,
  }), [ledger]);
  const byId = useMemo(() => new Map(interpretation?.candidates.map(candidate => [candidate.id, candidate])), [interpretation]);
  const scopes = useMemo(() => {
    if (!bulk || bulk.scope || !interpretation) return [];
    const origins = new Map<string, BulkScope>();
    const regions = new Map(interpretation.regions.map(region => [region.id, region]));
    function add(id: string, label: string, candidate: Candidate) {
      const group = origins.get(id) ?? { id, label, candidates: [] };
      group.candidates.push(candidate);
      origins.set(id, group);
    }
    for (const candidate of interpretation.candidates) {
      const source = candidate.source;
      const file = fileName(source.file, hidden);
      add("file:" + source.file.index, file, candidate);
      const sheet = file + " · " + sheetName(source, hidden);
      if (source.sheet) add("sheet:" + sheetKey(source), sheet, candidate);
      const region = candidate.regionId && regions.get(candidate.regionId);
      if (region) add("region:" + region.id,
        sheet + " · Linhas " + region.start.row + "–" + region.end.row, candidate);
    }
    return [...origins.values()];
  }, [bulk, interpretation, hidden]);
  const reports = useMemo(() => new Map<string, PreviewRow>(analysis?.rows.map(row => [row.candidateId, row])), [analysis]);
  const liveIssues = useMemo(() => {
    const issues = new Map<string, string[]>();
    if (!ledger || !interpretation) return issues;
    const catalog = validationCatalog(ledger);
    const today = new Date().toISOString().slice(0, 10);
    for (const candidate of interpretation.candidates) {
      const selected = edits.get(candidate.id) ?? { candidateId: candidate.id };
      const problems = rowProblems({ candidate, selected, fields: reviewedFields(candidate, selected) }, catalog, today);
      if (problems.length) issues.set(candidate.id, problems.map(problem => problem.message));
    }
    return issues;
  }, [ledger, interpretation, edits]);
  const activeRegion = interpretation?.regions.find(region => region.id === editingRegion);
  const activeFile = activeRegion && source.find(file => file.file.index === activeRegion.file.index);
  const activeSheet = activeFile?.status === "read" && activeFile.content.format !== "ofx"
    ? activeFile.content.sheets.find(sheet => sheet.index === activeRegion?.sheet.index) : undefined;
  const institutions = useMemo(() => activeRegion && interpretation ? [...new Set(interpretation.candidates.flatMap(row =>
    row.regionId === activeRegion.id && row.fields.institution.value ? [row.fields.institution.value] : []))] : [], [activeRegion, interpretation]);
  const editCandidate = editing ? byId.get(editing) : undefined;
  const tabs = useMemo(() => source.reduce((sum, file) => sum +
    (file.status === "read" && file.content.format !== "ofx" ? file.content.sheets.length : 0), 0), [source]);

  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest("dialog")?.scrollTo({ top: 0 });
  }, [phase, editing, editingRegion, bulk]);

  function close() {
    if (writing.current) return;
    if (bulk) { closeBulk(); return; }
    task.current?.abort();
    onClose();
  }
  function guideNext() {
    try { setSkipImportGuide(skipGuide); }
    catch { setNotice("A preferência de orientação vale nesta sessão."); }
    setPhase("files");
  }
  function addFiles(incoming: FileList | File[]) {
    if (task.current) return;
    const next = [...files];
    const messages = new Set<string>();
    let bytes = next.reduce((sum, file) => sum + file.size, 0);
    for (const file of Array.from(incoming)) {
      const ext = "." + (file.name.split(".").at(-1) ?? "").toLowerCase();
      if (!formats.includes(ext)) { messages.add("Formato incompatível. Use XLSX, XLS, CSV ou OFX."); continue; }
      if (!file.size) { messages.add("Um arquivo vazio foi descartado."); continue; }
      if (file.size > limits.fileBytes) { messages.add("Um arquivo excede " + formatBytes(limits.fileBytes) + "."); continue; }
      if (next.length >= limits.files) { messages.add("Selecione até " + limits.files + " arquivos por lote."); break; }
      if (bytes + file.size > limits.batchBytes) { messages.add("O lote excede " + formatBytes(limits.batchBytes) + "."); continue; }
      next.push(file);
      bytes += file.size;
    }
    setFiles(next);
    setError([...messages].join(" "));
  }
  function resetPreview() {
    setPreview(undefined);
    setApproved(false);
    setError("");
  }
  async function saveCatalog(next: State) {
    if (!authorityEnabled || !authorityReadyToWrite() || uncertain || task.current || writing.current) return false;
    writing.current = true;
    try {
      const snapshot = await confirmedSnapshot();
      if (!snapshot || snapshot.adoption || snapshot.token !== authorityToken(state))
        throw Error("O cadastro exige a base atual do laboratório em uma origem isolada.");
      if (!await onCatalogCommit(next, { expected: snapshot.token })) return false;
      setAnalysis(undefined);
      resetPreview();
      setNotice("Cadastro salvo. A revisão foi mantida. Prepare novamente o impacto antes de confirmar.");
      return true;
    } finally {
      writing.current = false;
    }
  }
  async function run(label: string, work: (controller: AbortController) => Promise<void>) {
    if (task.current || writing.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      controller.signal.throwIfAborted();
      await work(controller);
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : "Não foi possível concluir esta etapa.");
    } finally {
      if (task.current === controller) {
        task.current = undefined;
        setBusy("");
      }
    }
  }
  function progress(controller: AbortController, value: string) {
    if (task.current === controller && !controller.signal.aborted) setBusy(value);
  }
  async function interpretBatch(batch: ImportResult[], mappingList: MappingOverride[], controller: AbortController) {
    progress(controller, "Identificando tabelas e extratos…");
    const result = await interpretImportBatch(batch, {
      catalog, mappings: mappingList, signal: controller.signal,
      onProgress: event => progress(controller, "Reconhecendo e classificando movimentações · arquivo " + event.file.index +
        " · " + event.rowsProcessed.toLocaleString("pt-BR") + " linha(s) analisada(s)"),
    });
    controller.signal.throwIfAborted();
    return result;
  }
  function read() {
    void run("Lendo arquivos…", async controller => {
      const batch = await readImportBatch(files, {
        signal: controller.signal,
        onProgress: event => {
          if (event.stage !== "done") progress(controller, (event.stage === "parsing" ? "Analisando estrutura do arquivo " : "Lendo arquivo ") +
            event.file.index + " de " + files.length + "…");
        },
      });
      controller.signal.throwIfAborted();
      const next = await interpretBatch(batch, [], controller);
      setSource(batch);
      setInterpretation(next);
      setPhase("review");
    });
  }
  function applyMapping(mapping: MappingOverride, defaults?: Defaults) {
    if (!activeRegion || !interpretation) return;
    const regionId = activeRegion.id;
    const affected = new Set(interpretation.candidates.filter(row => row.regionId === regionId).map(row => row.id));
    const hasCorrections = [...edits.keys()].some(id => affected.has(id));
    if (hasCorrections && !window.confirm("As correções serão mantidas nas linhas reconhecidas novamente. As confirmações dessa região precisarão de revisão. Reprocessar?")) return;
    void run("Reprocessando a região…", async controller => {
      const nextMappings = new Map(mappings).set(regionId, mapping);
      const next = await interpretBatch(source, [...nextMappings.values()], controller);
      const ids = new Set(next.candidates.map(row => row.id));
      const lost = [...edits.keys()].filter(id => !ids.has(id)).length;
      if (lost && !window.confirm(lost + " revisão(ões) perderam a linha de origem neste mapeamento. Aplicar as mudanças?")) return;
      setEdits(new Map([...edits].filter(([id]) => ids.has(id)).map(([id, edit]) => [
        id, affected.has(id) || (edit.pairedCandidateId && !ids.has(edit.pairedCandidateId)) ?
          { ...edit, reviewed: undefined, allowSimilar: undefined, acceptInvoicePeriod: undefined,
            pairedCandidateId: edit.pairedCandidateId && ids.has(edit.pairedCandidateId) ? edit.pairedCandidateId : undefined } : edit,
      ])));
      setManual(current => new Map([...current].filter(([id]) => ids.has(id))));
      setBulkUndo(undefined);
      setSelection(new Set([...selection].filter(id => ids.has(id))));
      setMappings(nextMappings);
      const nextDefaults = new Map(modelDefaults);
      if (defaults) nextDefaults.set(regionId, defaults);
      else nextDefaults.delete(regionId);
      setModelDefaults(nextDefaults);
      setInterpretation(next);
      setEditingRegion(undefined);
      setAnalysis(undefined);
      resetPreview();
      setNotice(lost ? "Mapeamento atualizado. " + lost + " revisão(ões) estavam ligadas a linhas que deixaram de ser reconhecidas." :
        hasCorrections ? "Mapeamento atualizado. Confira novamente as linhas da região." : "Mapeamento atualizado.");
    });
  }
  function select(ids: string[], checked: boolean) {
    const next = new Set(selection);
    for (const id of ids) {
      if (checked && !isBlockedDuplicate(reports.get(id)?.duplicate.status)) next.add(id);
      if (!checked) next.delete(id);
    }
    setSelection(next);
    resetPreview();
  }
  function saveEdit(edit: ImportSelection) {
    if (isBlockedDuplicate(reports.get(edit.candidateId)?.duplicate.status)) return;
    const candidate = byId.get(edit.candidateId);
    if (!candidate) return;
    const previous = currentFields(candidate, edits.get(candidate.id));
    const corrected = currentFields(candidate, edit);
    const keys = Object.keys(corrected) as (keyof ConfirmedFields)[];
    setManual(current => new Map(current).set(candidate.id, new Set([
      ...current.get(candidate.id) ?? [], ...keys.filter(key => !Object.is(previous[key], corrected[key])),
    ])));
    setEdits(new Map(edits).set(edit.candidateId, edit));
    setAnalysis(current => current && { ...current, rows: current.rows.filter(row => row.candidateId !== edit.candidateId) });
    setSelection(new Set(selection).add(edit.candidateId));
    setFocusId(edit.candidateId);
    setEditing(undefined);
    resetPreview();
  }
  function openBulk(ids?: readonly string[], label = "") {
    if (!ledger || busy || uncertain) return;
    bulkTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setBulk(ids ? { scope: { id: "target", label, candidates: ids.flatMap(id => byId.get(id) ?? []) } } : {});
    setBulkPreview(undefined);
  }
  function closeBulk() {
    task.current?.abort();
    setBulk(undefined);
    setBulkPreview(undefined);
    requestAnimationFrame(() => bulkTrigger.current?.focus());
  }
  function reviewBulk(candidates: Candidate[], rules: BulkRules) {
    if (!ledger || !interpretation) return;
    setBulkPreview(undefined);
    void run("Conferindo a edição coletiva…", async controller => {
      const at = new Date().toISOString();
      const draft = prepareBulkDraft(candidates, rules, edits, manual, validationCatalog(ledger), reports, at.slice(0, 10));
      const alreadyReviewed = [...selection].flatMap(id => {
        const edit = edits.get(id);
        return edit?.reviewed ? [edit] : [];
      });
      const checked = draft.reviews.size ? await prepareImport({
        interpretation, selection: [...alreadyReviewed, ...draft.reviews.values()], at, signal: controller.signal,
      }) : undefined;
      controller.signal.throwIfAborted();
      setBulkPreview({ result: finishBulkDraft(draft, checked, edits), state, edits });
    });
  }
  function applyBulk() {
    if (!bulkPreview || busy || !bulkPreview.result.changes.length) return;
    if (bulkPreview.state !== state || bulkPreview.edits !== edits) {
      setBulkPreview(undefined);
      setError("Os dados mudaram. Confira novamente a edição coletiva.");
      return;
    }
    const next = new Map(edits);
    for (const change of bulkPreview.result.changes) next.set(change.id, change.after);
    setEdits(next);
    setBulkUndo(bulkPreview.result.changes);
    setAnalysis(undefined);
    resetPreview();
    setNotice("Edição coletiva aplicada ao rascunho. Prepare novamente o impacto financeiro.");
    closeBulk();
  }
  function undoBulk() {
    if (!bulkUndo) return;
    const next = new Map(edits);
    let restored = 0;
    for (const change of bulkUndo) {
      if (next.get(change.id) !== change.after) continue;
      if (change.before) next.set(change.id, change.before);
      else next.delete(change.id);
      restored++;
    }
    setEdits(next);
    setBulkUndo(undefined);
    setAnalysis(undefined);
    resetPreview();
    setNotice(restored + " linha(s) restaurada(s). Revisões individuais posteriores foram preservadas.");
  }
  function prepare(ids: string[], eligible = false) {
    if (!interpretation || !ids.length) return;
    resetPreview();
    void run("Validando a seleção e calculando o impacto…", async controller => {
      const prepared = await prepareImport({
        interpretation, selection: ids.map(id => edits.get(id) ?? { candidateId: id }),
        at: new Date().toISOString(), signal: controller.signal,
      });
      controller.signal.throwIfAborted();
      setAnalysis(prepared);
      if (eligible) {
        const next = new Set(selection);
        for (const row of prepared.rows) {
          if (row.status === "ready") next.add(row.candidateId);
          if (isBlockedDuplicate(row.duplicate.status)) next.delete(row.candidateId);
        }
        setSelection(next);
        setNotice("Registros aptos do filtro selecionados. Prepare o impacto para conferir o lote final.");
      } else {
        setPreview(prepared);
        setPhase("confirm");
      }
    });
  }
  async function confirm() {
    if (!preview?.canConfirm || preview.persistence?.available !== true || !approved || task.current || writing.current || uncertain) return;
    const controller = new AbortController();
    task.current = controller;
    writing.current = true;
    setConfirming(true);
    setError("");
    try {
      const receipt = await confirmImport(preview, true, controller.signal);
      let current = false;
      try { current = await onImported(receipt); } catch { /* The receipt confirms the write. */ }
      setResult({ receipt, current });
      setPhase("result");
    } catch (cause) {
      const unknown = typeof cause === "object" && cause !== null && "code" in cause && cause.code === "outcome-unknown";
      setUncertain(unknown);
      setError(cause instanceof Error ? cause.message : "Confira a revisão antes de confirmar o lote.");
      setApproved(false);
      setPreview(undefined);
      setPhase("review");
    } finally {
      writing.current = false;
      if (task.current === controller) task.current = undefined;
      setConfirming(false);
    }
  }
  function replaceFiles() {
    if ((edits.size || selection.size) && !window.confirm("Trocar os arquivos descarta a seleção e as revisões deste lote. Continuar?")) return;
    setSource([]);
    setInterpretation(undefined);
    setEdits(new Map());
    setManual(new Map());
    setBulkUndo(undefined);
    setSelection(new Set());
    setMappings(new Map());
    setModelDefaults(new Map());
    setAnalysis(undefined);
    setFocusId(undefined);
    resetPreview();
    setPhase("files");
  }
  const ready = preview?.rows.filter(row => row.status === "ready") ?? [];
  const importedPeriods = [...new Set(ready.flatMap(row => {
    const candidate = byId.get(row.candidateId);
    const period = candidate && currentFields(candidate, edits.get(candidate.id)).period;
    return period ? [period] : [];
  }))].sort();
  const notes = notice && <p role="status" className="muted">{notice}</p>;
  const failure = error && <p role="alert" className="warning-banner">{error}</p>;
  return <Modal title={phase === "guide" ? "Antes de importar" : "Importador Inteligente"} onClose={close} hideCancel className="importer-dialog">
    <div className="finance-stack importer-flow">
      {phase === "guide" && <section className="finance-stack" aria-label="Orientações de importação">
        <p>Informações bem organizadas ajudam o Finly a reconhecer suas movimentações.</p>
        <ul>
          <li>Use datas completas, com dia, mês e ano, quando disponíveis.</li>
          <li>Inclua a descrição e o valor de cada movimentação.</li>
          <li>Identifique as colunas, contas e cartões.</li>
          <li>Separe receitas, despesas, parcelas, totais e subtotais.</li>
        </ul>
        <p>Seu arquivo pode seguir qualquer modelo. O Finly tenta reconhecer a estrutura e pede revisão quando necessário.</p>
        <p><strong>Formatos compatíveis</strong> · XLSX, XLS, CSV e OFX</p>
        <label className="importer-check"><input type="checkbox" checked={skipGuide} onChange={event => setSkipGuide(event.currentTarget.checked)} /> Não mostrar novamente</label>
        <div className="finance-actions"><Button onClick={guideNext}>Continuar para importação</Button><Button variant="outline" onClick={close}>Cancelar</Button></div>
      </section>}
      {phase === "files" && <>
        <h3 ref={heading} tabIndex={-1}>Selecionar arquivos</h3>
        <div className="backup-drop" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); addFiles(event.dataTransfer.files); }}>
          <label>Escolher ou soltar arquivos aqui<Input type="file" multiple accept={formats.join(",")} disabled={!!busy}
            onChange={event => { if (event.currentTarget.files) addFiles(event.currentTarget.files); event.currentTarget.value = ""; }} /></label>
          <p className="muted">XLSX, XLS, CSV e OFX · até {limits.files} arquivos, {formatBytes(limits.fileBytes)} por arquivo e {formatBytes(limits.batchBytes)} por lote.</p>
        </div>
        <p>O processamento acontece neste navegador.</p>
        {files.length > 0 && <ul className="importer-files">{files.map((file, index) => <li key={index}>
          <div><strong>{hidden ? "Arquivo " + (index + 1) : file.name}</strong>
            <small>{file.name.split(".").at(-1)?.toUpperCase()} · {formatBytes(file.size)}</small></div>
          <Button variant="outline" disabled={!!busy} size="sm" onClick={() => setFiles(files.filter((_, i) => i !== index))}
            aria-label={"Remover arquivo " + (index + 1)}>Remover</Button>
        </li>)}</ul>}
        {notes}{failure}
        <div className="finance-actions"><Button disabled={!files.length || !!busy} onClick={read}>Ler arquivos</Button>
          <Button variant="outline" onClick={close}>Cancelar</Button></div>
      </>}
      {phase === "review" && interpretation && <>
        <h3 ref={heading} tabIndex={-1}>{bulk ? "Edição coletiva do rascunho" :
          editCandidate ? "Edição da linha" : activeRegion ? "Revisão da tabela" : "Revisão dos candidatos"}</h3>
        {notes}{failure}
        {uncertain && <Button variant="outline" onClick={() => window.location.reload()}>Reabrir para conferir o recibo</Button>}
        {editCandidate ? <CandidateEditor key={editCandidate.id} candidate={editCandidate} selection={edits.get(editCandidate.id)}
          report={reports.get(editCandidate.id)} state={state} candidates={interpretation.candidates} edits={edits} onSave={saveEdit}
          onCatalogCommit={authorityEnabled && ledger && !uncertain ? saveCatalog : undefined}
          modelDefaults={editCandidate.regionId ? modelDefaults.get(editCandidate.regionId) : undefined}
          onCancel={() => { setFocusId(editCandidate.id); setEditing(undefined); }} /> : activeRegion ?
          <fieldset className="importer-fieldset" disabled={!!busy}><MappingEditor key={activeRegion.id} region={activeRegion} current={mappings.get(activeRegion.id)}
            sheet={activeSheet} institutions={institutions} onApply={applyMapping} onCancel={() => setEditingRegion(undefined)} /></fieldset> : <>
          {bulk && ledger && <BulkEditor scope={bulk.scope} scopes={scopes} ledger={ledger} busy={!!busy}
            preview={bulkPreview?.result} onPreview={reviewBulk} onChange={() => setBulkPreview(undefined)}
            onApply={applyBulk} onCancel={closeBulk} />}
          <div hidden={!!bulk}><div className="finance-stack">
          <div className="finance-actions">
            <Button disabled={!selection.size || !!busy || uncertain} onClick={() => prepare([...selection])}>Preparar impacto financeiro</Button>
            {ledger && <>
              <Button variant="outline" disabled={!selection.size || !!busy || uncertain}
                onClick={() => openBulk([...selection], "Candidatos selecionados")}>Editar selecionados</Button>
              <Button variant="outline" disabled={!!busy || uncertain} onClick={() => openBulk()}>Configurar por origem</Button>
              {bulkUndo && <Button variant="outline" disabled={!!busy || uncertain} onClick={undoBulk}>Desfazer última edição coletiva</Button>}
            </>}
            <Button variant="outline" disabled={!!busy} onClick={replaceFiles}>Trocar arquivos</Button>
            <Button variant="ghost" onClick={close}>Fechar</Button>
          </div>
          <InterpretationPanel result={interpretation} tabs={tabs} pending={ledger ? liveIssues.size : undefined} />
          {!authorityEnabled && <p className="muted">A gravação está indisponível neste ambiente. A leitura e a revisão estão disponíveis.</p>}
          {!!interpretation.regions.length && <details className="importer-panel"><summary>Mapeamento de tabelas</summary>
            <ul className="importer-files">{interpretation.regions.map(region => <li key={region.id}>
              <span>{fileName(region.file, hidden)} · {hidden ? "Aba " + region.sheet.index : region.sheet.name} · Linhas {region.start.row}–{region.end.row} · Colunas {region.start.column}–{region.end.column}</span>
              <Button variant="outline" size="sm" disabled={!!busy} onClick={() => setEditingRegion(region.id)}>Revisar mapeamento</Button></li>)}</ul>
          </details>}
          <IssuesPanel result={interpretation} preview={analysis} liveIssues={liveIssues} busy={!!busy} onLocate={setEditing}
            onBulk={ledger && !uncertain ? (ids, issue) => openBulk(ids, issue) : undefined} />
          <ReviewRows interpretation={interpretation} ledger={ledger} edits={edits} selection={selection} reports={reports} busy={!!busy}
            onBulk={ledger && !uncertain ? ids => openBulk(ids, "Resultados do filtro") : undefined}
            focusId={focusId} onSelect={select} onEligible={ids => prepare(ids, true)} onEdit={setEditing} />
          {!ledger && <p className="muted">Prepare o novo cadastro de lançamentos para validar contas e impacto financeiro.</p>}
          </div></div>
        </>}
      </>}
      {phase === "confirm" && preview && interpretation && <>
        <h3 ref={heading} tabIndex={-1}>Conferir impacto financeiro</h3>
        <p>{selection.size} selecionado(s) · {ready.length} apto(s) · {selection.size - ready.length} impedimento(s)</p>
        {!preview.canConfirm && <p className="warning-banner" role="alert">Confira os impedimentos antes de confirmar a seleção.</p>}
        {preview.persistence?.available === false && <p className="warning-banner">{preview.persistence.reason}</p>}
        <IssuesPanel result={interpretation} preview={preview} busy={confirming} onLocate={id => { setPhase("review"); setEditing(id); }} />
        <ImpactPanel preview={preview} ledger={ledger} />
        {preview.canConfirm && preview.persistence?.available === true && <label className="importer-check">
          <input type="checkbox" checked={approved} disabled={confirming} onChange={event => setApproved(event.currentTarget.checked)} />
          Autorizo a gravação deste lote na minha base financeira
        </label>}
        <div className="finance-actions">
          <Button disabled={!preview.canConfirm || preview.persistence?.available !== true || !approved || confirming} onClick={() => void confirm()}>Confirmar importação</Button>
          <Button variant="outline" disabled={confirming} onClick={() => { setPhase("review"); setApproved(false); }}>Voltar à revisão</Button>
        </div>
      </>}
      {phase === "result" && result && preview && interpretation && <>
        <h3 ref={heading} tabIndex={-1}>Importação confirmada</h3>
        <p><strong>{ready.length} linha(s) importada(s)</strong> · {interpretation.counts.candidates - ready.length + interpretation.counts.ignored} ignorada(s)</p>
        <p>Períodos das linhas confirmadas: {importedPeriods.join(", ") || "—"}</p>
        <p className="muted importer-token">Sessão {preview.sessionId} · Gravação {result.receipt.sequence}</p>
        <ImpactPanel preview={preview} ledger={ledger} />
        {!result.current && <p className="warning-banner" role="status">A gravação foi confirmada. Reabra o Finly para atualizar os lançamentos.</p>}
        <div className="finance-actions">
          <Button onClick={result.current ? onEntries : () => window.location.reload()}>{result.current ? "Voltar aos Lançamentos" : "Reabrir o Finly"}</Button>
          <Button variant="outline" onClick={close}>Fechar</Button>
        </div>
      </>}
      {(busy || confirming) && <div className="importer-progress">
        <p role="status">{confirming ? "Aguardando a confirmação transacional…" : busy}</p>
        {!confirming && <Button variant="outline" onClick={() => { task.current?.abort(); setNotice("Processamento cancelado."); }}>Cancelar processamento</Button>}
      </div>}
    </div>
  </Modal>;
}
