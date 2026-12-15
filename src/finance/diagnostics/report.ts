import { profileStorage as localStorage } from "../../experimental/profile.ts";
import { empty, kinds, names, validate, V2_KEY, type State } from "../model";
import { allReceipts } from "../receipts/model";
import { ReceiptDatabaseAbsent, storageHealth } from "../receipts/storage";

type Status =
  "Operacional" | "Atenção" | "Erro" | "Não verificado" | "Indisponível";
type Check = { status: Status; detail: string };

function buildIdentity() {
  const content = document.querySelector<HTMLMetaElement>(
    'meta[name="finly-build"]',
  )?.content;
  try {
    const data = JSON.parse(decodeURIComponent(content ?? "")) as Record<
      string,
      unknown
    >;
    const field = (key: string, pattern: RegExp) =>
      typeof data[key] === "string" && pattern.test(data[key])
        ? data[key]
        : null;
    return {
      version: field("version", /^\d[\w.+-]{0,39}$/),
      branch: field("branch", /^[\w./-]{1,150}$/),
      commit: field("commit", /^[a-f\d]{7,64}$/i),
      builtAt: field("builtAt", /^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
      environment: field("environment", /^[\w.-]{1,30}$/),
    };
  } catch {
    return {
      version: null,
      branch: null,
      commit: null,
      builtAt: null,
      environment: null,
    };
  }
}

export function installation() {
  const ua = navigator.userAgent;
  const browser = /Edg(?:A|iOS)?\//.test(ua)
    ? "Edge"
    : /Firefox|FxiOS/.test(ua)
      ? "Firefox"
      : /Chrome|Chromium|CriOS/.test(ua)
        ? "Chromium"
        : /Safari\//.test(ua)
          ? "Safari"
          : null;
  const os = /Android/.test(ua)
    ? "Android"
    : /iPad|iPhone|iPod/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /CrOS/.test(ua)
          ? "ChromeOS"
          : /Macintosh/.test(ua)
            ? "macOS"
            : /Linux/.test(ua)
              ? "Linux"
              : null;
  return {
    ...buildIdentity(),
    browser,
    os,
    connection: navigator.onLine
      ? "Online segundo o navegador"
      : "Offline segundo o navegador",
    secureContext: window.isSecureContext,
    https: location.protocol === "https:",
  };
}

export function apiAvailability() {
  return {
    indexedDB: typeof globalThis.indexedDB !== "undefined",
    webLocks: typeof navigator.locks?.request === "function",
    webCrypto: typeof globalThis.crypto?.subtle?.digest === "function",
    clipboard: typeof navigator.clipboard?.writeText === "function",
    storageEstimate: typeof navigator.storage?.estimate === "function",
    imageBitmap: typeof globalThis.createImageBitmap === "function",
    worker: typeof globalThis.Worker !== "undefined",
  };
}

export async function runDiagnostics() {
  const checks: Record<string, Check> = {
    localStorage: {
      status: "Não verificado",
      detail: "Leitura da base local.",
    },
    financialIntegrity: {
      status: "Não verificado",
      detail: "Validação dos registros e vínculos.",
    },
    indexedDB: {
      status: "Não verificado",
      detail: "Leitura dos comprovantes.",
    },
    quota: { status: "Não verificado", detail: "Estimativa da origem." },
    offline: { status: "Não verificado", detail: "Arquivos do app guardados para abrir sem internet." },
    persistence: { status: "Não verificado", detail: "Proteção dos dados contra limpeza automática do navegador." },
  };
  const errors: { code: string }[] = [];
  let raw: string | null | undefined;
  let state: State | undefined;
  try {
    if (authorityEnabled) {
      const current = await confirmedSnapshot();
      raw = current ? JSON.stringify(current.state) : null;
    } else raw = localStorage.getItem(V2_KEY);
    checks.localStorage = {
      status: "Operacional",
      detail:
        authorityEnabled ? "Leitura concluída pela autoridade IndexedDB." :
          "Leitura concluída. Gravação e quota de LocalStorage não foram testadas.",
    };
  } catch {
    checks.localStorage = {
      status: "Indisponível",
      detail: "O navegador recusou a leitura.",
    };
    errors.push({ code: "LOCAL_STORAGE_READ" });
  }
  if (raw === null) {
    checks.financialIntegrity = {
      status: "Atenção",
      detail: "Estrutura financeira v2 ausente.",
    };
  } else if (raw !== undefined) {
    try {
      const parsed: unknown = JSON.parse(raw);
      validate(parsed);
      state = parsed;
      checks.financialIntegrity = {
        status: "Operacional",
        detail: "Registros e vínculos passaram pelo validador financeiro.",
      };
    } catch {
      checks.financialIntegrity = {
        status: "Erro",
        detail: "A base não passou pela leitura ou validação financeira.",
      };
      errors.push({ code: "FINANCIAL_STATE_INVALID" });
    }
  }

  const apis = apiAvailability();
  let receipts = null;
  if (!apis.indexedDB) {
    checks.indexedDB = {
      status: "Indisponível",
      detail: "A API não está disponível.",
    };
  } else {
    try {
      const health = await storageHealth(state ?? empty(), true);
      receipts = {
        physicalFiles: health.physicalCount,
        bytes: health.bytes,
        missing: state ? health.missing : null,
        orphans: state ? health.orphans.length : null,
        invalid: state ? health.problems.length - health.missing : null,
        pendingJournal: health.recovered.length,
      };
      const problems = state && health.problems.length > 0;
      checks.indexedDB = {
        status:
          problems ||
          health.recovered.length ||
          (state && health.orphans.length)
            ? "Atenção"
            : "Operacional",
        detail: state
          ? "Arquivos, vínculos e diário consultados."
          : "Estrutura consultada. Vínculos não verificados sem base válida.",
      };
      if (problems) errors.push({ code: "RECEIPTS_INTEGRITY" });
    } catch (error) {
      if (error instanceof ReceiptDatabaseAbsent) {
        checks.indexedDB = {
          status: "Atenção",
          detail: "Estrutura de comprovantes ainda não inicializada.",
        };
        receipts = {
          physicalFiles: 0,
          bytes: 0,
          missing: state ? allReceipts(state).length : null,
          orphans: 0,
          invalid: 0,
          pendingJournal: 0,
        };
      } else {
        checks.indexedDB = {
          status: "Erro",
          detail: "A verificação da estrutura de arquivos falhou.",
        };
        errors.push({ code: "INDEXED_DB_READ" });
      }
    }
  }
  let storage = null;
  try {
    const estimate = apis.storageEstimate
      ? await navigator.storage.estimate()
      : null;
    if (
      typeof estimate?.usage === "number" &&
      typeof estimate.quota === "number"
    ) {
      storage = { usage: estimate.usage, quota: estimate.quota };
    }
    checks.quota = storage
      ? { status: "Operacional", detail: "Estimativa da origem disponível." }
      : {
          status: "Indisponível",
          detail: "O navegador não forneceu uma estimativa completa.",
        };
  } catch {
    checks.quota = {
      status: "Indisponível",
      detail: "A estimativa não pôde ser lida.",
    };
    errors.push({ code: "STORAGE_ESTIMATE" });
  }

  const worker = "serviceWorker" in navigator ? navigator.serviceWorker.controller : null;
  checks.offline = worker
    ? { status: "Operacional", detail: "Esta versão abre sem internet." }
    : { status: "Indisponível", detail: "Abra o Finly com internet uma vez para guardar os arquivos do app." };
  try {
    const persisted = await navigator.storage?.persisted?.();
    checks.persistence = persisted === true
      ? { status: "Operacional", detail: "O navegador não apaga os dados sozinho quando faltar espaço." }
      : persisted === false
        ? { status: "Atenção", detail: "O navegador pode apagar os dados se faltar espaço. Instale o Finly e mantenha backups." }
        : { status: "Indisponível", detail: "O navegador não informa a proteção dos dados." };
  } catch {
    checks.persistence = { status: "Indisponível", detail: "A proteção dos dados não pôde ser lida." };
  }

  const ledger = state?.entryLedger;
  const records = state
    ? {
        previousEntries: kinds.map((kind) => ({
          label: names[kind],
          count: state.transactions.filter((entry) => entry.legacyKind === kind)
            .length,
        })),
        operations: (
          ["expense", "income", "card", "reimbursement", "transfer"] as const
        ).map((type) => ({
          label: type,
          count:
            ledger?.operations.filter((operation) => operation.type === type)
              .length ?? 0,
        })),
        transfers: ledger?.transfers.length ?? 0,
        invoices: ledger?.invoices.length ?? 0,
        pending: state.pending.length,
        goals: state.planning?.goals.length ?? 0,
        receipts: allReceipts(state).length,
      }
    : null;

  return {
    reportVersion: 1,
    checkedAt: new Date().toISOString(),
    installation: installation(),
    apis,
    checks,
    errors,
    records,
    receipts,
    storage,
    limitations: [
      "Verificações somente de leitura. Gravação não testada.",
      "A quota é uma estimativa compartilhada pela origem.",
      "A indicação online não verifica acesso à internet.",
      "O relatório contém contagens agregadas, sem nomes, valores ou conteúdo de arquivos.",
    ],
  };
}
import { authorityEnabled } from "../../experimental/profile.ts";
import { confirmedSnapshot } from "../persistence/runtime.ts";
