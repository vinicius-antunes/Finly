import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { notify } from "@/components/ui/sonner";
import { makeRecoveryPoint, protectAuthorityReplacement } from "../../backup-advanced/local";
import { entryViews } from "../../entry-system/ui/views";
import type { State } from "../../model";
import type { FinancialCommit } from "../../persistence/runtime";
import { downloadBackup } from "../../settings/download-backup";
import { Field } from "../../workspace/ui";
import { deviceConnection, type Connection } from "../connection";
import { syncServer } from "../server";
import { syncSession, type Offer, type Received } from "../session";
import { isPhone } from "./device";
import { OfferPanel } from "./Offer";
import { Scanner } from "./Scanner";

const session = syncSession(syncServer(), deviceConnection);
const code = { autoComplete: "off", autoCapitalize: "characters", spellCheck: false } as const;

/** Settings > Sync: turn on, connect another device, recovery code and leave. Off until the person turns it on. */
export default function SyncPanel({ state, commit, setError }: {
  state: State;
  commit: FinancialCommit;
  setError: (message: string) => void;
}) {
  const [connection, setConnection] = useState<Connection | null>();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [phone] = useState(isPhone);
  const [scanning, setScanning] = useState(false);
  const [received, setReceived] = useState<Received>();
  const [offer, setOffer] = useState<Offer & { newer: boolean }>();
  const [recovery, setRecovery] = useState<{ code: string; first: boolean }>();

  async function run(label: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setProblem("");
    try {
      await work();
    } catch (cause) {
      setProblem(cause instanceof Error ? cause.message : "Não foi possível concluir.");
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    let active = true;
    session.read().then(known => { if (active) setConnection(known ?? null); })
      .catch(() => { if (active) { setConnection(null); setProblem("Não foi possível ler a conexão deste aparelho."); } });
    return () => { active = false; };
  }, []);
  const showRecovery = async (first: boolean) => setRecovery({ code: await session.recoveryCode(), first });

  async function apply(result: Received) {
    // Same protection as restoring a backup: the previous base stays as a recovery point.
    if (!await commit(result.state, { kind: "restore", recovery: protectAuthorityReplacement(state, "restauração") }))
      throw Error("Os dados deste aparelho não mudaram. Tente conectar de novo.");
    await session.accept(result);
    setReceived(undefined);
    setConnection(result.connection);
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
    const { connection: current, ...next } = await session.offer(state);
    setConnection(current);
    setRecovery(undefined);
    setOffer(next);
  });
  const closeOffer = () => {
    setOffer(undefined);
    // Closing cancels the code. If this fails, it still expires in a few minutes.
    void session.cancelOffer().catch(() => undefined);
  };

  const on = !!connection?.version;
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
        Leve os dados deste aparelho para outro sem conta e sem arquivo de backup. A cópia sai daqui criptografada e só os
        aparelhos conectados conseguem abrir.
      </p>
      <p className="muted">
        Versão de teste: por enquanto, a cópia é enviada quando você conecta um aparelho. O que for lançado depois ainda não passa
        sozinho para o outro.
      </p>
      {busy && <p role="status">{busy}</p>}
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
            <strong>Ligada neste aparelho.</strong> Última cópia: {new Date(connection.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.
          </p>
          {recovery && (
            <div className="backup-settings-group">
              <h3>Código de recuperação</h3>
              <p>
                Guarde fora deste aparelho, como em um papel ou gerenciador de senhas. É a única forma de abrir a cópia se você perder
                todos os aparelhos. Quem tiver este código consegue ler seus dados.
              </p>
              <p className="sync-code" data-sync="recovery-code">{recovery.code}</p>
              <div className="finance-actions">
                <Button onClick={() => setRecovery(undefined)}>{recovery.first ? "Já guardei o código" : "Ocultar código"}</Button>
              </div>
            </div>
          )}
          {offer && (
            <OfferPanel offer={offer} waiting={session.waiting} onRenew={makeOffer} onClose={closeOffer}
              onUsed={() => { setOffer(undefined); notify("Código usado. O outro aparelho está recebendo os dados."); }} />
          )}
          {!offer && !recovery?.first && (
            <div className="finance-actions">
              <Button disabled={!!busy} onClick={makeOffer}>Conectar outro aparelho</Button>
              {!recovery && <Button variant="outline" disabled={!!busy} onClick={() => run("Abrindo…", () => showRecovery(false))}>Ver código de recuperação</Button>}
            </div>
          )}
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
                  setConnection(null);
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
                  setConnection(null);
                  notify("Cópia apagada do servidor.");
                });
              }}>Apagar a cópia do servidor</Button>
            </div>
          </div>
        </>
      ) : connection === null || connection ? (
        <>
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
            <p>Escolha o aparelho que já tem seus dados. O código de ativação libera o uso do servidor nesta fase de testes.</p>
            <form className="sync-form" onSubmit={submit(value => void run("Criptografando e enviando…", async () => {
              const next = await session.turnOn(state, value);
              setScanning(false);
              await showRecovery(true);
              setConnection(next);
            }))}>
              <Field label="Código de ativação"><Input {...code} autoCapitalize="none" name="code" required /></Field>
              <Button type="submit" disabled={!!busy}>Ligar sincronização</Button>
            </form>
          </div>
        </>
      ) : <p role="status">Abrindo…</p>}
    </section>
  );
}
