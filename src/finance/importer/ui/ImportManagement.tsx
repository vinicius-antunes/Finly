import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authorityEnabled } from "../../../experimental/profile";
import type { State } from "../../model";
import type { CommitReceipt } from "../../persistence/contracts";
import { usePrivacy } from "../../privacy";
import { batchTargets, confirmReversal, prepareReversal, type ReversalPreview } from "../integration/reversal";
import type { ImportBatch, ImportTarget } from "../integration/history";
import { ImpactPanel } from "./Panels";
import { PreferencesPanel } from "./PreferencesPanel";
import "./import-wizard.css";

const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" });
const kinds: Record<ImportTarget["kind"], string> = {
  operation: "Lançamento", settlement: "Liquidação", transfer: "Transferência", purchase: "Compra parcelada",
  invoice: "Fatura", invoicePayment: "Pagamento de fatura", claim: "Vínculo de reembolso", agreement: "Reembolso a receber",
  investmentMovement: "Aplicação ou resgate",
};
const periods = (batch: ImportBatch) => batch.proof?.periods ??
  [...new Set(batch.rows.flatMap(row => row.dates ? [row.dates.period] : []))].sort();
const pageSize = 15;

export default function ImportManagement({ state, onReceipt, onClose, view, Modal }: {
  state: State; onReceipt: (receipt: CommitReceipt) => Promise<boolean>; onClose: () => void; view: "history" | "preferences";
  Modal: ComponentType<{ title: string; children: ReactNode; onClose: () => void; hideCancel?: boolean; className?: string }>;
}) {
  const { hidden } = usePrivacy();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [period, setPeriod] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<ImportBatch>();
  const [targetPage, setTargetPage] = useState(0);
  const [preview, setPreview] = useState<ReversalPreview>();
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(false);
  const action = useRef<AbortController | undefined>(undefined);
  const writing = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => { if (!writing.current) action.current?.abort(); }, []);
  useEffect(() => { heading.current?.focus(); }, [selected, preview]);
  const batches = state.importHistory?.batches ?? [];
  const months = [...new Set(batches.flatMap(periods))].sort();
  const results = [...batches].reverse().filter(batch => (!status || status === (batch.reversedAt ? "reversed" : "active")) &&
    (!period || periods(batch).includes(period)) && (!query.trim() || [batch.id, batch.at, date.format(new Date(batch.at))]
      .some(term => term.toLowerCase().includes(query.trim().toLowerCase()))));
  const current = selected && batches.find(batch => batch.id === selected.id);
  const details = current ?? selected;
  const references = details ? batchTargets(details) : [];

  async function run(confirm: boolean) {
    if (action.current || !details || reload || (confirm && (!preview || !approved))) return;
    setBusy(true); setError(""); setNotice("");
    const controller = new AbortController();
    action.current = controller;
    writing.current = confirm;
    try {
      if (!confirm) {
        setPreview(await prepareReversal(details.id, controller.signal));
        setApproved(false);
      } else {
        const receipt = await confirmReversal(preview!, approved, controller.signal);
        let updated = false;
        try { updated = await onReceipt(receipt); } catch { /* The receipt confirms the write. */ }
        setPreview(undefined);
        setSelected(undefined);
        setNotice("Importação desfeita. Gravação " + receipt.sequence + ".");
        if (!updated) setReload(true);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (typeof cause === "object" && cause !== null && "code" in cause && cause.code === "outcome-unknown") setReload(true);
        setError(cause instanceof Error ? cause.message : "Não foi possível desfazer a importação.");
        if (confirm) { setApproved(false); setPreview(undefined); }
      }
    } finally { action.current = undefined; writing.current = false; if (!controller.signal.aborted) setBusy(false); }
  }

  if (view === "preferences") return <Modal title="Modelos e aprendizado" onClose={onClose} className="importer-dialog" hideCancel>
    <PreferencesPanel ledger={state.entryLedger} onClose={onClose} />
  </Modal>;
  const numberOfPages = Math.max(1, Math.ceil(results.length / pageSize));
  const activePage = Math.min(page, numberOfPages - 1);
  return <Modal title="Histórico de importações" onClose={() => { if (!writing.current) onClose(); }} className="importer-dialog" hideCancel>
    <div className="finance-stack importer-flow">
    {notice && <p role="status">{notice}</p>}{error && <p role="alert" className="warning-banner">{error}</p>}
    {busy && <p role="status">{writing.current ? "Aguardando o recibo da reversão…" : "Conferindo registros e vínculos…"}</p>}
    {reload && <Button variant="outline" onClick={() => window.location.reload()}>Reabrir para conferir a gravação</Button>}
    {preview && details ? <>
      <h3 ref={heading} tabIndex={-1}>Impacto de desfazer a importação</h3>
      <p>{preview.count} registro(s) criados nesta importação serão removidos. Os vínculos anteriores serão preservados.</p>
      <ImpactPanel preview={preview} ledger={state.entryLedger} />
      <label className="importer-check"><input type="checkbox" checked={approved} disabled={busy}
        onChange={event => setApproved(event.currentTarget.checked)} /> Autorizo desfazer esta importação</label>
      <div className="finance-actions">
        <Button disabled={!approved || busy || reload} onClick={() => void run(true)}>Confirmar reversão</Button>
        <Button variant="outline" disabled={busy} onClick={() => { setPreview(undefined); setApproved(false); }}>Voltar aos detalhes</Button>
      </div>
    </> : details ? <>
      <h3 ref={heading} tabIndex={-1}>Detalhes da importação</h3>
      <p>{details.id} · {date.format(new Date(details.at))}</p>
      <p>{periods(details).join(", ") || "Períodos não registrados"}{details.reversedAt && " · Desfeita em " + date.format(new Date(details.reversedAt))}</p>
      {!details.proof && <p className="muted">Lote anterior à validação para reversão. A lista contém os vínculos e períodos documentados na época.</p>}
      <p>{references.filter(row => !row.existing).length} registro(s) criado(s) · {references.filter(row => row.existing).length} vínculo(s) anterior(es) · {details.proof?.ignored ?? details.rows.filter(row => !row.targets).length} ignorado(s){!details.proof && " documentado(s)"}</p>
      <ul>{references.slice(targetPage * pageSize, (targetPage + 1) * pageSize).map((item, index) => <li key={item.kind + ":" + item.id}>
        {kinds[item.kind]} · {item.existing ? "Vinculado" : "Importado"} {hidden ? targetPage * pageSize + index + 1 : "· " + item.id}
      </li>)}</ul>
      {references.length > pageSize && <div className="finance-actions">
        <Button variant="outline" disabled={targetPage === 0} onClick={() => setTargetPage(targetPage - 1)}>Registros anteriores</Button>
        <Button variant="outline" disabled={(targetPage + 1) * pageSize >= references.length} onClick={() => setTargetPage(targetPage + 1)}>Próximos registros</Button>
      </div>}
      <div className="finance-actions">
        {details.proof && !details.reversedAt && authorityEnabled &&
          <Button disabled={busy || reload} onClick={() => void run(false)}>Preparar reversão</Button>}
        <Button variant="outline" disabled={busy} onClick={() => { setSelected(undefined); setError(""); }}>Voltar ao histórico</Button>
      </div>
      {!authorityEnabled && <p className="muted">A reversão exige a base no IndexedDB.</p>}
    </> : <>
      <div className="importer-inline">
        <label>Buscar sessão ou data<Input type="search" value={query} onChange={event => { setQuery(event.currentTarget.value); setPage(0); }} /></label>
        <label>Situação<select value={status} onChange={event => { setStatus(event.currentTarget.value); setPage(0); }}>
          <option value="">Todas</option><option value="active">Importadas</option><option value="reversed">Desfeitas</option>
        </select></label>
        <label>Mês de referência<select value={period} onChange={event => { setPeriod(event.currentTarget.value); setPage(0); }}>
          <option value="">Todos</option>{months.map(month => <option key={month}>{month}</option>)}
        </select></label>
      </div>
      {results.length ? <div className="importer-table-scroll" role="region" aria-label="Importações registradas" tabIndex={0}>
        <table className="importer-table"><thead><tr>{["Data e sessão", "Arquivos", "Movimentações", "Ignoradas", "Situação", "Ação"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{results.slice(activePage * pageSize, (activePage + 1) * pageSize).map(batch => <tr key={batch.id}>
          <th scope="row">{date.format(new Date(batch.at))}<small className="importer-token">{batch.id}</small></th>
          <td>{batch.proof?.files ?? batch.files.length + " com importações"}</td>
          <td>{batch.rows.filter(row => row.targets).length}</td>
          <td>{batch.proof?.ignored ?? batch.rows.filter(row => !row.targets).length + " registradas"}</td>
          <td>{batch.reversedAt ? "Desfeita" : "Importada"}</td>
          <td><Button size="sm" variant="outline" aria-label={"Detalhes da sessão " + batch.id}
            onClick={() => { setSelected(batch); setTargetPage(0); setNotice(""); setError(""); }}>Detalhes</Button></td>
        </tr>)}</tbody></table>
      </div> : <p>{batches.length ? "Nenhuma importação corresponde aos filtros." : "Nenhuma importação registrada."}</p>}
      {numberOfPages > 1 && <div className="finance-actions">
        <Button variant="outline" disabled={!activePage} onClick={() => setPage(activePage - 1)}>Anterior</Button>
        <span>Página {activePage + 1} de {numberOfPages}</span>
        <Button variant="outline" disabled={activePage + 1 >= numberOfPages} onClick={() => setPage(activePage + 1)}>Próxima</Button>
      </div>}
      <Button variant="outline" onClick={onClose}>Fechar</Button>
    </>}
    </div>
  </Modal>;
}
