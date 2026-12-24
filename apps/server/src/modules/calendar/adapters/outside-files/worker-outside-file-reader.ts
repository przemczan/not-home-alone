import { extname } from "node:path";
import { Worker } from "node:worker_threads";
import {
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_PLACE_MAX_LENGTH,
  EVENT_TITLE_MAX_LENGTH,
} from "@nothomealone/contracts";
import type {
  OutsideFile,
  OutsideFileFailure,
  OutsideFileReader,
  OutsideFileReading,
  OutsideOccurrence,
  OutsideTexts,
} from "../../ports/outside-file-reader.ts";
import type { OutsideFileWorkerData } from "./outside-file-worker.ts";
import type { OutsideFileJob, ReadOccurrence, ReadOutsideFile } from "./read-outside-file.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const NO_TEXTS: OutsideTexts = { title: "", place: "", description: "" };
const TIME_LIMIT_MS = 30_000;
const LIMITS: OutsideFileJob["limits"] = {
  events: 5000,
  occurrences: 20_000,
  texts: {
    title: EVENT_TITLE_MAX_LENGTH,
    place: EVENT_PLACE_MAX_LENGTH,
    description: EVENT_DESCRIPTION_MAX_LENGTH,
  },
};
/** Room for a file of 5 MB several times over; a file that needs more fails alone. */
const RESOURCE_LIMITS = { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32 };
// Node runs this file from src as TypeScript and from dist as JavaScript, and the compiler leaves
// a path in a string as it is, so the worker's ending is this file's own.
const WORKER_FILE = new URL(
  `./outside-file-worker${extname(new URL(import.meta.url).pathname)}`,
  import.meta.url,
);

/** Reads each file in a worker of its own, which ends with the file or at the time limit. */
export function createWorkerOutsideFileReader(
  options: { readonly timeLimitMs?: number } = {},
): OutsideFileReader {
  const timeLimitMs = options.timeLimitMs ?? TIME_LIMIT_MS;
  return {
    read: async (file, reading) => {
      try {
        return outsideFileOf(await readInWorker(file, jobOf(reading), timeLimitMs));
      } catch {
        return failed("reading-failed");
      }
    },
  };
}

function jobOf({ familyTimeZone, from, to }: OutsideFileReading): OutsideFileJob {
  return { familyTimeZone, span: { from: from.getTime(), to: to.getTime() }, limits: LIMITS };
}

/** The worker's answer, or why there is none; rejects only when the worker can't start. */
async function readInWorker(
  file: Uint8Array,
  job: OutsideFileJob,
  timeLimitMs: number,
): Promise<ReadOutsideFile> {
  // A copy to give away, as the caller's bytes may share their memory with others.
  const ownFile = new Uint8Array(file);
  const data: OutsideFileWorkerData = { file: ownFile, job };
  const worker = new Worker(WORKER_FILE, {
    workerData: data,
    transferList: [ownFile.buffer],
    resourceLimits: RESOURCE_LIMITS,
    // A stranger's file is read here, which needs none of the server's settings or secrets.
    env: {},
  });
  const { promise, resolve } = Promise.withResolvers<ReadOutsideFile>();
  const timer = setTimeout(() => resolve(failed("reading-timed-out")), timeLimitMs);
  worker.once("message", resolve);
  worker.once("messageerror", () => resolve(failed("reading-failed")));
  // Running out of memory is an error too.
  worker.on("error", () => resolve(failed("reading-failed")));
  worker.once("exit", () => resolve(failed("reading-failed")));
  try {
    return await promise;
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

function outsideFileOf(read: ReadOutsideFile): OutsideFile {
  if (read.kind === "failed") return read;
  return {
    kind: "read",
    skipped: read.skipped,
    occurrences: read.occurrences.map((occurrence) => outsideOccurrenceOf(occurrence, read.texts)),
  };
}

function outsideOccurrenceOf(
  { startsAt, endsAt, allDay, texts: textsIndex }: ReadOccurrence,
  allTexts: readonly OutsideTexts[],
): OutsideOccurrence {
  const texts = allTexts[textsIndex] ?? NO_TEXTS;
  if (!allDay) return { allDay, startsAt: new Date(startsAt), endsAt: new Date(endsAt), texts };
  return { allDay, startDate: utcDateOf(startsAt), endDate: utcDateOf(endsAt - DAY_MS), texts };
}

function utcDateOf(moment: number): string {
  return new Date(moment).toISOString().slice(0, 10);
}

function failed(reason: OutsideFileFailure): { kind: "failed"; reason: OutsideFileFailure } {
  return { kind: "failed", reason };
}
