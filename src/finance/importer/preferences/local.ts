import { profileStorage } from "../../../experimental/profile.ts";
import type { State } from "../../model.ts";
import { digest } from "../../receipts/model.ts";
import type { Candidate, Field, MappingOverride, Nature, Region } from "../interpretation/contracts.ts";
import type { Sheet } from "../contracts.ts";
import { key, rawText } from "../interpretation/normalize.ts";

export type Defaults = { categoryId?: string; accountId?: string; cardId?: string };
export const defaultFields = ["categoryId", "accountId", "cardId"] as const;
export type BulkScope = { structure: string; origin: string; sources: Partial<Record<keyof Defaults, string>> };
export type Rule = { id: string; name: string; enabled: boolean; defaults: Defaults; scope?: BulkScope; currency?: "BRL" };
export type Template = { id: string; name: string; structure: string; width: number; columns: Partial<Record<Field, number>>;
  dateOrder?: MappingOverride["dateOrder"]; decimalSeparator?: MappingOverride["decimalSeparator"]; defaults: Defaults; institution?: string;
  disabled?: boolean; lastUsed?: number; lastOrigin?: string };
export type Preferences = { version: 1; enabled: boolean; rules: Rule[]; templates: Template[] };

const storageKey = "finly-importer-preferences";
const empty: Preferences = { version: 1, enabled: false, rules: [], templates: [] };
const fields = new Set(["description", "operationDate", "period", "invoicePeriod", "dueDate", "settlementDate", "amount", "debit", "credit",
  "currency", "paymentMethod", "kind", "category", "institution", "account", "destination", "card", "installment", "part", "parts", "status", "externalId", "interestRate", "originalAmount", "reimbursementAmount", "reimbursementPerson"]);
export const preferenceHash = (value: unknown) => digest(new TextEncoder().encode(JSON.stringify(value)));
const validString = (value: unknown, limit: number) => typeof value === "string" && value.trim() && value.length <= limit;
const hex = (value: unknown) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const validDefaults = (value: Defaults) => value && typeof value === "object" && !Array.isArray(value) && Object.entries(value)
  .every(([field, id]) => defaultFields.some(key => key === field) && validString(id, 200));
const validScope = (scope: BulkScope) => scope && hex(scope.structure) && hex(scope.origin) &&
  scope.sources && typeof scope.sources === "object" && !Array.isArray(scope.sources) &&
  Object.entries(scope.sources).every(([field, source]) => defaultFields.some(key => key === field) && hex(source));

function validatePreferences(value: Preferences) {
  if (value?.version !== 1 || typeof value.enabled !== "boolean" || !Array.isArray(value.rules) || value.rules.length > 200 ||
    !Array.isArray(value.templates) || value.templates.length > 50 ||
    new Set(value.rules.map(rule => rule?.id)).size !== value.rules.length ||
    new Set(value.templates.map(template => template?.id)).size !== value.templates.length ||
    value.rules.some(rule => !rule || !hex(rule.id) || !validString(rule.name, 80) || typeof rule.enabled !== "boolean" || !validDefaults(rule.defaults) ||
      (rule.scope !== undefined && !validScope(rule.scope)) || (rule.currency !== undefined && (rule.currency !== "BRL" || !rule.scope))) ||
    value.templates.some(template => !template || !validString(template.id, 80) || !validString(template.name, 80) || !hex(template.structure) ||
      !Number.isSafeInteger(template.width) || template.width < 1 || template.width > 1024 || !validDefaults(template.defaults) ||
      (template.institution !== undefined && !validString(template.institution, 80)) ||
      (template.disabled !== undefined && typeof template.disabled !== "boolean") ||
      (template.lastOrigin !== undefined && !hex(template.lastOrigin)) ||
      (template.lastUsed !== undefined && (!Number.isSafeInteger(template.lastUsed) || template.lastUsed < 0)) ||
      !template.columns || typeof template.columns !== "object" || Array.isArray(template.columns) ||
      Object.entries(template.columns).some(([field, offset]) => !fields.has(field) || !Number.isInteger(offset) || offset < 0 || offset >= template.width) ||
      (template.dateOrder !== undefined && template.dateOrder !== "dmy" && template.dateOrder !== "mdy") ||
      (template.decimalSeparator !== undefined && template.decimalSeparator !== "comma" && template.decimalSeparator !== "dot")))
    throw Error("As preferências do Importador são inválidas ou ultrapassam o limite local.");
  return value;
}

export function readPreferences(): Preferences {
  const raw = profileStorage.getItem(storageKey);
  return raw ? validatePreferences(JSON.parse(raw)) : structuredClone(empty);
}

export function updatePreferences(update: (value: Preferences) => void) {
  const value = readPreferences();
  update(value);
  profileStorage.setItem(storageKey, JSON.stringify(validatePreferences(value)));
  return value;
}

