import type { SnapshotKind } from "./layout.ts";

/**
 * Why a copy off the server can't be written, as the `backup-failed` alert's context names it
 * (docs/installation/decisions/0016-backup-alerts.md).
 */
export type TargetProblem = "target-missing" | "not-mounted" | "not-writable" | "out-of-space";

/** The `backup-failed` alert's `context`s. */
export const BACKUP_FAILED_CONTEXTS = [
  "target-missing",
  "not-mounted",
  "not-writable",
  "out-of-space",
  "snapshot-failed",
] as const satisfies readonly (TargetProblem | "snapshot-failed")[];
export type BackupFailedContext = (typeof BACKUP_FAILED_CONTEXTS)[number];

/** A snapshot in `<data>/backups/`. */
export interface Snapshot {
  /** The folder's name, such as `daily-20261212T030000000Z`. */
  readonly name: string;
  readonly kind: SnapshotKind;
  readonly takenAt: Date;
  /** The folder's absolute path. */
  readonly path: string;
  /** The database copy's size plus the stored files' it links. */
  readonly bytes: number;
}

/** An archive in the target folder. */
export interface Archive {
  /** The file's name, such as `nothomealone-20261212T030000000Z.tar`. */
  readonly name: string;
  readonly takenAt: Date;
  readonly path: string;
  readonly bytes: number;
}

/** The folder off the server, as `backup-target` set it. */
export interface BackupTarget {
  readonly folder: string;
  /** The folder's `st_dev` when it was set. */
  readonly device: number;
  readonly changedAt: Date;
}

export type ArchiveOutcome = "ok" | "failed" | "skipped";

/** The backups' last results, as `backup_status` keeps them. */
export interface BackupStatus {
  readonly lastSnapshot:
    | {
        readonly at: Date;
        readonly kind: SnapshotKind;
        readonly outcome: "ok" | "failed";
        /** Why it failed; null when it succeeded. */
        readonly reason: string | null;
        readonly bytes: number | null;
      }
    | undefined;
  readonly lastArchive:
    | {
        readonly at: Date;
        readonly outcome: ArchiveOutcome;
        /** A {@link TargetProblem} or another reason when it failed or was skipped; null when ok. */
        readonly reason: string | null;
      }
    | undefined;
  /** The last day the daily backup ran, `YYYY-MM-DD` in the family's time zone. */
  readonly lastDailyDay: string | undefined;
  /** Why the last daily backup failed; undefined when it succeeded or none ran yet. */
  readonly dailyFailure: BackupFailedContext | undefined;
}

/** Another backup holds the lock: one runs at a time, across the server and the command. */
export class BackupBusyError extends Error {
  override readonly name = "BackupBusyError";

  constructor() {
    super("A backup is already running");
  }
}

/** A snapshot couldn't be taken; the incoming folder is removed. */
export class SnapshotFailedError extends Error {
  override readonly name = "SnapshotFailedError";

  constructor(options: ErrorOptions) {
    const reason = options.cause instanceof Error ? `: ${options.cause.message}` : "";
    super(`The snapshot failed${reason}`, options);
  }
}

/** An archive couldn't be written to the target folder; no partial archive is left. */
export class ArchiveFailedError extends Error {
  override readonly name = "ArchiveFailedError";
  /** The alert's context when the target is at fault; undefined for any other failure. */
  readonly problem: TargetProblem | undefined;
  /**
   * True when the target's check found {@link problem} before anything was written, which
   * `backup_status` keeps as a skipped copy; false when the write itself failed.
   */
  readonly skipped: boolean;

  constructor(
    message: string,
    problem: TargetProblem | undefined,
    options?: ErrorOptions & { readonly skipped?: boolean },
  ) {
    super(message, options);
    this.problem = problem;
    this.skipped = options?.skipped ?? false;
  }
}

/** Why `backup-target` refuses a folder. */
export type TargetRefusal =
  | "not-absolute"
  | "missing"
  | "not-a-folder"
  | "inside-data-folder"
  | "same-device"
  | "inside-files-folder"
  | "files-folder-device"
  | "not-writable";

/** `backup-target` refused the folder; nothing was stored. */
export class BackupTargetRefusedError extends Error {
  override readonly name = "BackupTargetRefusedError";
  readonly refusal: TargetRefusal;

  constructor(refusal: TargetRefusal, message: string, options?: ErrorOptions) {
    super(message, options);
    this.refusal = refusal;
  }
}
