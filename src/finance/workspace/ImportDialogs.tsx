import { Suspense, lazy } from "react";
import type { State } from "../model";
import type { FinancialCommit, saveConfirmed } from "../persistence/runtime";
import { Modal } from "./ui";

const ImportWizard = lazy(() => import("../importer/ui/ImportWizard"));
const ImportManagement = lazy(() => import("../importer/ui/ImportManagement"));

type Receipt = Awaited<ReturnType<typeof saveConfirmed>>["receipt"];

/** Janelas do Importador Inteligente: assistente de importação e histórico/aprendizado. */
export function ImportDialogs({
  s,
  commit,
  intelligentImport,
  importManagement,
  onCloseWizard,
  onCloseManagement,
  onPrepareCatalog,
  onEntries,
  onReceipt,
}: {
  s: State;
  commit: FinancialCommit;
  intelligentImport?: { guide: boolean };
  importManagement?: "history" | "preferences";
  onCloseWizard: () => void;
  onCloseManagement: () => void;
  onPrepareCatalog: (keepOpen?: boolean) => void;
  onEntries: () => void;
  onReceipt: (receipt: Receipt) => Promise<boolean>;
}) {
  return (
    <>
      {intelligentImport && (
        <Suspense fallback={<Modal title="Importador Inteligente" onClose={onCloseWizard}>
          <p role="status">Carregando o assistente…</p>
        </Modal>}>
          <ImportWizard Modal={Modal} state={s} guide={intelligentImport.guide}
            onPrepareCatalog={onPrepareCatalog}
            onCatalogCommit={commit}
            onClose={onCloseWizard}
            onEntries={onEntries}
            onImported={onReceipt} />
        </Suspense>
      )}
      {importManagement && <Suspense fallback={<Modal title="Importador Inteligente" onClose={onCloseManagement}>
        <p role="status">Carregando…</p>
      </Modal>}>
        <ImportManagement Modal={Modal} state={s} view={importManagement} onClose={onCloseManagement}
          onReceipt={onReceipt} />
      </Suspense>}
    </>
  );
}
