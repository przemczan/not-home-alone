import { randomUUID } from "node:crypto";
import { access, chmod, mkdir, open, readdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { UpdateAvailability, UpdateResult } from "@nothomealone/contracts";
import {
  APPLY_UNIT,
  compareVersions,
  formatRequest,
  helperPaths,
  isAllowedBranch,
  isVersion,
  MAIN_BRANCH,
  parseStatus,
  PROTOCOL_FORMAT,
  releaseFileNames,
  ReleaseRefusal,
  VERIFY_UNIT,
  type HelperPaths,
  type UpdateSource,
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
import { BranchSwitch, BranchSwitchFailed, type BranchSwitchRequest } from "./branch-switch.ts";
import { GitSource } from "./git-source.ts";
import { downloadRelease, type Fetch } from "./release-download.ts";
import type { ReleaseArchitecture, RunningRelease } from "./release-root.ts";
import { anyUnitBusy, runSystemctl, startUnit, type Systemctl } from "./systemctl.ts";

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
  /**
   * The tag the release is published under, which its files are downloaded by; null in git mode,
   * where the version must be head.json's.
   */
  readonly tag: string | null;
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
  /** Where updates come from, as config.env names it. */
  source(): UpdateSource;
  /** In git mode, the git units and their records this service uses; null otherwise. */
  gitSource(): GitSource | null;
  availability(): Promise<UpdateAvailability>;
  /**
   * Throws {@link UpdateUnavailable}, {@link UpdateInProgress}, {@link NotNewer}, or in git mode
   * {@link NotLatest} and {@link SameCommit}.
   */
  request(request: UpdateRequest): Promise<UpdateRun>;
  /**
   * In git mode, switches the branch updates build; nothing installs. Throws
   * {@link UpdateUnavailable}, {@link UpdateInProgress}, {@link BranchSwitchFailed} or
   * BranchMigrationsMissing.
   */
  switchBranch(request: BranchSwitchRequest): Promise<void>;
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

/** In git mode: the version asked for isn't the one of the branch's latest commit the check found. */
export class NotLatest extends Error {
  override readonly name = "NotLatest";
}

/** In git mode: the branch's latest commit is the one running. */
export class SameCommit extends Error {
  override readonly name = "SameCommit";
}

/** In git mode: the build failed, or made another commit than the one asked for. */
class BuildFailed extends Error {
  override readonly name = "BuildFailed";
}

export interface UpdateServiceTiming {
  /** How often an active run is reconciled with the helper's status; 15 s by default. */
  readonly reconcileEveryMs?: number;
  /** How long a running run may go unchanged, with neither helper unit active; 60 s by default. */
  readonly quietLimitMs?: number;
  /** How long a download may send nothing; 60 s by default. */
  readonly downloadIdleMs?: number;
  /** How often a git-mode build's status is read while it runs; 15 s by default. */
  readonly buildPollMs?: number;
  /** How often switch.json is read while a branch switch runs; 1 s by default. */
  readonly switchPollMs?: number;
  /** How long one step of a branch switch is waited for; 5 minutes by default. */
  readonly switchWaitLimitMs?: number;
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
  /** Where updates come from, as config.env names it; signed releases by default. */
  readonly updateSource?: UpdateSource;
  /** The helper's paths under `/` by default; tests root them in a temporary folder. */
  readonly paths?: HelperPaths;
  readonly fetch?: Fetch;
  readonly systemctl?: Systemctl;
  /** The build user's group's id, which the switch request is given; /etc/group's by default. */
  readonly buildGroupId?: () => Promise<number>;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly timing?: UpdateServiceTiming;
}

type UpdateRunRow = typeof updateRuns.$inferSelect;

interface ReleaseSource {
  readonly kind: "release";
  readonly repository: string;
  readonly keysFolder: string;
}

interface GitBranchSource {
  readonly kind: "git";
}

/** The steps the app runs itself, before the helper takes over. */
type PreparingStep = Extract<UpdateStep, "downloading" | "building">;

/**
 * Updates from Settings: the app downloads a newer release and checks its signature, or in git mode
 * has the build unit build the branch's latest commit, then hands it to the helper service through
 * a request file; the helper's status file tells the rest. A run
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
  readonly #updateSource: UpdateSource;
  readonly #git: GitSource;
  readonly #branchSwitch: BranchSwitch;
  readonly #paths: HelperPaths;
  readonly #fetch: Fetch;
  readonly #systemctl: Systemctl;
  readonly #clock: Clock;
  readonly #logger: Logger;
  readonly #reconcileEveryMs: number;
  readonly #quietLimitMs: number;
  readonly #downloadIdleMs: number | undefined;
  readonly #buildPollMs: number;
  /** The run whose download or build the app runs now, before the helper takes over. */
  #preparing:
    | {
        readonly requestId: string;
        readonly step: PreparingStep;
        readonly controller: AbortController;
      }
    | undefined;
  #preparingDone: Promise<void> | undefined;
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
    this.#updateSource = dependencies.updateSource ?? { kind: "release" };
    this.#paths = dependencies.paths ?? helperPaths();
    this.#fetch = dependencies.fetch ?? fetch;
    this.#systemctl = dependencies.systemctl ?? runSystemctl;
    this.#clock = dependencies.clock;
    this.#logger = dependencies.logger;
    this.#reconcileEveryMs = dependencies.timing?.reconcileEveryMs ?? 15_000;
    this.#quietLimitMs = dependencies.timing?.quietLimitMs ?? 60_000;
    this.#downloadIdleMs = dependencies.timing?.downloadIdleMs;
    this.#buildPollMs = dependencies.timing?.buildPollMs ?? 15_000;
    this.#git = new GitSource({
      paths: this.#paths,
      systemctl: this.#systemctl,
      logger: this.#logger,
      startingBranch: this.#updateSource.kind === "git" ? this.#updateSource.branch : MAIN_BRANCH,
      ...(dependencies.buildGroupId === undefined
        ? {}
        : { buildGroupId: dependencies.buildGroupId }),
    });
    const { switchPollMs, switchWaitLimitMs } = dependencies.timing ?? {};
    this.#branchSwitch = new BranchSwitch({
      source: this.#git,
      sqlite: this.#sqlite,
      auditLog: this.#auditLog,
      clock: this.#clock,
      logger: this.#logger,
      timing: {
        ...(switchPollMs === undefined ? {} : { pollMs: switchPollMs }),
        ...(switchWaitLimitMs === undefined ? {} : { waitLimitMs: switchWaitLimitMs }),
      },
    });
  }

  source(): UpdateSource {
    return this.#updateSource;
  }

  gitSource(): GitSource | null {
    return this.#updateSource.kind === "git" ? this.#git : null;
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
    const prepare =
      source.kind === "git"
        ? await this.#gitPreparation(request)
        : this.#releasePreparation(request, source);
    await this.#reconcile();
    // From here to the download's or build's start nothing awaits, so two requests can't both pass.
    if (this.#stopped) throw new UpdateInProgress("The server is stopping");
    if (
      this.#preparing !== undefined ||
      this.#branchSwitch.active ||
      this.#latestRow()?.state === "running"
    ) {
      throw new UpdateInProgress("An update or a branch switch is running");
    }
    const now = this.#clock.now();
    const row: UpdateRunRow = {
      requestId: randomUUID(),
      requestedByMemberId: request.memberId,
      fromVersion,
      toVersion: request.version,
      state: "running",
      step: prepare.step,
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
    this.#preparing = { requestId: row.requestId, step: prepare.step, controller };
    this.#preparingDone = this.#prepareAndStart(row, prepare, controller.signal);
    this.#keepReconciling();
    return runOf(row);
  }

  async switchBranch(request: BranchSwitchRequest): Promise<void> {
    const availability = await this.availability();
    if (availability !== "available") throw new UpdateUnavailable(availability);
    const source = this.#source();
    if (source?.kind !== "git" || this.#updateSource.kind !== "git") {
      throw new UpdateUnavailable("unsupported");
    }
    const { allowedBranches } = this.#updateSource;
    if (!isAllowedBranch(allowedBranches, request.branch)) {
      throw new BranchSwitchFailed(
        `${request.branch} is not main and doesn't match NOTHOMEALONE_UPDATE_BRANCHES (${allowedBranches})`,
      );
    }
    const unitsBusy = await Promise.all([
      this.#git.gitCheckBusy(),
      this.#git.buildBusy(),
      this.#git.switchBusy(),
    ]);
    if (unitsBusy.includes(true)) {
      throw new UpdateInProgress("The git check, a build or a branch switch is running");
    }
    await this.#reconcile();
    // From here to the switch's start nothing awaits, so a switch and an update can't both pass.
    if (this.#stopped) throw new UpdateInProgress("The server is stopping");
    if (
      this.#preparing !== undefined ||
      this.#branchSwitch.active ||
      this.#latestRow()?.state === "running"
    ) {
      throw new UpdateInProgress("An update or a branch switch is running");
    }
    await this.#branchSwitch.switchTo(request);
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
    this.#branchSwitch.stop();
    clearInterval(this.#timer);
    this.#timer = undefined;
    this.#preparing?.controller.abort();
    await this.#preparingDone;
    await this.#reconciling;
  }

  /**
   * Where updates come from: the releases and the keys they are checked with, or in git mode the
   * branch the instance is on; undefined when unsupported.
   */
  #source(): ReleaseSource | GitBranchSource | undefined {
    const { scriptInstall, repository, keysFolder } = this.#release;
    if (!scriptInstall) return undefined;
    if (this.#updateSource.kind === "git") {
      return { kind: "git" };
    }
    if (repository === null || keysFolder === null) return undefined;
    return { kind: "release", repository, keysFolder };
  }

  /** Refuses a release that isn't newer; else the download and the checks of its tarball. */
  #releasePreparation(request: UpdateRequest, source: ReleaseSource): Preparation {
    const fromVersion = this.#release.version;
    const { version, tag } = request;
    if (!isVersion(version) || compareVersions(version, fromVersion) <= 0) {
      throw new NotNewer(`${version} is not newer than ${fromVersion}`);
    }
    if (tag === null) throw new NotLatest(`${version} has no release tag`);
    return {
      step: "downloading",
      fallbackReason: "download-missing",
      run: async (row, signal) => {
        await downloadRelease({
          repository: source.repository,
          keysFolder: source.keysFolder,
          version,
          tag,
          architecture: this.#release.architecture,
          folder: this.#paths.downloadsFolder,
          fetch: this.#fetch,
          signal,
          ...(this.#downloadIdleMs === undefined ? {} : { idleTimeoutMs: this.#downloadIdleMs }),
        });
        const { tarball } = releaseFileNames(row.toVersion, this.#release.architecture);
        return join(this.#paths.downloadsFolder, tarball);
      },
    };
  }

  /**
   * In git mode, only the version of the branch's latest commit the check found, and not the commit
   * running; then the build of that commit.
   */
  async #gitPreparation(request: UpdateRequest): Promise<Preparation> {
    const branch = await this.#git.readSelectedBranch();
    let head;
    try {
      head = await this.#git.readHead();
    } catch (error) {
      this.#logger.warn({ err: error }, "The git check's head.json can't be read");
      head = null;
    }
    if (
      head?.commit == null ||
      head.version === null ||
      head.branch !== branch ||
      head.version !== request.version
    ) {
      throw new NotLatest(`${request.version} is not the latest commit's version`);
    }
    if (head.commit === this.#release.commit) {
      throw new SameCommit(`${head.commit} is the commit running`);
    }
    const commit = head.commit;
    return {
      step: "building",
      fallbackReason: "build-failed",
      run: async (row, signal) => this.#build(row, commit, signal),
    };
  }

  /**
   * Starts the build unit, with nothing from the app, and waits for its status. Answers the built
   * tarball, once built.json confirms it is of the commit asked for.
   */
  async #build(row: UpdateRunRow, commit: string, signal: AbortSignal): Promise<string> {
    if (!(await this.#git.startBuild())) throw new BuildFailed("The build unit didn't start");
    await this.#buildEnded(commit, row.startedAt, signal);
    const built = await this.#git.readBuilt();
    if (built?.commit !== commit || built.version !== row.toVersion) {
      throw new BuildFailed(
        `built.json is of ${built?.commit ?? "no commit"}, not ${commit} as ${row.toVersion}`,
      );
    }
    return this.#git.builtTarball(built);
  }

  /**
   * Waits until build-status.json says this build of the commit is built, or failed. A status from
   * before the run stands for another build; a build unit idle on two looks running, with no status
   * of its own, ended without one, as when it refused to start.
   */
  async #buildEnded(commit: string, since: Date, signal: AbortSignal): Promise<void> {
    let idleLooks = 0;
    for (;;) {
      await sleep(this.#buildPollMs, undefined, { signal });
      const status = await this.#git.readBuildStatus();
      const own =
        status !== null &&
        status.commit === commit &&
        Date.parse(status.updatedAt) >= since.getTime();
      if (own && status.phase === "built") return;
      if (own && status.phase === "failed") {
        this.#logger.warn({ commit, logTail: status.logTail }, "The build failed");
        throw new BuildFailed(`The build of ${commit} failed`);
      }
      idleLooks = (await this.#git.buildBusy()) ? 0 : idleLooks + 1;
      if (idleLooks >= 2) throw new BuildFailed(`The build of ${commit} ended without a status`);
    }
  }

  /**
   * Gets the new release ready: downloads it, or in git mode builds it. Checks the database's
   * migrations against both releases' journals first and last
   * (docs/installation/updates-and-backups.md#migration-guard), then writes the request and starts
   * the helper.
   */
  async #prepareAndStart(
    row: UpdateRunRow,
    preparation: Preparation,
    signal: AbortSignal,
  ): Promise<void> {
    let failure: UpdateReason | undefined;
    try {
      // Checked first, so a run this release couldn't roll back fails before the download or build.
      checkRollbackSafe({
        sqlite: this.#sqlite,
        migrationsFolder: this.#migrationsFolder,
        fromVersion: row.fromVersion,
      });
      const tarball = await preparation.run(row, signal);
      checkNewReleaseKnowsDatabase({
        sqlite: this.#sqlite,
        journal: await readReleaseJournal(tarball),
        fromVersion: row.fromVersion,
        toVersion: row.toVersion,
      });
      await this.#writeRequest(row);
      this.#update(row.requestId, { step: "checking", updatedAt: this.#clock.now() });
    } catch (error) {
      failure = signal.aborted
        ? "interrupted"
        : reasonOf(
            error,
            error instanceof BuildFailed ? "build-failed" : preparation.fallbackReason,
          );
      this.#logger.warn(
        { err: error, toVersion: row.toVersion },
        "The update failed before the helper started",
      );
    } finally {
      this.#preparing = undefined;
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
    return (await startUnit(this.#systemctl, VERIFY_UNIT, this.#logger))
      ? undefined
      : "start-failed";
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

  /** The run as the download or build in progress, the helper's status or the row tells it. */
  async #merged(row: UpdateRunRow): Promise<UpdateRun> {
    const run = runOf(row);
    if (this.#preparing?.requestId === row.requestId) {
      return { ...run, state: "running", step: this.#preparing.step, reason: null };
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
    // The server stopped mid-download or mid-build, or the helper never reported: nothing changed.
    if (isPreparing(run.step) || (await this.#gone(row.updatedAt))) {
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
    return anyUnitBusy(this.#systemctl, [VERIFY_UNIT, APPLY_UNIT], this.#logger);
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
    if (!this.#release.scriptInstall || this.#preparing !== undefined) return;
    await rm(join(this.#paths.requestFolder, this.#paths.requestFileName), { force: true });
    let names: string[];
    try {
      names = await readdir(this.#paths.downloadsFolder);
    } catch (error) {
      if (isMissing(error)) return;
      throw error;
    }
    if (this.#preparing !== undefined) return;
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

/** How a run gets its new release ready before the helper takes over. */
interface Preparation {
  readonly step: PreparingStep;
  /** The reason a failure the preparation doesn't name ends the run with. */
  readonly fallbackReason: UpdateReason;
  /** Downloads or builds the release; answers its tarball's path. */
  run(row: UpdateRunRow, signal: AbortSignal): Promise<string>;
}

function isPreparing(step: UpdateStep): step is PreparingStep {
  return step === "downloading" || step === "building";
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

function reasonOf(error: unknown, fallback: UpdateReason): UpdateReason {
  return error instanceof ReleaseRefusal ? error.reason : fallback;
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
