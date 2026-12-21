import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access, chmod, mkdir, open, readdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { UpdateAvailability, UpdateResult } from "@nothomealone/contracts";
import {
  APPLY_UNIT,
  compareVersions,
  formatRequest,
  helperPaths,
  isVersion,
  parseStatus,
  PROTOCOL_FORMAT,
  ReleaseRefusal,
  VERIFY_UNIT,
  type HelperPaths,
  type UpdateReason,
  type UpdateState,
  type UpdateStatus,
  type UpdateStep,
} from "@nothomealone/update-helper";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { AuditLog } from "../audit/audit-log.ts";
import { NO_AUDIT_ORIGIN, type AuditOrigin } from "../audit/audit-entry.ts";
import type { Clock } from "../clock.ts";
import type { Db, Sqlite } from "../database/open.ts";
import { updateRuns } from "../database/schema.ts";
import type { Logger } from "../logger.ts";
import {
  checkNewReleaseKnowsDatabase,
  checkRollbackSafe,
  readReleaseJournal,
} from "./migration-guard.ts";
import { downloadRelease, type Fetch } from "./release-download.ts";
import type { ReleaseArchitecture, RunningRelease } from "./release-root.ts";

/** An update run, as the app and the helper's status tell it. */
export interface UpdateRun {
  readonly requestId: string;
  readonly fromVersion: string;
  readonly toVersion: string;
  readonly state: UpdateState;
  readonly step: UpdateStep;
  readonly reason: UpdateReason | null;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
}

export interface UpdateRequest {
  readonly version: string;
  /** The tag the release is published under, which its files are downloaded by. */
  readonly tag: string;
  /** The admin who asked. */
  readonly memberId: string;
  readonly origin: AuditOrigin;
}

/** Updating from Settings (docs/installation/updates-and-backups.md#the-helper-service). */
export interface UpdateService {
  runningRelease(): {
    version: string;
    architecture: ReleaseArchitecture;
    repository: string | null;
    commit: string | null;
    branch: string | null;
  };
  availability(): Promise<UpdateAvailability>;
  /** Throws {@link UpdateUnavailable}, {@link UpdateInProgress} or {@link NotNewer}. */
  request(request: UpdateRequest): Promise<UpdateRun>;
  /** The last run, or null before the first. */
  status(): Promise<UpdateRun | null>;
  start(): void;
  stop(): Promise<void>;
}

/** Updates can't be installed from Settings now; `availability` says why. */
export class UpdateUnavailable extends Error {
  override readonly name = "UpdateUnavailable";
  readonly availability: Exclude<UpdateAvailability, "available">;

  constructor(availability: Exclude<UpdateAvailability, "available">) {
    super(`Updates from Settings are ${availability}`);
    this.availability = availability;
  }
}

/** A run is active; one runs at a time. */
export class UpdateInProgress extends Error {
  override readonly name = "UpdateInProgress";
}

/** The version asked for isn't newer than the one running. */
export class NotNewer extends Error {
  override readonly name = "NotNewer";
}

/** Runs `systemctl` with these arguments and answers how it exited and what it printed. */
export type Systemctl = (
  args: readonly string[],
) => Promise<{ readonly exitCode: number; readonly stdout: string }>;

const SYSTEMCTL_TIMEOUT_MS = 30_000;

export const runSystemctl: Systemctl = async (args) =>
  new Promise((resolve) => {
    execFile("systemctl", [...args], { timeout: SYSTEMCTL_TIMEOUT_MS }, (error, stdout) => {
      const exitCode = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
      resolve({ exitCode, stdout });
    });
  });

export interface UpdateServiceTiming {
  /** How often an active run is reconciled with the helper's status; 15 s by default. */
  readonly reconcileEveryMs?: number;
  /** How long a running run may go unchanged, with neither helper unit active; 60 s by default. */
  readonly quietLimitMs?: number;
  /** How long a download may send nothing; 60 s by default. */
  readonly downloadIdleMs?: number;
}

