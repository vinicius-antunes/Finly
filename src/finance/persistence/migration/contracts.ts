import type { AdoptionRecord, BackupFormat, OperationId, PersistenceError } from "../index.ts";

const messages = {
  "invalid-build": "Identifique o build atual do Finly antes de preparar a migração.",
  "empty-source": "Nenhum estado financeiro v2 foi encontrado nesta instalação.",
  "legacy-source": "Prepare a recuperação do backup legado e restaure explicitamente uma base v2 antes de migrar.",
  "invalid-source": "A origem contém dados inválidos ou pertence a outro perfil. Preserve o original para recuperação.",
  "source-capacity": "A origem excede os 4 MiB do backup JSON. Preserve os dados e confira as opções de recuperação.",
  "source-unavailable": "O LocalStorage está indisponível. Reabra a sessão de migração e confira a origem.",
  "source-changed": "A origem mudou. Prepare a migração e verifique o backup novamente.",
  "authority-present": "O IndexedDB já contém um estado financeiro. Confira a adoção existente.",
  "authority-divergent": "O IndexedDB e a origem divergem. Preserve as duas bases e confira a recuperação.",
  "authority-unavailable": "O IndexedDB está indisponível ou contém metadados inválidos. Confira o armazenamento antes de continuar.",
  "receipt-integrity": "Há comprovantes ausentes ou inválidos na origem. Recupere os arquivos antes de migrar.",
  "receipt-unavailable": "O armazenamento de comprovantes está indisponível. Confira novamente antes de prosseguir.",
  "backup-needs-files": "Use ZIP ou .finly com todos os comprovantes vinculados.",
  "invalid-backup": "O backup não pôde ser restaurado neste perfil. Confira o arquivo e, se for criptografado, a senha.",
  "backup-different": "O conteúdo restaurável difere da origem. Exporte e verifique um backup atualizado.",
  "invalid-preview": "Prepare uma prévia elegível antes de continuar.",
  "confirmation-required": "Confirme a prévia, a cópia guardada e o encerramento das outras abas neste mesmo build.",
} as const;

export type MigrationIssue = { code: keyof typeof messages; message: string };
export class MigrationError extends Error {
  readonly code: MigrationIssue["code"];

  constructor(code: MigrationIssue["code"]) {
    super(messages[code]);
    this.name = "MigrationError";
    this.code = code;
  }
}

export type MigrationPreview = {
  readonly profile: AdoptionRecord["profile"];
  readonly build: string;
  readonly source: "v2" | "legacy" | "empty" | "invalid" | "unavailable";
  readonly authority: "absent" | "present" | "divergent" | "unavailable";
  readonly eligible: boolean;
  readonly sourceHash?: string;
  readonly bytes?: number;
  readonly summary?: import("./source.ts").MigrationSummary;
  readonly backup: "required" | "complete-required" | "not-applicable";
  readonly blockers: readonly MigrationIssue[];
  readonly warnings: readonly string[];
};
export type MigrationBackup = { format: BackupFormat; file: Blob; password?: string };
export type VerifiedBackup = {
  readonly status: "verified";
  readonly format: BackupFormat;
  readonly fileHash: string;
  readonly sourceHash: string;
  readonly bytes: number;
  readonly receipts: number;
};
export type MigrationApproval = {
  readonly confirmed: true;
  readonly backupSaved: true;
  readonly otherTabsClosed: true;
  readonly transition: "dedicated-session";
  readonly build: string;
};
export type MigrationConfirmation = { readonly operationId: OperationId };
export type MigrationResult =
  | { status: "adopted"; operationId: OperationId; adoption: AdoptionRecord }
  | { status: "divergent" | "verification-pending"; operationId: OperationId; adoption: AdoptionRecord; issue: MigrationIssue }
  | { status: "not-committed" | "unknown" | "other-authority"; operationId: OperationId; storageError?: PersistenceError["code"] };
