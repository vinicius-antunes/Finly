import type { State } from "../state-types.ts";

export type CommitToken = string;
export type OperationId = string;
export type InitialOrigin = "new-installation" | "existing-v2" | "backup";
export type CommitKind = "initialize" | "update" | "restore";

export type CommitReceipt = {
  token: CommitToken;
  operationId: OperationId;
  sequence: number;
  revision: number;
  kind: CommitKind;
};
export type FinancialSnapshot = CommitReceipt & { state: State; origin: InitialOrigin };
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
  "invalid-state": "O estado financeiro é inválido ou pertence a outro perfil.",
  capacity: "O estado excede o limite de 4 MiB do backup JSON.",
  "invalid-metadata": "Os dados de controle do armazenamento são inconsistentes. Consulte um backup para recuperação.",
  "invalid-operation": "O identificador da operação é inválido ou pertence a outro perfil.",
  reused: "O identificador já foi confirmado com outros dados.",
  conflict: "A base mudou. Confira o estado atual e prepare a alteração novamente.",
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
  initialize(state: State, operationId: OperationId, origin: InitialOrigin, signal?: AbortSignal): Promise<CommitResult>;
  commit(state: State, operationId: OperationId, options?: { kind?: "update" | "restore"; signal?: AbortSignal }): Promise<CommitResult>;
  operationStatus(operationId: OperationId): Promise<OperationStatus>;
  diagnostics(): Promise<{ schemaVersion: number; status: "empty" | "ready"; sequence: number }>;
  subscribe(listener: () => void): () => void;
  close(): void;
}
