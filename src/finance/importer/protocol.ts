import type { ImportedFile } from "./contracts.ts";
import type { Capacity } from "./limits.ts";
import type { ReadOutcome } from "./read.ts";

export type WorkerRequest = { file: File; identity: ImportedFile; capacity: Capacity };
export type WorkerResponse = { stage: "parsing" } | ({ stage: "done" } & ReadOutcome);
