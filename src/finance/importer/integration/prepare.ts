import { ensureBackupProfile } from "../../../experimental/profile.ts";
import { postFinancialBatch } from "../../entry-system/commands.ts";
import { dateOK } from "../../entry-system/schema.ts";
import { validate, type State } from "../../model.ts";
import { limits } from "../limits.ts";
import { capacityOf, verifyBackupCapacity } from "./capacity.ts";
import type { ImportPreview, ImportRequest, PreparedCandidate, PreviewRow, SimulatedImport } from "./contracts.ts";
import { duplicateFor, duplicateIndex, identify, reserveInPreview, type Identity } from "./duplicates.ts";
import type { ImportBatch } from "./history.ts";
import { compareImpact } from "./impact.ts";
import { reversalFingerprint } from "./reversal.ts";
import type { Investments } from "../../investments/model.ts";
import type { Additions } from "./ledger.ts";
import { buildAdditions } from "./ledger.ts";
import { comparisonFields, investmentBatchProblems, investmentFor, reviewedFields, validateCandidate, validationCatalog } from "./validate.ts";

export type Session = { id: string; at: string };
const message = (error: unknown) => error instanceof Error ? error.message : "Não foi possível preparar o lote financeiro.";

function validateSession(session: Session, request: ImportRequest) {
  if (!/^[a-f\d-]{36}$/i.test(session.id) || session.at !== request.at || !dateOK(session.at.slice(0, 10)) ||
    !Number.isFinite(Date.parse(session.at)) || new Date(session.at).toISOString() !== session.at)
    throw Error("Informe uma data de revisão válida.");
}
export async function simulateImport(base: State, request: ImportRequest, session: Session): Promise<SimulatedImport> {
  const { selection, interpretation, signal } = request;
  signal?.throwIfAborted();
  validate(base);
  ensureBackupProfile(base.experimentalProfile);
  validateSession(session, request);
  const preview: ImportPreview = { revision: base.revision, rows: [], canConfirm: false, issues: [], operations: {} };
  if (!base.entryLedger) {
    preview.issues.push("Ative o motor financeiro e confira as contas antes de preparar o lote.");
    return { preview };
  }
  if ((request.inspectOnly ? selection.length > 0 : !selection.length) || selection.length > limits.batchCells || interpretation.candidates.length > limits.batchCells ||
    interpretation.files.length > limits.files)
    throw Error("A seleção está vazia ou ultrapassa o limite de leitura do lote.");
  if (base.importHistory?.batches.some(batch => batch.id === session.id)) throw Error("Esta sessão de importação já foi usada.");
  const chosen = new Map(selection.map(item => [item.candidateId, item]));
  if (chosen.size !== selection.length) throw Error("Selecione cada candidato uma única vez.");
  const candidates = new Map(interpretation.candidates.map(candidate => [candidate.id, candidate]));
  if (candidates.size !== interpretation.candidates.length) throw Error("O lote contém identificadores de candidatos repetidos.");
  if ([...chosen.keys()].some(id => !candidates.has(id))) throw Error("A seleção contém uma linha que não pertence ao lote.");

  const readFiles = new Map(interpretation.files.filter(file => file.status === "read" && file.file.sha256)
    .map(file => [file.file.index, file.file.sha256]));
  const catalog = validationCatalog(base.entryLedger, base.investments);
  const index = duplicateIndex(base);
  const identities = new Map<string, Identity>();
  // Bounded groups keep hashing parallel without creating one pending job per row.
  for (let start = 0; start < interpretation.candidates.length; start += 128) {
    signal?.throwIfAborted();
    await Promise.all(interpretation.candidates.slice(start, start + 128).map(async candidate => {
      const { file } = candidate.source;
      if (!file.sha256 || readFiles.get(file.index) !== file.sha256) return;
      try { identities.set(candidate.id, await identify(candidate)); } catch { /* Report in the corresponding preview row. */ }
    }));
  }

  const rows: (PreparedCandidate & { id: string })[] = [];
  const reservedCandidates = new Map<string, string>();
  const ordered = [...selection.map(item => candidates.get(item.candidateId)!), ...interpretation.candidates.filter(item => !chosen.has(item.id))];
  for (const [offset, candidate] of ordered.entries()) {
    const identity = identities.get(candidate.id), selected = chosen.get(candidate.id);
    const fields = reviewedFields(candidate, selected ?? { candidateId: candidate.id });
    if (fields.nature === "investment" && !fields.investmentId) fields.investmentId = investmentFor(fields, catalog)?.id;
    const matching = comparisonFields(fields, candidate, catalog);
    const duplicate = identity ? duplicateFor(index, identity, matching, candidate.fields.installment.value?.number) : { status: "new" as const };
    const row: PreviewRow = { candidateId: candidate.id, status: selected ? "ready" : "ignored", duplicate, issues: [] };
    if (selected && duplicate.ids) {
      const related = duplicate.ids.flatMap(id => reservedCandidates.get(id) ?? []);
      if (related.length) row.relatedCandidateIds = related;
    }
    preview.rows.push(row);
    if (!selected) continue;
    const entry: PreparedCandidate & { id: string } = { candidate, selected, fields, row, id: "imp:" + session.id + ":" + (offset + 1) };
    if (!identity) row.issues.push("Leia o arquivo novamente para verificar a origem da linha.");
    if (duplicate.status === "proven" || duplicate.status === "conflict" || (duplicate.status === "possible" && !selected.allowSimilar))
      row.issues.push(duplicate.reason!);
    validateCandidate(entry, catalog, session.at.slice(0, 10));
    if (row.issues.length) entry.row.status = "blocked";
    rows.push(entry);
    if (identity && entry.row.status === "ready") {
      reserveInPreview(index, identity, matching, entry.id, candidate.fields.installment.value?.number);
      reservedCandidates.set(entry.id, candidate.id);
    }
  }
  signal?.throwIfAborted();
  const investmentProblems = investmentBatchProblems(rows.filter(input => input.row.status === "ready"), catalog);
  for (const input of rows) {
    const problem = investmentProblems.get(input.candidate.id);
    if (problem) { input.row.issues.push(problem); input.row.status = "blocked"; }
  }
  const additions = buildAdditions(base.entryLedger, rows, catalog);
  const ready = rows.filter(input => input.row.status === "ready" && input.row.targets?.length);
  for (const input of rows) if (input.row.status === "ready" && !input.row.targets?.length) {
    input.row.status = "blocked";
    input.row.issues.push("Nenhuma operação financeira foi gerada para esta linha.");
  }
  if (!ready.length) return { preview };
  preview.operations = additions;
  try {
    const files = [...new Set(ready.map(input => identities.get(input.candidate.id)!.fileHash))];
    const fileIds = new Map(files.map((file, i) => [file, i]));
    const batch: ImportBatch = { id: session.id, at: session.at, files, rows: [] };
    const readyIds = new Map(ready.map(input => [input.candidate.id, input]));
    for (const candidate of interpretation.candidates) {
      const identity = identities.get(candidate.id);
      const file = identity && fileIds.get(identity.fileHash);
      if (!identity || file === undefined) continue;
      const input = readyIds.get(candidate.id);
      const fields = input?.fields;
      // Transfers and settlement-only links store one date in the ledger.
      const dates = fields && (fields.nature === "transfer" || fields.nature === "invoice-payment" ||
        fields.nature === "reversal" || fields.reimbursementOperationId) ?
        { operationDate: fields.operationDate!, period: fields.period!, ...(fields.dueDate ? { dueDate: fields.dueDate } : {}) } : undefined;
      batch.rows.push({ file, row: identity.row, ...(input ? { targets: input.row.targets, ...(identity.bank ? { bank: identity.bank } : {}),
        ...(dates ? { dates } : {}) } : {}) });
    }
    const invested = additions.investments?.length;
    const next = {
      ...base, revision: base.revision + 1, entryLedger: postFinancialBatch(base.entryLedger, additions),
      ...(invested ? { investments: postInvestments(base.investments!, additions.investments!) } : {}),
      // Version 3 is written only when the batch holds investment movements, so older backups stay readable as before.
      importHistory: { version: invested || base.importHistory?.version === 3 ? 3 as const : 2 as const,
        batches: [...base.importHistory?.batches ?? [], batch] },
    };
    const impact = compareImpact(base, next, additions);
    batch.proof = { hash: await reversalFingerprint(next.entryLedger, batch, next.investments),
      periods: [...new Set([...impact.periods.map(row => row.period), ...ready.flatMap(row => row.fields.period ? [row.fields.period] : [])])].sort(),
      files: interpretation.files.length, ignored: interpretation.counts.ignored + interpretation.candidates.length - ready.length };
    validate(next);
    const raw = JSON.stringify(next);
    preview.capacity = capacityOf(raw);
    preview.capacity = await verifyBackupCapacity(next, raw);
    signal?.throwIfAborted();
    preview.impact = impact;
    preview.canConfirm = rows.every(input => input.row.status === "ready");
    return { preview, ...(preview.canConfirm ? { next } : {}) };
  } catch (error) {
    signal?.throwIfAborted();
    const issue = message(error);
    preview.issues.push(issue.startsWith("Coleção inválida:") ? issue + ". Selecione menos registros." : issue);
    return { preview };
  }
}

/** Appends imported aplicações and resgates in date order. validate() rechecks order, accounts and balances. */
function postInvestments(investments: Investments, rows: NonNullable<Additions["investments"]>): Investments {
  const byId = new Map<string, typeof rows>();
  for (const row of rows) byId.set(row.investmentId, [...byId.get(row.investmentId) ?? [], row]);
  return { ...investments, items: investments.items.map(item => {
    const added = byId.get(item.id);
    if (!added) return item;
    const movements = [...added].sort((a, b) => a.movement.date.localeCompare(b.movement.date) ||
      (a.movement.kind === b.movement.kind ? 0 : a.movement.kind === "deposit" ? -1 : 1)).map(row => structuredClone(row.movement));
    return { ...item, movements: [...item.movements, ...movements] };
  }) };
}
