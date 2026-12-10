import { authorityEnabled, profileStorage } from "../../../experimental/profile.ts";
import { V2_KEY, type State } from "../../model.ts";
import { authorityReadyToWrite, confirmedSnapshot, saveConfirmed } from "../../persistence/runtime.ts";
import type { CommitReceipt, CommitToken } from "../../persistence/index.ts";
import type { ImportPreview, ImportRequest } from "./contracts.ts";
import { simulateImport, type Session } from "./prepare.ts";

export type { ConfirmedFields, ImportRequest, ImportPreview, ImportSelection } from "./contracts.ts";
export { suggestTransferPairs } from "./reconcile.ts";

type Review = { raw: string; token?: CommitToken; request: ImportRequest; session: Session };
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
  const { signal, ...input } = request;
  const reviewed = structuredClone(input);
  const session = { id: crypto.randomUUID(), at: request.at };
  const { preview } = await simulateImport(state, { ...reviewed, signal }, session);
  preview.sessionId = session.id;
  preview.persistence = snapshot && !snapshot.adoption && preview.canConfirm && authorityReadyToWrite() ? { available: true } : {
    available: false,
    reason: !snapshot ? blocked : snapshot.adoption ? isolated :
      preview.canConfirm ? "Confira a gravação pendente antes de confirmar." : "Revise a seleção.",
  };
  if (preview.canConfirm) previews.set(preview, { raw, token: snapshot?.token, request: reviewed, session });
  return preview;
}

function reviewOf(preview: ImportPreview, confirmed: boolean, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const review = previews.get(preview);
  if (confirmed !== true || !review) throw Error("Prepare uma seleção válida e confirme a prévia explicitamente.");
  return review;
}

export async function confirmImport(preview: ImportPreview, confirmed: boolean, signal?: AbortSignal): Promise<CommitReceipt> {
  const review = reviewOf(preview, confirmed, signal);
  if (!authorityEnabled) {
    let raw: string | null;
    try { raw = profileStorage.getItem(V2_KEY); }
    catch { throw Error(blocked); }
    if (raw !== review.raw) throw Error(stale);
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
    if (effectiveRaw !== review.raw) throw Error(stale);
    const verified = await simulateImport(JSON.parse(effectiveRaw) as State, { ...review.request, signal }, review.session);
    if (!verified.next || !verified.preview.canConfirm) throw Error("A seleção deixou de ser válida. Confira a nova prévia.");
    signal?.throwIfAborted();
    return JSON.stringify(verified.next);
  }, signal);
}
