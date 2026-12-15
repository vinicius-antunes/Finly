import { dateOK } from "../../entry-system/schema.ts";
import { dateInMonth, firstInvoice, monthOffset } from "../../entry-system/credit/dates.ts";
import { checkedSum } from "../../entry-system/finance.ts";
import type { Candidate } from "../interpretation/contracts.ts";
import { key, monetary, rawText } from "../interpretation/normalize.ts";
import type { ConfirmedFields, ImportPreview, ImportSelection, PreviewRow } from "./contracts.ts";
import { activeCash, reviewedFields, rowProblems, type ValidationCatalog } from "./validate.ts";

const associations = { accountId: "account", cardId: "card", categoryId: "category" } as const;
export type Association = keyof typeof associations;
export type AssociationRule = { source: string; value: string | null };
export const associationFields = Object.keys(associations) as Association[];
export type BulkRules = Partial<Record<Association, AssociationRule | readonly AssociationRule[]>> & {
  currency?: "BRL";
  status?: "pending" | "settled";
  settlement?: { mode: "operation" } | { mode: "fixed"; date: string };
  authorizeSettlement?: boolean;
  cardConfirmed?: boolean;
  authorizeCardStatus?: boolean;
  /** Replace the competence of card rows with the invoice calculated from the registered card. */
  invoiceFromCard?: boolean;
  authorizeInvoiceFromCard?: boolean;
  /** Group complete installment sets of one purchase, using the sum of the parts as the purchase value. */
  groupInstallments?: boolean;
  authorizeInstallments?: boolean;
  /** When grouping, derive the cash price from the monthly rate in the source (Price table). */
  interestFromRate?: boolean;
  authorizeInterest?: boolean;
  /** Record reimbursements written in the source as pending amounts owed by the named person. */
  reimbursementsFromSource?: boolean;
  authorizeReimbursements?: boolean;
  /** Existing investment for aplicação and resgate rows that still have none. */
  investmentId?: string;
  review?: boolean;
  remember?: boolean;
};
export type BulkChange = {
  id: string;
  before?: ImportSelection;
  after: ImportSelection;
  fields: (keyof ConfirmedFields)[];
};
export type AssociationCount = AssociationRule & { field: Association; affected: number };
type FieldCounts = Partial<Record<"currency" | "status" | "settlementDate" | "cardConfirmed" | "invoicePeriod" | "purchase" | "interest" | "reimbursement" | "investment", number>>;
export type BulkDraft = {
  /** Interest in grouped purchases: contracted total minus cash price. */
  interestCents?: number;
  changes: Map<string, BulkChange>;
  reviews: Map<string, ImportSelection>;
  preserved: number;
  incompatible: number;
  reviewRequested: number;
  associationCounts: AssociationCount[];
  fieldCounts: FieldCounts;
  conflicts: { field: Association; source: string }[];
};

export const associationSource = (candidate: Candidate, field: Association) =>
  rawText(candidate.original[associations[field]]) ||
    (field === "cardId" && candidate.fields.nature.value === "card" ? rawText(candidate.original.account) : "");

export function canSetCardStatus(candidate: Candidate, fields: ConfirmedFields, edit?: ImportSelection) {
  return fields.nature === "card" && fields.cardConfirmed === undefined && fields.status !== "cancelled" &&
    !fields.settlementDate && !rawText(candidate.original.settlementDate) &&
    !Object.hasOwn(edit?.fields ?? {}, "cardConfirmed") && candidate.original.status?.formula === undefined;
}

const zeroValue = "Valor zerado precisa de revisão.";
const periodAfterPurchase = "A competência financeira informada difere do mês da operação ou do registro bancário.";

/** Invoice competence from the registered card, offset by the installment number when the source has one. */
export function calculatedInvoice(candidate: Candidate, fields: ConfirmedFields, catalog: ValidationCatalog) {
  const card = fields.cardId ? catalog.cards.get(fields.cardId) : undefined;
  const part = candidate.fields.installment.value;
  if (fields.nature !== "card" || !card || card.archived || !card.closingDay || !card.dueDay || !card.onClosingDay ||
    !dateOK(fields.operationDate) || (part && !part.number)) return;
  const period = monthOffset(firstInvoice(card, fields.operationDate).period, (part?.number ?? 1) - 1);
  return { period, dueDate: dateInMonth(period, card.dueDay) };
}

export function invoiceDiverges(candidate: Candidate, fields: ConfirmedFields, catalog: ValidationCatalog) {
  const calculated = calculatedInvoice(candidate, fields, catalog);
  return !!calculated && ((fields.period !== undefined && fields.period !== calculated.period) ||
    (fields.invoicePeriod !== undefined && fields.invoicePeriod !== calculated.period) ||
    (fields.dueDate !== undefined && fields.dueDate !== calculated.dueDate));
}

