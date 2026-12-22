import { authorityEnabled, profileStorage as localStorage } from "../experimental/profile.ts";
import { decryptBackup, ENCRYPTED_LIMIT } from "./backup-advanced/encryption";
import { protectReplacement, recoveryPoint, readRecoveryPoint } from "./backup-advanced/local";
import { ZIP_LIMIT } from "./receipts/model";
import { allReceipts, type PendingReceipt } from "./receipts/model";
import { coordinatedSave, restoreAuthorityBackup, storageHealth } from "./receipts/storage";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { State } from "./model";
import { download } from "./storage";
import { confirmedSnapshot } from "./persistence/runtime";
import {
  STATE_LIMIT,
  megabytes,
  BackupError,
  prepareBackup,
  readCurrentBackup,
  needsAcknowledgment,
  backupSummary,
  type CurrentBackup,
} from "./backup";
function Summary({ state }: { state: State }) {
  const s = backupSummary(state);
  return (
    <>
      <dl className="backup-summary">
        {[
          ["Lançamentos encontrados", s.entries],
          ["Comprovantes (metadados)", allReceipts(state).length],
          ["Planejamentos preservados", s.goals],
          ...(state.porquinhos?.items.length ? [["Porquinhos preservados", state.porquinhos.items.length]] : []),
          ...(state.investments?.items.length ? [["Investimentos preservados", state.investments.items.length]] : []),
          ["Operações do novo motor", s.ledgerOperations],
          ["Transferências", s.ledgerTransfers],
          ["Cartões do novo motor", s.ledgerCards],
          ["Contratos de compra", s.ledgerPurchases],
          ["Acordos de reembolso", s.ledgerAgreements],
          ["Recorrências", s.ledgerRecurrences],
          ["Grupos de parcelas / recorrências", s.groups],
          ["Reembolsos", s.refunds],
          ["Pendências sem mês de referência", s.pending],
          ["Compras previstas a conferir", s.forecasts],
          ["Situações de faturas", s.invoices],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p>
        <strong>Meses de referência abrangidos</strong>
        <br />
        {s.periods.length
          ? s.periods.join(" · ")
          : "Nenhum mês de referência registrado."}
      </p>
      <p>
        <strong>Configurações financeiras incluídas</strong>
        <br />
        Salário, reserva, margem, meta, teto de parcelas, cartão, vencimento e
        preferência de projeção.
      </p>
    </>
  );
}
type Prepared = {
  state: State;
  current: CurrentBackup;
  pending: PendingReceipt[];
  problems: string[];
  zip: boolean;
};
async function confirmedBackup(): Promise<CurrentBackup> {
  if (!authorityEnabled) return readCurrentBackup();
  const current = await confirmedSnapshot();
  if (!current) throw new BackupError("Abra a autoridade financeira antes de restaurar.");
  return { raw: JSON.stringify(current.state), token: current.token, state: current.state, invalid: false };
}
export function BackupImport({
  onClose,
  onRestored,
  legacyRaw,
  recoveryRaw,
  file,
}: {
  onClose: () => void;
  onRestored: (s: State, raw: string) => void;
  legacyRaw?: string;
  recoveryRaw?: string;
  /** Already chosen in another screen, such as a safety copy of the sync. */
  file?: File;
}) {
  const [step, setStep] = useState(1),
    [selected, setSelected] = useState<{ name: string; size: number } | null>(
      null,
    ),
    [prepared, setPrepared] = useState<Prepared | null>(null),
    [error, setError] = useState(""),
    [details, setDetails] = useState(""),
    [busy, setBusy] = useState(false),
    [ack, setAck] = useState(false),
    [downloadError, setDownloadError] = useState("");
  const [encrypted, setEncrypted] = useState<File>();
  const password = useRef<HTMLInputElement>(null);
  const ref = useRef<HTMLDialogElement>(null),
    heading = useRef<HTMLHeadingElement>(null),
    sequence = useRef(0),
    legacySource = useRef<string | null>(null),
    id = useId(),
    restoring = useRef(false);
  function fail(e: unknown) {
    if (e instanceof BackupError) {
      setError(e.message);
      setDetails(e.details);
    } else {
      setError(
        authorityEnabled ? "Confira o estado atual e o recibo antes de repetir a restauração." :
          "Não foi possível concluir a operação. Confira se o armazenamento está disponível e tente novamente. Nenhum dado foi substituído.",
      );
      setDetails(e instanceof Error ? e.message : "Erro desconhecido.");
    }
  }
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => {
      sequence.current++;
      ref.current?.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  async function select(file: File, local = false, secret?: string) {
    setEncrypted(undefined);
    legacySource.current = local ? (legacyRaw ?? null) : null;
    const token = ++sequence.current;
    setSelected({ name: file.name, size: file.size });
    setPrepared(null);
    setError("");
    setDetails("");
    setDownloadError("");
    setAck(false);
    setBusy(true);
    try {
      const isEncrypted = /\.finly$/i.test(file.name);
      const isZip = isEncrypted || /\.zip$/i.test(file.name);
      if (
        file.size >
        (isEncrypted ? ENCRYPTED_LIMIT : isZip ? ZIP_LIMIT : STATE_LIMIT)
      )
        throw new BackupError(
          isEncrypted
            ? "O arquivo criptografado ultrapassa o limite de 106 MiB mais cabeçalho."
            : `O arquivo ultrapassa o limite (JSON: ${megabytes(STATE_LIMIT)} MiB; ZIP: 106 MiB).`,
        );
      if (authorityEnabled && recoveryRaw && (await readRecoveryPoint())?.raw !== recoveryRaw)
        throw new BackupError("O ponto de recuperação mudou. Abra a opção novamente.");
      if (!/\.(json|zip|finly)$/i.test(file.name))
        throw new BackupError(
          "Selecione um arquivo de backup com extensão .json, .zip ou .finly.",
        );
      if (isEncrypted && secret === undefined) {
        setEncrypted(file);
        return;
      }
      const current = await confirmedBackup();
      const restored = isZip
        ? await (
            await import("./receipts/zip")
          ).importZip(
            isEncrypted ? await decryptBackup(file, secret ?? "") : file,
          )
        : { state: await prepareBackup(await file.text()), pending: [] };
      const problems = isZip
        ? []
        : await storageHealth(restored.state)
            .then((h) => h.problems)
            .catch(() => [
              "Não foi possível verificar os arquivos locais. Os dados financeiros podem ser restaurados; confira os comprovantes depois.",
            ]);
      if (token === sequence.current)
        setPrepared({ ...restored, current, problems, zip: isZip });
    } catch (e) {
      if (token === sequence.current) {
        if (/\.finly$/i.test(file.name) && secret !== undefined)
          setEncrypted(file);
        fail(e);
      }
    } finally {
      if (token === sequence.current) setBusy(false);
    }
  }
  useEffect(() => {
    if (legacyRaw)
      void select(
        new File([legacyRaw], "backup-local-v1.json", {
          type: "application/json",
        }),
        true,
      );
    if (file) void select(file);
    else if (recoveryRaw)
      void select(
        new File([recoveryRaw], "ponto-de-recuperacao.json", {
          type: "application/json",
        }),
      );
  }, [legacyRaw, recoveryRaw, file]);
  useEffect(() => {
    heading.current?.focus();
    if (ref.current) ref.current.scrollTop = 0;
  }, [step]);
  async function restore() {
    if (
      restoring.current ||
      !prepared ||
      busy ||
      (needsAcknowledgment(prepared.current) && !ack)
    )
      return;
    restoring.current = true;
    setBusy(true);
    try {
      setError("");
      setDetails("");
      if (authorityEnabled && recoveryRaw && (await readRecoveryPoint())?.raw !== recoveryRaw)
        throw new BackupError("O ponto de recuperação mudou. Abra a opção novamente.");
      if (
        legacySource.current !== null &&
        localStorage.getItem("saldoclaro-v1") !== legacySource.current
      )
        throw new BackupError(
          "Os dados antigos mudaram. Selecione novamente a recuperação avançada antes de restaurar.",
        );
      if (authorityEnabled) {
        const completed = await restoreAuthorityBackup(prepared.state, prepared.pending, prepared.current.token ?? null);
        onRestored(completed.state, completed.token);
        return;
      }
      const serialized = await coordinatedSave(
        prepared.state,
        prepared.pending,
        prepared.current.token ?? prepared.current.raw,
        undefined,
        () => {
          if (recoveryRaw && recoveryPoint()?.raw !== recoveryRaw)
            throw new BackupError(
              "O ponto de recuperação mudou. Abra a opção novamente.",
            );
          protectReplacement(prepared.current.raw, "restauração");
        },
        "restore",
      );
      // Every ZIP file has already been validated and prepared before financial replacement.
      if (localStorage.getItem("finly-v2") !== serialized) {
        setError(
          "A restauração foi gravada, mas os dados mudaram em outra aba em seguida. Feche esta janela e confira a versão atual antes de continuar.",
        );
        setPrepared(null);
        return;
      }
      onRestored(prepared.state, serialized);
    } catch (e) {
      if (await availableChanged(prepared.current)) {
        setError(
          "Os dados atuais mudaram desde a conferência. Volte à seleção e confira o backup novamente antes de restaurar.",
        );
        setDetails(e instanceof Error ? e.message : "Alteração concorrente.");
        setPrepared(null);
      } else fail(e);
    } finally {
      restoring.current = false;
      setBusy(false);
    }
  }
  const title =
    step === 1
      ? "Importar backup"
      : step === 2
        ? "Confira os dados do backup"
        : "Confirmar restauração";
  return (
    <dialog
      ref={ref}
      className="finance-dialog backup-dialog"
      aria-labelledby={id + "-title"}
      aria-describedby={id + "-description"}
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const nodes = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],summary,[tabindex]:not([tabindex="-1"])',
          ),
        ).filter((e) => e.getClientRects().length > 0);
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <div className="backup-top">
        <span>Etapa {step} de 3</span>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={onClose}
          aria-label="Fechar importação"
        >
          Fechar
        </Button>
      </div>
      <h2 ref={heading} tabIndex={-1} id={id + "-title"}>
        {title}
      </h2>
      <p id={id + "-description"}>
        {step === 1
          ? "Selecione um arquivo de backup do Finly para recuperar seus lançamentos e configurações."
          : step === 2
            ? "Veja o que será recuperado antes de continuar."
            : "Confira a substituição e restaure somente quando estiver pronto."}
      </p>
      {step === 1 && (
        <>
          <div
            className="backup-drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const files = e.dataTransfer.files;
              if (files.length !== 1) {
                sequence.current++;
                setBusy(false);
                setSelected(null);
                setDetails("");
                setAck(false);
                legacySource.current = null;
                setEncrypted(undefined);
                setError("Selecione somente um arquivo de backup por vez.");
                setPrepared(null);
                return;
              }
              void select(files[0]);
            }}
          >
            <label htmlFor={id + "-file"}>
              Selecionar arquivo JSON ou ZIP ou arrastar aqui
            </label>
            <input
              id={id + "-file"}
              type="file"
              accept=".json,.zip,.finly,application/json,application/zip"
              aria-label="Selecionar arquivo JSON ou ZIP"
              aria-describedby={id + "-formats"}
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                if (f) void select(f);
                e.currentTarget.value = "";
              }}
            />
            <p id={id + "-formats"}>
              Compatível com JSON ({megabytes(STATE_LIMIT)} MiB), ZIP (106 MiB) e backup criptografado
              (.finly).
            </p>
          </div>
          {selected && (
            <p className="backup-file">
              <strong>{selected.name}</strong> ·{" "}
              {(selected.size / 1024).toLocaleString("pt-BR", {
                maximumFractionDigits: 1,
              })}{" "}
              KB
            </p>
          )}
          {encrypted && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const secret = password.current?.value ?? "";
                if (password.current) password.current.value = "";
                void select(encrypted, false, secret);
              }}
            >
              <label htmlFor={id + "-password"}>Senha do backup</label>
              <input
                id={id + "-password"}
                ref={password}
                type="password"
                autoComplete="off"
                minLength={12}
                maxLength={1024}
                required
              />
              <Button type="submit" disabled={busy}>
                Desbloquear backup
              </Button>
            </form>
          )}
          {busy && <p role="status">Conferindo o arquivo…</p>}
          {prepared && (
            <p role="status">Arquivo válido. Você pode continuar.</p>
          )}
        </>
      )}
      {prepared && (
        <p role="status">
          {prepared.zip
            ? `ZIP completo: ${prepared.pending.length} comprovantes e hashes validados.`
            : `JSON: arquivos binários não incluídos. ${prepared.problems.length} referências ausentes ou com problemas. Arquivos locais serão preservados.`}
        </p>
      )}
      {prepared && prepared.current.state && (
        <p>
          A restauração substitui os dados; não mescla registros. Os arquivos
          locais sem vínculo poderão ser revisados em Armazenamento local.
        </p>
      )}
      {step === 2 && prepared && (
        <div className="backup-compare">
          <section aria-label="Dados do arquivo">
            <h3>Dados do arquivo</h3>
            <Summary state={prepared.state} />
          </section>
          <section aria-label="Dados atuais">
            <h3>Dados atuais</h3>
            {prepared.current.state ? (
              <Summary state={prepared.current.state} />
            ) : (
              <p>
                {prepared.current.invalid
                  ? "Os dados atuais não puderam ser lidos. Baixe uma cópia na próxima etapa antes de substituir."
                  : "Não existem dados financeiros salvos nesta origem."}
              </p>
            )}
          </section>
        </div>
      )}
      {step === 3 && prepared && (
        <>
          <p className="backup-warning">
            {prepared.current.raw !== null
              ? "Os dados atuais deste navegador serão substituídos pelos dados do backup selecionado."
              : "O backup será salvo neste navegador."}
          </p>
          <p>
            Serão restaurados{" "}
            <strong>{prepared.state.transactions.length} lançamentos</strong> e
            suas configurações.
          </p>
          {prepared.current.raw !== null && (
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  const latest = (await confirmedBackup()).raw;
                  if (latest === null)
                    throw Error("Não existem dados atuais para baixar.");
                  download(latest, "Finly-dados-atuais.json");
                  setDownloadError("");
                } catch {
                  setDownloadError(
                    "Não foi possível baixar a cópia. Tente novamente antes de restaurar.",
                  );
                }
              }}
            >
              Baixar backup dos dados atuais
            </Button>
          )}
          {downloadError && <p role="alert">{downloadError}</p>}
          {needsAcknowledgment(prepared.current) && (
            <label className="backup-ack">
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />{" "}
              Entendo que meus dados atuais serão substituídos pelos dados deste
              backup.
            </label>
          )}
        </>
      )}
      {error && (
        <div role="alert" className="backup-error">
          <p>{error}</p>
          {details && (
            <details>
              <summary>Detalhes técnicos</summary>
              <p>{details}</p>
            </details>
          )}
        </div>
      )}
      <footer className="backup-actions">
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          Cancelar
        </Button>
        {step > 1 && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setStep(step - 1);
              setError("");
              setDetails("");
            }}
          >
            Voltar
          </Button>
        )}
        {step < 3 ? (
          <Button
            disabled={!prepared || busy}
            onClick={() => setStep(step + 1)}
          >
            Continuar
          </Button>
        ) : (
          <Button
            disabled={
              !prepared ||
              busy ||
              (needsAcknowledgment(prepared.current) && !ack)
            }
            onClick={restore}
          >
            {busy ? "Restaurando dados e arquivos…" : "Restaurar dados"}
          </Button>
        )}
      </footer>
    </dialog>
  );
}
async function availableChanged(expected: CurrentBackup) {
  try {
    const latest = await confirmedBackup();
    return (latest.token ?? latest.raw) !== (expected.token ?? expected.raw);
  } catch {
    return false;
  }
}
