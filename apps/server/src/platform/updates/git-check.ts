import { setTimeout as sleep } from "node:timers/promises";
import {
  BUILD_WARNING_MAX_LENGTH,
  type GitUpdates,
  type ReleaseCheck as ReleaseCheckAnswer,
} from "@nothomealone/contracts";
import type { Head } from "@nothomealone/update-helper";
import type { Logger } from "../logger.ts";
import type { GitSource } from "./git-source.ts";

export interface GitCheckTiming {
  /** How often a check's end is looked for; 1 s by default. */
  readonly pollMs?: number;
  /**
   * How long Check now and the timer wait for the check unit; 2 minutes by default. A check that
   * takes longer goes on, and the overview shows its head.json once it is written.
   */
  readonly waitLimitMs?: number;
}

export interface GitCheckDependencies {
  readonly source: GitSource;
  /** The repository config.env names, which the overview shows. */
  readonly repository: string;
  /** config.env's glob of the branches the instance may switch to besides main. */
  readonly allowedBranches: string;
  /** `UPDATE_CHECK`: off, the timer and Check now never start the check. */
  readonly enabled: boolean;
  readonly logger: Logger;
  readonly timing?: GitCheckTiming;
}

/** What Settings › Updates shows of the branch in git mode. */
export interface GitCheckOverview {
  readonly git: GitUpdates;
  readonly check: ReleaseCheckAnswer;
  /** Whether the branch's latest commit differs from the one running. */
  readonly newer: boolean;
}

/**
 * The update check of a test instance in git mode (docs/installation/git-mode.md): the update timer
 * and Check now start the git check unit instead of asking GitHub, and wait for its head.json. The
 * unit fetches the selected branch; the app only chooses when it starts.
 */
export class GitCheck {
  readonly #dependencies: GitCheckDependencies;
  readonly #pollMs: number;
  readonly #waitLimitMs: number;
  readonly #stopping = new AbortController();
  #running: Promise<void> | undefined;

  constructor(dependencies: GitCheckDependencies) {
    this.#dependencies = dependencies;
    this.#pollMs = dependencies.timing?.pollMs ?? 1000;
    this.#waitLimitMs = dependencies.timing?.waitLimitMs ?? 120_000;
  }

  get enabled(): boolean {
    return this.#dependencies.enabled;
  }

  /**
   * Starts the git check and waits until it wrote head.json or ended; never throws for the unit's
   * sake. A call while one runs joins it.
   */
  check(): Promise<void> {
    if (!this.enabled || this.#stopping.signal.aborted) return Promise.resolve();
    this.#running ??= this.#run().finally(() => {
      this.#running = undefined;
    });
    return this.#running;
  }

  /** When the last check ran, as head.json says; null before the first. */
  lastAttemptAt(): Date | null {
    const checkedAt = this.#dependencies.source.readHeadSync()?.checkedAt;
    return checkedAt === undefined ? null : new Date(checkedAt);
  }

  /** Stops waiting for a check; the unit itself goes on. */
  async stop(): Promise<void> {
    this.#stopping.abort();
    await this.#running;
  }

  async overview(running: {
    readonly commit: string | null;
    readonly branch: string | null;
  }): Promise<GitCheckOverview> {
    const { repository, allowedBranches, source } = this.#dependencies;
    const [head, branch] = await Promise.all([this.#head(), source.readSelectedBranch()]);
    // A head.json of another branch, from before the switch to this one, offers nothing.
    const read = head.read?.branch === branch ? head.read : null;
    const latestCommit = read?.commit ?? null;
    const checkedAt = read?.checkedAt ?? null;
    const failure = head.failure ?? read?.failure ?? null;
    // The git check clears the back-on-main notice only at its first run after main is installed;
    // the notice stops showing as soon as main's latest commit runs.
    const installed =
      latestCommit !== null && running.commit === latestCommit && running.branch === branch;
    return {
      git: {
        repository,
        branch,
        branches: [...(head.read?.branches ?? [])],
        allowedBranches,
        returnedToMain: installed ? null : (head.read?.returnedToMain ?? null),
        latestCommit,
        latestVersion: read?.version ?? null,
        checkedAt,
        failure,
        buildWarning: await this.#buildWarning(),
      },
      check: {
        enabled: this.enabled,
        lastCheckedAt: failure === null ? checkedAt : null,
        lastFailedAt: failure === null ? null : checkedAt,
        // The release check's failure codes are GitHub's; the git check's own words are in `git`.
        failure: null,
      },
      newer: latestCommit !== null && latestCommit !== running.commit,
    };
  }

  async #run(): Promise<void> {
    const { source, logger } = this.#dependencies;
    const signal = this.#stopping.signal;
    // A branch switch runs the git check of the branch it chooses; one started beside it could
    // write head.json of the branch switched from.
    if (await source.switchBusy()) return;
    const before = (await this.#head()).read?.checkedAt ?? null;
    if (!(await source.startGitCheck())) return;
    const startedAt = Date.now();
    try {
      for (let polls = 1; Date.now() - startedAt < this.#waitLimitMs; polls += 1) {
        await sleep(this.#pollMs, undefined, { signal });
        if (((await this.#head()).read?.checkedAt ?? null) !== before) return;
        // From the second look on, the unit has had time to start: idle means it ended.
        if (polls >= 2 && !(await source.gitCheckBusy())) return;
      }
      logger.warn("The git check goes on past Check now's wait; its result shows once written");
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }

  /** head.json, or why it can't be read: the check's own failure is in the file. */
  async #head(): Promise<{ readonly read: Head | null; readonly failure: string | null }> {
    try {
      return { read: await this.#dependencies.source.readHead(), failure: null };
    } catch (error) {
      this.#dependencies.logger.warn({ err: error }, "The git check's head.json can't be read");
      return { read: null, failure: "The git check's head.json can't be read." };
    }
  }

  /** The last build's warnings, such as its ffmpeg recipe differing from the running release's. */
  async #buildWarning(): Promise<string | null> {
    try {
      const warnings = (await this.#dependencies.source.readBuildStatus())?.warnings ?? [];
      return warnings.length === 0 ? null : warnings.join("\n").slice(0, BUILD_WARNING_MAX_LENGTH);
    } catch (error) {
      this.#dependencies.logger.warn({ err: error }, "The build's status can't be read");
      return null;
    }
  }
}
