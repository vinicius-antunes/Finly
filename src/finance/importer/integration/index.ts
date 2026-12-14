import { authorityEnabled, profileStorage } from "../../../experimental/profile.ts";
import { V2_KEY, type State } from "../../model.ts";
import { authorityReadyToWrite, confirmedSnapshot, saveConfirmed } from "../../persistence/runtime.ts";
import type { CommitReceipt, CommitToken } from "../../persistence/index.ts";
import type { ImportPreview, ImportRequest } from "./contracts.ts";
import { simulateImport, type Session } from "./prepare.ts";
import { digest } from "../../receipts/model.ts";

export type { ConfirmedFields, ImportRequest, ImportPreview, ImportSelection } from "./contracts.ts";
export { suggestTransferPairs } from "./reconcile.ts";

/**
 * A review keeps fingerprints instead of copies: the base text and the
 * interpretation can be tens of MiB on large imports. Confirmation recomputes
 * both and refuses when either changed after the preview.
 */
type Review = { base: string; token?: CommitToken; request: ImportRequest; fingerprint: string; session: Session };
const fingerprint = (text: string) => digest(new TextEncoder().encode(text));
const requestPrint = ({ signal: _signal, ...input }: ImportRequest) => fingerprint(JSON.stringify(input));
const previews = new WeakMap<ImportPreview, Review>();
const stale = "A base mudou desde a prévia. Confira os dados e prepare novamente.";
const blocked = "A confirmação está indisponível nesta versão. Você pode revisar a prévia sem alterar os dados.";
const isolated = "A confirmação exige um perfil experimental em origem isolada. Confira o backup antes de prosseguir.";

export async function prepareImport(request: ImportRequest) {
  const snapshot = authorityEnabled ? await confirmedSnapshot() : undefined;
  const raw = authorityEnabled ? snapshot && JSON.stringify(snapshot.state) : profileStorage.getItem(V2_KEY);
  if (!raw) throw Error("Abra a base financeira antes de preparar uma importação.");
  let state: State;
  try { state = JSON.parse(raw) as State; }
  catch { throw Error("A base financeira não pôde ser lida. Verifique o armazenamento antes de importar."); }
  const { signal, ...reviewed } = request;
  const session = { id: crypto.randomUUID(), at: request.at };
  const { preview } = await simulateImport(state, { ...reviewed, signal }, session);
  preview.sessionId = session.id;
  preview.persistence = snapshot && !snapshot.adoption && preview.canConfirm && authorityReadyToWrite() ? { available: true } : {
    available: false,
    reason: !snapshot ? blocked : snapshot.adoption ? isolated :
      preview.canConfirm ? "Confira a gravação pendente antes de confirmar." : "Revise a seleção.",
  };
  if (preview.canConfirm) previews.set(preview, {
    base: await fingerprint(raw), token: snapshot?.token, request: reviewed, fingerprint: await requestPrint(reviewed), session,
  });
  return preview;
}

function reviewOf(preview: ImportPreview, confirmed: boolean, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const review = previews.get(preview);
  if (confirmed !== true || !review) throw Error("Prepare uma seleção válida e confirme a prévia explicitamente.");
  return review;
}

async function unchanged(review: Review, raw: string | null) {
  if (raw === null || await fingerprint(raw) !== review.base) throw Error(stale);
  if (await requestPrint(review.request) !== review.fingerprint) throw Error("A seleção mudou depois da prévia. Prepare novamente.");
}

export async function confirmImport(preview: ImportPreview, confirmed: boolean, signal?: AbortSignal): Promise<CommitReceipt> {
  const review = reviewOf(preview, confirmed, signal);
  if (!authorityEnabled) {
    let raw: string | null;
    try { raw = profileStorage.getItem(V2_KEY); }
    catch { throw Error(blocked); }
    await unchanged(review, raw);
    throw Error(blocked);
  }
  return confirmExperimentalImport(preview, confirmed, signal);
}

/** The opt-in laboratory and the public API share this single transactional writer. */
export async function confirmExperimentalImport(preview: ImportPreview, confirmed: boolean, signal?: AbortSignal) {
  const review = reviewOf(preview, confirmed, signal);
  const token = review.token;
  if (!authorityEnabled || !token) throw Error(blocked);
  const store: AtomicImportStore<CommitReceipt> = {
    async transact(prepare, abortSignal) {
      const observed = await confirmedSnapshot();
      if (!observed || observed.token !== token) throw Error(stale);
      if (observed.adoption) throw Error(isolated);
      const next = await prepare(JSON.stringify(observed.state));
      return (await saveConfirmed(JSON.parse(next) as State, token, { signal: abortSignal })).receipt;
    },
  };
  return confirmWithAtomicStore(preview, confirmed, store, signal);
}

/**
 * Transaction boundary for a future shared writer. The adapter must provide an
 * authoritative read and atomic compare-and-write against all financial writers.
 * No adapter for the current browser LocalStorage is supplied.
 */
export type AtomicImportStore<Result = string> = {
  transact: (prepare: (effectiveRaw: string) => Promise<string>, signal?: AbortSignal) => Promise<Result>;
};

export async function confirmWithAtomicStore<Result>(preview: ImportPreview, confirmed: boolean, store: AtomicImportStore<Result>, signal?: AbortSignal) {
  const review = reviewOf(preview, confirmed, signal);
  return store.transact(async effectiveRaw => {
    signal?.throwIfAborted();
    await unchanged(review, effectiveRaw);
    const verified = await simulateImport(JSON.parse(effectiveRaw) as State, { ...review.request, signal }, review.session);
    if (!verified.next || !verified.preview.canConfirm) throw Error("A seleção deixou de ser válida. Confira a nova prévia.");
    signal?.throwIfAborted();
    return JSON.stringify(verified.next);
  }, signal);
}
