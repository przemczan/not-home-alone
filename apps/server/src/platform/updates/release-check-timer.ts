import type { Clock } from "../clock.ts";
import type { Logger } from "../logger.ts";
import type { GitCheck } from "./git-check.ts";
import type { ReleaseCheck } from "./release-check.ts";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * How often the release check asks GitHub (docs/installation/decisions/0020-release-check.md), or in
 * git mode the git check fetches the branch.
 */
export const RELEASE_CHECK_INTERVAL_MS = 6 * HOUR_MS;

/** How far each check moves off the 6 hours, either way, so instances don't ask all at once. */
export const RELEASE_CHECK_JITTER_MS = 30 * MINUTE_MS;

/** A stale check runs this long after start at the earliest, so it doesn't slow the start. */
export const RELEASE_CHECK_FIRST_DELAY_MIN_MS = MINUTE_MS;

/** …and at the latest. */
export const RELEASE_CHECK_FIRST_DELAY_MAX_MS = 5 * MINUTE_MS;

export interface ReleaseCheckTimerDependencies {
  /** The release check, or in git mode the git check, which starts its unit instead. */
  readonly check: Pick<ReleaseCheck | GitCheck, "enabled" | "check" | "lastAttemptAt">;
  readonly clock: Clock;
  /** A number in [0, 1), `Math.random` by default; tests pin it. */
  readonly random?: () => number;
  readonly logger: Logger;
}

/**
 * Runs the release check in the app process: 1 to 5 minutes after start when the last check is
 * missing or older than 6 hours, else 6 hours ± 30 minutes after it (at least a minute from now);
 * then every 6 hours ± 30 minutes. A single `setTimeout`, which doesn't keep the process alive;
 * {@link stop} clears it. It never starts while the check is off.
 */
export class ReleaseCheckTimer {
  readonly #dependencies: ReleaseCheckTimerDependencies;
  readonly #random: () => number;
  #timer: NodeJS.Timeout | undefined;
  #nextCheckAt: Date | undefined;
  #running: Promise<void> | undefined;
  #stopped = false;

  constructor(dependencies: ReleaseCheckTimerDependencies) {
    this.#dependencies = dependencies;
    this.#random = dependencies.random ?? Math.random;
  }

  /** Sets the timer for the first check; does nothing while the check is off. */
  start(): void {
    if (!this.#dependencies.check.enabled) return;
    this.#stopped = false;
    const now = this.#dependencies.clock.now().getTime();
    let last: number | undefined;
    try {
      last = this.#dependencies.check.lastAttemptAt()?.getTime();
    } catch (error) {
      // The table couldn't be read: count the check as stale rather than never checking.
      this.#dependencies.logger.error(
        { err: error },
        "The release check's last answer couldn't be read",
      );
    }
    if (last === undefined || now - last > RELEASE_CHECK_INTERVAL_MS) {
      const spread = RELEASE_CHECK_FIRST_DELAY_MAX_MS - RELEASE_CHECK_FIRST_DELAY_MIN_MS;
      this.#schedule(now + RELEASE_CHECK_FIRST_DELAY_MIN_MS + this.#random() * spread);
    } else {
      this.#schedule(Math.max(last + this.#interval(), now + MINUTE_MS));
    }
  }

  /** Clears the timer and waits for a check in progress. */
  async stop(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#nextCheckAt = undefined;
    await this.#running;
  }

  /** When the next check runs; undefined while the timer isn't set. */
  nextCheckAt(): Date | undefined {
    return this.#nextCheckAt;
  }

  /** 6 hours ± 30 minutes. */
  #interval(): number {
    return RELEASE_CHECK_INTERVAL_MS + (this.#random() * 2 - 1) * RELEASE_CHECK_JITTER_MS;
  }

  #schedule(at: number): void {
    if (this.#stopped) return;
    clearTimeout(this.#timer);
    const delay = Math.max(0, at - this.#dependencies.clock.now().getTime());
    this.#nextCheckAt = new Date(at);
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#nextCheckAt = undefined;
      this.#running = this.#run().finally(() => {
        this.#running = undefined;
        this.#schedule(this.#dependencies.clock.now().getTime() + this.#interval());
      });
    }, delay);
    this.#timer.unref();
  }

  async #run(): Promise<void> {
    try {
      await this.#dependencies.check.check();
    } catch (error) {
      // GitHub's failures are kept by the check itself; this is the database failing.
      this.#dependencies.logger.error({ err: error }, "The release check couldn't run");
    }
  }
}
