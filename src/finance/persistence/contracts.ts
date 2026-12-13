import type { State } from "../state-types.ts";
import type { PendingReceipt } from "../receipts/types.ts";

export type CommitToken = string;
export type OperationId = string;
export type InitialOrigin = "new-installation" | "existing-v2" | "backup";
export type CommitKind = "initialize" | "update" | "restore";
export type BackupFormat = "json" | "zip" | "finly";
export type AdoptionEvidence = {
  version: 1;
  profile: "stable" | "finly-lab-v1";
  sourceHash: string;
  backupHash: string;
  backupFormat: BackupFormat;
  build: string;
  transition: "dedicated-session";
};
export type AdoptionRecord = AdoptionEvidence & {
  initial: CommitReceipt;
  stateHash: string;
  blocked: boolean;
};
export type AdoptionOptions = {
  evidence: AdoptionEvidence;
  /** Recheck the synchronous source immediately before enqueuing the initial commit. */
  sourceIsCurrent(): boolean;
  receipts?: PendingReceipt[];
  recovery?: RecoveryPoint;
};
export type RecoveryPoint = { raw: string; at: string; reason: "restauração" | "limpeza"; state: State };
export type WriteOptions = {
  kind?: "update" | "restore";
  signal?: AbortSignal;
  receipts?: PendingReceipt[];
  recovery?: RecoveryPoint;
  sourceIsCurrent?: () => boolean;
};

export type CommitReceipt = {
  token: CommitToken;
  operationId: OperationId;
  sequence: number;
  revision: number;
  kind: CommitKind;
};
export type FinancialSnapshot = CommitReceipt & { state: State; origin: InitialOrigin; adoption?: AdoptionRecord };
export type OperationStatus =
  | { status: "confirmed"; receipt: CommitReceipt }
  | { status: "unconfirmed" | "not-committed" | "unknown" };
export type CommitResult = { receipt: CommitReceipt; replayed: boolean };

const messages = {
  unavailable: "O IndexedDB está indisponível. Verifique o armazenamento do navegador.",
  blocked: "Outra aba está bloqueando a abertura do armazenamento. Feche as outras abas do Finly e tente novamente.",
  closed: "A conexão com o armazenamento foi encerrada. Abra novamente e confira a operação.",
  "incompatible-schema": "A versão do armazenamento precisa de uma versão compatível do Finly.",
  quota: "Espaço insuficiente para gravar. Exporte um backup e libere espaço.",
  aborted: "A transação foi interrompida. Confira se a operação foi registrada antes de tentar novamente.",
  "outcome-unknown": "A última gravação ainda precisa ser conferida. Reabra o Finly para consultar o recibo antes de tentar de novo.",
  "invalid-state": "O estado financeiro é inválido ou pertence a outro perfil.",
  capacity: "O estado excede o limite de armazenamento desta base.",
  "invalid-metadata": "Os dados de controle do armazenamento são inconsistentes. Consulte um backup para recuperação.",
  "receipt-missing": "Há comprovantes ausentes nesta base. Confira um backup ZIP ou .finly para recuperação.",
  "receipt-corrupt": "Há comprovantes com integridade inválida. Preserve a base e confira um backup completo.",
  "invalid-operation": "O identificador da operação é inválido ou pertence a outro perfil.",
  reused: "O identificador já foi confirmado com outros dados.",
  conflict: "A base mudou. Confira o estado atual e prepare a alteração novamente.",
  "source-changed": "A origem da migração mudou. Preserve as duas bases e confira a divergência.",
  "source-unavailable": "A origem da migração ficou indisponível. Confira o armazenamento antes de continuar.",
  "invalid-revision": "Selecione uma restauração explícita para substituir por uma revisão anterior.",
} as const;

export class PersistenceError extends Error {
  readonly code: keyof typeof messages;

  constructor(code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PersistenceError";
    this.code = code;
  }
}

export interface FinancialPersistence {
  read(): Promise<FinancialSnapshot | null>;
  initialize(state: State, operationId: OperationId, origin: InitialOrigin, signal?: AbortSignal, adoption?: AdoptionOptions): Promise<CommitResult>;
  blockAdoption(token: CommitToken): Promise<void>;
  commit(state: State, operationId: OperationId, options?: WriteOptions): Promise<CommitResult>;
  receiptFiles(): Promise<{ hash: string; blob: Blob }[]>;
  receiptFile(hash: string): Promise<Blob | undefined>;
  recoveryPoint(): Promise<RecoveryPoint | null>;
  cleanOrphans(expected: CommitToken): Promise<void>;
  operationStatus(operationId: OperationId): Promise<OperationStatus>;
  diagnostics(): Promise<{ schemaVersion: number; status: "empty" | "ready"; sequence: number }>;
  subscribe(listener: () => void): () => void;
  close(): void;
}
