import type { ImportedFile, ImportProgress, ImportResult } from "./contracts.ts";
import { limits, type Capacity } from "./limits.ts";
import type { WorkerRequest, WorkerResponse } from "./protocol.ts";
import type { ReadOutcome } from "./read.ts";

export type { ImportProgress, ImportResult, ImportedContent } from "./contracts.ts";

type Options = {
  signal?: AbortSignal;
  onProgress?: (event: ImportProgress) => void;
};

function inWorker(file: File, identity: ImportedFile, capacity: Capacity, options: Options): Promise<ReadOutcome> {
  return new Promise(resolve => {
    let worker: Worker;
    let settled = false;
    const abort = () => finish({ result: { file: identity, status: "cancelled" } });
    const finish = (outcome: ReadOutcome) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      clearTimeout(timeout);
      options.signal?.removeEventListener("abort", abort);
      resolve(outcome);
    };
    const fail = () => finish({ result: { file: identity, status: "failed", code: "worker-unavailable" } });
    try {
      worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    } catch {
      resolve({ result: { file: identity, status: "failed", code: "worker-unavailable" } });
      return;
    }
    const timeout = setTimeout(() => finish({ result: { file: identity, status: "failed", code: "timeout" } }), limits.timeoutMs);
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.stage === "done") finish(data);
      else options.onProgress?.({ file: identity, stage: "parsing" });
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) { abort(); return; }
    try {
      worker.postMessage({ file, identity, capacity } satisfies WorkerRequest);
    } catch {
      fail();
    }
  });
}

/** Reads user-selected files locally. Results are temporary and contain no financial operations. */
export async function readImportBatch(files: readonly File[], options: Options = {}): Promise<ImportResult[]> {
  const selected = [...files];
  if (selected.length > limits.files) throw new RangeError("O lote comporta até " + limits.files + " arquivos.");
  const results: ImportResult[] = [];
  const capacity: Capacity = { cells: limits.batchCells, text: limits.batchText };
  let remaining = limits.batchBytes;
  for (const [offset, file] of selected.entries()) {
    const identity: ImportedFile = { index: offset + 1, name: file.name, size: file.size };
    let result: ImportResult;
    if (options.signal?.aborted) result = { file: identity, status: "cancelled" };
    else if (file.size > limits.fileBytes) result = { file: identity, status: "failed", code: "file-limit" };
    else if (file.size > remaining || capacity.cells <= 0 || capacity.text <= 0)
      result = { file: identity, status: "failed", code: "batch-limit" };
    else {
      remaining -= file.size;
      options.onProgress?.({ file: identity, stage: "reading" });
      const outcome = await inWorker(file, identity, capacity, options);
      result = outcome.result;
      if (outcome.used) {
        capacity.cells -= outcome.used.cells;
        capacity.text -= outcome.used.text;
      }
    }
    results.push(result);
    options.onProgress?.({ file: identity, stage: "done" });
  }
  return results;
}

export { interpretImportBatch } from "./interpretation/browser.ts";
export type { Candidate, Catalog, Interpretation, InterpretationOptions, MappingOverride } from "./interpretation/contracts.ts";
