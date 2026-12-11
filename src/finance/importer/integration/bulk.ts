import { dateOK } from "../../entry-system/schema.ts";
import type { Candidate } from "../interpretation/contracts.ts";
import { rawText } from "../interpretation/normalize.ts";
import type { ConfirmedFields, ImportPreview, ImportSelection, PreviewRow } from "./contracts.ts";
import { activeCash, reviewedFields, rowProblems, type ValidationCatalog } from "./validate.ts";

const associations = { accountId: "account", cardId: "card", categoryId: "category" } as const;
export type Association = keyof typeof associations;
type AssociationRule = { source: string; value: string | null };
export type BulkRules = Partial<Record<Association, AssociationRule>> & {
  currency?: "BRL";
  status?: "pending" | "settled";
  settlement?: { mode: "operation" } | { mode: "fixed"; date: string };
  authorizeSettlement?: boolean;
  review?: boolean;
  remember?: boolean;
};
export type BulkChange = {
  id: string;
  before?: ImportSelection;
  after: ImportSelection;
  fields: (keyof ConfirmedFields)[];
};
export type BulkDraft = {
  changes: Map<string, BulkChange>;
  reviews: Map<string, ImportSelection>;
  preserved: number;
  incompatible: number;
  reviewRequested: number;
};

export const associationSource = (candidate: Candidate, field: Association) =>
  rawText(candidate.original[associations[field]]);

