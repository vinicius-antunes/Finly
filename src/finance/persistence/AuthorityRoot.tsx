import { AppSkeleton } from "@/components/ui/app-skeleton";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { experimental, profileStorage, scopedName } from "../../experimental/profile";
import { empty, type State, V2_KEY } from "../model";
import { download } from "../storage";
import { createOperationId, PersistenceError, type BackupFormat } from "./index";
import {
  adoptMigration, authorizeMigration, generateMigrationBackup, prepareMigration, recoverMigration,
  verifyMigrationBackup, type MigrationConfirmation, type MigrationPreview, type VerifiedBackup,
} from "./migration/index";
import { assertCompleteSnapshot, confirmedSnapshot, financialAuthority, recoverPendingWrite } from "./runtime";

const pendingAdoption = scopedName("pending-indexeddb-adoption");

function buildCommit() {
  const encoded = document.querySelector<HTMLMetaElement>('meta[name="finly-build"]')?.content;
  const build: unknown = encoded ? JSON.parse(decodeURIComponent(encoded)).commit : null;
  if (typeof build !== "string" || !/^[0-9a-f]{7,40}$/.test(build)) throw Error("O build ativo não pôde ser identificado.");
  return build;
}

export function AuthorityRoot({ App }: { App: ComponentType<{ initial: State; initialNotice?: string }> }) {
  const [state, setState] = useState<State>();
  const [draft, setDraft] = useState<MigrationPreview>();
  const [backup, setBackup] = useState<VerifiedBackup>();
  const [saved, setSaved] = useState(false);
  const [alone, setAlone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [file, setFile] = useState<File>();
  const password = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const confirmation = useRef<MigrationConfirmation | undefined>(undefined);

  async function finishStartup() {
    const store = await financialAuthority();
    let snapshot = await store.read();
    const pending = sessionStorage.getItem(pendingAdoption);
    if (pending && !snapshot?.adoption) {
      const result = await recoverMigration(pending);
      if (result.status !== "not-committed")
        throw Error("A migração precisa de conferência. Preserve o backup antes de prosseguir.");
      sessionStorage.removeItem(pendingAdoption);
      confirmation.current = undefined;
    }
    setDraft(undefined);
    setBackup(undefined);
    setFile(undefined);
    setSaved(false);
    setAlone(false);
    if (!snapshot) {
      const source = profileStorage.getItem(V2_KEY);
      if (source !== null) {
        setDraft(await prepareMigration(buildCommit()));
        return;
      }
      if (profileStorage.getItem("seed-initialized-v1") !== null)
        throw Error("A base experimental anterior não está disponível. Confira um backup antes de continuar.");
      let initial = empty();
      if (__FINLY_SEED__) {
        const { buildSeed } = await import("../../experimental/seed");
        const { today } = await import("../entry-system/ui/money");
        initial = buildSeed(today());
      }
      if (profileStorage.getItem(V2_KEY) !== null) {
        setDraft(await prepareMigration(buildCommit()));
        return;
      }
      try { await store.initialize(initial, createOperationId(null), "new-installation"); }
      catch (cause) { if (!(cause instanceof PersistenceError && cause.code === "conflict")) throw cause; }
      snapshot = await confirmedSnapshot();
    } else {
      const operation = await recoverPendingWrite();
      if (operation?.status === "confirmed") setNotice("A última operação foi confirmada no IndexedDB.");
      else if (operation) setNotice("A última tentativa não foi confirmada. Confira o estado antes de refazer.");
      snapshot = await confirmedSnapshot();
    }
    if (!snapshot) throw new PersistenceError("invalid-metadata");
    const adoption = snapshot.adoption;
    if (adoption && (pending || snapshot.sequence === 1)) {
      const result = await recoverMigration(pending ?? adoption.initial.operationId);
      if (result.status !== "adopted")
        throw Error("A adoção precisa de conferência. Preserve o backup e os dados das duas bases.");
      if (pending) sessionStorage.removeItem(pendingAdoption);
      setNotice("Adoção confirmada no IndexedDB.");
    }
    if (__FINLY_SEED__ && snapshot.origin === "new-installation") {
      if (profileStorage.getItem("seed-initialized-v1") === null)
        profileStorage.setItem("seed-initialized-v1", "1");
      const { initializeSeedNotifications } = await import("../../experimental/seed");
      initializeSeedNotifications();
    }
    await assertCompleteSnapshot(snapshot);
    setState(snapshot.state);
  }

  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Confira o armazenamento antes de continuar."); }
    finally { running.current = false; setBusy(false); }
  }

  async function adopt() {
    if (!draft || !backup || !saved || !alone) return;
    const operation = confirmation.current ??= authorizeMigration(draft, backup, {
      confirmed: true, backupSaved: true, otherTabsClosed: true, transition: "dedicated-session", build: buildCommit(),
    });
    sessionStorage.setItem(pendingAdoption, operation.operationId);
    const result = await adoptMigration(operation);
    if (result.status !== "adopted") {
      if ("issue" in result) throw Error(result.issue.message);
      throw Error("Confira a operação gravada antes de outra tentativa.");
    }
    setNotice("Adoção confirmada no IndexedDB.");
    await finishStartup();
    confirmation.current = undefined;
  }

  async function verify() {
    if (!draft || !file) return;
    const extension = file.name.split(".").at(-1)?.toLowerCase();
    if (extension !== "json" && extension !== "zip" && extension !== "finly") throw Error("Selecione um arquivo JSON, ZIP ou .finly.");
    const secret = password.current?.value;
    if (password.current) password.current.value = "";
    if (confirmation.current) {
      const previous = await recoverMigration(confirmation.current.operationId);
      if (previous.status === "adopted") { await finishStartup(); return; }
      if (previous.status !== "not-committed") throw Error("Confira a migração anterior antes de usar outro backup.");
      confirmation.current = undefined;
      sessionStorage.removeItem(pendingAdoption);
    }
    setBackup(await verifyMigrationBackup(draft, { format: extension, file, password: secret }));
  }

  useEffect(() => { void run(finishStartup); }, []);
  if (state) return <App initial={state} initialNotice={notice} />;
  if (busy && !draft && !error) return <AppSkeleton label="Conferindo o armazenamento…" />;
  return (
    <main className="finance-recovery">
      <h1>{experimental ? "Migração do laboratório para IndexedDB" : "Migração para IndexedDB"}</h1>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Conferindo o armazenamento…</p>}
      {draft && <section className="category-panel finance-stack">
        {draft.summary && <p>{draft.summary.records} lançamentos · {draft.summary.cards} cartões · {draft.summary.receipts} comprovantes</p>}
        {draft.blockers.map(problem => <p key={problem.code} role="alert">{problem.message}</p>)}
        {draft.eligible && <>
          <p>Feche as outras abas do Finly. Versões antigas ainda podem gravar na origem.</p>
          <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
            const format: BackupFormat = draft.backup === "complete-required" ? "zip" : "json";
            download(await generateMigrationBackup(draft, format), "Finly-migracao." + format);
          })}>Gerar backup da origem</Button>
          <label>Backup guardado<Input type="file" accept=".json,.zip,.finly" disabled={busy} onChange={event => {
            setFile(event.target.files?.[0]); setBackup(undefined); setSaved(false);
          }} /></label>
          {/\.finly$/i.test(file?.name ?? "") && <label>Senha do backup<Input type="password" ref={password} /></label>}
          <Button variant="outline" disabled={!file || busy} onClick={() => void run(verify)}>Verificar backup</Button>
          {backup && <p role="status">Backup equivalente à origem</p>}
          <label><input type="checkbox" checked={saved} disabled={!backup || busy} onChange={event => setSaved(event.target.checked)} /> Guardei a cópia verificada</label>
          <label><input type="checkbox" checked={alone} disabled={busy} onChange={event => setAlone(event.target.checked)} /> Encerrei as outras abas</label>
          <Button disabled={!saved || !alone || !backup || busy} onClick={() => void run(adopt)}>Confirmar migração</Button>
        </>}
      </section>}
      <Button variant="outline" disabled={busy} onClick={() => void run(finishStartup)}>Conferir armazenamento novamente</Button>
      <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
        const source = profileStorage.getItem(V2_KEY);
        if (source === null) throw Error("Nenhuma origem v2 está disponível neste perfil.");
        download(source, "Finly-origem-recuperacao.json");
      })}>Exportar origem para recuperação</Button>
    </main>
  );
}
