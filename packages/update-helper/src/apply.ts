// The helper's apply step (docs/installation/updates-and-backups.md#the-helper-service), run by
// nothomealone-update-apply.service once verify staged a release. It works only from the journal,
// staged.json and the unpacked release in work/: stop the service, take the pre-update snapshot
// with the installed release, run the new release's installer, start the service and check its
// health. A failure after the stop rolls back; a failed rollback leaves the service stopped and
// names the commands that finish it by hand.
import { join } from "node:path";
import type { HealthCheck } from "./health.ts";
import {
  clearJournal,
  JournalError,
  readJournal,
  readStaged,
  writeJournal,
  type Journal,
} from "./journal.ts";
import { APP_UNIT, RELEASE_INSTALLER, type HelperPaths } from "./paths.ts";
import type { UpdateReason } from "./protocol.ts";
import type { Runner } from "./runner.ts";
import { StatusWriter, type Clock, type Outcome } from "./status.ts";
import { clearWork } from "./work.ts";

export interface ApplyDependencies {
  readonly paths: HelperPaths;
  readonly now: Clock;
  readonly runner: Runner;
  readonly healthCheck: HealthCheck;
  readonly log: (line: string) => void;
}

/** parseStatus refuses a longer snapshot path. */
const MAX_SNAPSHOT_PATH = 4096;

/** A step that failed, and why, as the status reports it. */
class StepFailure extends Error {
  override readonly name = "StepFailure";
  readonly reason: UpdateReason;

  constructor(reason: UpdateReason, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** The snapshot's folder, the last line `nothomealone backup --pre-update` prints. */
function snapshotPath(stdout: string): string | null {
  const lines = stdout.split("\n").map((line) => line.trim());
  const last = lines.filter((line) => line !== "").at(-1);
  if (last === undefined || !last.startsWith("/") || last.length > MAX_SNAPSHOT_PATH) return null;
  return last;
}

/** One update's steps, from its journal; each phase is in the journal before it starts. */
export class UpdateSteps {
  readonly #deps: ApplyDependencies;
  readonly #status: StatusWriter;
  #journal: Journal;

  constructor(deps: ApplyDependencies, status: StatusWriter, journal: Journal) {
    this.#deps = deps;
    this.#status = status;
    this.#journal = journal;
  }

  static async resume(deps: ApplyDependencies, journal: Journal): Promise<UpdateSteps> {
    const status = await StatusWriter.resume(deps.paths, deps.now, journal);
    if (journal.snapshot !== null) status.recordSnapshot(journal.snapshot);
    return new UpdateSteps(deps, status, journal);
  }

  async #enter(changes: Partial<Journal>): Promise<void> {
    this.#journal = { ...this.#journal, ...changes };
    await writeJournal(this.#deps.paths, this.#journal);
  }

  async #run(argv: readonly string[]): Promise<{ ok: boolean; stdout: string }> {
    this.#deps.log(`running ${argv.join(" ")}`);
    const { exitCode, stdout } = await this.#deps.runner(argv);
    if (exitCode !== 0) this.#deps.log(`${argv.join(" ")} exited with ${exitCode}`);
    return { ok: exitCode === 0, stdout };
  }

  async #must(argv: readonly string[], reason: UpdateReason, what: string): Promise<string> {
    const { ok, stdout } = await this.#run(argv);
    if (!ok) throw new StepFailure(reason, what);
    return stdout;
  }

  /** The end of the update, either way: the status, then no journal and no work folder. */
  async #finish(outcome: Outcome): Promise<void> {
    await this.#status.finished(outcome);
    await clearJournal(this.#deps.paths);
    await clearWork(this.#deps.paths);
    this.#deps.log(
      `${this.#journal.toVersion}: ${outcome.state}${outcome.reason === null ? "" : ` (${outcome.reason})`}`,
    );
  }

  /** Installs the staged release; answers whether it now runs. */
  async apply(): Promise<boolean> {
    const { paths, healthCheck } = this.#deps;
    await this.#enter({ phase: "backing-up" });
    await this.#status.running("backing-up");
    try {
      await this.#must(["systemctl", "stop", APP_UNIT], "backup-failed", `${APP_UNIT} didn't stop`);
      const stdout = await this.#must(
        [paths.wrapper, "backup", "--pre-update"],
        "backup-failed",
        "The pre-update snapshot failed",
      );
      const snapshot = snapshotPath(stdout);
      if (snapshot === null) {
        throw new StepFailure("backup-failed", "The backup printed no snapshot folder");
      }
      await this.#enter({ phase: "installing", snapshot });
      this.#status.recordSnapshot(snapshot);
    } catch (error) {
      if (!(error instanceof StepFailure)) throw error;
      await this.abandon(error.reason, error.message);
      return false;
    }
    await this.#status.running("installing");
    try {
      await this.#must(
        ["bash", join(this.#journal.release, RELEASE_INSTALLER), "--apply-update"],
        "install-failed",
        `The installer of ${this.#journal.toVersion} failed`,
      );
      await this.#enter({ phase: "restarting", dataTouched: true });
      await this.#status.running("restarting");
      await this.#must(
        ["systemctl", "start", APP_UNIT],
        "start-failed",
        `${APP_UNIT} didn't start`,
      );
      const health = await healthCheck(this.#journal.toVersion);
      if (!health.healthy) throw new StepFailure("unhealthy", health.detail);
    } catch (error) {
      if (!(error instanceof StepFailure)) throw error;
      await this.rollBack(error.reason, error.message);
      return false;
    }
    await this.#finish({ state: "succeeded", reason: null, detail: null });
    return true;
  }

