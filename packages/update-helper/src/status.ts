// The helper's status file, which the app reads to tell the admin how the update goes
// (docs/installation/updates-and-backups.md#the-helper-service). Always written whole with
// formatStatus, so parseStatus reads every version of it.
import { readFile } from "node:fs/promises";
import type { HelperPaths } from "./paths.ts";
import {
  formatStatus,
  parseStatus,
  PROTOCOL_FORMAT,
  type UpdateReason,
  type UpdateState,
  type UpdateStatus,
  type UpdateStep,
} from "./protocol.ts";
import { writeDurably } from "./durable-file.ts";

/** parseStatus refuses a longer detail. */
const MAX_DETAIL = 2000;

export type Clock = () => Date;

/** The run a status is about. */
export interface StatusRun {
  readonly requestId: string;
  readonly fromVersion: string;
  readonly toVersion: string;
}

export interface Outcome {
  readonly state: Exclude<UpdateState, "running">;
  readonly reason: UpdateReason | null;
  readonly detail: string | null;
}

/** The status file as it is now; null when there is none or it can't be read. */
export async function readStatus(paths: HelperPaths): Promise<UpdateStatus | null> {
  try {
    return parseStatus(await readFile(paths.statusFile, "utf8"));
  } catch {
    return null;
  }
}

function clip(detail: string | null): string | null {
  if (detail === null || detail.length <= MAX_DETAIL) return detail;
  return `${detail.slice(0, MAX_DETAIL - 1)}…`;
}

/** Writes one run's status as it goes, keeping its start time, step and snapshot. */
export class StatusWriter {
  readonly #paths: HelperPaths;
  readonly #clock: Clock;
  readonly #run: StatusRun;
  readonly #startedAt: string;
  #step: UpdateStep = "checking";
  #snapshot: string | null = null;

  constructor(paths: HelperPaths, clock: Clock, run: StatusRun, startedAt: string) {
    this.#paths = paths;
    this.#clock = clock;
    this.#run = {
      requestId: run.requestId,
      fromVersion: run.fromVersion,
      toVersion: run.toVersion,
    };
    this.#startedAt = startedAt;
  }

  /** A writer for a run the status file may already tell, keeping its start time and step. */
  static async resume(paths: HelperPaths, clock: Clock, run: StatusRun): Promise<StatusWriter> {
    const current = await readStatus(paths);
    const same = current?.requestId === run.requestId ? current : null;
    const writer = new StatusWriter(paths, clock, run, same?.startedAt ?? clock().toISOString());
    if (same !== null) writer.#step = same.step;
    return writer;
  }

  /** The step the run is at; a rollback names the reason it rolls back for. */
  async running(step: UpdateStep, reason: UpdateReason | null = null): Promise<void> {
    this.#step = step;
    await this.#write("running", reason, null, null);
  }

  /** The pre-update snapshot's path, written with the next status. */
  recordSnapshot(snapshot: string): void {
    this.#snapshot = snapshot;
  }

  async finished(outcome: Outcome): Promise<void> {
    const now = this.#clock().toISOString();
    await this.#write(outcome.state, outcome.reason, outcome.detail, now);
  }

  async #write(
    state: UpdateState,
    reason: UpdateReason | null,
    detail: string | null,
    finishedAt: string | null,
  ): Promise<void> {
    const status: UpdateStatus = {
      format: PROTOCOL_FORMAT,
      ...this.#run,
      state,
      step: this.#step,
      reason,
      detail: clip(detail),
      snapshot: this.#snapshot,
      startedAt: this.#startedAt,
      updatedAt: this.#clock().toISOString(),
      finishedAt,
    };
    await writeDurably(this.#paths.statusFile, formatStatus(status), 0o644);
  }
}
