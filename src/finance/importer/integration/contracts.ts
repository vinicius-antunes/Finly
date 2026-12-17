import type { State } from "../../model.ts";
import type { LedgerDraft } from "../../entry-system/contracts.ts";
import type { Candidate, Interpretation, Nature } from "../interpretation/contracts.ts";
import type { ImportTarget } from "./history.ts";

export type ConfirmedFields = {
  description?: string;
  currency?: string;
  nature?: Nature;
  amountCents?: number;
  accountId?: string;
  destinationId?: string;
  categoryId?: string | null;
  cardId?: string;
  operationDate?: string;
  period?: string;
  invoicePeriod?: string;
  dueDate?: string;
  settlementDate?: string;
  status?: "pending" | "settled" | "cancelled";
  cardConfirmed?: boolean;
  invoiceId?: string;
  advance?: boolean;
  reversesId?: string;
  reimbursementOperationId?: string;
  purchase?: { key: string; originalCents: number };
  /** Amount another person owes for this purchase, recorded as a pending reimbursement. */
  reimbursement?: { personLabel: string; amountCents: number };
  /** A row without its own value that only carries a reimbursement of another candidate's purchase. */
  reimbursementOf?: string;
  /** Existing investment that receives an aplicação or pays a resgate. */
  investmentId?: string;
  investmentKind?: "deposit" | "withdrawal";
  /** A part ("03/04") read from one invoice without the other parts: recorded only as the charge of that invoice. */
  standalonePart?: true;
};
export type ImportSelection = {
  candidateId: string;
  fields?: ConfirmedFields;
  reviewed?: true;
  allowSimilar?: true;
  acceptInvoicePeriod?: true;
  pairedCandidateId?: string;
};
export type Duplicate = {
  status: "new" | "possible" | "proven" | "conflict";
  reason?: string;
  ids?: string[];
};
export type PreviewRow = {
  candidateId: string;
  status: "ready" | "blocked" | "ignored";
  duplicate: Duplicate;
  relatedCandidateIds?: string[];
  issues: string[];
  targets?: ImportTarget[];
};
export type FinancialAppend = Partial<Pick<LedgerDraft, "operations" | "settlements" | "transfers" |
  "purchases" | "invoicePayments" | "claims" | "invoices" | "agreements">>;
export type ImportRequest = { interpretation: Interpretation; selection: ImportSelection[]; inspectOnly?: true; at: string; signal?: AbortSignal };
export type Impact = {
  periods: { period: string; income: number; expectedIncome: number; expenses: number; cash: number; projections: number; reimbursements: number;
    invoices: number; pendingReimbursements: number }[];
  years: { year: string; income: string; expenses: string; cash: string; invoices: string; reimbursements: string }[];
  accounts: { accountId: string; cents: number }[];
  invoices: { invoiceId: string; billed: number; paid: number; remaining: number }[];
  transfers: number;
  settlements: number;
  invoicePayments: number;
  /** Change in the informed balance of Investimentos, in cents. Never income or expense. */
  investments?: number;
};
export type ImportPreview = {
  revision: number;
  sessionId?: string;
  rows: PreviewRow[];
  /** Financial eligibility of the selection, independent of the persistence gate. */
  canConfirm: boolean;
  persistence?: { available: true } | { available: false; reason: string };
  issues: string[];
  operations: FinancialAppend;
  impact?: Impact;
  capacity?: { jsonBytes: number; jsonLimit: number; zipBytes?: number; zipLimit: number; encryptedLimit: number };
};
export type PreparedCandidate = { candidate: Candidate; selected: ImportSelection; fields: ConfirmedFields; row: PreviewRow };
export type SimulatedImport = { preview: ImportPreview; next?: State };
