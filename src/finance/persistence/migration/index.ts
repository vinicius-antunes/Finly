import { authorityEnabled, ensureExperimentOrigin } from "../../../experimental/profile.ts";
import { BACKUP_LIMIT } from "../../backup.ts";
import { recoveryPoint } from "../../backup-advanced/local.ts";
import type { State } from "../../model.ts";
import {
  createOperationId, openFinancialPersistence, PersistenceError, type AdoptionRecord, type BackupFormat,
  type FinancialPersistence, type FinancialSnapshot, type OperationId,
} from "../index.ts";
import { generateBackup, inspectMigrationBackup, prepareMigrationRecovery } from "./backup.ts";
import {
  MigrationError, type MigrationApproval, type MigrationBackup, type MigrationConfirmation, type MigrationIssue,
  type MigrationPreview, type MigrationResult, type VerifiedBackup,
} from "./contracts.ts";
import { assertSource, hashSource, localSource, profile, sameState, summarize, v2Source, validBuild, verifySourceReceipts } from "./source.ts";

export { prepareMigrationRecovery } from "./backup.ts";
export { MigrationError } from "./contracts.ts";
export type { MigrationApproval, MigrationBackup, MigrationConfirmation, MigrationPreview, MigrationResult, VerifiedBackup } from "./contracts.ts";

type Draft = { raw: string; state: State; sourceHash: string; build: string };
const drafts = new WeakMap<MigrationPreview, Draft>();
const verified = new WeakMap<VerifiedBackup, Draft>();
const confirmations = new WeakMap<MigrationConfirmation, { draft: Draft; backup: VerifiedBackup }>();

const issue = (code: MigrationIssue["code"]): MigrationIssue => ({ code, message: new MigrationError(code).message });
const errorIssue = (error: unknown, fallback: MigrationIssue["code"]) => issue(error instanceof MigrationError ? error.code : fallback);

async function readAuthority() {
  const store = await openFinancialPersistence();
  try { return await store.read(); } finally { store.close(); }
}

export async function prepareMigration(build: string): Promise<MigrationPreview> {
  ensureExperimentOrigin();
  if (!validBuild(build)) throw new MigrationError("invalid-build");

  const blockers: MigrationIssue[] = [];
  let source: MigrationPreview["source"] = "unavailable";
  let draft: Draft | undefined;
  let summary: MigrationPreview["summary"];
  let bytes: number | undefined;
  let input: string | null = null;
  try {
    const local = localSource();
    input = local.raw ?? local.legacy;
    const state = v2Source(local.raw, local.legacy);
    const raw = local.raw!;
    source = "v2";
    summary = summarize(state);
    bytes = new TextEncoder().encode(raw).byteLength;
    draft = { raw, state, build, sourceHash: await hashSource(raw) };
  } catch (error) {
    let problem = errorIssue(error, "invalid-source");
    if (problem.code === "legacy-source" && input !== null) {
      try { await prepareMigrationRecovery({ format: "json", file: new Blob([input]) }); }
      catch { problem = issue("invalid-source"); }
    }
    source = problem.code === "empty-source" ? "empty" : problem.code === "legacy-source" ? "legacy" :
      problem.code === "source-unavailable" ? "unavailable" : "invalid";
    blockers.push(problem);
  }

  let authority: MigrationPreview["authority"] = "unavailable";
  try {
    const current = await readAuthority();
    authority = current ? "present" : "absent";
    if (current) {
      const mark = current.adoption;
      const divergent = mark?.blocked || (mark ? source !== "unavailable" && draft?.sourceHash !== mark.sourceHash :
        !!draft && !sameState(current.state, draft.state));
      if (divergent) authority = "divergent";
      blockers.push(issue(divergent ? "authority-divergent" : "authority-present"));
    }
  } catch {
    blockers.push(issue("authority-unavailable"));
  }
  if (draft) {
    try {
      await verifySourceReceipts(draft.state);
      assertSource(draft.raw);
    } catch (error) {
      blockers.push(errorIssue(error, "receipt-unavailable"));
    }
  }

  const eligible = !!draft && !blockers.length;
  const preview: MigrationPreview = Object.freeze({
    profile, build, source, authority, eligible, summary, bytes, sourceHash: draft?.sourceHash,
    backup: !draft ? "not-applicable" : summary?.receipts ? "complete-required" : "required",
    blockers,
    warnings: ["Use uma sessão dedicada e encerre as outras abas. Versões antigas ainda podem gravar no LocalStorage."],
  });
  if (draft && eligible) drafts.set(preview, draft);
  return preview;
}

function reviewedDraft(preview: MigrationPreview) {
  const draft = drafts.get(preview);
  if (!draft) throw new MigrationError("invalid-preview");
  assertSource(draft.raw);
  return draft;
}

export async function generateMigrationBackup(preview: MigrationPreview, format: BackupFormat, password?: string) {
  const draft = reviewedDraft(preview);
  const backup = await generateBackup(draft.raw, draft.state, format, password);
  assertSource(draft.raw);
  return backup;
}

export async function verifyMigrationBackup(preview: MigrationPreview, backup: MigrationBackup): Promise<VerifiedBackup> {
  const draft = reviewedDraft(preview);
  const evidence = await inspectMigrationBackup(draft.state, backup);
  assertSource(draft.raw);
  const result: VerifiedBackup = Object.freeze({ ...evidence, sourceHash: draft.sourceHash, status: "verified" });
  verified.set(result, draft);
  return result;
}