export const installmentPart = (candidate: Candidate, fields: ConfirmedFields) => {
  const part = candidate.fields.installment.value;
  return fields.nature === "card" && !fields.purchase && part?.number && part.count && part.count > 1 ? part as { number: number; count: number } : undefined;
};

/** Monthly interest rate written as a percentage ("1,99", "1.99%", 1.99). Zero means no interest. */
export function sourceRate(candidate: Candidate) {
  const text = rawText(candidate.original.interestRate).replace(/\s|%/g, "").replace(",", ".");
  if (!text) return;
  const value = /^\d{1,3}(?:\.\d{1,6})?$/.test(text) ? Number(text) : NaN;
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}
/** Cash price written in the source, in cents. */
export function sourceOriginal(candidate: Candidate) {
  if (!rawText(candidate.original.originalAmount)) return;
  const value = monetary(candidate.original.originalAmount).value;
  return value !== undefined && value !== 0 ? Math.abs(value) : null;
}
/** Reimbursement written in the source: a positive amount and a person. Zero or blank means none. */
export function sourceReimbursement(candidate: Candidate) {
  const amount = candidate.original.reimbursementAmount, person = candidate.original.reimbursementPerson;
  const text = rawText(amount);
  if (!text || /^0+(?:[.,]0+)?$/.test(text)) return;
  const cents = monetary(amount).value;
  const personLabel = rawText(person).replace(/\s+/g, " ");
  return cents !== undefined && cents !== 0 && personLabel && personLabel.length <= 100
    ? { personLabel, amountCents: Math.abs(cents) } : null;
}
const companionKey = (fields: ConfirmedFields) =>
  JSON.stringify([fields.nature, fields.cardId ?? fields.accountId ?? "", fields.operationDate, key(fields.description ?? "")]);

/** Present value of the parts at a monthly rate, first part one month after the purchase (Price table). */
export function priceOriginal(parts: readonly { number: number; cents: number }[], percent: number) {
  const rate = percent / 100;
  return Math.round(parts.reduce((total, part) => total + part.cents / (1 + rate) ** part.number, 0));
}

export function isBulkEligible(candidate: Candidate, fields: ConfirmedFields, report?: PreviewRow) {
  const { nature, status } = fields;
  const { currency, installment } = candidate.fields;
  // Card installments stay eligible: the ledger still requires every part of the purchase before recording.
  return !candidate.hidden && (nature === "expense" || nature === "income" || nature === "card") &&
    (!installment.sources.length || nature === "card") && status !== "cancelled" && (!currency.value || currency.value === "BRL") &&
    (!report || report.duplicate.status === "new") &&
    !candidate.ofxFields?.some(field => ["CORRECTFITID", "REVERSALFITID"].includes(field.path?.at(-1) ?? ""));
}

function indexAssociations(rules: BulkRules) {
  const byField = new Map<Association, Map<string, AssociationCount | null>>();
  const associationCounts: AssociationCount[] = [];
  const conflicts: BulkDraft["conflicts"] = [];
  for (const field of associationFields) {
    const configured = rules[field];
    if (!configured) continue;
    const list = "source" in configured ? [configured] : configured;
    const entries = new Map<string, AssociationCount | null>();
    byField.set(field, entries);
    for (const rule of list) {
      const previous = entries.get(rule.source);
      if (previous === null || previous?.value === rule.value) continue;
      const count = { ...rule, field, affected: 0 };
      associationCounts.push(count);
      if (previous) {
        entries.set(rule.source, null);
        conflicts.push({ field, source: rule.source });
      } else entries.set(rule.source, count);
    }
  }
  return { byField, associationCounts, conflicts };
}

