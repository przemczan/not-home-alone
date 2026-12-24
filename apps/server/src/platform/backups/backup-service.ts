import type { BackupRetention } from "@nothomealone/contracts";
import type { Clock } from "../clock.ts";
import type { Database } from "../database/open.ts";
import type { Logger } from "../logger.ts";
import type { NotificationDelivery } from "../notifications/notification-delivery.ts";
import { BACKUP_FAILED, BACKUPS_WORK_AGAIN } from "../notifications/platform-notification-types.ts";
import { dataPaths, type DataPaths } from "../paths.ts";
import type { FileStorage } from "../storage/file-storage.ts";
import { filesRootOf, readFilesFolderState } from "../storage/files-folder-state.ts";
import type { FreeSpaceWatch } from "../storage/free-space-watch.ts";
import { listArchives, writeArchive, type ArchiveDependencies } from "./archive.ts";
import { BackupLock } from "./backup-lock.ts";
import { BackupRetentionStore } from "./backup-retention-store.ts";
import { BackupStatusStore } from "./backup-status-store.ts";
import {
  ArchiveFailedError,
  SnapshotFailedError,
  type Archive,
  type BackupFailedContext,
  type BackupStatus,
  type BackupTarget,
  type Snapshot,
} from "./backup-types.ts";
import type { SnapshotKind } from "./layout.ts";
import {
  listSnapshots,
  takeSnapshot,
  type SnapshotDependencies,
  type SnapshotOptions,
} from "./snapshot.ts";
import { BackupTargets, type TargetFs } from "./target.ts";

/** Where both alerts lead: Settings › Backups, which shows the last results. */
const BACKUP_SETTINGS_PATH = "/settings/backups";

export interface BackupServiceDependencies {
  readonly database: Database;
  readonly files: Pick<FileStorage, "takeSnapshotHold" | "unlinkPending">;
  readonly paths: Pick<DataPaths, "backups" | "files" | "snapshotWork">;
  /** The data folder, which the target must be off. */
  readonly dataFolder: string;
  /**
   * The files folders, in use and wanted, which the target must be off too
   * (`FilesFolders.folders()`); read from the data folder's state file by default, as a command
   * has no `FilesFolders`.
   */
  readonly filesFolders?: () => readonly string[];
  /** `secret.key`'s bytes, written into every archive. */
  readonly secretKey: Uint8Array;
  /** The server's release, written in each archive's `backup.json`. */
  readonly release: string;
  readonly freeSpaceWatch: Pick<FreeSpaceWatch, "check">;
  readonly delivery: Pick<NotificationDelivery, "deliver">;
  readonly clock: Clock;
  readonly logger: Logger;
  /** Who runs it, `server` or `command`, for the lock. */
  readonly holder: string;
  readonly targetFs?: TargetFs;
}

/** What a daily run did. */
export interface DailyBackupResult {
  /** The local day it ran for, `YYYY-MM-DD`. */
  readonly day: string;
  /** Undefined when the snapshot failed. */
  readonly snapshot: Snapshot | undefined;
  /** Undefined when no target is set, or the snapshot or the copy failed. */
  readonly archive: Archive | undefined;
  /** The `backup-failed` context; undefined when the run succeeded. */
  readonly failure: BackupFailedContext | undefined;
}

interface CopyResult {
  readonly archive: Archive | undefined;
  readonly failure: BackupFailedContext | undefined;
}

/**
 * The backups (docs/installation/updates-and-backups.md#backups): snapshots of every kind, the
 * daily copy off the server, their last results in `backup_status`, and the daily run's alerts to
 * admins (docs/installation/decisions/0016-backup-alerts.md). Every run takes the
 * {@link BackupLock}, so one runs at a time across the server and the `backup` command, and
 * calls `FreeSpaceWatch.check()` once done, as snapshots take space on the data volume.
 */
export class BackupService {
  readonly #dependencies: BackupServiceDependencies;
  readonly #targets: BackupTargets;
  readonly #status: BackupStatusStore;
  readonly #retention: BackupRetentionStore;

