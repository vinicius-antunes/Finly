import type { ImportResult } from "../contracts.ts";
import { associationSource, prepareBulkDraft, type BulkChange, type BulkRules } from "../integration/bulk.ts";
import type { ConfirmedFields, ImportSelection } from "../integration/contracts.ts";
import { reviewedFields, type ValidationCatalog } from "../integration/validate.ts";
import type { Interpretation, Candidate } from "../interpretation/contracts.ts";
import { key, rawText } from "../interpretation/normalize.ts";
import { defaultFields, preferenceHash, structureOf, type BulkScope, type Rule } from "./local.ts";

type Context = Omit<BulkScope, "sources">;

export async function bulkContexts(interpretation: Interpretation, files: ImportResult[]) {
  const contexts = new Map<string, Context>();
  const byFile = new Map(files.map(file => [file.file.index, file]));
  const candidates = new Map<string, Candidate[]>();
  for (const row of interpretation.candidates) {
    if (!row.regionId) continue;
    const group = candidates.get(row.regionId) ?? [];
    group.push(row);
    candidates.set(row.regionId, group);
  }
  for (const region of interpretation.regions) {
    const file = byFile.get(region.file.index);
    if (region.hidden || !region.headerRows.length || file?.status !== "read" || file.content.format === "ofx") continue;
    const sheet = file.content.sheets.find(sheet => sheet.index === region.sheet.index);
    if (!sheet) continue;
    const identities = new Set<string>();
    for (const row of candidates.get(region.id) ?? []) {
      for (const field of ["institution", "account", "card"] as const) {
        const original = key(rawText(row.original[field]));
        if (original) identities.add(field + ":" + original);
      }
    }
    if (!identities.size) continue;
    const structure = await structureOf(region, sheet).catch(() => undefined);
    if (!structure) continue;
    const origin = await preferenceHash([file.content.format, [...identities].sort()]);
    contexts.set(region.id, { structure, origin });
  }
  return contexts;
}

export async function rulesFromBulk(changes: readonly BulkChange[], candidates: ReadonlyMap<string, Candidate>,
  contexts: ReadonlyMap<string, Context>) {
  const unique = new Map<string, Rule>();
  const hashes = new Map<string, Promise<string>>();
  for (const change of changes) {
    const candidate = candidates.get(change.id);
    const context = candidate?.regionId && contexts.get(candidate.regionId);
    if (!candidate || !context) continue;
    const sources: BulkScope["sources"] = {};
    const defaults: Rule["defaults"] = {};
    for (const field of defaultFields) {
      const original = key(associationSource(candidate, field));
      const target = change.after.fields?.[field];
      if (!original || !target || !change.fields.includes(field)) continue;
      const source = hashes.get(original) ?? preferenceHash(original);
      hashes.set(original, source);
      sources[field] = await source;
      defaults[field] = target;
    }
    const currency = change.fields.includes("currency") && change.after.fields?.currency === "BRL" ? "BRL" : undefined;
    if (!Object.keys(defaults).length && !currency) continue;
    const scope = { ...context, sources };
    const signature = JSON.stringify([scope, defaults, currency]);
    if (unique.has(signature)) continue;
    unique.set(signature, { id: await preferenceHash(signature), name: "Configuração coletiva", enabled: true, defaults, scope, currency });
  }
  return [...unique.values()];
}

export async function reuseBulkRules(rules: readonly Rule[], interpretation: Interpretation, contexts: ReadonlyMap<string, Context>,
  edits: ReadonlyMap<string, ImportSelection>, manual: ReadonlyMap<string, ReadonlySet<keyof ConfirmedFields>>,
  catalog: ValidationCatalog, today: string, signal?: AbortSignal) {
  const result = new Map(edits);
  const conflicts = new Set<string>();
  const byContext = new Map<string, Rule[]>();
  for (const rule of rules) {
    if (!rule.enabled || !rule.scope) continue;
    const scope = rule.scope.structure + rule.scope.origin;
    const group = byContext.get(scope) ?? [];
    group.push(rule);
    byContext.set(scope, group);
  }
  const hashes = new Map<string, Promise<string>>();
  for (const row of interpretation.candidates) {
    signal?.throwIfAborted();
    const context = row.regionId && contexts.get(row.regionId);
    const existing = edits.get(row.id);
    if (!context || existing?.reviewed) continue;
    const matches = byContext.get(context.structure + context.origin);
    if (!matches) continue;
    const current = reviewedFields(row, existing ?? { candidateId: row.id });
    const rules: BulkRules = {};
    for (const field of defaultFields) {
      if (current[field] !== undefined || Object.hasOwn(existing?.fields ?? {}, field)) continue;
      const original = associationSource(row, field), normalized = key(original);
      if (!normalized) continue;
      const hash = hashes.get(normalized) ?? preferenceHash(normalized);
      hashes.set(normalized, hash);
      const source = await hash;
      const options = new Set(matches.flatMap(rule => rule.scope?.sources[field] === source && rule.defaults[field] ?
        [rule.defaults[field]!] : []));
      if (options.size === 1) rules[field] = { source: original, value: [...options][0] };
      if (options.size > 1) conflicts.add(row.id);
    }
    if (!Object.hasOwn(existing?.fields ?? {}, "currency") && matches.some(rule => rule.currency === "BRL")) rules.currency = "BRL";
    // A card association also fills its account and must respect an explicit empty choice.
    if (current.accountId === undefined && Object.hasOwn(existing?.fields ?? {}, "accountId")) delete rules.cardId;
    const change = prepareBulkDraft([row], rules, edits, manual, catalog, new Map(), today).changes.get(row.id);
    if (change) result.set(row.id, change.after);
  }
  return { edits: result, conflicts };
}