export function prepareBulkDraft(candidates: readonly Candidate[], rules: BulkRules,
  edits: ReadonlyMap<string, ImportSelection>, manual: ReadonlyMap<string, ReadonlySet<keyof ConfirmedFields>>,
  catalog: ValidationCatalog, reports: ReadonlyMap<string, PreviewRow>, today: string): BulkDraft {
  const { byField, associationCounts, conflicts } = indexAssociations(rules);
  const fieldCounts: FieldCounts = {};
  const draft: BulkDraft = { changes: new Map(), reviews: new Map(), preserved: 0, incompatible: 0, reviewRequested: 0,
    associationCounts, fieldCounts, conflicts };
  // A source can have only one destination within each field in a given preview.
  if (conflicts.length) return draft;
  const authorizes = rules.authorizeSettlement === true;
  const installmentGroups = new Map<string, { id: string; number: number; count: number; cents: number;
    rate?: number | null; original?: number | null }[]>();
  const counted = new Map<string, "preserved" | "incompatible">();
  // A zero-value row that only repeats a purchase to name another person attaches to the one row with the purchase value.
  const companions = new Map<string, string[]>();
  if (rules.reimbursementsFromSource && rules.authorizeReimbursements) for (const candidate of candidates) {
    const fields = reviewedFields(candidate, edits.get(candidate.id) ?? { candidateId: candidate.id });
    if (fields.amountCents) companions.set(companionKey(fields), [...companions.get(companionKey(fields)) ?? [], candidate.id]);
  }
  for (const candidate of candidates) {
    const id = candidate.id, source = candidate.fields;
    const before = edits.get(id), previous = before ?? { candidateId: id };
    const f = reviewedFields(candidate, previous);
    const cash = f.nature === "expense" || f.nature === "income";
    if (rules.review && !before?.reviewed) draft.reviewRequested++;
    if (f.nature === "investment" && rules.investmentId && !candidate.hidden) {
      const item = catalog.investments.get(rules.investmentId);
      if (before?.reviewed || f.investmentId || manual.get(id)?.has("investmentId")) draft.preserved++;
      else if (!item || item.archived) draft.incompatible++;
      else {
        const next = { ...previous, fields: { ...previous.fields, investmentId: item.id }, allowSimilar: undefined };
        draft.changes.set(id, { id, before, after: next, fields: ["investmentId"] });
        fieldCounts.investment = (fieldCounts.investment ?? 0) + 1;
      }
      continue;
    }
    if (!isBulkEligible(candidate, f, reports.get(id))) {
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

    for (const [name, entries] of byField) {
      if (locked?.has(name) || f[name] !== undefined || Object.hasOwn(previous.fields ?? {}, name)) continue;
      const rule = entries.get(associationSource(candidate, name));
      if (!rule) continue;
      if (name === "accountId" && cash && rule.value && activeCash(catalog, rule.value)) {
        set("accountId", rule.value);
      } else if (name === "cardId" && f.nature === "card" && rule.value) {
        const card = catalog.cards.get(rule.value);
        const account = card && catalog.accounts.get(card.accountId);
        if (!card || card.archived || account?.type !== "credit_card" || account.archived ||
            (f.accountId !== undefined && f.accountId !== card.accountId) ||
            (f.accountId === undefined && (locked?.has("accountId") || Object.hasOwn(previous.fields ?? {}, "accountId") ||
              (associationSource(candidate, "accountId") &&
                associationSource(candidate, "accountId") !== rule.source)))) {
          incompatible = true;
          continue;
        }
        set("cardId", card.id);
        if (f.accountId === undefined) set("accountId", card.accountId);
      } else if (name === "categoryId") {
        const category = rule.value && catalog.categories.get(rule.value);
        if (rule.value === null || (category && !category.archived && category.types.some(type => type === f.nature)))
          set("categoryId", rule.value);
        else { incompatible = true; continue; }
      } else { incompatible = true; continue; }
      rule.affected++;
    }

    if (rules.currency && !locked?.has("currency")) {
      if (source.currency.value && source.currency.value !== "BRL") incompatible = true;
      else if (source.currency.confidence !== "secure" && previous.fields?.currency !== "BRL") set("currency", "BRL");
    }

    if (rules.authorizeCardStatus && typeof rules.cardConfirmed === "boolean" && !locked?.has("cardConfirmed") &&
      canSetCardStatus(candidate, f, before)) set("cardConfirmed", rules.cardConfirmed);

    if (rules.invoiceFromCard && rules.authorizeInvoiceFromCard && f.nature === "card") {
      const calculated = calculatedInvoice(candidate, f, catalog);
      if (!calculated || locked?.has("period") || locked?.has("invoicePeriod") || locked?.has("dueDate")) incompatible = true;
      else if (invoiceDiverges(candidate, f, catalog)) {
        if (f.period !== undefined && f.period !== calculated.period) set("period", calculated.period);
        if (f.invoicePeriod !== undefined && f.invoicePeriod !== calculated.period) set("invoicePeriod", calculated.period);
        if (f.dueDate !== undefined && f.dueDate !== calculated.dueDate) set("dueDate", calculated.dueDate);
      }
    }

    const part = installmentPart(candidate, f);
    if (rules.groupInstallments && rules.authorizeInstallments && part && !locked?.has("purchase")) {
      if (!f.cardId || !dateOK(f.operationDate) || f.amountCents === undefined) incompatible = true;
      else {
        const group = JSON.stringify([f.cardId, f.operationDate, key(f.description ?? ""), part.count]);
        installmentGroups.set(group, [...installmentGroups.get(group) ?? [],
          { id, number: part.number, count: part.count, cents: Math.abs(f.amountCents),
            rate: sourceRate(candidate), original: sourceOriginal(candidate) }]);
      }
    }

    const owed = rules.reimbursementsFromSource && rules.authorizeReimbursements ? sourceReimbursement(candidate) : undefined;
    if (owed === null || (owed && (locked?.has("reimbursement") || (f.nature !== "card" && f.nature !== "expense")))) incompatible = true;
    else if (owed && !f.reimbursement) {
      if (f.amountCents === 0) {
        const matches = companions.get(companionKey(f)) ?? [];
        if (matches.length === 1 && !locked?.has("reimbursementOf")) {
          set("reimbursementOf", matches[0]);
          set("reimbursement", owed);
        } else incompatible = true;
      } else set("reimbursement", owed);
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
    if (fields.length) {
      draft.changes.set(id, { id, before, after: next, fields });
      for (const field of ["currency", "status", "settlementDate", "cardConfirmed", "invoicePeriod", "reimbursement"] as const)
        if (field === "invoicePeriod" ? fields.some(name => name === "period" || name === "invoicePeriod" || name === "dueDate") : fields.includes(field))
          fieldCounts[field] = (fieldCounts[field] ?? 0) + 1;
    }

    if (rules.review && !manual.has(id)) {
      const resolved = new Set<string>();
      if (next.fields?.currency === "BRL" && source.currency.value === "BRL") resolved.add(source.currency.reason);
      for (const field of associationFields) {
        if (next.fields?.[field] !== undefined) resolved.add(source[field].reason);
      }
      const authorizedCard = typeof next.fields?.cardConfirmed === "boolean" && source.cardConfirmed?.confidence !== "secure" &&
        candidate.original.status?.formula === undefined;
      if (authorizedCard) resolved.add(source.status.reason);
      if (next.fields?.reimbursementOf) resolved.add(zeroValue);
      // On a card, a competence after the purchase month is expected when it matches the invoice of the registered card.
      if (f.nature === "card" && f.period !== undefined && f.period === calculatedInvoice(candidate, f, catalog)?.period)
        resolved.add(periodAfterPurchase);
      const cardEvidence = f.nature === "card" &&
        (authorizedCard || (source.cardConfirmed?.confidence === "secure" && f.cardConfirmed === source.cardConfirmed.value)) &&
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
      const bucket = incompatible || rules.review ? "incompatible" : "preserved";
      draft[bucket]++;
      counted.set(id, bucket);
    }
  }
  // Only complete sets with each part number exactly once become one purchase. Anything else stays for individual review.
  for (const [group, parts] of installmentGroups) {
    const count = parts[0].count;
    const numbers = new Set(parts.map(part => part.number));
    const total = checkedSum(parts.map(part => part.cents));
    const originals = new Set(parts.flatMap(part => part.original === undefined ? [] : [part.original]));
    const rates = new Set(parts.flatMap(part => part.rate === undefined ? [] : [part.rate]));
    const [written] = originals, [rate] = rates;
    const byRate = !originals.size && rules.interestFromRate === true && rules.authorizeInterest === true && rates.size > 0;
    // A written cash price wins over the rate. Divergent or impossible values never become a purchase.
    if (parts.length !== count || numbers.size !== count || parts.some(part => part.number < 1 || part.number > count) ||
      (originals.size && (originals.size !== 1 || written === null || written > total)) ||
      (byRate && (rates.size !== 1 || rate === null))) {
      for (const { id } of parts) if (counted.get(id) === "preserved") {
        draft.preserved--;
        draft.incompatible++;
        counted.set(id, "incompatible");
      }
      continue;
    }
    const originalCents = written ?? (byRate && rate ? priceOriginal(parts, rate) : total);
    if (originalCents < total) {
      fieldCounts.interest = (fieldCounts.interest ?? 0) + 1;
      draft.interestCents = (draft.interestCents ?? 0) + total - originalCents;
    }
    const purchase = { key: "importacao:" + group, originalCents };
    for (const { id } of parts) {
      const change = draft.changes.get(id);
      const after = change?.after ?? edits.get(id) ?? { candidateId: id };
      const next = { ...after, fields: { ...after.fields, purchase }, allowSimilar: undefined, acceptInvoicePeriod: undefined };
      const bucket = counted.get(id);
      if (bucket) draft[bucket]--;
      draft.changes.set(id, { id, before: edits.get(id), after: next, fields: [...change?.fields ?? [], "purchase"] });
      const review = draft.reviews.get(id);
      if (review) draft.reviews.set(id, { ...review, fields: { ...review.fields, purchase } });
      fieldCounts.purchase = (fieldCounts.purchase ?? 0) + 1;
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
    individualReview: draft.reviewRequested - reviewed, reviewed,
    associationCounts: draft.associationCounts, fieldCounts: draft.fieldCounts, conflicts: draft.conflicts,
    interestCents: draft.interestCents ?? 0 };
}