export function prepareBulkDraft(candidates: readonly Candidate[], rules: BulkRules,
  edits: ReadonlyMap<string, ImportSelection>, manual: ReadonlyMap<string, ReadonlySet<keyof ConfirmedFields>>,
  catalog: ValidationCatalog, reports: ReadonlyMap<string, PreviewRow>, today: string): BulkDraft {
  const draft: BulkDraft = { changes: new Map(), reviews: new Map(), preserved: 0, incompatible: 0, reviewRequested: 0 };
  const authorizes = rules.authorizeSettlement === true;
  for (const candidate of candidates) {
    const id = candidate.id, source = candidate.fields;
    const before = edits.get(id), previous = before ?? { candidateId: id };
    const f = reviewedFields(candidate, previous);
    const cash = f.nature === "expense" || f.nature === "income";
    const duplicate = reports.get(id)?.duplicate.status;
    if (rules.review && !before?.reviewed) draft.reviewRequested++;
    if (candidate.hidden || !(cash || f.nature === "card") || source.installment.sources.length ||
        f.status === "cancelled" || (source.currency.value && source.currency.value !== "BRL") ||
        (duplicate && duplicate !== "new") ||
        candidate.ofxFields?.some(field => ["CORRECTFITID", "REVERSALFITID"].includes(field.path?.at(-1) ?? ""))) {
      draft.incompatible++;
      continue;
    }
    if (before?.reviewed) {
      draft.preserved++;
      continue;
    }
    const fields: (keyof ConfirmedFields)[] = [];
    const patch: ConfirmedFields = { ...previous.fields };
    let incompatible = false;
    const locked = manual.get(id);
    function set<K extends keyof ConfirmedFields>(name: K, value: ConfirmedFields[K]) {
      f[name] = value;
      patch[name] = value;
      fields.push(name);
    }

    for (const name of Object.keys(associations) as Association[]) {
      const rule = rules[name];
      if (!rule || locked?.has(name) || f[name] !== undefined || associationSource(candidate, name) !== rule.source) continue;
      if (name === "accountId" && cash && rule.value && activeCash(catalog, rule.value)) {
        set("accountId", rule.value);
      } else if (name === "cardId" && f.nature === "card" && rule.value) {
        const card = catalog.cards.get(rule.value);
        const account = card && catalog.accounts.get(card.accountId);
        if (!card || card.archived || account?.type !== "credit_card" || account.archived ||
            (f.accountId !== undefined && f.accountId !== card.accountId) ||
            (f.accountId === undefined && (locked?.has("accountId") || associationSource(candidate, "accountId")))) {
          incompatible = true;
          continue;
        }
        set("cardId", card.id);
        if (f.accountId === undefined) set("accountId", card.accountId);
      } else if (name === "categoryId") {
        const category = rule.value && catalog.categories.get(rule.value);
        if (rule.value === null || (category && !category.archived && category.types.some(type => type === f.nature)))
          set("categoryId", rule.value);
        else incompatible = true;
      } else incompatible = true;
    }

    if (rules.currency && !locked?.has("currency")) {
      if (source.currency.value && source.currency.value !== "BRL") incompatible = true;
      else if (source.currency.confidence !== "secure" && previous.fields?.currency !== "BRL") set("currency", "BRL");
    }

    const protectsDate = locked?.has("settlementDate") || f.settlementDate !== undefined ||
      !!rawText(candidate.original.settlementDate);
    const canSetStatus = cash && !locked?.has("status") && f.status === undefined &&
      typeof candidate.original.status?.raw !== "boolean" && !rawText(candidate.original.status);
    const date = rules.settlement?.mode === "operation"
      ? (source.operationDate.confidence === "secure" && f.operationDate === source.operationDate.value ? f.operationDate : undefined)
      : rules.settlement?.date;
    const validDate = dateOK(date) && dateOK(f.operationDate) && date >= f.operationDate && date <= today;
    const existingDateOK = dateOK(f.settlementDate) && dateOK(f.operationDate) &&
      f.settlementDate >= f.operationDate && f.settlementDate <= today;
    if (rules.status && canSetStatus) {
      if (rules.status === "pending" && f.settlementDate === undefined && !rawText(candidate.original.settlementDate))
        set("status", "pending");
      else if (rules.status === "settled" && authorizes && (existingDateOK || (!protectsDate && validDate)))
        set("status", "settled");
      else incompatible = true;
    } else if (rules.status && !cash) incompatible = true;
    if (rules.settlement && !protectsDate) {
      if (cash && f.status === "settled" && authorizes && validDate) set("settlementDate", date);
      else incompatible = true;
    }

    const next = fields.length ? { ...previous, fields: patch, allowSimilar: undefined, acceptInvoicePeriod: undefined } : previous;
    if (fields.length) draft.changes.set(id, { id, before, after: next, fields });

    if (rules.review && !manual.has(id)) {
      const resolved = new Set<string>();
      if (next.fields?.currency === "BRL" && source.currency.value === "BRL") resolved.add(source.currency.reason);
      for (const field of Object.keys(associations) as Association[]) {
        if (next.fields?.[field] !== undefined) resolved.add(source[field].reason);
      }
      const cardEvidence = f.nature === "card" && source.cardConfirmed?.confidence === "secure" &&
        f.cardConfirmed === source.cardConfirmed.value && source.cardConfirmed.value !== undefined &&
        (!rawText(candidate.original.invoicePeriod) || source.invoicePeriod.confidence === "secure");
      const facts = [source.description, source.amountCents, source.nature, source.operationDate, source.period];
      const reviewed = { ...next, reviewed: true as const, allowSimilar: undefined, acceptInvoicePeriod: undefined };
      if ((cash || cardEvidence) && facts.every(item => item.confidence === "secure") &&
          (source.currency.confidence === "secure" || resolved.has(source.currency.reason)) &&
          candidate.issues.every(issue => resolved.has(issue)) &&
          !rowProblems({ candidate, selected: reviewed, fields: f }, catalog, today).length)
        draft.reviews.set(id, reviewed);
    }
    if (!fields.length && !draft.reviews.has(id)) {
      if (incompatible || rules.review) draft.incompatible++;
      else draft.preserved++;
    }
  }
  return draft;
}

export function finishBulkDraft(draft: BulkDraft, preview: ImportPreview | undefined,
  edits: ReadonlyMap<string, ImportSelection>) {
  const reviewRows = new Map(preview?.rows.map(row => [row.candidateId, row]));
  const related = new Set(preview?.rows.flatMap(row => row.relatedCandidateIds ?? []));
  const changes = new Map(draft.changes);
  let incompatible = draft.incompatible;
  let reviewed = 0;
  for (const [id, after] of draft.reviews) {
    const row = reviewRows.get(id);
    const change = changes.get(id);
    if (preview && !preview.issues.length && row?.status === "ready" && row.duplicate.status === "new" && !related.has(id)) {
      changes.set(id, { id, before: edits.get(id), after, fields: change?.fields ?? [] });
      reviewed++;
    } else if (!change) incompatible++;
  }
  return { changes: [...changes.values()], preserved: draft.preserved, incompatible,
    individualReview: draft.reviewRequested - reviewed, reviewed };
}