export function authorizeMigration(preview: MigrationPreview, backup: VerifiedBackup, approval: MigrationApproval): MigrationConfirmation {
  const draft = reviewedDraft(preview);
  if (verified.get(backup) !== draft || approval?.confirmed !== true || approval.backupSaved !== true ||
    approval.otherTabsClosed !== true || approval.transition !== "dedicated-session" || approval.build !== draft.build)
    throw new MigrationError("confirmation-required");
  const token = Object.freeze({ operationId: createOperationId(null) });
  confirmations.set(token, { draft, backup });
  return token;
}

function storageError(error: unknown) {
  return error instanceof PersistenceError ? error.code : undefined;
}

async function adoptedResult(store: FinancialPersistence, current: FinancialSnapshot, adoption: AdoptionRecord, draft?: Draft): Promise<MigrationResult> {
  const operationId = adoption.initial.operationId;
  if (adoption.blocked) return { status: "divergent", operationId, adoption, issue: issue("authority-divergent") };
  try {
    const raw = localSource().raw;
    if (raw === null || raw.length > BACKUP_LIMIT || (draft && raw !== draft.raw) ||
      await hashSource(raw) !== adoption.sourceHash ||
      (current.sequence === 1 && !sameState(v2Source(raw, null), current.state)))
      throw new MigrationError("authority-divergent");
    if (current.sequence === 1) await verifySourceReceipts(current.state);
    assertSource(raw);
    return { status: "adopted", operationId, adoption };
  } catch (error) {
    const problem = errorIssue(error, "authority-unavailable");
    if (problem.code !== "authority-divergent" && problem.code !== "source-changed" && problem.code !== "receipt-integrity")
      return { status: "verification-pending", operationId, adoption, issue: problem };
    try {
      await store.blockAdoption(adoption.initial.token);
      return { status: "divergent", operationId, adoption: { ...adoption, blocked: true }, issue: problem };
    } catch {
      return { status: "divergent", operationId, adoption, issue: problem };
    }
  }
}

async function recoverWith(store: FinancialPersistence, operationId: OperationId, draft?: Draft): Promise<MigrationResult> {
  const status = await store.operationStatus(operationId);
  const current = await store.read();
  if (current?.adoption?.initial.operationId === operationId) {
    const { adoption } = current;
    if (status.status === "confirmed" && status.receipt.token !== adoption.initial.token)
      return { status: "unknown", operationId, storageError: "invalid-metadata" };
    return adoptedResult(store, current, adoption, draft);
  }
  if (current) return { status: status.status === "confirmed" ? "unknown" : "other-authority", operationId };
  return { status: status.status === "unconfirmed" || status.status === "not-committed" ? "not-committed" : "unknown", operationId };
}

export async function recoverMigration(operationId: OperationId): Promise<MigrationResult> {
  ensureExperimentOrigin();
  let store: FinancialPersistence | undefined;
  try {
    store = await openFinancialPersistence();
    return await recoverWith(store, operationId);
  } catch (error) {
    return { status: "unknown", operationId, storageError: storageError(error) };
  } finally {
    store?.close();
  }
}

export async function adoptMigration(confirmation: MigrationConfirmation, signal?: AbortSignal): Promise<MigrationResult> {
  ensureExperimentOrigin();
  const approved = confirmations.get(confirmation);
  if (!approved) throw new MigrationError("confirmation-required");
  if (signal?.aborted) throw new PersistenceError("aborted");
  const { draft, backup } = approved;
  const { operationId } = confirmation;
  const store = await openFinancialPersistence();
  try {
    if (await store.read()) return await recoverWith(store, operationId, draft);
    const receipts = await verifySourceReceipts(draft.state);
    const recovery = authorityEnabled ? recoveryPoint() ?? undefined : undefined;
    if (recovery) receipts.push(...await verifySourceReceipts(recovery.state));
    assertSource(draft.raw);
    let initialToken: AdoptionRecord["initial"]["token"];
    try {
      const result = await store.initialize(draft.state, operationId, "existing-v2", signal, {
        evidence: { version: 1, profile, sourceHash: draft.sourceHash, backupHash: backup.fileHash,
          backupFormat: backup.format, build: draft.build, transition: "dedicated-session" },
        receipts: authorityEnabled ? receipts : undefined,
        recovery,
        sourceIsCurrent: () => {
          try {
            return localSource().raw === draft.raw &&
              (!authorityEnabled || recoveryPoint()?.raw === recovery?.raw);
          }
          catch { throw new PersistenceError("source-unavailable"); }
        },
      });
      initialToken = result.receipt.token;
    } catch (error) {
      const code = storageError(error);
      if (code === "conflict") return await recoverWith(store, operationId, draft);
      if (code === "source-changed") throw new MigrationError("source-changed");
      if (code === "source-unavailable") throw new MigrationError("source-unavailable");
      if (code === "closed" || code === "unavailable") return { status: "unknown", operationId, storageError: code };
      throw error;
    }
    try {
      const current = await store.read();
      if (current?.adoption?.initial.token !== initialToken || current.adoption.initial.operationId !== operationId)
        return { status: "unknown", operationId, storageError: "invalid-metadata" };
      return await adoptedResult(store, current, current.adoption, draft);
    } catch (error) {
      return { status: "unknown", operationId, storageError: storageError(error) };
    }
  } finally {
    store.close();
  }
}
