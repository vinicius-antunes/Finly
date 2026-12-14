import type { ImportHistory } from "./importer/integration/history.ts";
import type { Porquinhos } from "./porquinho/model.ts";
import type { Investments } from "./investments/model.ts";
import type { LedgerDraft } from "./entry-system/contracts.ts";
import type { Planning } from "./planning/data.ts";
import type { Receipt } from "./receipts/types.ts";

export type Kind = "credit" | "out" | "income" | "reimbursement";
export type Entry = {
  /** UI-only fields from entryViews; never persist adapted rows. */
  ledgerManaged?: boolean;
  ledgerPaidCents?: number;
  id: string;
  description: string;
  amountCents: number;
  period: string;
  legacyKind: Kind;
  accountId: string;
  legacyId?: string;
  category: string;
  owner: string;
  status: string;
  confirmed: boolean;
  note: string;
  groupId?: string | null;
  part?: number;
  parts?: number;
  purchaseId?: string;
  original?: Record<string, unknown>;
};
export type Settings = {
  salary: number;
  reserve: number;
  cushion: number;
  goal: number;
  installmentCap: number;
  dueDay: number;
  cardLabel: string;
  includeExpectedRefunds: boolean;
};
export type Pending = {
  id: string;
  description: string;
  amountCents: number;
  chargedAt?: string;
  note?: string;
  original?: Record<string, unknown>;
};
export type State = {
  importHistory?: ImportHistory;
  experimentalProfile?: "finly-lab-v1";
  porquinhos?: Porquinhos;
  investments?: Investments;
  receipts?: Receipt[];
  entryLedger?: LedgerDraft;
  planning?: Planning;
  version: 2;
  transactions: Entry[];
  settings: Settings;
  invoiceStatuses: Record<string, string>;
  pending: Pending[];
  notificationReads: Record<string, boolean>;
  accounts: { id: string; type: string; name: string }[];
  migration?: { sourceHash: string; at: string; original: unknown };
  revision: number;
};