export interface UpdateServiceDependencies {
  readonly db: Db;
  /** The same database, read for the migrations it has applied. */
  readonly sqlite: Sqlite;
  /** The running release's migrations, `drizzle/` with its `meta/_journal.json`. */
  readonly migrationsFolder: string;
  readonly auditLog: Pick<AuditLog, "record">;
  readonly release: RunningRelease;
  /** `UPDATE_CHECK`: off, nothing is installed from Settings. */
  readonly updateCheck: boolean;
  /** The helper's paths under `/` by default; tests root them in a temporary folder. */
  readonly paths?: HelperPaths;
  readonly fetch?: Fetch;
  readonly systemctl?: Systemctl;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly timing?: UpdateServiceTiming;
}

type UpdateRunRow = typeof updateRuns.$inferSelect;

interface ReleaseSource {
  readonly repository: string;
  readonly keysFolder: string;
}

/** The states systemctl is-active prints for a unit that runs or is about to. */
const BUSY_UNIT_STATES: ReadonlySet<string> = new Set([
  "active",
  "activating",
  "deactivating",
  "reloading",
]);

/**
 * Updates from Settings: the app downloads a newer release and checks its signature, then hands
 * it to the helper service through a request file; the helper's status file tells the rest. A run
 * is a row of `update_runs`, written before the helper takes its pre-update snapshot, so its
 * result is audited once even after a rollback restores the database.
 */
export class HelperUpdateService implements UpdateService {
  readonly #db: Db;
  readonly #sqlite: Sqlite;
  readonly #migrationsFolder: string;
  readonly #auditLog: Pick<AuditLog, "record">;
  readonly #release: RunningRelease;
  readonly #updateCheck: boolean;
  readonly #paths: HelperPaths;
  readonly #fetch: Fetch;
  readonly #systemctl: Systemctl;
  readonly #clock: Clock;
  readonly #logger: Logger;
  readonly #reconcileEveryMs: number;
  readonly #quietLimitMs: number;
  readonly #downloadIdleMs: number | undefined;
  #download: { readonly requestId: string; readonly controller: AbortController } | undefined;
  #downloadDone: Promise<void> | undefined;
  #reconciling: Promise<void> | undefined;
  #timer: NodeJS.Timeout | undefined;
  #stopped = false;

  constructor(dependencies: UpdateServiceDependencies) {
    this.#db = dependencies.db;
    this.#sqlite = dependencies.sqlite;
    this.#migrationsFolder = dependencies.migrationsFolder;
    this.#auditLog = dependencies.auditLog;
    this.#release = dependencies.release;
    this.#updateCheck = dependencies.updateCheck;
    this.#paths = dependencies.paths ?? helperPaths();
    this.#fetch = dependencies.fetch ?? fetch;
    this.#systemctl = dependencies.systemctl ?? runSystemctl;
    this.#clock = dependencies.clock;
    this.#logger = dependencies.logger;
    this.#reconcileEveryMs = dependencies.timing?.reconcileEveryMs ?? 15_000;
    this.#quietLimitMs = dependencies.timing?.quietLimitMs ?? 60_000;
    this.#downloadIdleMs = dependencies.timing?.downloadIdleMs;
  }

  runningRelease() {
    const { version, architecture, repository, commit, branch } = this.#release;
    return { version, architecture, repository, commit, branch };
  }

