import { useEffect, useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { State } from "../model";
import { download } from "../storage";
import { currentSnapshot } from "../receipts/storage";
import { authorityEnabled } from "../../experimental/profile";
import { confirmedSnapshot } from "../persistence/runtime";
import { encryptBackup } from "./encryption";
import {
  exportHistory,
  recordExport,
  recoveryPoint,
  readRecoveryPoint,
  reminderDays,
  reminderDue,
  saveReminder,
} from "./local";

const formatDate = (value: string) => new Date(value).toLocaleString("pt-BR");

export function AdvancedBackup({
  state,
  onRecovery,
}: {
  state: State;
  onRecovery: (raw: string) => void;
}) {
  const [history, setHistory] = useState(exportHistory);
  const [point, setPoint] = useState(() => authorityEnabled ? null : recoveryPoint());
  const [days, setDays] = useState(reminderDays);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    function refresh() {
      setHistory(exportHistory());
      void readRecoveryPoint().then(next => { if (active) setPoint(next); })
        .catch(cause => { if (active) setError(String(cause)); });
      setDays(reminderDays());
    }
    refresh();
    window.addEventListener("finly-backup-updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      active = false;
      window.removeEventListener("finly-backup-updated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  async function exportEncrypted(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get("backup-password") ?? "");
    const confirmation = fields.get("backup-password-confirmation");
    form.reset();
    setError("");
    setNotice("");
    if (!globalThis.crypto?.subtle) {
      setError(
        "O backup criptografado requer Web Crypto em HTTPS ou localhost.",
      );
      return;
    }
    if (password !== confirmation) {
      setError("As senhas do backup não coincidem.");
      return;
    }
    setBusy(true);
    try {
      const expected = currentSnapshot(state);
      const { exportZip } = await import("../receipts/zip");
      const zip = await exportZip(state);
      if ((authorityEnabled ? (await confirmedSnapshot())?.token : currentSnapshot(state)) !== expected)
        throw Error("Os dados mudaram. Confira e exporte novamente.");
      const encrypted = await encryptBackup(zip, password);
      download(encrypted, "Finly-backup-completo.finly");
      setNotice(
        recordExport("Criptografado")
          ? "Backup criptografado gerado. Guarde o arquivo e a senha em locais separados."
          : "Backup criptografado gerado. Não foi possível atualizar o histórico local.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível gerar o backup.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="backup-settings-group backup-advanced">
      <h3>Backup avançado</h3>
      <details>
        <summary>Backup criptografado por senha</summary>
        <p>
          Inclui dados e comprovantes. Use pelo menos 12 caracteres. Se perder
          a senha, você pode perder o acesso ao backup.
        </p>
        <form
          className="finance-stack"
          onSubmit={(event) => void exportEncrypted(event)}
        >
          <label>
            Senha para criptografar{" "}
            <Input
              data-setting="backup-encrypted"
              name="backup-password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={1024}
              required
            />
          </label>
          <label>
            Confirme a senha{" "}
            <Input
              name="backup-password-confirmation"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={1024}
              required
            />
          </label>
          <div>
            <Button type="submit" disabled={busy}>
              Exportar backup criptografado
            </Button>
          </div>
        </form>
        {busy && <p role="status">Preparando o backup criptografado…</p>}
        {notice && <p role="status">{notice}</p>}
      </details>
      {reminderDue(days, history[0]?.at) && (
        <p role="status">Lembrete de backup: exporte uma cópia atual.</p>
      )}
      <details>
        <summary>Histórico e lembretes</summary>
        <label>
          Lembrar de exportar{" "}
          <select
            data-setting="backup-reminder"
            value={days}
            onChange={(event) => {
              setError("");
              try {
                const next = Number(event.target.value);
                saveReminder(next);
                setDays(next);
              } catch {
                setError("Não foi possível salvar a preferência de lembrete.");
              }
            }}
          >
            <option value={0}>Desativado</option>
            <option value={7}>A cada 7 dias</option>
            <option value={30}>A cada 30 dias</option>
            <option value={90}>A cada 90 dias</option>
          </select>
        </label>
        {history.length ? (
          <ul>
            {history.map((item, index) => (
              <li key={item.at + index}>
                {item.format} · {formatDate(item.at)}
              </li>
            ))}
          </ul>
        ) : (
          <p>Nenhuma exportação registrada.</p>
        )}
        <p>
          Histórico das últimas 10 exportações iniciadas neste navegador.
          Confira o arquivo depois de baixar.
        </p>
      </details>
      <details>
        <summary data-setting="backup-recovery">Ponto de recuperação local</summary>
        <p>
          Uma cópia local dos registros anteriores à última substituição ou
          limpeza, até 768 KiB. O ponto guarda referências, e não cópias dos
          arquivos. Mantenha um backup externo.
        </p>
        {point ? (
          <>
            <p>
              Antes da {point.reason} · {formatDate(point.at)}
            </p>
            <Button type="button" onClick={() => onRecovery(point.raw)}>
              Conferir ponto de recuperação
            </Button>
          </>
        ) : (
          <p>Nenhum ponto disponível.</p>
        )}
      </details>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
