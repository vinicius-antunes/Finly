import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { notify } from "@/components/ui/sonner";
import { BACKUP_LIMIT } from "../../backup";
import { makeRecoveryPoint, protectAuthorityReplacement } from "../../backup-advanced/local";
import { entryViews } from "../../entry-system/ui/views";
import type { State } from "../../model";
import type { FinancialCommit } from "../../persistence/runtime";
import { downloadBackup } from "../../settings/download-backup";
import { Field } from "../../workspace/ui";
import type { Device, SafetyCopy } from "../connection";
import type { Choice } from "../merge";
import type { Offer, Received } from "../session";
import { Conflicts } from "./Conflicts";
import { act, session, statusText, synchronize, useSyncStatus } from "./controller";
import { isPhone } from "./device";
import { OfferPanel } from "./Offer";
import { Scanner } from "./Scanner";

const code = { autoComplete: "off", autoCapitalize: "characters", spellCheck: false } as const;

const moment = (at: string) => new Date(at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Settings > Sync: turn on, connect another device, recovery code and leave. Off until the person turns it on. */
export default function SyncPanel({ state, commit, setError, onRestoreCopy }: {
  state: State;
  commit: FinancialCommit;
  setError: (message: string) => void;
  onRestoreCopy: (file: File) => void;
}) {
  const latest = useRef(state);
  latest.current = state;
  const status = useSyncStatus();
  const { connection, phase } = status;
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [phone] = useState(isPhone);
  const [scanning, setScanning] = useState(false);
  const [received, setReceived] = useState<Received>();
  const [offer, setOffer] = useState<Offer>();
  const [recovery, setRecovery] = useState<{ code: string; first: boolean; connect?: boolean }>();
  const [copies, setCopies] = useState<SafetyCopy[]>([]);

  async function run(label: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setProblem("");
    try {
      await act(work);
    } catch (cause) {
      setProblem(cause instanceof Error ? cause.message : "Não foi possível concluir.");
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    let active = true;
    session.copies().then(rows => { if (active) setCopies(rows); }).catch(() => undefined);
    return () => { active = false; };
  }, [connection]);
  const showRecovery = async (first: boolean, connect = false) => setRecovery({ code: await session.recoveryCode(), first, connect });
  /** Runs without the action lock, because it takes the lock itself. */
  async function update(choices?: Record<string, Choice>) {
    if (busy) return false;
    setBusy("Sincronizando…");
    setProblem("");
    try {
      return await synchronize({ choices, wait: true });
    } finally {
      setBusy("");
    }
  }

  async function apply(result: Received) {
    // Same protection as restoring a backup: the previous base stays as a recovery point and as a safety copy.
    if (makeRecoveryPoint(state, "restauração")) await session.keepCopy(state);
    if (!await commit(result.state, { kind: "restore", receipts: result.receipts, recovery: protectAuthorityReplacement(state, "restauração") }))
      throw Error("Os dados deste aparelho não mudaram. Tente conectar de novo.");
    await session.accept(result);
    setReceived(undefined);
    notify("Aparelho conectado. Os dados foram recebidos.");
  }
  async function receive(work: () => Promise<Received>) {
    const result = await work();
    if (makeRecoveryPoint(state, "restauração")) setReceived(result);
    else await apply(result);
  }
  const join = (text: string) => run("Conectando…", () => receive(() => session.join(text)));
  const submit = (work: (value: string) => void) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    work(String(new FormData(event.currentTarget).get("code") ?? ""));
  };
  const makeOffer = () => run("Preparando o código…", async () => {
    const next = await session.offer();
    setRecovery(undefined);
    setOffer(next);
  });
  const closeOffer = () => {
    setOffer(undefined);
    // Closing cancels the code. If this fails, it still expires in a few minutes.
    void session.cancelOffer().catch(() => undefined);
  };

  const on = !!connection?.version && !connection.gone;
  const remove = async (device: Device) => {
    const others = connection!.devices!.length > 2;
    if (!await confirmDialog({
      title: `Remover ${device.name}?`,
      description: `Ele para de receber e enviar mudanças na hora, mesmo que esteja perdido. O que já está nele continua lá. O código de recuperação muda${
        others ? ", e os outros aparelhos precisam ser conectados de novo" : ""}.`,
      confirmLabel: "Remover aparelho",
      destructive: true,
    })) return;
    // Everything the others sent has to be here before the old copy goes away.
    if (!await update()) return setProblem("Não foi possível remover agora. Sincronize sem pendências e tente de novo.");
    await run("Trocando a chave…", async () => {
      await session.changeKey(latest.current);
      setOffer(undefined);
      await showRecovery(true);
      notify("Aparelho removido.");
    });
  };
  const restoreCopy = async ({ raw }: SafetyCopy) => {
    // The plain JSON has a size limit; the ZIP takes the same content.
    if (new TextEncoder().encode(raw).byteLength <= BACKUP_LIMIT) return onRestoreCopy(new File([raw], "copia-de-seguranca.json", { type: "application/json" }));
    const { exportZip } = await import("../../receipts/zip");
    onRestoreCopy(new File([await exportZip(JSON.parse(raw) as State)], "copia-de-seguranca.zip", { type: "application/zip" }));
  };
  const safetyCopies = !!copies.length && (
    <details>
      <summary>Cópias de segurança deste aparelho</summary>
      <p className="muted">Como os dados estavam aqui antes de receber mudanças de outro aparelho. Só existem neste aparelho.</p>
      <ul className="sync-list" data-sync="copies">
        {copies.map(copy => (
          <li key={copy.key}>
            <span>{moment(copy.at)}</span>
            <Button variant="outline" size="sm" onClick={() => void restoreCopy(copy)}>Restaurar</Button>
          </li>
        ))}
      </ul>
    </details>
  );
  const codeForm = (
    <form className="sync-form" onSubmit={submit(join)}>
      <Field label="Código de conexão"><Input {...code} name="code" required placeholder="XXXX-XXXX-XXXX-XXXX" /></Field>
      <Button type="submit" variant={phone ? "outline" : "default"} disabled={!!busy}>Conectar</Button>
    </form>
  );
  return (
    <section className="category-panel finance-stack sync-panel">
      <h2 data-setting="sync" tabIndex={-1}>Sincronização entre aparelhos</h2>
      <p>
        Use os mesmos dados no PC e no celular, sem conta e sem arquivo de backup. A cópia sai daqui criptografada e só os
        aparelhos conectados conseguem abrir. Com o Finly aberto e internet, as mudanças passam sozinhas.
      </p>
      {busy && <p role="status">{status.progress ? status.progress + "…" : busy}</p>}
      {problem && <p role="alert" className="sync-problem">{problem}</p>}

      {received ? (
        <div className="backup-settings-group">
          <h3>Este aparelho já tem dados</h3>
          <p>
            Para conectar, os dados daqui serão substituídos pelos do outro aparelho: {entryViews(received.state).length} lançamentos
            no lugar de {entryViews(state).length}. Baixe um backup antes se quiser guardar os atuais.
          </p>
          <div className="finance-actions">
            <Button variant="outline" disabled={!!busy} onClick={() => void downloadBackup(state, setError, true)}>Baixar backup</Button>
            <Button disabled={!!busy} onClick={() => run("Substituindo…", () => apply(received))}>Substituir e conectar</Button>
            <Button variant="outline" disabled={!!busy} onClick={() => setReceived(undefined)}>Cancelar</Button>
          </div>
        </div>
      ) : on ? (
        <>
          <p data-sync="status">
            <strong>Ligada neste aparelho.</strong> {statusText(status)}.
          </p>
          {status.message && <p role="alert" className="sync-problem">{status.message}</p>}
          {phase === "waiting" && <p>Há mudanças de outro aparelho. Elas entram quando você fechar o que está aberto ou salvar o que está digitando.</p>}
          {status.conflicts && <Conflicts conflicts={status.conflicts} state={state} disabled={!!busy} onApply={choices => void update(choices)} />}
          {recovery && (
            <div className="backup-settings-group">
              <h3>Código de recuperação</h3>
              <p>
                Guarde fora deste aparelho, como em um papel ou gerenciador de senhas. É a única forma de abrir a cópia se você perder
                todos os aparelhos. Quem tiver este código consegue ler seus dados.
              </p>
              <p className="sync-code" data-sync="recovery-code">{recovery.code}</p>
              <div className="finance-actions">
                <Button disabled={!!busy} onClick={() => {
                  // Who has just turned it on wants the other device next, so the connection code opens by itself.
                  if (recovery.connect) void makeOffer();
                  setRecovery(undefined);
                }}>{recovery.first ? "Já guardei o código" : "Ocultar código"}</Button>
              </div>
            </div>
          )}
          {offer && (
            <OfferPanel offer={offer} waiting={session.waiting} onRenew={makeOffer} onClose={closeOffer}
              onUsed={() => { setOffer(undefined); notify("Código usado. O outro aparelho está recebendo os dados."); }} />
          )}
          {!offer && !recovery?.first && (
            <div className="finance-actions">
              <Button disabled={!!busy} onClick={() => void update()}>Sincronizar agora</Button>
              <Button variant="outline" disabled={!!busy} onClick={makeOffer}>Conectar outro aparelho</Button>
              {!recovery && <Button variant="outline" disabled={!!busy} onClick={() => run("Abrindo…", () => showRecovery(false))}>Ver código de recuperação</Button>}
            </div>
          )}
          {!!connection.devices?.length && (
            <div className="backup-settings-group">
              <h3>Aparelhos conectados</h3>
              <ul className="sync-list" data-sync="devices">
                {connection.devices.map(device => (
                  <li key={device.id}>
                    <span>
                      {device.name}{device.id === connection.device && " (este)"}
                      <small>Última mudança enviada: {moment(device.at)}</small>
                    </span>
                    {device.id !== connection.device && (
                      <Button variant="outline" size="sm" disabled={!!busy} aria-label={"Remover " + device.name} onClick={() => void remove(device)}>Remover</Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {safetyCopies}
          <div className="danger-zone">
            <h3>Desligar</h3>
            <p>Os dados que já estão nos aparelhos continuam neles.</p>
            <div className="finance-actions">
              <Button variant="outline" disabled={!!busy} onClick={async () => {
                if (!await confirmDialog({
                  title: "Desconectar este aparelho?",
                  description: "A cópia criptografada continua no servidor para os outros aparelhos. Sem outro aparelho conectado, só o código de recuperação abre essa cópia.",
                  confirmLabel: "Desconectar",
                })) return;
                await run("Desconectando…", async () => {
                  if (offer) closeOffer();
                  await session.disconnect();
                  setRecovery(undefined);
                });
              }}>Desconectar este aparelho</Button>
              <Button variant="outline" disabled={!!busy} onClick={async () => {
                if (!await confirmDialog({
                  title: "Apagar a cópia do servidor?",
                  description: "A sincronização para em todos os aparelhos, e o código de recuperação deixa de funcionar. Não dá para desfazer. Os dados deste aparelho não mudam.",
                  confirmLabel: "Apagar cópia",
                  destructive: true,
                })) return;
                await run("Apagando…", async () => {
                  await session.erase();
                  setOffer(undefined);
                  setRecovery(undefined);
                  notify("Cópia apagada do servidor.");
                });
              }}>Apagar a cópia do servidor</Button>
            </div>
          </div>
        </>
      ) : phase !== "loading" ? (
        <>
          {connection?.gone && (
            <p role="alert" className="sync-problem">
              Este aparelho foi desconectado: a cópia foi apagada ou a chave foi trocada em outro aparelho. Os dados daqui continuam
              iguais. Para voltar a sincronizar, conecte de novo.
            </p>
          )}
          <div className="backup-settings-group">
            <h3>Conectar a um aparelho que já sincroniza</h3>
            <p>{phone
              ? "No PC, abra Sincronização e clique em Conectar outro aparelho. Depois leia o QR code que aparecer lá."
              : "No celular, abra Sincronização e toque em Conectar outro aparelho. Depois digite aqui o código que aparecer lá."}</p>
            {!phone ? codeForm : scanning
              ? <Scanner onClose={() => setScanning(false)} onCode={value => { setScanning(false); void join(value); }} />
              : <div className="finance-actions"><Button disabled={!!busy} onClick={() => { setProblem(""); setScanning(true); }}>Ler QR code</Button></div>}
            {phone && (
              <details>
                <summary>A câmera não funciona? Digite o código</summary>
                {codeForm}
              </details>
            )}
            <details>
              <summary>Perdi os outros aparelhos</summary>
              <form className="sync-form" onSubmit={submit(value => void run("Recuperando…", () => receive(() => session.recover(value))))}>
                <Field label="Código de recuperação"><Input {...code} name="code" required /></Field>
                <Button type="submit" variant="outline" disabled={!!busy}>Recuperar dados</Button>
              </form>
            </details>
          </div>
          <div className="backup-settings-group">
            <h3>Começar por este aparelho</h3>
            <p>Escolha o aparelho que já tem seus dados. A sincronização está em testes: só liga quem recebeu um código de ativação.</p>
            <form className="sync-form" onSubmit={submit(value => void run("Criptografando e enviando…", async () => {
              await session.turnOn(state, value);
              setScanning(false);
              await showRecovery(true, true);
            }))}>
              <Field label="Código de ativação"><Input {...code} autoCapitalize="none" name="code" required /></Field>
              <Button type="submit" disabled={!!busy}>Ligar sincronização</Button>
            </form>
          </div>
          {safetyCopies}
        </>
      ) : <p role="status">Abrindo…</p>}
    </section>
  );
}
