import type { Cell, ImportResult, ImportedFile, Point } from "../contracts.ts";
import type { Account, Card, Category } from "../../entry-system/contracts.ts";

export type Confidence = "secure" | "probable" | "insufficient";
export type Source = {
  file: ImportedFile;
  sheet?: { index: number; name: string };
  at?: Point;
  record?: number;
  raw: Cell["value"];
  text?: string;
  cellKind?: Cell["kind"];
  formula?: string;
  numberFormat?: Cell["numberFormat"];
  path?: string[];
};
export type Evidence<T> = { value?: T; confidence: Confidence; reason: string; sources: Source[] };
export type Nature = "income" | "expense" | "card" | "transfer" | "invoice-payment" |
  "reimbursement" | "reversal" | "investment" | "unknown";
export type Field = "description" | "operationDate" | "period" | "invoicePeriod" | "dueDate" |
  "settlementDate" | "amount" | "debit" | "credit" | "currency" | "paymentMethod" | "kind" | "category" |
  "institution" | "account" | "destination" | "card" | "installment" | "part" | "parts" | "status" | "externalId" |
  "interestRate" | "originalAmount" | "reimbursementAmount" | "reimbursementPerson";
export type Mapping = Partial<Record<Field, Evidence<number>>>;
export type Region = {
  id: string;
  file: ImportedFile;
  sheet: NonNullable<Source["sheet"]>;
  headerRows: number[];
  start: Point;
  end: Point;
  hidden: boolean;
  mapping: Mapping;
  /** Text right above the header that names this table, such as a card or account ("VISA - FECHA DIA 06"). */
  title?: Source;
};
export type DateOrder = "dmy" | "mdy";
export type Separators = "comma" | "dot";
export type MappingOverride = {
  fileIndex: number;
  sheetIndex: number;
  /** Zero addresses a headerless table. firstColumn disambiguates side-by-side tables. */
  headerRow: number;
  firstColumn?: number;
  columns?: Partial<Record<Field, number>>;
  dateOrder?: DateOrder;
  decimalSeparator?: Separators;
};
export type Catalog = {
  accounts?: readonly (Pick<Account, "id" | "name" | "archived" | "type"> & { aliases?: readonly string[] })[];
  cards?: readonly (Pick<Card, "id" | "name" | "archived"> & Partial<Pick<Card, "accountId">> & { aliases?: readonly string[] })[];
  categories?: readonly Pick<Category, "id" | "name" | "archived" | "types" | "previousNames">[];
  categoryRules?: readonly { contains: string; categoryId: string }[];
};
export type InterpretationOptions = { catalog?: Catalog; mappings?: readonly MappingOverride[]; today?: string };
export type Candidate = {
  id: string;
  source: Source;
  regionId?: string;
  /** Card row whose sign is opposite to the other rows of its table: a credit, refund or adjustment, not a purchase. */
  creditOnCard?: true;
  /** Day and month known, year not ("13/10", day 5 in the sheet "Outubro"): the person says the year. */
  yearless?: { month: number; day: number };
  fields: {
    description: Evidence<string>;
    amountCents: Evidence<number>;
    currency: Evidence<string>;
    nature: Evidence<Nature>;
    operationDate: Evidence<string>;
    postingDate?: Evidence<string>;
    availabilityDate?: Evidence<string>;
    period: Evidence<string>;
    invoicePeriod: Evidence<string>;
    dueDate: Evidence<string>;
    settlementDate: Evidence<string>;
    status: Evidence<"settled" | "pending" | "cancelled">;
    cardConfirmed?: Evidence<boolean>;
    categoryId: Evidence<string>;
    accountId: Evidence<string>;
    destinationId: Evidence<string>;
    cardId: Evidence<string>;
    installment: Evidence<{ number?: number; count?: number }>;
    institution: Evidence<string>;
  };
  original: Partial<Record<Field, Source>>;
  externalIds: Source[];
  ofxFields?: Source[];
  issues: string[];
  hidden: boolean;
  confidence: Confidence;
  needsReview: boolean;
};
export type PreliminaryTotal = { count: number; signedCents: string; absoluteCents: string };
export type Interpretation = {
  files: { file: ImportedFile; status: ImportResult["status"]; code?: string;
    diagnostics?: Extract<ImportResult, { status: "read" }>["diagnostics"]; omittedDiagnostics?: number }[];
  regions: Region[];
  candidates: Candidate[];
  ignored: { source: Source; reason: string; count?: number }[];
  statements: { source: Source; kind: string; institution?: Source;
    fields: Source[]; balances: Source[] }[];
  periods: { period: string; candidateIds: string[]; totals: Partial<Record<Nature, PreliminaryTotal>> }[];
  years: { year: string; periods: string[]; count: number; totals: Partial<Record<Nature, PreliminaryTotal>> }[];
  totals: Partial<Record<Nature, PreliminaryTotal>>;
  counts: { rowsRead: number; candidates: number; ignored: number; needsReview: number; withoutPeriod: number };
  /** Total line written under a named table compared with the sum of the rows read above it. */
  tableTotals?: { regionId: string; title?: string; declaredCents: number; sumCents: number; rows: number;
    /** Balance carried from another invoice: left out of the import, counted in the sum. */ carriedCents?: number; source: Source }[];
};
export type InterpretationProgress = { file: ImportedFile; rowsProcessed: number };
