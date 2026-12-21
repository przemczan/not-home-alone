import { setTimeout as sleep } from "node:timers/promises";
import type { BranchSwitch as SwitchRecord, SwitchRequest } from "@nothomealone/update-helper";
import type { AuditLog } from "../audit/audit-log.ts";
import type { AuditOrigin } from "../audit/audit-entry.ts";
import type { Clock } from "../clock.ts";
import { appliedMigrationTags, unknownMigrationTags } from "../database/migration-tags.ts";
import type { Sqlite } from "../database/open.ts";
import type { Logger } from "../logger.ts";
import type { GitSource } from "./git-source.ts";

export interface BranchSwitchRequest {
  /** A branch name, as the contract's schema checked it. */
  readonly branch: string;
  /** The admin who asked. */
  readonly memberId: string;
  readonly origin: AuditOrigin;
}

/** The branch couldn't be fetched or chosen, or isn't one the instance may switch to. */
export class BranchSwitchFailed extends Error {
  override readonly name = "BranchSwitchFailed";
}

/** The branch's migration journal lacks migrations the database ran; nothing was chosen. */
export class BranchMigrationsMissing extends Error {
  override readonly name = "BranchMigrationsMissing";
  readonly branch: string;
  readonly tags: readonly string[];

  constructor(branch: string, tags: readonly string[]) {
    super(`${branch} lacks ${tags.length} of the database's migrations`);
    this.branch = branch;
    this.tags = tags;
  }
}

export interface BranchSwitchTiming {
  /** How often switch.json is read while the switch unit runs; 1 s by default. */
  readonly pollMs?: number;
  /** How long one step of the switch unit is waited for; 5 minutes by default. */
  readonly waitLimitMs?: number;
}

export interface BranchSwitchDependencies {
  readonly source: GitSource;
  /** The database, read for the migrations it has applied. */
  readonly sqlite: Sqlite;
  readonly auditLog: Pick<AuditLog, "record">;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly timing?: BranchSwitchTiming;
}

/**
 * Switching the branch a git-mode test instance builds (docs/installation/git-mode.md#switching-branches):
 * the switch unit looks at the branch and reads its migration journal; only when it lists every
 * migration the database ran is the branch chosen, which runs the git check of it. Nothing
 * installs, and git ancestry is never asked: the journal alone tells whether the branch's build
 * could open the database. The caller refuses a switch while an update, check or build runs.
 */
export class BranchSwitch {
  readonly #dependencies: BranchSwitchDependencies;
  readonly #pollMs: number;
  readonly #waitLimitMs: number;
  readonly #stopping = new AbortController();
  #active = false;

  constructor(dependencies: BranchSwitchDependencies) {
    this.#dependencies = dependencies;
    this.#pollMs = dependencies.timing?.pollMs ?? 1000;
    this.#waitLimitMs = dependencies.timing?.waitLimitMs ?? 300_000;
  }

  /** Whether a switch runs now; one runs at a time. */
  get active(): boolean {
    return this.#active;
  }

  /**
   * Looks at the branch, then chooses it; throws {@link BranchMigrationsMissing} or
   * {@link BranchSwitchFailed}. The caller checks {@link active} just before, with nothing awaited
   * between.
   */
  async switchTo(request: BranchSwitchRequest): Promise<void> {
    if (this.#active) throw new Error("A branch switch is running");
    this.#active = true;
    try {
      const { source, sqlite, auditLog, logger } = this.#dependencies;
      const { branch } = request;
      const fromBranch = await source.readSelectedBranch();
      const looked = await this.#step({ branch, step: "look" });
      const missing = unknownMigrationTags(appliedMigrationTags(sqlite), looked.migrationTags);
      if (missing.length > 0) {
        logger.warn(
          { branch, tags: missing },
          "The branch lacks migrations the database ran; it isn't chosen",
        );
        throw new BranchMigrationsMissing(branch, missing);
      }
      if (looked.commit === null) throw new BranchSwitchFailed(`${branch} has no commit`);
      await this.#step({ branch, step: "choose", commit: looked.commit });
      auditLog.record({
        type: "update.branch-switched",
        details: { fromBranch, toBranch: branch },
        actor: { kind: "member", memberId: request.memberId },
        targetMemberId: null,
        outcome: "succeeded",
        origin: request.origin,
      });
    } finally {
      this.#active = false;
    }
  }

  /** Stops waiting for the switch unit; the unit itself goes on. */
  stop(): void {
    this.#stopping.abort();
  }

  /** Has the switch unit do one step, and answers its switch.json once the unit ended. */
  async #step(request: SwitchRequest): Promise<SwitchRecord> {
    const { source } = this.#dependencies;
    const before = await this.#readSwitch();
    const since = this.#dependencies.clock.now().getTime();
    await source.writeSwitchRequest(request);
    try {
      if (!(await source.startSwitch())) {
        throw new BranchSwitchFailed("The switch unit didn't start");
      }
      const isOwn = (record: SwitchRecord | null): record is SwitchRecord =>
        record !== null &&
        record.step === request.step &&
        record.branch === request.branch &&
        Date.parse(record.at) >= since &&
        !sameRecord(record, before);
      const startedAt = Date.now();
      for (let polls = 1; ; polls += 1) {
        await sleep(this.#pollMs, undefined, { signal: this.#stopping.signal });
        const record = await this.#readSwitch();
        // Choose runs the git check after switch.json, so its end is waited for too.
        const busy = await source.switchBusy();
        if (isOwn(record)) {
          if (record.failure !== null) throw new BranchSwitchFailed(record.failure);
          if (!busy) return record;
        } else if (polls >= 2 && !busy) {
          // From the second look on, the unit has had time to start: idle means it ended.
          throw new BranchSwitchFailed(
            `The switch unit ended without an answer to ${request.step} ${request.branch}`,
          );
        }
        if (Date.now() - startedAt >= this.#waitLimitMs) {
          throw new BranchSwitchFailed(`The switch unit didn't ${request.step} in time`);
        }
      }
    } finally {
      await source.removeSwitchRequest();
    }
  }

  /** switch.json, or null when it is missing or can't be read. */
  async #readSwitch(): Promise<SwitchRecord | null> {
    try {
      return await this.#dependencies.source.readSwitch();
    } catch (error) {
      this.#dependencies.logger.warn({ err: error }, "The switch unit's switch.json can't be read");
      return null;
    }
  }
}

function sameRecord(record: SwitchRecord, other: SwitchRecord | null): boolean {
  return (
    other !== null &&
    record.at === other.at &&
    record.step === other.step &&
    record.branch === other.branch &&
    record.commit === other.commit
  );
}
