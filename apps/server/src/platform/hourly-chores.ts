import type { Logger } from "./logger.ts";

const HOUR_MS = 60 * 60 * 1000;

/** Work the server does on its own every hour, such as deleting what is past its time. */
export interface HourlyChore {
  /** What the chore does, for the log. */
  readonly name: string;
  run(): void;
}

export interface HourlyChoresDependencies {
  readonly chores: readonly HourlyChore[];
  readonly logger: Logger;
  /** How often to run them; hourly by default. */
  readonly everyMs?: number;
}

/**
 * Runs each chore at start and then every hour. A chore that fails is logged, and the others still
 * run; the next round tries it again. The timer doesn't keep the process alive;
 * {@link HourlyChores.stop} clears it.
 */
export class HourlyChores {
  readonly #dependencies: HourlyChoresDependencies;
  #timer: NodeJS.Timeout | undefined;

  constructor(dependencies: HourlyChoresDependencies) {
    this.#dependencies = dependencies;
  }

  start(): void {
    this.runAll();
    this.#timer = setInterval(() => {
      this.runAll();
    }, this.#dependencies.everyMs ?? HOUR_MS);
    this.#timer.unref();
  }

  stop(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
  }

  runAll(): void {
    const { chores, logger } = this.#dependencies;
    for (const chore of chores) {
      try {
        chore.run();
      } catch (error) {
        logger.error({ err: error, chore: chore.name }, "An hourly chore failed");
      }
    }
  }
}
