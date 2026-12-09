import type { ImportResult } from "../contracts.ts";
import { limits } from "../limits.ts";
import type { Interpretation, InterpretationOptions, InterpretationProgress } from "./contracts.ts";
import type { InterpretationRequest, InterpretationResponse } from "./worker.ts";

type Options = InterpretationOptions & { signal?: AbortSignal; onProgress?: (progress: InterpretationProgress) => void };

/** Reprocesses the intermediate batch locally, using a separate worker from the readers. */
export async function interpretImportBatch(files: readonly ImportResult[], options: Options = {}): Promise<Interpretation> {
  const { signal, onProgress, ...configuration } = options;
  if (files.length > limits.files) throw new RangeError("Quantidade de arquivos acima do limite do lote.");
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const timer = setTimeout(() => fail(Error("A interpretação excedeu o tempo disponível.")), limits.timeoutMs);
    function close() {
      worker.terminate();
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
    function fail(error: Error) { close(); reject(error); }
    function abort() { fail(new DOMException("Interpretação cancelada.", "AbortError")); }
    const unavailable = () => fail(Error("Não foi possível interpretar o lote neste navegador."));
    worker.onerror = unavailable;
    worker.onmessageerror = unavailable;
    worker.onmessage = ({ data }: MessageEvent<InterpretationResponse>) => {
      if (data.type === "progress") {
        try { onProgress?.(data.progress); } catch (error) { close(); reject(error); }
      } else if (data.type === "result") {
        close();
        resolve(data.result);
      } else unavailable();
    };
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) { abort(); return; }
    try { worker.postMessage({ files, options: configuration } satisfies InterpretationRequest); }
    catch { unavailable(); }
  });
}