  /**
   * Ends an update that changed nothing yet: starts the installed release again, which a stop may
   * have stopped. Answers whether it started.
   */
  async abandon(reason: UpdateReason, detail: string): Promise<boolean> {
    const { ok } = await this.#run(["systemctl", "start", APP_UNIT]);
    const startDetail = ok
      ? detail
      : `${detail}. ${APP_UNIT} didn't start again: sudo systemctl start nothomealone`;
    await this.#finish({ state: "failed", reason, detail: startDetail });
    return ok;
  }

  /**
   * Puts the release the update started from back in place, and its data when the new release
   * may have changed it. Answers whether that worked.
   */
  async rollBack(reason: UpdateReason, detail: string): Promise<boolean> {
    const { paths, healthCheck } = this.#deps;
    const { fromVersion, dataTouched, snapshot } = this.#journal;
    this.#deps.log(`rolling back to ${fromVersion}: ${detail}`);
    await this.#enter({ phase: "rolling-back" });
    await this.#status.running("rolling-back", reason);
    const installer = join(paths.installFolder, fromVersion, RELEASE_INSTALLER);
    try {
      await this.#must(
        ["systemctl", "stop", APP_UNIT],
        "rollback-failed",
        `${APP_UNIT} didn't stop`,
      );
      await this.#must(
        ["bash", installer, "--apply-update"],
        "rollback-failed",
        `The installer of ${fromVersion} failed`,
      );
      if (dataTouched) {
        if (snapshot === null) throw new StepFailure("rollback-failed", "No snapshot was taken");
        await this.#must(
          [paths.wrapper, "restore", snapshot],
          "rollback-failed",
          `Restoring ${snapshot} failed`,
        );
      } else {
        await this.#must(
          ["systemctl", "start", APP_UNIT],
          "rollback-failed",
          `${APP_UNIT} didn't start`,
        );
        const health = await healthCheck(fromVersion);
        if (!health.healthy) throw new StepFailure("rollback-failed", health.detail);
      }
    } catch (error) {
      if (!(error instanceof StepFailure)) throw error;
      await this.#run(["systemctl", "stop", APP_UNIT]);
      const byHand =
        dataTouched && snapshot !== null
          ? `sudo bash ${installer} --apply-update, then sudo nothomealone restore ${snapshot}`
          : `sudo bash ${installer} --apply-update, then sudo systemctl start nothomealone`;
      await this.#finish({
        state: "failed",
        reason: "rollback-failed",
        detail: `${detail}; rolling back to ${fromVersion} failed: ${error.message}. ${APP_UNIT} is stopped. To go back by hand: ${byHand}`,
      });
      return false;
    }
    await this.#finish({ state: "rolled-back", reason, detail });
    return true;
  }
}

/** Runs apply; answers the exit code: 0 once the new release runs, 1 otherwise. */
export async function apply(deps: ApplyDependencies): Promise<number> {
  const { paths, log } = deps;
  let journal: Journal | null;
  try {
    journal = await readJournal(paths);
  } catch (error) {
    if (!(error instanceof JournalError)) throw error;
    log(`apply: ${error.message}: run sudo nothomealone update-recover`);
    return 1;
  }
  if (journal === null) {
    log("apply: no release is verified to apply");
    return 1;
  }
  if (journal.phase !== "verified") {
    log(`apply: an update was cut off (${journal.phase}): run sudo nothomealone update-recover`);
    return 1;
  }
  const steps = await UpdateSteps.resume(deps, journal);
  const staged = await readStaged(paths).catch((error: unknown) =>
    error instanceof JournalError ? null : Promise.reject(error),
  );
  if (
    staged?.requestId !== journal.requestId ||
    staged.toVersion !== journal.toVersion ||
    staged.release !== journal.release
  ) {
    await steps.abandon("interrupted", "staged.json doesn't match the journal");
    return 1;
  }
  return (await steps.apply()) ? 0 : 1;
}
