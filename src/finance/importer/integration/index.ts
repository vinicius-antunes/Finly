import { profileStorage } from "../../../experimental/profile.ts";
import { V2_KEY, type State } from "../../model.ts";
import type { ImportPreview, ImportRequest } from "./contracts.ts";
import { simulateImport, type Session } from "./prepare.ts";

export type { ConfirmedFields, ImportRequest, ImportPreview, ImportSelection } from "./contracts.ts";
export { suggestTransferPairs } from "./reconcile.ts";

type Review = { raw: string; request: ImportRequest; session: Session };
const previews = new WeakMap<ImportPreview, Review>();
const stale = "A base mudou desde a prévia. Confira os dados e prepare novamente.";
const blocked = "A confirmação está indisponível nesta versão. Você pode revisar a prévia sem alterar os dados.";

export async function prepareImport(request: ImportRequest) {
  const raw = profileStorage.getItem(V2_KEY);
  if (raw === null) throw Error("Abra a base financeira antes de preparar uma importação.");
  let state: State;
  try { state = JSON.parse(raw) as State; }
  catch { throw Error("A base financeira não pôde ser lida. Verifique o armazenamento antes de importar."); }
  const { signal, ...input } = request;
  const reviewed = structuredClone(input);
  const session = { id: crypto.randomUUID(), at: request.at };
  const { preview } = await simulateImport(state, { ...reviewed, signal }, session);
  preview.persistence = { available: false, reason: blocked };
  if (preview.canConfirm) previews.set(preview, { raw, request: reviewed, session });
  return preview;
}

function reviewOf(preview: ImportPreview, confirmed: boolean, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const review = previews.get(preview);
  if (confirmed !== true || !review) throw Error("Prepare uma seleção válida e confirme a prévia explicitamente.");
  return review;
}

export async function confirmImport(preview: ImportPreview, confirmed: boolean, signal?: AbortSignal): Promise<never> {
  const review = reviewOf(preview, confirmed, signal);
  // A differing snapshot is useful for feedback. A matching one is never permission to write.
  let raw: string | null;
  try { raw = profileStorage.getItem(V2_KEY); }
  catch { throw Error(blocked); }
  if (raw !== review.raw) throw Error(stale);
  throw Error(blocked);
}

/**
 * Transaction boundary for a future shared writer. The adapter must provide an
 * authoritative read and atomic compare-and-write against all financial writers.
 * No adapter for the current browser LocalStorage is supplied.
 */
export type AtomicImportStore = {
  transact: (prepare: (effectiveRaw: string) => Promise<string>, signal?: AbortSignal) => Promise<string>;
};

export async function confirmWithAtomicStore(preview: ImportPreview, confirmed: boolean, store: AtomicImportStore, signal?: AbortSignal) {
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
