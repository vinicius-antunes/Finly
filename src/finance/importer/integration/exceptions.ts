import type { Candidate, Interpretation } from "../interpretation/contracts.ts";
import { associationSource, prepareBulkDraft } from "./bulk.ts";
import type { ConfirmedFields, ImportPreview, ImportRequest, ImportSelection } from "./contracts.ts";
import { reviewedFields, rowProblems, type ValidationCatalog } from "./validate.ts";

export type ExceptionStatus = "ready" | "caution" | "blocked";
export type ExceptionRow = { status: ExceptionStatus; issues: string[] };
const categoryCaution = "A categoria da origem ainda não está associada. Você pode autorizar a importação sem categoria.";

export async function assessExceptions(interpretation: Interpretation, edits: ReadonlyMap<string, ImportSelection>,
  manual: ReadonlyMap<string, ReadonlySet<keyof ConfirmedFields>>, catalog: ValidationCatalog,
  prepare: (request: ImportRequest) => Promise<ImportPreview>, at: string, signal?: AbortSignal) {
  const today = at.slice(0, 10);
  // Every row without an impediment goes to the batch: the impact screen is where the person reviews it.
  const proposals = new Map<string, ImportSelection>();
  for (const candidate of interpretation.candidates) {
    const current = edits.get(candidate.id) ?? { candidateId: candidate.id };
    if (current.reviewed) continue;
    if (!rowProblems({ candidate, selected: current, fields: reviewedFields(candidate, current) }, catalog, today).length)
      proposals.set(candidate.id, current);
  }
  const cautions = new Map<string, ImportSelection>();
  for (const candidate of interpretation.candidates) {
    signal?.throwIfAborted();
    const current = edits.get(candidate.id) ?? { candidateId: candidate.id };
    if (proposals.has(candidate.id) || current.reviewed) continue;
    const category = associationSource(candidate, "categoryId");
    if (!category || reviewedFields(candidate, current).categoryId !== undefined) continue;
    const tentative = prepareBulkDraft([candidate], { review: true, categoryId: { source: category, value: null } },
      edits, manual, catalog, new Map(), today).reviews.get(candidate.id);
    if (tentative) cautions.set(candidate.id, tentative);
  }

  const checked = [...edits.values()].filter(row => row.reviewed).concat([...proposals.values()], [...cautions.values()]);
  const preview = interpretation.candidates.length ? await prepare({
    interpretation, selection: checked, ...(!checked.length ? { inspectOnly: true as const } : {}), at, signal,
  }) : undefined;
  const reports = new Map(preview?.rows.map(row => [row.candidateId, row]));
  const linkedDuplicates = new Set(preview?.rows.flatMap(row => row.relatedCandidateIds ?? []));
  const allowed = new Map<string, ImportSelection>();
  const secondary = new Map<string, ImportSelection>();
  const rows = new Map<string, ExceptionRow>();
  function explain(candidate: Candidate) {
    const selected = proposals.get(candidate.id) ?? cautions.get(candidate.id) ?? edits.get(candidate.id) ?? { candidateId: candidate.id };
    const report = reports.get(candidate.id);
    if (linkedDuplicates.has(candidate.id))
      return ["Outra linha deste lote corresponde à mesma movimentação. Confira a duplicidade individualmente."];
    if (report?.duplicate.reason && ["proven", "conflict"].includes(report.duplicate.status)) return [report.duplicate.reason];
    if (report?.issues.length) return report.issues;
    if (preview?.issues.length && report?.status === "ready") return preview.issues;
    const problems = rowProblems({ candidate, selected, fields: reviewedFields(candidate, selected) }, catalog, today);
    if (problems.length) return problems.map(problem => problem.message);
    return candidate.issues.length ? candidate.issues : ["Confira as evidências e os vínculos desta movimentação individualmente."];
  }

  for (const candidate of interpretation.candidates) {
    const id = candidate.id;
    const report = reports.get(id);
    const explicit = edits.get(id)?.reviewed === true;
    if (!preview?.issues.length && report?.status === "ready" &&
      (explicit || (report.duplicate.status === "new" && !linkedDuplicates.has(id)))) {
      const waiver = cautions.get(id);
      if (waiver) {
        secondary.set(id, waiver);
        rows.set(id, { status: "caution", issues: [categoryCaution] });
      } else {
        allowed.set(id, proposals.get(id) ?? edits.get(id)!);
        rows.set(id, { status: "ready", issues: [] });
      }
    } else rows.set(id, { status: "blocked", issues: explain(candidate) });
  }
  return { allowed, secondary, rows, reports };
}