export async function structureOf(region: Region, sheet?: Sheet) {
  if (!sheet || !region.headerRows.length) throw Error("Identifique uma tabela com cabeçalhos antes de guardar ou aplicar um modelo.");
  const header = sheet.rows.filter(row => region.headerRows.includes(row.row)).map(row => row.cells.flatMap(cell =>
    cell.column < region.start.column || cell.column > region.end.column || cell.kind !== "text" || typeof cell.value !== "string"
      ? [] : [[cell.column - region.start.column, key(cell.value)]]));
  if (!header.some(row => row.length)) throw Error("Não há cabeçalhos reconhecidos para validar este modelo.");
  return preferenceHash([region.end.column - region.start.column + 1, header]);
}

export async function compatibleTemplates(templates: readonly Template[], region: Region, sheet?: Sheet,
  institutions: readonly string[] = [], origin?: string) {
  if (!templates.length || !sheet || !region.headerRows.length) return [];
  const structure = await structureOf(region, sheet);
  const known = institutions.map(key).filter(Boolean);
  return templates.filter(template => !template.disabled && template.structure === structure && (!template.lastOrigin || template.lastOrigin === origin) &&
    (!template.institution || (known.length > 0 && known.every(name => name === key(template.institution!)))));
}

export async function createTemplate(name: string, region: Region, mapping: MappingOverride, sheet?: Sheet): Promise<Template> {
  return { id: crypto.randomUUID(), name: name.trim(), structure: await structureOf(region, sheet), width: region.end.column - region.start.column + 1,
    columns: Object.fromEntries(Object.entries(mapping.columns ?? {}).map(([field, column]) => [field, column - region.start.column])),
    dateOrder: mapping.dateOrder, decimalSeparator: mapping.decimalSeparator, defaults: {} };
}

export async function applyTemplate(template: Template, region: Region, sheet?: Sheet, institutions: readonly string[] = [], origin?: string): Promise<MappingOverride> {
  if (template.disabled) throw Error("Este modelo está desativado.");
  if (template.lastOrigin && template.lastOrigin !== origin) throw Error("A origem difere da origem memorizada para este modelo.");
  if (await structureOf(region, sheet) !== template.structure) throw Error("Os cabeçalhos ou a estrutura da tabela diferem do modelo.");
  if (template.institution && (!institutions.length || institutions.some(institution => key(institution) !== key(template.institution!))))
    throw Error("A instituição reconhecida na tabela difere da instituição indicada no modelo.");
  return { fileIndex: region.file.index, sheetIndex: region.sheet.index, headerRow: region.headerRows[0],
    firstColumn: region.start.column, columns: Object.fromEntries(Object.entries(template.columns).map(([field, offset]) =>
      [field, region.start.column + offset])), dateOrder: template.dateOrder, decimalSeparator: template.decimalSeparator };
}

async function ruleKey(candidate: Candidate) {
  const description = key(rawText(candidate.original.description) || candidate.fields.description.value || "");
  if (!description || description.length > 300) return;
  return preferenceHash([description, ...(["institution", "account", "card"] as const).map(field => key(rawText(candidate.original[field])))]);
}

export function validSuggestions(defaults: Defaults, ledger: State["entryLedger"], nature?: Nature): Defaults {
  const { categoryId, accountId, cardId } = defaults;
  return {
    ...(ledger?.categories.some(row => row.id === categoryId && !row.archived &&
      (nature === undefined || row.types.some(type => type === nature))) ? { categoryId } : {}),
    ...(nature !== "card" && ledger?.accounts.some(row => row.id === accountId && !row.archived && row.type !== "credit_card") ? { accountId } : {}),
    ...((nature === undefined || nature === "card" || nature === "invoice-payment") &&
      ledger?.cards.some(row => row.id === cardId && !row.archived) ? { cardId } : {}),
  };
}

export async function learnedDefaults(candidate: Candidate): Promise<Defaults> {
  const preferences = readPreferences();
  if (!preferences.enabled) return {};
  const id = await ruleKey(candidate);
  return preferences.rules.find(row => row.id === id && row.enabled)?.defaults ?? {};
}

export async function rememberReview(candidate: Candidate, defaults: Defaults) {
  if (!Object.keys(defaults).length) return;
  const id = await ruleKey(candidate);
  if (!id) throw Error("A descrição de origem não permite criar uma regra local.");
  updatePreferences(value => {
    if (!value.enabled) throw Error("Ative o aprendizado nas configurações do Importador.");
    const index = value.rules.findIndex(rule => rule.id === id);
    if (index < 0) value.rules.push({ id, name: "Regra " + (value.rules.length + 1), enabled: true, defaults });
    else value.rules[index] = { ...value.rules[index], defaults: { ...value.rules[index].defaults, ...defaults } };
  });
}
