import type { ImportResult } from "../contracts.ts";
import type { Interpretation, InterpretationOptions, InterpretationProgress } from "./contracts.ts";
import { interpret } from "./engine.ts";

export type InterpretationRequest = { files: readonly ImportResult[]; options: InterpretationOptions };
export type InterpretationResponse =
  | { type: "progress"; progress: InterpretationProgress }
  | { type: "result"; result: Interpretation }
  | { type: "failed" };

self.onmessage = ({ data }: MessageEvent<InterpretationRequest>) => {
  const send = (response: InterpretationResponse) => self.postMessage(response);
  try {
    const result = interpret(data.files, data.options, progress => send({ type: "progress", progress }));
    send({ type: "result", result });
  } catch {
    send({ type: "failed" });
  }
};