  async availability(): Promise<UpdateAvailability> {
    if (this.#source() === undefined) return "unsupported";
    if (!this.#updateCheck) return "checks-off";
    return (await exists(this.#paths.switchMarker)) ? "switched-off" : "available";
  }

  async request(request: UpdateRequest): Promise<UpdateRun> {
    const availability = await this.availability();
    if (availability !== "available") throw new UpdateUnavailable(availability);
    const source = this.#source();
    if (source === undefined) throw new UpdateUnavailable("unsupported");
    const fromVersion = this.#release.version;
    if (!isVersion(request.version) || compareVersions(request.version, fromVersion) <= 0) {
      throw new NotNewer(`${request.version} is not newer than ${fromVersion}`);
    }
    await this.#reconcile();
    // From here to the download's start nothing awaits, so two requests can't both pass.
    if (this.#stopped) throw new UpdateInProgress("The server is stopping");
    if (this.#download !== undefined || this.#latestRow()?.state === "running") {
      throw new UpdateInProgress("An update is running");
    }
    const now = this.#clock.now();
    const row: UpdateRunRow = {
      requestId: randomUUID(),
      requestedByMemberId: request.memberId,
      fromVersion,
      toVersion: request.version,
      state: "running",
      step: "downloading",
      reason: null,
      startedAt: now,
      updatedAt: now,
      finishedAt: null,
    };
    this.#db.transaction(() => {
      // An interrupted run the admin never recovered ends here, so its result is audited.
      for (const unfinished of this.#openRows()) this.#finish(unfinished, runOf(unfinished));
      this.#db.insert(updateRuns).values(row).run();
      this.#auditLog.record({
        type: "update.requested",
        details: { fromVersion, toVersion: request.version },
        actor: { kind: "member", memberId: request.memberId },
        targetMemberId: null,
        outcome: "succeeded",
        origin: request.origin,
      });
    });
    const controller = new AbortController();
    this.#download = { requestId: row.requestId, controller };
    this.#downloadDone = this.#runDownload(row, request.tag, source, controller.signal);
    this.#keepReconciling();
    return runOf(row);
  }

  async status(): Promise<UpdateRun | null> {
    await this.#reconcile();
    const latest = this.#latestRow();
    return latest === undefined ? null : runOf(latest);
  }

  start(): void {
    void this.#reconcileLogged();
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    clearInterval(this.#timer);
    this.#timer = undefined;
    this.#download?.controller.abort();
    await this.#downloadDone;
    await this.#reconciling;
  }

  /** Where releases come from and the keys they are checked with; undefined when unsupported. */
  #source(): ReleaseSource | undefined {
    const { scriptInstall, repository, keysFolder } = this.#release;
    if (!scriptInstall || repository === null || keysFolder === null) return undefined;
    return { repository, keysFolder };
  }

  /**
   * Downloads and checks the release, and the database's migrations against both releases'
   * journals (docs/installation/updates-and-backups.md#migration-guard), then writes the request
   * and starts the helper.
   */
  async #runDownload(
    row: UpdateRunRow,
    tag: string,
    source: ReleaseSource,
    signal: AbortSignal,
  ): Promise<void> {
    let failure: UpdateReason | undefined;
    try {
      // Checked first, so a run this release couldn't roll back fails before the download.
      checkRollbackSafe({
        sqlite: this.#sqlite,
        migrationsFolder: this.#migrationsFolder,
        fromVersion: row.fromVersion,
      });
      await downloadRelease({
        ...source,
        version: row.toVersion,
        tag,
        architecture: this.#release.architecture,
        folder: this.#paths.downloadsFolder,
        fetch: this.#fetch,
        signal,
        ...(this.#downloadIdleMs === undefined ? {} : { idleTimeoutMs: this.#downloadIdleMs }),
      });
      checkNewReleaseKnowsDatabase({
        sqlite: this.#sqlite,
        journal: await readReleaseJournal({
          downloadsFolder: this.#paths.downloadsFolder,
          version: row.toVersion,
          architecture: this.#release.architecture,
        }),
        fromVersion: row.fromVersion,
        toVersion: row.toVersion,
      });
      await this.#writeRequest(row);
      this.#update(row.requestId, { step: "checking", updatedAt: this.#clock.now() });
    } catch (error) {
      failure = signal.aborted ? "interrupted" : reasonOf(error);
      this.#logger.warn(
        { err: error, toVersion: row.toVersion },
        "The update failed before the helper started",
      );
    } finally {
      this.#download = undefined;
    }
    failure ??= await this.#startHelper();
    if (failure !== undefined) {
      this.#update(row.requestId, {
        state: "failed",
        reason: failure,
        updatedAt: this.#clock.now(),
      });
    }
    await this.#reconcileLogged();
  }

  /** The request file, 0600 in the service user's 0700 folder, written whole then renamed in. */
  async #writeRequest(row: UpdateRunRow): Promise<void> {
    const folder = this.#paths.requestFolder;
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await chmod(folder, 0o700);
    const temporary = join(folder, `.${this.#paths.requestFileName}.${randomUUID()}`);
    try {
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(
          formatRequest({
            format: PROTOCOL_FORMAT,
            requestId: row.requestId,
            version: row.toVersion,
          }),
        );
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporary, join(folder, this.#paths.requestFileName));
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  /** Starts verify without waiting for it, as polkit lets the service user; a failure's reason. */
  async #startHelper(): Promise<UpdateReason | undefined> {
    try {
      const { exitCode } = await this.#systemctl([
        "--no-ask-password",
        "--no-block",
        "start",
        VERIFY_UNIT,
      ]);
      if (exitCode === 0) return undefined;
      this.#logger.error({ exitCode }, `systemctl couldn't start ${VERIFY_UNIT}`);
    } catch (error) {
      this.#logger.error({ err: error }, `systemctl couldn't start ${VERIFY_UNIT}`);
    }
    return "start-failed";
  }

  async #reconcileLogged(): Promise<void> {
    try {
      await this.#reconcile();
    } catch (error) {
      this.#logger.error({ err: error }, "Couldn't reconcile the update run");
    }
  }

  /** One reconcile at a time, each starting after the call, so it sees every change before it. */
  async #reconcile(): Promise<void> {
    const next = (this.#reconciling ?? Promise.resolve())
      .catch(() => undefined)
      .then(async () => this.#reconcileOnce());
    this.#reconciling = next;
    try {
      await next;
    } finally {
      if (this.#reconciling === next) this.#reconciling = undefined;
    }
  }

  /**
   * Brings each unfinished run up to date with the download and the helper's status. A run that
   * ended is audited once and its files removed; an interrupted one waits for `update-recover`.
   */
  async #reconcileOnce(): Promise<void> {
    let active = false;
    for (const { requestId } of this.#openRows()) {
      // Read again just before the download in progress is looked at, so the two agree.
      const row = this.#openRow(requestId);
      if (row === undefined) continue;
      const run = await this.#merged(row);
      if (run.state === "running" || run.state === "interrupted") {
        active ||= run.state === "running";
        this.#saveIfUnchanged(row, run);
      } else {
        this.#db.transaction(() => {
          this.#finish(row, run);
        });
      }
    }
    if (active) {
      this.#keepReconciling();
      return;
    }
    clearInterval(this.#timer);
    this.#timer = undefined;
    await this.#removeHandedFiles();
  }

  /** The run as the download in progress, the helper's status or the row tells it. */
  async #merged(row: UpdateRunRow): Promise<UpdateRun> {
    const run = runOf(row);
    if (this.#download?.requestId === row.requestId) {
      return { ...run, state: "running", step: "downloading", reason: null };
    }
    const status = await this.#readStatus();
    if (status?.requestId === row.requestId) {
      const reported = fromStatus(run, status);
      if (reported.state === "running" && (await this.#gone(new Date(status.updatedAt)))) {
        return { ...reported, state: "interrupted", reason: "interrupted" };
      }
      return reported;
    }
    if (run.state !== "running") return run;
    // The server stopped mid-download, or the helper never reported: nothing was changed.
    if (run.step === "downloading" || (await this.#gone(row.updatedAt))) {
      return { ...run, state: "failed", reason: "interrupted" };
    }
    return run;
  }

  /** Quiet for longer than the limit, with neither helper unit running. */
  async #gone(since: Date): Promise<boolean> {
    if (this.#clock.now().getTime() - since.getTime() <= this.#quietLimitMs) return false;
    return !(await this.#helperActive());
  }

  async #helperActive(): Promise<boolean> {
    const units = [VERIFY_UNIT, APPLY_UNIT];
    try {
      const { exitCode, stdout } = await this.#systemctl(["is-active", ...units]);
      const states = stdout
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "");
      // One state per unit, or systemctl couldn't tell: it timed out, or systemd didn't answer.
      if (states.length !== units.length) {
        this.#logger.warn({ exitCode, stdout }, "systemctl couldn't tell whether the helper runs");
        return true;
      }
      return states.some((state) => BUSY_UNIT_STATES.has(state));
    } catch (error) {
      // Unknown counts as active, so a run that may still go on is never called interrupted.
      this.#logger.warn({ err: error }, "Couldn't ask systemd whether the helper runs");
      return true;
    }
  }

  async #readStatus(): Promise<UpdateStatus | null> {
    let text: string;
    try {
      text = await readFile(this.#paths.statusFile, "utf8");
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
    try {
      return parseStatus(text);
    } catch (error) {
      this.#logger.warn({ err: error }, "The helper's status can't be read");
      return null;
    }
  }

  /**
   * Marks the run finished and records `update.finished`, once per run; call in a transaction.
   * Nothing happens if the row changed since it was read: the next reconcile sees the change.
   */
  #finish(row: UpdateRunRow, run: UpdateRun): void {
    const result = resultOf(run.state);
    if (result === undefined) return;
    const changes = this.#updateIfUnchanged(row, {
      state: run.state,
      step: run.step,
      reason: run.reason,
      finishedAt: this.#clock.now(),
    });
    if (changes === 0) return;
    this.#auditLog.record({
      type: "update.finished",
      details: {
        fromVersion: row.fromVersion,
        toVersion: row.toVersion,
        result,
        reason: run.reason,
      },
      actor: { kind: "member", memberId: row.requestedByMemberId },
      targetMemberId: null,
      outcome: result === "succeeded" ? "succeeded" : "failed",
      origin: NO_AUDIT_ORIGIN,
    });
  }

  /** The downloads and the request, once no run needs them; the helper keeps its own copies. */
  async #removeHandedFiles(): Promise<void> {
    // Outside a script install the paths aren't this server's, such as in tests and development.
    if (!this.#release.scriptInstall || this.#download !== undefined) return;
    await rm(join(this.#paths.requestFolder, this.#paths.requestFileName), { force: true });
    let names: string[];
    try {
      names = await readdir(this.#paths.downloadsFolder);
    } catch (error) {
      if (isMissing(error)) return;
      throw error;
    }
    if (this.#download !== undefined) return;
    await Promise.all(
      names.map(async (name) =>
        rm(join(this.#paths.downloadsFolder, name), { recursive: true, force: true }),
      ),
    );
  }

  #keepReconciling(): void {
    if (this.#timer !== undefined || this.#stopped) return;
    this.#timer = setInterval(() => void this.#reconcileLogged(), this.#reconcileEveryMs);
    this.#timer.unref();
  }

  /** Keeps what the reconcile learnt, unless the download changed the row meanwhile. */
  #saveIfUnchanged(row: UpdateRunRow, run: UpdateRun): void {
    if (run.state === row.state && run.step === row.step && run.reason === row.reason) return;
    this.#updateIfUnchanged(row, { state: run.state, step: run.step, reason: run.reason });
  }

  /** Changes an unfinished row as it was read; answers how many rows changed, 0 or 1. */
  #updateIfUnchanged(row: UpdateRunRow, change: Partial<UpdateRunRow>): number {
    return this.#db
      .update(updateRuns)
      .set(change)
      .where(
        and(
          eq(updateRuns.requestId, row.requestId),
          eq(updateRuns.updatedAt, row.updatedAt),
          isNull(updateRuns.finishedAt),
        ),
      )
      .run().changes;
  }

  #update(requestId: string, change: Partial<UpdateRunRow>): void {
    this.#db.update(updateRuns).set(change).where(eq(updateRuns.requestId, requestId)).run();
  }

  #openRows(): UpdateRunRow[] {
    return this.#db
      .select()
      .from(updateRuns)
      .where(isNull(updateRuns.finishedAt))
      .orderBy(asc(updateRuns.startedAt))
      .all();
  }

  #openRow(requestId: string): UpdateRunRow | undefined {
    return this.#db
      .select()
      .from(updateRuns)
      .where(and(eq(updateRuns.requestId, requestId), isNull(updateRuns.finishedAt)))
      .get();
  }

  #latestRow(): UpdateRunRow | undefined {
    return this.#db.select().from(updateRuns).orderBy(desc(updateRuns.startedAt)).limit(1).get();
  }
}

function runOf(row: UpdateRunRow): UpdateRun {
  return {
    requestId: row.requestId,
    fromVersion: row.fromVersion,
    toVersion: row.toVersion,
    state: row.state,
    step: row.step,
    reason: row.reason,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  };
}

function fromStatus(run: UpdateRun, status: UpdateStatus): UpdateRun {
  return {
    ...run,
    state: status.state,
    step: status.step,
    reason: status.reason,
    finishedAt: status.finishedAt === null ? null : new Date(status.finishedAt),
  };
}

function resultOf(state: UpdateState): UpdateResult | undefined {
  return state === "running" ? undefined : state;
}

function reasonOf(error: unknown): UpdateReason {
  return error instanceof ReleaseRefusal ? error.reason : "download-missing";
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
