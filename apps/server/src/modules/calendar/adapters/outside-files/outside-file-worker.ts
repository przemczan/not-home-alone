import { parentPort, workerData } from "node:worker_threads";
import { readOutsideFile, type OutsideFileJob } from "./read-outside-file.ts";

/** What the reader starts its worker with; the file's bytes are moved to it, not copied. */
export interface OutsideFileWorkerData {
  readonly file: Uint8Array;
  readonly job: OutsideFileJob;
}

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- worker-outside-file-reader.ts alone starts this file.
const { file, job } = workerData as OutsideFileWorkerData;
// oxlint-disable-next-line unicorn/require-post-message-target-origin -- a thread's port has no origin.
parentPort?.postMessage(readOutsideFile(file, job));
