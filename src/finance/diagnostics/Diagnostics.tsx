import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { download } from "../storage";
import { apiAvailability, installation, runDiagnostics } from "./report";
import "./diagnostics.css";

const fields = {
  version: "Versão",
  branch: "Branch",
  commit: "Commit",
  builtAt: "Data do build (UTC)",
  environment: "Ambiente",
  browser: "Navegador",
  os: "Sistema operacional",
  connection: "Conexão",
  secureContext: "Contexto seguro",
  https: "HTTPS",
} as const;
const apis = {
  indexedDB: "IndexedDB",
  webLocks: "Web Locks",
  webCrypto: "Web Crypto",
  clipboard: "Área de transferência",
  storageEstimate: "Estimativa de armazenamento",
  imageBitmap: "ImageBitmap",
  worker: "Web Worker",
} as const;
const checks = {
  localStorage: "LocalStorage",
  financialIntegrity: "Integridade financeira",
  indexedDB: "IndexedDB e comprovantes",
  quota: "Uso e quota da origem",
  offline: "Abrir sem internet",
  persistence: "Armazenamento persistente",
} as const;
const operationNames: Record<string, string> = {
  expense: "Despesa",
  income: "Receita",
  card: "Cartão",
  reimbursement: "Reembolso",
  transfer: "Transferência",
};
const sizes = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

export function Diagnostics() {
  const heading = useId();
  const [report, setReport] =
    useState<Awaited<ReturnType<typeof runDiagnostics>>>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [environment, setEnvironment] = useState(installation);

  useEffect(() => {
    const update = () => setEnvironment(installation());
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  async function run() {
    setBusy(true);
    setNotice("Verificando a instalação…");
    setReport(undefined);
    try {
      setReport(await runDiagnostics());
      setNotice("Verificações concluídas.");
    } catch {
      setNotice("Não foi possível concluir o diagnóstico (DIAGNOSTICS_RUN).");
    } finally {
      setBusy(false);
    }
  }

  const serialized = report ? JSON.stringify(report, null, 2) : "";
  const availability = apiAvailability();
  return (
    <section className="category-panel diagnostics" aria-labelledby={heading}>
      <h2 id={heading}>Saúde do app</h2>
      <p>
        Consulte a instalação e a integridade dos dados locais. O relatório usa
        apenas informações técnicas e contagens.
      </p>
      <div className="finance-actions">
        <Button data-setting="diagnostics-check" type="button" disabled={busy} onClick={() => void run()}>
          {report ? "Verificar novamente" : "Executar verificações"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!report || !availability.clipboard}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(serialized);
              setNotice("Relatório copiado.");
            } catch {
              setNotice(
                "Não foi possível copiar (CLIPBOARD_WRITE). Use a exportação JSON.",
              );
            }
          }}
        >
          Copiar relatório
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!report}
          data-setting="diagnostics-report"
          onClick={() => download(serialized, "Finly-diagnostico.json")}
        >
          Exportar relatório JSON
        </Button>
      </div>
      <p role="status">{notice}</p>
      <h3>Verificações</h3>
      <dl className="diagnostics-grid">
        {(Object.keys(checks) as (keyof typeof checks)[]).map((key) => (
          <div key={key}>
            <dt>{checks[key]}</dt>
            <dd>
              <strong>{report?.checks[key].status ?? "Não verificado"}</strong>
              {report && <small>{report.checks[key].detail}</small>}
            </dd>
          </div>
        ))}
      </dl>
      {report && (
        <>
          {report.storage && (
            <p>
              Origem: {sizes.format(report.storage.usage / 1048576)} MiB usados
              de {sizes.format(report.storage.quota / 1048576)} MiB estimados.
            </p>
          )}
          <details>
            <summary data-setting="diagnostics-records">Registros e comprovantes</summary>
            {report.records ? (
              <ul>
                {report.records.previousEntries.map(({ label, count }) => (
                  <li key={label}>
                    {label} (registros anteriores): {count}
                  </li>
                ))}
                {report.records.operations.map(({ label, count }) => (
                  <li key={label}>
                    {operationNames[label]} (novo motor): {count}
                  </li>
                ))}
                <li>
                  Transferências: {report.records.transfers} · Faturas:{" "}
                  {report.records.invoices}
                </li>
                <li>
                  Pendências: {report.records.pending} · Metas:{" "}
                  {report.records.goals}
                </li>
                <li>Comprovantes vinculados: {report.records.receipts}</li>
              </ul>
            ) : (
              <p>Contagens financeiras indisponíveis.</p>
            )}
            {report.receipts && (
              <p>
                Arquivos físicos: {report.receipts.physicalFiles} · Uso dos
                arquivos: {sizes.format(report.receipts.bytes / 1048576)} MiB ·
                Ausentes: {report.receipts.missing ?? "Não verificado"} ·
                Órfãos: {report.receipts.orphans ?? "Não verificado"} ·
                Inválidos: {report.receipts.invalid ?? "Não verificado"} ·
                Diários pendentes: {report.receipts.pendingJournal}
              </p>
            )}
          </details>
          {report.errors.length > 0 && (
            <p>
              Códigos do diagnóstico:{" "}
              {report.errors.map(({ code }) => code).join(", ")}.
            </p>
          )}
        </>
      )}
      <details>
        <summary data-setting="diagnostics-installation">Instalação e APIs</summary>
        <dl className="diagnostics-grid">
          {(Object.keys(fields) as (keyof typeof fields)[]).map((key) => (
            <div key={key}>
              <dt>{fields[key]}</dt>
              <dd>
                {typeof environment[key] === "boolean"
                  ? environment[key]
                    ? "Sim"
                    : "Não"
                  : (environment[key] ?? "Indisponível")}
              </dd>
            </div>
          ))}
          {(Object.keys(apis) as (keyof typeof apis)[]).map((key) => (
            <div key={key}>
              <dt>{apis[key]}</dt>
              <dd>{availability[key] ? "API presente" : "Indisponível"}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
