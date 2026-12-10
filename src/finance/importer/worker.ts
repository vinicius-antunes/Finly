import type { WorkerRequest, WorkerResponse } from "./protocol.ts";
import { readContent } from "./read.ts";

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const send = (response: WorkerResponse) => self.postMessage(response);
  try {
    const bytes = new Uint8Array(await data.file.arrayBuffer());
    send({ stage: "parsing" });
    send({ stage: "done", ...await readContent(data.identity, bytes, data.capacity) });
  } catch {
    send({ stage: "done", result: { file: data.identity, status: "failed", code: "invalid-file" } });
  }
};