  constructor(dependencies: BackupServiceDependencies) {
    this.#dependencies = dependencies;
    const { database, dataFolder, clock, targetFs } = dependencies;
    this.#targets = new BackupTargets({
      db: database.db,
      dataFolder,
      filesFolders: dependencies.filesFolders ?? (() => filesFoldersInState(dataFolder)),
      clock,
      ...(targetFs === undefined ? {} : { fs: targetFs }),
    });
    this.#status = new BackupStatusStore(database.db);
    this.#retention = new BackupRetentionStore(database.db, clock);
  }

  /**
   * Takes a snapshot by hand or before an update, recording its result. Sends no alert: someone is
   * watching it already (decision 0016). Throws `BackupBusyError` while another backup runs,
   * {@link SnapshotFailedError} when it fails. `options.keep` names snapshots its pruning leaves.
   */
  async takeSnapshot(kind: SnapshotKind, options: SnapshotOptions = {}): Promise<Snapshot> {
    const { snapshot, error } = await this.#run(kind, async () => undefined, options);
    if (snapshot === undefined) throw error;
    return snapshot;
  }

  /**
   * The daily backup for the local `day`: a snapshot, then its copy to the target when one is set,
   * still under the lock. Alerts admins once per failed day, and once when a day works again
   * after a failure (decision 0016). Throws `BackupBusyError`, recording nothing, while
   * another backup runs; a failed snapshot or copy is answered, never thrown.
   */
  async runDaily(day: string): Promise<DailyBackupResult> {
    const { snapshot, copy } = await this.#run("daily", (taken) => this.#copy(taken));
    const failure = snapshot === undefined ? "snapshot-failed" : copy?.failure;
    await this.#recordDay(day, failure);
    return { day, snapshot, archive: copy?.archive, failure };
  }

  listSnapshots(): Promise<readonly Snapshot[]> {
    return listSnapshots(this.#dependencies.paths.backups);
  }

  /** The archives in the target folder, newest first; none when no target is set or it can't be read. */
  async listArchives(): Promise<readonly Archive[]> {
    const target = this.#targets.current();
    if (target === undefined) return [];
    try {
      return await listArchives(target.folder);
    } catch (error) {
      // An unplugged disk is shown by the last archive's result and the target's free space.
      this.#dependencies.logger.warn({ err: error, folder: target.folder }, "Archives unreadable");
      return [];
    }
  }

  status(): BackupStatus {
    return this.#status.status();
  }

  /** How many backups of each kind are kept. */
  retention(): BackupRetention {
    return this.#retention.current();
  }

  /**
   * Changes how many are kept. Nothing is removed now: the next backup prunes to the new counts,
   * so a number lowered by mistake can still be put back.
   */
  changeRetention(retention: BackupRetention, byMemberId: string): void {
    this.#retention.change(retention, byMemberId);
  }

  /** Throws `BackupTargetRefusedError` when the folder can't be a target. */
  setTarget(folder: string): Promise<BackupTarget> {
    return this.#targets.set(folder);
  }

  clearTarget(): void {
    this.#targets.clear();
  }

  currentTarget(): BackupTarget | undefined {
    return this.#targets.current();
  }

  targetFreeBytes(): Promise<number | undefined> {
    return this.#targets.freeBytes();
  }

  /**
   * Takes the lock, takes a snapshot, records it, and runs `afterSnapshot` on a whole one while
   * the lock is still held, in phase `copy`. Then releases the lock and checks the free space,
   * success or failure. A `BackupBusyError` from the lock is thrown before anything else:
   * no backup ran, so nothing is recorded or checked.
   */
  async #run<T>(
    kind: SnapshotKind,
    afterSnapshot: (snapshot: Snapshot) => Promise<T>,
    options: SnapshotOptions = {},
  ): Promise<{
    readonly snapshot: Snapshot | undefined;
    readonly error: SnapshotFailedError | undefined;
    readonly copy: T | undefined;
  }> {
    const { database, clock, holder, files, logger } = this.#dependencies;
    const lock = BackupLock.take({ database, clock, holder, phase: "snapshot" });
    const startedAt = clock.now();
    let snapshot: Snapshot | undefined;
    let error: SnapshotFailedError | undefined;
    let copy: T | undefined;
    try {
      try {
        snapshot = await takeSnapshot(this.#snapshotDependencies(), lock, kind, options);
      } catch (thrown) {
        error =
          thrown instanceof SnapshotFailedError
            ? thrown
            : new SnapshotFailedError({ cause: thrown });
      }
      this.#status.recordSnapshot(
        snapshot === undefined
          ? { at: startedAt, kind, outcome: "failed", reason: error?.message ?? null, bytes: null }
          : { at: snapshot.takenAt, kind, outcome: "ok", reason: null, bytes: snapshot.bytes },
      );
      if (snapshot !== undefined) copy = await afterSnapshot(snapshot);
    } finally {
      lock.release();
      if (error !== undefined) {
        // The failed snapshot left the lock in phase `snapshot`, so the unlinks asked for meanwhile
        // found it held; with the lock gone they can run now, rather than at the next deletion.
        await files.unlinkPending().catch((unlinkError: unknown) => {
          logger.warn({ err: unlinkError }, "Pending deletions could not be unlinked");
        });
      }
      await this.#checkFreeSpace();
    }
    return { snapshot, error, copy };
  }

  /** Writes the archive to the target, when one is set, and records the result. */
  async #copy(snapshot: Snapshot): Promise<CopyResult> {
    const { clock, logger } = this.#dependencies;
    const target = this.#targets.current();
    // No target is the admin's choice (backups stay on the server), not a failure.
    if (target === undefined) return { archive: undefined, failure: undefined };
    try {
      const archive = await writeArchive(this.#archiveDependencies(), target, snapshot);
      this.#status.recordArchive({ at: clock.now(), outcome: "ok", reason: null });
      logger.info({ archive: archive.name, bytes: archive.bytes }, "Wrote an archive");
      return { archive, failure: undefined };
    } catch (error) {
      const failed =
        error instanceof ArchiveFailedError
          ? error
          : new ArchiveFailedError("The archive couldn't be written", undefined, { cause: error });
      this.#status.recordArchive({
        at: clock.now(),
        outcome: failed.skipped ? "skipped" : "failed",
        reason: failed.problem ?? failed.message,
      });
      logger.error({ err: failed, problem: failed.problem }, "The archive failed");
      // The alert's contexts name the target's problems and `snapshot-failed` only
      // (docs/installation/updates-and-backups.md#alerts-to-admins). A write that failed for
      // another reason, such as an I/O error, still left no copy off the server: `not-writable`
      // tells the admin what is true, and Settings › Backups shows the reason itself.
      return { archive: undefined, failure: failed.problem ?? "not-writable" };
    }
  }

  /**
   * Marks the day's run done and alerts (decision 0016). Delivery failures are logged, never
   * thrown, and the day is marked alerted and the failing flag cleared regardless: a channel that
   * keeps failing must not make every later run alert again.
   */
  async #recordDay(day: string, failure: BackupFailedContext | undefined): Promise<void> {
    const wasFailing = this.#status.status().dailyFailure !== undefined;
    this.#status.recordDailyRun(day, failure);
    if (failure !== undefined) {
      if (this.#status.alertedDay() === day) return;
      this.#status.recordAlertedDay(day);
      await this.#alert(BACKUP_FAILED, { context: failure, day });
    } else if (wasFailing) {
      await this.#alert(BACKUPS_WORK_AGAIN, undefined);
    }
  }

  async #alert(type: string, params: Record<string, string> | undefined): Promise<void> {
    const { delivery, logger } = this.#dependencies;
    try {
      await delivery.deliver({
        type,
        recipients: { kind: "admins" },
        ...(params === undefined ? {} : { params }),
        link: BACKUP_SETTINGS_PATH,
      });
    } catch (error) {
      logger.error({ err: error, type }, "A backup alert couldn't be sent");
    }
  }

  async #checkFreeSpace(): Promise<void> {
    try {
      await this.#dependencies.freeSpaceWatch.check();
    } catch (error) {
      this.#dependencies.logger.error({ err: error }, "The free space check after a backup failed");
    }
  }

  #snapshotDependencies(): SnapshotDependencies {
    const { database, files, paths, clock, logger } = this.#dependencies;
    return { database, files, paths, clock, logger, retention: () => this.retention() };
  }

  #archiveDependencies(): ArchiveDependencies {
    const { secretKey, release, logger, targetFs } = this.#dependencies;
    return {
      targets: this.#targets,
      secretKey,
      release,
      retention: () => this.retention(),
      logger,
      ...(targetFs === undefined ? {} : { fs: targetFs }),
    };
  }
}

/** The files folder in use and the one a pending move goes to, as the state file names them. */
function filesFoldersInState(dataFolder: string): readonly string[] {
  const state = readFilesFolderState(dataPaths(dataFolder).filesFolderState);
  const inUse = filesRootOf(state, dataFolder);
  return state.wanted === null ? [inUse] : [inUse, state.wanted.folder];
}
